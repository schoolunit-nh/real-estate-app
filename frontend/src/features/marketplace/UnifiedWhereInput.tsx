import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Clock, LocateFixed, MapPin, X } from "lucide-react";
import { useCatalog } from "../../hooks/useCatalog";
import { catalogApi, type PlaceSuggestion } from "../../lib/api";
import { cn } from "../../lib/format";
import { getRecentSearchClues, setLocationOverride } from "../../lib/search-clues";
import type { SearchableLocation } from "../../types";

export interface SelectedWhereLocation {
  state?: string;
  area?: string;
  lat?: number;
  lng?: number;
  radius_km?: number;
  place_label?: string;
}

interface UnifiedWhereInputProps {
  state?: string;
  area?: string;
  placeLabel?: string;
  placeholder?: string;
  compact?: boolean;
  onSelect: (loc: SelectedWhereLocation) => void;
  onClear?: () => void;
  className?: string;
}

export function UnifiedWhereInput({
  state,
  area,
  placeLabel,
  placeholder = "Search any Nigerian state, LGA, area, or street...",
  compact = false,
  onSelect,
  onClear,
  className,
}: UnifiedWhereInputProps) {
  const { catalog } = useCatalog();
  const displayValue = placeLabel || (area && state ? `${area}, ${state}` : area || state || "");
  const [query, setQuery] = useState(displayValue);
  const [open, setOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geoNote, setGeoNote] = useState("");
  const [remotePlaces, setRemotePlaces] = useState<PlaceSuggestion[]>([]);
  const [searchingPlaces, setSearchingPlaces] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{
    top: number;
    bottom: number;
    left: number;
    width: number;
    openAbove: boolean;
  }>({
    top: 0,
    bottom: 0,
    left: 0,
    width: 320,
    openAbove: false,
  });

  useEffect(() => {
    setQuery(displayValue);
  }, [displayValue]);

  useEffect(() => {
    if (!open) return;

    function updatePosition() {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const width = Math.min(Math.max(rect.width, 320), window.innerWidth - 24);
      const left = Math.min(Math.max(12, rect.left), Math.max(12, window.innerWidth - width - 12));
      const spaceBelow = window.innerHeight - rect.bottom;
      const openAbove = spaceBelow < 320 && rect.top > spaceBelow;
      setCoords({
        top: rect.bottom + 8,
        bottom: window.innerHeight - rect.top + 8,
        left,
        width,
        openAbove,
      });
    }

    function handleOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (containerRef.current?.contains(target) || dropdownRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    }

    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
      }
    }

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const allDestinations = useMemo<SearchableLocation[]>(() => {
    if (catalog.searchable_locations && catalog.searchable_locations.length > 0) {
      return catalog.searchable_locations;
    }
    const fallback: SearchableLocation[] = [];
    for (const st of catalog.locations) {
      fallback.push({ type: "state", label: st.state, state: st.state, count: 0 });
      for (const ct of st.cities) {
        for (const a of ct.areas) {
          fallback.push({
            type: "area",
            label: `${a}, ${st.state}`,
            area: a,
            city: ct.city,
            state: st.state,
            count: 0,
          });
        }
      }
    }
    return fallback;
  }, [catalog.locations, catalog.searchable_locations]);

  const localDefaultSuggestions = useMemo(() => {
    const withInventory = allDestinations.filter((d) => d.count > 0);
    return (withInventory.length > 0 ? withInventory : allDestinations).slice(0, 8);
  }, [allDestinations]);

  // Debounced full Nigeria places search with AbortController cancellation
  useEffect(() => {
    const q = query.trim();
    if (!open || q.length < 2 || q === displayValue) {
      setRemotePlaces([]);
      setSearchingPlaces(false);
      setActiveIndex(0);
      return;
    }
    const controller = new AbortController();
    setSearchingPlaces(true);
    const timer = window.setTimeout(() => {
      catalogApi
        .searchPlaces(q, 8, undefined, controller.signal)
        .then((res) => {
          if (!controller.signal.aborted) {
            setRemotePlaces(res.places);
            setActiveIndex(0);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!controller.signal.aborted) setSearchingPlaces(false);
        });
    }, 280);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [displayValue, open, query]);

  const recentClues = open ? getRecentSearchClues() : [];
  const isTypingQuery = Boolean(query.trim() && query.trim() !== displayValue);

  function selectPlace(item: PlaceSuggestion) {
    // If it has direct local listings or is a state, filter cleanly by state/area.
    // Otherwise use coordinates + 8km radius so streets/LGAs/new estates return nearby homes!
    if (item.source === "local" && (item.count > 0 || item.level === "state")) {
      onSelect({
        state: item.state,
        area: item.area ?? undefined,
      });
    } else if (typeof item.latitude === "number" && typeof item.longitude === "number") {
      onSelect({
        state: item.state !== "Nigeria" ? item.state : undefined,
        area: item.area ?? undefined,
        lat: item.latitude,
        lng: item.longitude,
        radius_km: item.level === "lga" ? 15 : 8,
        place_label: item.label,
      });
    } else {
      onSelect({
        state: item.state !== "Nigeria" ? item.state : undefined,
        area: item.area ?? undefined,
      });
    }
    setOpen(false);
  }

  function handleNearMe() {
    if (!navigator.geolocation) {
      setGeoNote("Geolocation unavailable in this browser.");
      return;
    }
    setLocating(true);
    setGeoNote("");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const res = await catalogApi.nearestArea(pos.coords.latitude, pos.coords.longitude);
          if (res.match) {
            setLocationOverride({ area: res.match.area, state: res.match.state });
            onSelect({
              area: res.match.area,
              state: res.match.state,
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
              radius_km: 10,
              place_label: res.match.area,
            });
            setOpen(false);
          } else {
            onSelect({
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
              radius_km: 15,
              place_label: "Near you",
            });
            setOpen(false);
          }
        } catch {
          setGeoNote("Unable to detect nearest area.");
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocating(false);
        setGeoNote("Location permission declined.");
      },
      { timeout: 6000 },
    );
  }

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      <div
        className={cn(
          "flex items-center gap-2 rounded-full border border-line bg-white transition-colors focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20",
          compact ? "h-10 px-3.5" : "h-11 px-4",
        )}
      >
        <MapPin size={15} className="shrink-0 text-brand" />
        <input
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (!open) return;
            const listLen = isTypingQuery ? remotePlaces.length : localDefaultSuggestions.length;
            if (e.key === "ArrowDown" && listLen > 0) {
              e.preventDefault();
              setActiveIndex((prev) => Math.min(prev + 1, listLen - 1));
            } else if (e.key === "ArrowUp" && listLen > 0) {
              e.preventDefault();
              setActiveIndex((prev) => Math.max(prev - 1, 0));
            } else if (e.key === "Enter") {
              if (isTypingQuery && remotePlaces.length > 0) {
                e.preventDefault();
                selectPlace(remotePlaces[activeIndex] ?? remotePlaces[0]);
              } else if (!isTypingQuery && localDefaultSuggestions.length > 0) {
                e.preventDefault();
                const top = localDefaultSuggestions[activeIndex] ?? localDefaultSuggestions[0];
                onSelect({ state: top.state, area: top.area ?? undefined });
                setOpen(false);
              }
            }
          }}
          placeholder={placeholder}
          className="w-full bg-transparent text-xs font-medium text-ink outline-none placeholder:font-normal placeholder:text-ink-faint sm:text-sm"
        />
        {(query || area || state || placeLabel) && (
          <button
            type="button"
            aria-label="Clear location"
            onClick={() => {
              setQuery("");
              setRemotePlaces([]);
              onClear?.();
              onSelect({});
            }}
            className="rounded-full p-1 text-ink-faint hover:bg-stone hover:text-ink"
          >
            <X size={13} />
          </button>
        )}
      </div>

      {open &&
        createPortal(
          <div
            ref={dropdownRef}
            style={{
              position: "fixed",
              ...(coords.openAbove ? { bottom: coords.bottom } : { top: coords.top }),
              left: coords.left,
              width: coords.width,
              zIndex: 9999,
            }}
            className="overflow-hidden rounded-3xl border border-line bg-white p-2 shadow-2xl"
          >
            <button
              type="button"
              onClick={handleNearMe}
              disabled={locating}
              className="flex w-full items-center gap-2.5 rounded-2xl px-3 py-2.5 text-left text-xs font-medium text-ink transition-colors hover:bg-stone"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-stone text-ink">
                <LocateFixed size={14} />
              </span>
              <div>
                <p className="font-semibold">{locating ? "Finding nearby..." : "Near me"}</p>
                <p className="text-[11px] text-ink-muted">
                  {geoNote || "Search properties near your current location"}
                </p>
              </div>
            </button>

            {recentClues.length > 0 && !isTypingQuery && (
              <div className="mt-1 border-t border-line pt-2">
                <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-ink-faint">
                  Recent Searches
                </p>
                <div className="flex flex-wrap gap-1.5 px-2 pb-1">
                  {recentClues.slice(0, 4).map((clue) => (
                    <button
                      key={`${clue.label}-${clue.timestamp}`}
                      type="button"
                      onClick={() => {
                        onSelect({ state: clue.state, area: clue.area });
                        setOpen(false);
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-line bg-stone/60 px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-stone"
                    >
                      <Clock size={10} /> {clue.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-1 border-t border-line pt-2">
              <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-ink-faint">
                {isTypingQuery
                  ? searchingPlaces
                    ? "Searching all Nigerian locations..."
                    : "All Matching Places across Nigeria"
                  : "Popular Destinations"}
              </p>
              <div className="max-h-64 overflow-y-auto">
                {isTypingQuery ? (
                  remotePlaces.length > 0 ? (
                    remotePlaces.map((item, idx) => (
                      <button
                        key={`${item.source}-${item.label}-${idx}`}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => selectPlace(item)}
                        className={cn(
                          "flex w-full items-center justify-between gap-2 rounded-2xl px-3 py-2 text-left text-xs transition-colors",
                          idx === activeIndex ? "bg-stone" : "hover:bg-stone",
                        )}
                      >
                        <span className="flex items-center gap-2.5">
                          <MapPin size={14} className="shrink-0 text-ink-muted" />
                          <span>
                            <strong className="font-medium text-ink">{item.label}</strong>
                            <span className="block text-[11px] text-ink-faint capitalize">
                              {item.level}
                              {item.source !== "local" ? " · Nearby radius search" : ""}
                            </span>
                          </span>
                        </span>
                        {item.count > 0 ? (
                          <span className="shrink-0 rounded-full bg-stone px-2 py-0.5 text-[10px] font-medium text-ink-muted">
                            {item.count} {item.count === 1 ? "listing" : "listings"}
                          </span>
                        ) : (
                          <span className="shrink-0 rounded-full border border-line px-2 py-0.5 text-[10px] text-ink-faint">
                            Nearby
                          </span>
                        )}
                      </button>
                    ))
                  ) : (
                    <p className="px-3 py-3 text-xs text-ink-muted">
                      {searchingPlaces
                        ? "Searching states, LGAs & streets..."
                        : "Keep typing a state, LGA, district, or street in Nigeria."}
                    </p>
                  )
                ) : (
                  localDefaultSuggestions.map((item) => (
                    <button
                      key={`${item.type}-${item.label}`}
                      type="button"
                      onClick={() => {
                        onSelect({
                          state: item.state,
                          area: item.area ?? undefined,
                        });
                        setOpen(false);
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-2xl px-3 py-2 text-left text-xs transition-colors hover:bg-stone"
                    >
                      <span className="flex items-center gap-2.5">
                        <MapPin size={14} className="shrink-0 text-ink-muted" />
                        <span>
                          <strong className="font-medium text-ink">{item.label}</strong>
                          {item.city && (
                            <span className="block text-[11px] text-ink-faint">{item.city}</span>
                          )}
                        </span>
                      </span>
                      <span className="shrink-0 rounded-full bg-stone px-2 py-0.5 text-[10px] font-medium text-ink-muted">
                        {item.count} {item.count === 1 ? "listing" : "listings"}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, MapPin } from "lucide-react";
import { Link } from "react-router-dom";
import type { ActiveMarket, InferredLocation, Property } from "../../types";
import { PropertyCard } from "./PropertyCard";

interface RecommendedForYouSectionProps {
  inferred: InferredLocation;
  properties: Property[];
  activeMarkets: ActiveMarket[];
  onChangeLocation: (loc: { area?: string; state?: string }) => void;
  onToggleSave?: (propertyId: string, currentlySaved: boolean) => void;
}

export function RecommendedForYouSection({
  inferred,
  properties,
  activeMarkets,
  onChangeLocation,
  onToggleSave,
}: RecommendedForYouSectionProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!pickerOpen) return;
    function handleOutside(e: MouseEvent) {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setPickerOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleKey);
    };
  }, [pickerOpen]);

  if (properties.length === 0) return null;

  const targetPlace = inferred.area || inferred.state || "Nigeria";
  const isFallback = inferred.source === "popular_market";
  const heading = isFallback ? `Popular Homes in ${targetPlace}` : `Recommended in ${targetPlace}`;

  const viewAllParams = new URLSearchParams();
  if (inferred.state) viewAllParams.set("state", inferred.state);
  if (inferred.area) viewAllParams.set("area", inferred.area);

  const quickAreas = activeMarkets.flatMap((m) =>
    m.areas.map((a) => ({ area: a, state: m.state, label: `${a}, ${m.state}` })),
  );

  return (
    <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-3xl font-semibold tracking-tight text-ink">
            {heading}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div ref={pickerRef} className="relative">
            <button
              type="button"
              aria-expanded={pickerOpen}
              onClick={() => setPickerOpen((v) => !v)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-white px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-stone"
            >
              <MapPin size={13} /> Change area
            </button>

            {pickerOpen && (
              <div className="absolute right-0 z-30 mt-2 w-64 rounded-2xl border border-line bg-white p-2 shadow-(--shadow-elevated)">
                <p className="px-3 py-1 text-[11px] font-semibold text-ink-faint">
                  Active markets &amp; areas
                </p>
                <div className="max-h-60 overflow-y-auto">
                  {activeMarkets.map((m) => (
                    <button
                      key={m.state}
                      type="button"
                      onClick={() => {
                        onChangeLocation({ state: m.state });
                        setPickerOpen(false);
                      }}
                      className="flex min-h-10 w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium text-ink hover:bg-stone"
                    >
                      <span>All {m.state}</span>
                      <span className="text-[11px] text-ink-muted">{m.listing_count}</span>
                    </button>
                  ))}
                  {quickAreas.map((qa) => (
                    <button
                      key={qa.label}
                      type="button"
                      onClick={() => {
                        onChangeLocation({ area: qa.area, state: qa.state });
                        setPickerOpen(false);
                      }}
                      className="block min-h-10 w-full rounded-xl px-3 py-2 text-left text-xs text-ink-muted hover:bg-stone hover:text-ink"
                    >
                      {qa.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <Link
            to={`/properties${viewAllParams.toString() ? `?${viewAllParams.toString()}` : ""}`}
            className="inline-flex min-h-10 items-center gap-1 rounded-full bg-brand px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-hover"
          >
            Explore {targetPlace} <ArrowUpRight size={13} />
          </Link>
        </div>
      </div>

      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {properties.slice(0, 8).map((prop) => (
          <PropertyCard key={prop.id} property={prop} onToggleSave={onToggleSave} />
        ))}
      </div>
    </section>
  );
}

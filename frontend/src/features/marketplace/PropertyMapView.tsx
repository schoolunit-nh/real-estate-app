import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { MapPin, RotateCw } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { cn, formatNaira } from "../../lib/format";
import {
  MAPBOX_STANDARD_STYLE,
  getMapboxLightPreset,
  getMapboxToken,
  loadMapboxGl,
  resolveConfiguredMapProvider,
  type MapProvider,
  type MapboxMapInstance,
} from "../../lib/mapbox";
import type { Property } from "../../types";

export interface MapBoundsBox {
  ne_lat: number;
  ne_lng: number;
  sw_lat: number;
  sw_lng: number;
}

interface PropertyMapViewProps {
  properties: Property[];
  onFallbackToList: (reason: string) => void;
  onSearchBounds?: (bounds: MapBoundsBox) => void;
  heightClassName?: string;
  rounded?: boolean;
  autoSearchOnMove?: boolean;
  preserveViewport?: boolean;
  isFetching?: boolean;
}

declare global {
  interface Window {
    google?: {
      maps?: {
        Map: new (el: HTMLElement, opts: Record<string, unknown>) => unknown;
        Marker: new (opts: Record<string, unknown>) => {
          addListener: (event: string, cb: () => void) => void;
        };
        InfoWindow: new (opts: Record<string, unknown>) => {
          open: (map: unknown, marker: unknown) => void;
        };
      };
    };
  }
}

function loadGoogleMapsScript(apiKey: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.google?.maps) {
      resolve();
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>("script[data-jajarent-gmaps='true']");
    if (existing) {
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () => reject(new Error("Google Maps script failed")));
      return;
    }
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}`;
    script.async = true;
    script.defer = true;
    script.dataset.jajarentGmaps = "true";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Google Maps script failed"));
    document.head.appendChild(script);
  });
}

function createPricePillElement(priceNgn: number): HTMLDivElement {
  const el = document.createElement("div");
  el.style.cssText =
    "background:#023A2F;color:#fff;padding:4px 9px;border-radius:999px;font-size:11px;font-weight:600;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.28);border:1.5px solid #fff;cursor:pointer;";
  el.textContent = formatNaira(priceNgn);
  return el;
}

function createPopupDom(prop: Property, onOpen: () => void): HTMLDivElement {
  const wrapper = document.createElement("div");
  wrapper.style.cssText = "min-width:190px;font-family:system-ui,sans-serif;";

  const titleEl = document.createElement("strong");
  titleEl.style.cssText = "display:block;font-size:13px;color:#023A2F;";
  titleEl.textContent = prop.title;

  const locEl = document.createElement("span");
  locEl.style.cssText = "display:block;font-size:11px;color:#666;margin-top:2px;";
  locEl.textContent = [prop.area, prop.state].filter(Boolean).join(", ");

  const priceEl = document.createElement("span");
  priceEl.style.cssText = "display:block;font-size:13px;font-weight:700;color:#0F1C18;margin-top:4px;";
  priceEl.textContent = formatNaira(prop.price_ngn);

  const linkEl = document.createElement("a");
  linkEl.href = `/properties/${prop.slug}`;
  linkEl.style.cssText =
    "display:inline-block;margin-top:6px;font-size:11px;font-weight:600;color:#023A2F;text-decoration:underline;";
  linkEl.textContent = "View listing ->";
  linkEl.addEventListener("click", (evt) => {
    evt.preventDefault();
    onOpen();
  });

  wrapper.append(titleEl, locEl, priceEl, linkEl);
  return wrapper;
}

export function PropertyMapView({
  properties,
  onFallbackToList,
  onSearchBounds,
  heightClassName = "h-[520px]",
  rounded = true,
  autoSearchOnMove = false,
  preserveViewport = false,
  isFetching = false,
}: PropertyMapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const navigate = useNavigate();
  const [activeProvider, setActiveProvider] = useState<MapProvider>(() =>
    resolveConfiguredMapProvider(),
  );
  const [pendingBounds, setPendingBounds] = useState<MapBoundsBox | null>(null);
  const [autoMoveEnabled, setAutoMoveEnabled] = useState<boolean>(autoSearchOnMove);

  const onFallbackRef = useRef(onFallbackToList);
  onFallbackRef.current = onFallbackToList;
  const onSearchBoundsRef = useRef(onSearchBounds);
  onSearchBoundsRef.current = onSearchBounds;
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const autoSearchRef = useRef(autoMoveEnabled);
  autoSearchRef.current = autoMoveEnabled;
  const preserveViewportRef = useRef(preserveViewport);
  preserveViewportRef.current = preserveViewport;
  const userHasMovedMapRef = useRef(false);
  const initialBoundsRef = useRef<MapBoundsBox | null>(null);

  useEffect(() => {
    if (!preserveViewport) {
      userHasMovedMapRef.current = false;
      initialBoundsRef.current = null;
    }
  }, [preserveViewport]);

  const mapboxInstanceRef = useRef<MapboxMapInstance | null>(null);
  const mapboxGlRef = useRef<Awaited<ReturnType<typeof loadMapboxGl>> | null>(null);
  const mapboxMarkersRef = useRef<Array<{ remove: () => void }>>([]);
  const leafletInstanceRef = useRef<L.Map | null>(null);
  const leafletMarkersRef = useRef<L.Marker[]>([]);
  const moveDebounceRef = useRef<number | null>(null);
  const lastEmittedBoundsRef = useRef<string>("");
  const [mapReadyTick, setMapReadyTick] = useState(0);

  const mappable = properties.filter(
    (p) => typeof p.latitude === "number" && typeof p.longitude === "number",
  );
  const mappableKey = mappable.map((p) => `${p.id}:${p.latitude}:${p.longitude}`).join("|");
  const mappableRef = useRef(mappable);
  mappableRef.current = mappable;

  // Effect 1: Initialize map engine ONCE per provider (zero WebGL teardown on pan/zoom/pin updates)
  useEffect(() => {
    const currentMappable = mappableRef.current;
    if (!containerRef.current) return;

    let cancelled = false;
    const container = containerRef.current;
    container.innerHTML = "";
    setPendingBounds(null);

    const centerLat = currentMappable[0]?.latitude ?? 6.4549;
    const centerLng = currentMappable[0]?.longitude ?? 3.4346;

    const cancelPendingBoundsEmit = () => {
      if (moveDebounceRef.current) {
        window.clearTimeout(moveDebounceRef.current);
        moveDebounceRef.current = null;
      }
    };

    const scheduleBoundsEmit = (bounds: MapBoundsBox) => {
      if (!onSearchBoundsRef.current) return;
      const boundsKey = `${bounds.ne_lat.toFixed(3)},${bounds.ne_lng.toFixed(3)},${bounds.sw_lat.toFixed(3)},${bounds.sw_lng.toFixed(3)}`;
      if (boundsKey === lastEmittedBoundsRef.current) return;
      if (initialBoundsRef.current) {
        const refB = initialBoundsRef.current;
        const latSpan = Math.max(0.001, Math.abs(refB.ne_lat - refB.sw_lat));
        const lngSpan = Math.max(0.001, Math.abs(refB.ne_lng - refB.sw_lng));
        const delta =
          Math.max(
            Math.abs(bounds.ne_lat - refB.ne_lat) / latSpan,
            Math.abs(bounds.sw_lat - refB.sw_lat) / latSpan,
            Math.abs(bounds.ne_lng - refB.ne_lng) / lngSpan,
            Math.abs(bounds.sw_lng - refB.sw_lng) / lngSpan,
          );
        if (delta < 0.1) return;
      }
      if (autoSearchRef.current) {
        cancelPendingBoundsEmit();
        moveDebounceRef.current = window.setTimeout(() => {
          lastEmittedBoundsRef.current = boundsKey;
          initialBoundsRef.current = bounds;
          setPendingBounds(null);
          onSearchBoundsRef.current?.(bounds);
        }, 1500);
      } else {
        setPendingBounds(bounds);
      }
    };

    const initLeafletOsm = () => {
      if (cancelled || !containerRef.current) return;
      const lMap = L.map(containerRef.current, {
        center: [centerLat, centerLng],
        zoom: 11,
        dragging: true,
        touchZoom: true,
        scrollWheelZoom: true,
        doubleClickZoom: true,
      });
      leafletInstanceRef.current = lMap;

      let tileErrors = 0;
      const tiles = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 18,
      });

      tiles.on("tileerror", () => {
        tileErrors += 1;
        if (tileErrors >= 4 && !cancelled) {
          onFallbackRef.current("Map view isn't available right now. Showing list view instead.");
        }
      });

      tiles.addTo(lMap);

      let userMoved = false;
      lMap.on("dragstart zoomstart", () => {
        userMoved = true;
        userHasMovedMapRef.current = true;
        if (!initialBoundsRef.current && leafletInstanceRef.current) {
          const b = leafletInstanceRef.current.getBounds();
          const ne = b.getNorthEast();
          const sw = b.getSouthWest();
          initialBoundsRef.current = {
            ne_lat: ne.lat,
            ne_lng: ne.lng,
            sw_lat: sw.lat,
            sw_lng: sw.lng,
          };
        }
        cancelPendingBoundsEmit();
      });
      lMap.on("moveend", () => {
        if (!userMoved || !leafletInstanceRef.current) return;
        const b = leafletInstanceRef.current.getBounds();
        const ne = b.getNorthEast();
        const sw = b.getSouthWest();
        scheduleBoundsEmit({
          ne_lat: Number(ne.lat.toFixed(5)),
          ne_lng: Number(ne.lng.toFixed(5)),
          sw_lat: Number(sw.lat.toFixed(5)),
          sw_lng: Number(sw.lng.toFixed(5)),
        });
      });

      setMapReadyTick((t) => t + 1);
    };

    if (activeProvider === "google") {
      const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
      if (!apiKey) {
        setActiveProvider("osm");
        return;
      }
      loadGoogleMapsScript(apiKey)
        .then(() => {
          if (cancelled || !containerRef.current || !window.google?.maps) return;
          const gMap = new window.google.maps.Map(containerRef.current, {
            center: { lat: centerLat, lng: centerLng },
            zoom: 11,
            gestureHandling: "greedy",
          });
          for (const prop of currentMappable) {
            const marker = new window.google.maps.Marker({
              position: { lat: prop.latitude, lng: prop.longitude },
              map: gMap,
              title: prop.title,
            });
            const info = new window.google.maps.InfoWindow({
              content: `<div style="font-family:system-ui,sans-serif"><strong>${prop.title}</strong><div>${formatNaira(prop.price_ngn)}</div></div>`,
            });
            marker.addListener("click", () => {
              info.open(gMap, marker);
            });
          }
        })
        .catch(() => {
          if (!cancelled) {
            setActiveProvider("osm");
          }
        });
    } else if (activeProvider === "mapbox") {
      const token = getMapboxToken();
      if (!token) {
        setActiveProvider("osm");
        return;
      }

      loadMapboxGl()
        .then((mapboxgl) => {
          if (cancelled || !containerRef.current) return;
          const preset = getMapboxLightPreset();
          mapboxgl.accessToken = token;

          const mbMap = new mapboxgl.Map({
            container: containerRef.current,
            style: MAPBOX_STANDARD_STYLE,
            config: {
              basemap: {
                lightPreset: preset,
              },
            },
            center: [centerLng, centerLat],
            zoom: 10.5,
            dragPan: true,
            scrollZoom: true,
            touchZoomRotate: true,
            touchPitch: false,
            dragRotate: false,
            cooperativeGestures: false,
          });
          mapboxInstanceRef.current = mbMap;
          mapboxGlRef.current = mapboxgl;
          mbMap.touchZoomRotate?.disableRotation?.();

          mbMap.addControl(new mapboxgl.NavigationControl({ showCompass: false }), "bottom-right");

          let loaded = false;
          mbMap.on("load", () => {
            loaded = true;
          });
          mbMap.on("style.load", () => {
            try {
              mbMap.setConfigProperty?.("basemap", "lightPreset", preset);
            } catch {
              // Ignore if style config is already applied
            }
          });
          mbMap.on("error", (evt) => {
            const status = evt.error?.status;
            const msg = (evt.error?.message || "").toLowerCase();
            const isAuthOrStyleFailure =
              status === 401 ||
              status === 403 ||
              msg.includes("unauthorized") ||
              msg.includes("access token");
            if (!cancelled && (!loaded || isAuthOrStyleFailure)) {
              setActiveProvider("osm");
            }
          });

          let userMoved = false;
          const markMoved = () => {
            userMoved = true;
            userHasMovedMapRef.current = true;
            if (!initialBoundsRef.current && mapboxInstanceRef.current) {
              const b = mapboxInstanceRef.current.getBounds();
              if (b) {
                const ne = b.getNorthEast();
                const sw = b.getSouthWest();
                initialBoundsRef.current = {
                  ne_lat: ne.lat,
                  ne_lng: ne.lng,
                  sw_lat: sw.lat,
                  sw_lng: sw.lng,
                };
              }
            }
            cancelPendingBoundsEmit();
          };
          mbMap.on("dragstart", markMoved);
          mbMap.on("zoomstart", markMoved);
          mbMap.on("moveend", () => {
            if (!userMoved || !mapboxInstanceRef.current) return;
            const b = mapboxInstanceRef.current.getBounds();
            if (!b) return;
            const ne = b.getNorthEast();
            const sw = b.getSouthWest();
            scheduleBoundsEmit({
              ne_lat: Number(ne.lat.toFixed(5)),
              ne_lng: Number(ne.lng.toFixed(5)),
              sw_lat: Number(sw.lat.toFixed(5)),
              sw_lng: Number(sw.lng.toFixed(5)),
            });
          });

          setMapReadyTick((t) => t + 1);
        })
        .catch(() => {
          if (!cancelled) {
            setActiveProvider("osm");
          }
        });
    } else {
      initLeafletOsm();
    }

    return () => {
      cancelled = true;
      if (moveDebounceRef.current) {
        window.clearTimeout(moveDebounceRef.current);
        moveDebounceRef.current = null;
      }
      mapboxMarkersRef.current.forEach((m) => m.remove());
      mapboxMarkersRef.current = [];
      leafletMarkersRef.current.forEach((m) => m.remove());
      leafletMarkersRef.current = [];
      if (mapboxInstanceRef.current) {
        mapboxInstanceRef.current.remove();
        mapboxInstanceRef.current = null;
      }
      if (leafletInstanceRef.current) {
        leafletInstanceRef.current.remove();
        leafletInstanceRef.current = null;
      }
    };
  }, [activeProvider]);

  // Effect 2: Sync pins in-place whenever properties change (zero flicker on zoom/pan/scroll)
  useEffect(() => {
    const currentMappable = mappableRef.current;

    if (activeProvider === "mapbox" && mapboxInstanceRef.current && mapboxGlRef.current) {
      const mbMap = mapboxInstanceRef.current;
      const mapboxgl = mapboxGlRef.current;

      mapboxMarkersRef.current.forEach((m) => m.remove());
      mapboxMarkersRef.current = [];

      const bounds = new mapboxgl.LngLatBounds();
      for (const prop of currentMappable) {
        const lat = prop.latitude as number;
        const lng = prop.longitude as number;
        bounds.extend([lng, lat]);

        const popup = new mapboxgl.Popup({ offset: 18 }).setDOMContent(
          createPopupDom(prop, () => navigateRef.current(`/properties/${prop.slug}`)),
        );
        const marker = new mapboxgl.Marker({ element: createPricePillElement(prop.price_ngn) })
          .setLngLat([lng, lat])
          .setPopup(popup)
          .addTo(mbMap);
        mapboxMarkersRef.current.push(marker);
      }

      if (currentMappable.length > 1 && !preserveViewportRef.current && !userHasMovedMapRef.current) {
        mbMap.fitBounds(bounds, { padding: 48, maxZoom: 15 });
      }
    } else if (activeProvider === "osm" && leafletInstanceRef.current) {
      const lMap = leafletInstanceRef.current;
      leafletMarkersRef.current.forEach((m) => m.remove());
      leafletMarkersRef.current = [];

      const bounds: L.LatLngExpression[] = [];
      for (const prop of currentMappable) {
        const lat = prop.latitude as number;
        const lng = prop.longitude as number;
        bounds.push([lat, lng]);

        const pricePill = L.divIcon({
          className: "jajarent-map-pin",
          html: `<div style="background:#023A2F;color:#fff;padding:4px 9px;border-radius:999px;font-size:11px;font-weight:600;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.22);border:1.5px solid #fff;">${formatNaira(prop.price_ngn)}</div>`,
          iconSize: [96, 26],
          iconAnchor: [48, 13],
        });

        const marker = L.marker([lat, lng], { icon: pricePill }).addTo(lMap);
        marker.bindPopup(createPopupDom(prop, () => navigateRef.current(`/properties/${prop.slug}`)));
        leafletMarkersRef.current.push(marker);
      }

      if (bounds.length > 1 && !preserveViewportRef.current && !userHasMovedMapRef.current) {
        lMap.fitBounds(L.latLngBounds(bounds), { padding: [36, 36] });
      }
    }
  }, [activeProvider, mappableKey, mapReadyTick]);

  if (mappable.length === 0 && !preserveViewport) {
    return (
      <div className="flex flex-col items-center justify-center rounded-3xl border border-line bg-stone/50 p-10 text-center">
        <MapPin size={22} className="text-ink-muted" />
        <p className="mt-2 text-sm font-medium text-ink">No map coordinates available for these results</p>
        <button
          type="button"
          onClick={() => onFallbackToList("")}
          className="mt-3 rounded-full bg-brand px-4 py-2 text-xs font-medium text-white hover:bg-brand-hover"
        >
          Return to List View
        </button>
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col", rounded ? "space-y-3" : "h-full")}>
      <div
        className={cn(
          "relative overflow-hidden bg-stone",
          rounded ? "rounded-3xl border border-line" : "h-full flex-1",
        )}
      >
        <div ref={containerRef} className={cn("w-full", heightClassName)} />
        {isFetching ? (
          <div className="pointer-events-none absolute top-3 left-1/2 z-[400] inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-white/95 px-3.5 py-1.5 text-[11px] font-semibold text-ink shadow-md">
            <RotateCw size={12} className="animate-spin text-brand" /> Updating area...
          </div>
        ) : pendingBounds && onSearchBounds ? (
          <button
            type="button"
            onClick={() => {
              const target = pendingBounds;
              initialBoundsRef.current = target;
              setPendingBounds(null);
              onSearchBounds(target);
            }}
            className="absolute top-3 left-1/2 z-[400] inline-flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full bg-brand px-4 py-2 text-xs font-semibold text-white shadow-lg transition-transform hover:scale-105 hover:bg-brand-hover"
          >
            <RotateCw size={12} /> Search this area
          </button>
        ) : mappable.length === 0 ? (
          <div className="pointer-events-none absolute top-3 left-1/2 z-[400] whitespace-nowrap rounded-full border border-line bg-white/95 px-3.5 py-1.5 text-[11px] font-medium text-ink shadow-sm">
            No pinned listings in this area
          </div>
        ) : (
          <div className="pointer-events-none absolute top-3 right-3 z-[400] rounded-full border border-line bg-white/95 px-3 py-1 text-[11px] font-medium text-ink shadow-xs">
            {mappable.length} {mappable.length === 1 ? "pin" : "pins"}
          </div>
        )}
        {onSearchBounds && (
          <label className="absolute bottom-3 left-3 z-[400] inline-flex items-center gap-2 rounded-full border border-line bg-white/95 px-3 py-1.5 text-[11px] font-medium text-ink shadow-sm">
            <input
              type="checkbox"
              checked={autoMoveEnabled}
              onChange={(e) => setAutoMoveEnabled(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-brand"
            />
            <span>Search as I move</span>
          </label>
        )}
      </div>
    </div>
  );
}

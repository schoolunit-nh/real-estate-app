import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { AlertTriangle, MapPin, RotateCw } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { formatNaira } from "../../lib/format";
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
}: PropertyMapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const navigate = useNavigate();
  const [activeProvider, setActiveProvider] = useState<MapProvider>(() =>
    resolveConfiguredMapProvider(),
  );
  const [providerNotice, setProviderNotice] = useState<string>("");
  const [pendingBounds, setPendingBounds] = useState<MapBoundsBox | null>(null);

  const mappable = properties.filter(
    (p) => typeof p.latitude === "number" && typeof p.longitude === "number",
  );

  useEffect(() => {
    if (!containerRef.current) return;
    if (mappable.length === 0) return;

    let cancelled = false;
    let leafletMap: L.Map | null = null;
    let mapboxMap: MapboxMapInstance | null = null;
    const container = containerRef.current;
    container.innerHTML = "";

    const centerLat = mappable[0].latitude ?? 6.4549;
    const centerLng = mappable[0].longitude ?? 3.4346;

    const initLeafletOsm = () => {
      if (cancelled || !containerRef.current) return;
      leafletMap = L.map(containerRef.current, {
        center: [centerLat, centerLng],
        zoom: 11,
        scrollWheelZoom: true,
      });

      let tileErrors = 0;
      const tiles = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 18,
      });

      tiles.on("tileerror", () => {
        tileErrors += 1;
        if (tileErrors >= 4 && !cancelled) {
          onFallbackToList("Map failed to load - switched to list view.");
        }
      });

      tiles.addTo(leafletMap);

      const bounds: L.LatLngExpression[] = [];
      for (const prop of mappable) {
        const lat = prop.latitude as number;
        const lng = prop.longitude as number;
        bounds.push([lat, lng]);

        const pricePill = L.divIcon({
          className: "jajarent-map-pin",
          html: `<div style="background:#023A2F;color:#fff;padding:4px 9px;border-radius:999px;font-size:11px;font-weight:600;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.22);border:1.5px solid #fff;">${formatNaira(prop.price_ngn)}</div>`,
          iconSize: [96, 26],
          iconAnchor: [48, 13],
        });

        const marker = L.marker([lat, lng], { icon: pricePill }).addTo(leafletMap);
        marker.bindPopup(createPopupDom(prop, () => navigate(`/properties/${prop.slug}`)));
      }

      if (bounds.length > 1) {
        leafletMap.fitBounds(L.latLngBounds(bounds), { padding: [36, 36] });
      }

      if (onSearchBounds) {
        let userMoved = false;
        leafletMap.on("dragstart zoomstart", () => {
          userMoved = true;
        });
        leafletMap.on("moveend", () => {
          if (!userMoved || !leafletMap) return;
          const b = leafletMap.getBounds();
          const ne = b.getNorthEast();
          const sw = b.getSouthWest();
          setPendingBounds({
            ne_lat: Number(ne.lat.toFixed(5)),
            ne_lng: Number(ne.lng.toFixed(5)),
            sw_lat: Number(sw.lat.toFixed(5)),
            sw_lng: Number(sw.lng.toFixed(5)),
          });
        });
      }
    };

    if (activeProvider === "google") {
      const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
      if (!apiKey) {
        setProviderNotice("Google Maps key not set - using OpenStreetMap.");
        setActiveProvider("osm");
        return;
      }
      loadGoogleMapsScript(apiKey)
        .then(() => {
          if (cancelled || !containerRef.current || !window.google?.maps) return;
          const gMap = new window.google.maps.Map(containerRef.current, {
            center: { lat: centerLat, lng: centerLng },
            zoom: 11,
          });
          for (const prop of mappable) {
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
            setProviderNotice("Google Maps failed to load - switched to OpenStreetMap.");
            setActiveProvider("osm");
          }
        });
    } else if (activeProvider === "mapbox") {
      const token = getMapboxToken();
      if (!token) {
        setProviderNotice("Mapbox token not set - using OpenStreetMap.");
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
          });
          mapboxMap = mbMap;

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
              setProviderNotice("Mapbox unavailable - switched to OpenStreetMap.");
              setActiveProvider("osm");
            }
          });

          const bounds = new mapboxgl.LngLatBounds();
          for (const prop of mappable) {
            const lat = prop.latitude as number;
            const lng = prop.longitude as number;
            bounds.extend([lng, lat]);

            const popup = new mapboxgl.Popup({ offset: 18 }).setDOMContent(
              createPopupDom(prop, () => navigate(`/properties/${prop.slug}`)),
            );
            new mapboxgl.Marker({ element: createPricePillElement(prop.price_ngn) })
              .setLngLat([lng, lat])
              .setPopup(popup)
              .addTo(mbMap);
          }

          if (mappable.length > 1) {
            mbMap.fitBounds(bounds, { padding: 48, maxZoom: 15 });
          }

          if (onSearchBounds) {
            let userMoved = false;
            const markMoved = () => {
              userMoved = true;
            };
            mbMap.on("dragstart", markMoved);
            mbMap.on("zoomstart", markMoved);
            mbMap.on("moveend", () => {
              if (!userMoved || !mapboxMap) return;
              const b = mapboxMap.getBounds();
              if (!b) return;
              const ne = b.getNorthEast();
              const sw = b.getSouthWest();
              setPendingBounds({
                ne_lat: Number(ne.lat.toFixed(5)),
                ne_lng: Number(ne.lng.toFixed(5)),
                sw_lat: Number(sw.lat.toFixed(5)),
                sw_lng: Number(sw.lng.toFixed(5)),
              });
            });
          }
        })
        .catch(() => {
          if (!cancelled) {
            setProviderNotice("Mapbox failed to load - switched to OpenStreetMap.");
            setActiveProvider("osm");
          }
        });
    } else {
      initLeafletOsm();
    }

    return () => {
      cancelled = true;
      if (mapboxMap) {
        mapboxMap.remove();
        mapboxMap = null;
      }
      if (leafletMap) {
        leafletMap.remove();
        leafletMap = null;
      }
    };
  }, [activeProvider, mappable.length, navigate, onFallbackToList, onSearchBounds, properties]);

  if (mappable.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-3xl border border-line bg-stone/50 p-10 text-center">
        <MapPin size={22} className="text-ink-muted" />
        <p className="mt-2 text-sm font-medium text-ink">No map coordinates available for these results</p>
        <button
          type="button"
          onClick={() => onFallbackToList("Switched to list view.")}
          className="mt-3 rounded-full bg-brand px-4 py-2 text-xs font-medium text-white hover:bg-brand-hover"
        >
          Return to List View
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {providerNotice && (
        <div className="flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          <AlertTriangle size={14} /> {providerNotice}
        </div>
      )}
      <div className="relative overflow-hidden rounded-3xl border border-line bg-stone">
        <div ref={containerRef} className="h-[520px] w-full" />
        {pendingBounds && onSearchBounds && (
          <button
            type="button"
            onClick={() => {
              const target = pendingBounds;
              setPendingBounds(null);
              onSearchBounds(target);
            }}
            className="absolute top-3 left-1/2 z-[400] inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-xs font-semibold text-white shadow-lg transition-transform hover:scale-105 hover:bg-brand-hover"
          >
            <RotateCw size={12} /> Search this map area
          </button>
        )}
        <div className="pointer-events-none absolute top-3 right-3 z-[400] rounded-full border border-line bg-white/90 px-3 py-1 text-[11px] font-medium text-ink shadow-xs backdrop-blur-sm">
          Map: {activeProvider === "mapbox" ? "MAPBOX DUSK" : activeProvider.toUpperCase()} · {mappable.length} pins
        </div>
      </div>
    </div>
  );
}

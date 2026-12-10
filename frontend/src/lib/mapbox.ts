export type MapProvider = "osm" | "google" | "mapbox";
export type MapboxLightPreset = "dawn" | "day" | "dusk" | "night";

export interface MapboxLngLat {
  lat: number;
  lng: number;
}

export interface MapboxLngLatBoundsInstance {
  extend(lngLat: [number, number]): MapboxLngLatBoundsInstance;
  getNorthEast(): MapboxLngLat;
  getSouthWest(): MapboxLngLat;
}

export interface MapboxPopupInstance {
  setDOMContent(node: Node): MapboxPopupInstance;
}

export interface MapboxMarkerInstance {
  setLngLat(lngLat: [number, number]): MapboxMarkerInstance;
  setPopup(popup: MapboxPopupInstance): MapboxMarkerInstance;
  addTo(map: MapboxMapInstance): MapboxMarkerInstance;
  getLngLat(): MapboxLngLat;
  on(event: string, cb: () => void): void;
  remove(): void;
}

export interface MapboxMapInstance {
  addControl(ctrl: unknown, position?: string): void;
  setConfigProperty?(importId: string, configName: string, value: unknown): void;
  touchZoomRotate?: {
    disableRotation?: () => void;
  };
  fitBounds(bounds: MapboxLngLatBoundsInstance, options?: Record<string, unknown>): void;
  easeTo(options: Record<string, unknown>): void;
  getBounds(): MapboxLngLatBoundsInstance | null;
  on(
    event: string,
    cb: (evt: { lngLat?: MapboxLngLat; error?: { status?: number; message?: string } }) => void,
  ): void;
  remove(): void;
}

export interface MapboxGlNamespace {
  accessToken: string;
  Map: new (options: Record<string, unknown>) => MapboxMapInstance;
  Marker: new (options: Record<string, unknown>) => MapboxMarkerInstance;
  Popup: new (options?: Record<string, unknown>) => MapboxPopupInstance;
  LngLatBounds: new () => MapboxLngLatBoundsInstance;
  NavigationControl: new (options?: Record<string, unknown>) => unknown;
}

declare global {
  interface Window {
    mapboxgl?: MapboxGlNamespace;
  }
}

export const MAPBOX_STANDARD_STYLE = "mapbox://styles/mapbox/standard";
const MAPBOX_GL_VERSION = "v3.10.0";
const MAPBOX_GL_CSS_URL = `https://api.mapbox.com/mapbox-gl-js/${MAPBOX_GL_VERSION}/mapbox-gl.css`;
const MAPBOX_GL_JS_URL = `https://api.mapbox.com/mapbox-gl-js/${MAPBOX_GL_VERSION}/mapbox-gl.js`;

let mapboxLoadPromise: Promise<MapboxGlNamespace> | null = null;

export function getMapboxToken(): string | undefined {
  const token = (import.meta.env.VITE_MAPBOX_TOKEN as string | undefined)?.trim();
  return token || undefined;
}

export function getMapboxLightPreset(): MapboxLightPreset {
  const raw = ((import.meta.env.VITE_MAPBOX_LIGHT_PRESET as string | undefined) ?? "dusk")
    .trim()
    .toLowerCase();
  if (raw === "dawn" || raw === "day" || raw === "dusk" || raw === "night") {
    return raw;
  }
  return "dusk";
}

/**
 * Resolves `VITE_MAP_PROVIDER` (supporting comma-separated fallback lists like `mapbox,osm`).
 */
export function resolveConfiguredMapProvider(): MapProvider {
  const raw = (import.meta.env.VITE_MAP_PROVIDER as string | undefined) ?? "osm";
  const entries = raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  for (const entry of entries) {
    if (entry === "mapbox" && getMapboxToken()) {
      return "mapbox";
    }
    if (entry === "google" && (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim()) {
      return "google";
    }
    if (entry === "osm") {
      return "osm";
    }
  }
  return "osm";
}

function ensureMapboxCss(): void {
  if (document.querySelector("link[data-jajarent-mapbox-css='true']")) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = MAPBOX_GL_CSS_URL;
  link.dataset.jajarentMapboxCss = "true";
  document.head.appendChild(link);
}

/**
 * Loads Mapbox GL JS v3 (and its stylesheet) from the official Mapbox CDN once.
 */
export function loadMapboxGl(): Promise<MapboxGlNamespace> {
  if (window.mapboxgl) {
    ensureMapboxCss();
    return Promise.resolve(window.mapboxgl);
  }
  if (mapboxLoadPromise) {
    return mapboxLoadPromise;
  }

  ensureMapboxCss();
  mapboxLoadPromise = new Promise<MapboxGlNamespace>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>("script[data-jajarent-mapbox-js='true']");
    if (existing) {
      existing.addEventListener("load", () => {
        if (window.mapboxgl) resolve(window.mapboxgl);
        else {
          mapboxLoadPromise = null;
          reject(new Error("Mapbox GL JS loaded without global namespace"));
        }
      });
      existing.addEventListener("error", () => {
        mapboxLoadPromise = null;
        reject(new Error("Failed to load Mapbox GL JS"));
      });
      return;
    }

    const script = document.createElement("script");
    script.src = MAPBOX_GL_JS_URL;
    script.async = true;
    script.defer = true;
    script.dataset.jajarentMapboxJs = "true";
    script.onload = () => {
      if (window.mapboxgl) {
        resolve(window.mapboxgl);
      } else {
        mapboxLoadPromise = null;
        reject(new Error("Mapbox GL JS loaded without global namespace"));
      }
    };
    script.onerror = () => {
      mapboxLoadPromise = null;
      reject(new Error("Failed to load Mapbox GL JS"));
    };
    document.head.appendChild(script);
  });

  return mapboxLoadPromise;
}

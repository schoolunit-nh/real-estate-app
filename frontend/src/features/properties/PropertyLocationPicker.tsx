import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  Check,
  Crosshair,
  LocateFixed,
  MapPin,
  Navigation,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { Combobox, type ComboboxOption } from "../../components/ui";
import { useCatalog } from "../../hooks/useCatalog";
import { catalogApi, type PlaceSuggestion } from "../../lib/api";
import { cn } from "../../lib/format";
import {
  MAPBOX_STANDARD_STYLE,
  getMapboxLightPreset,
  getMapboxToken,
  loadMapboxGl,
  resolveConfiguredMapProvider,
  type MapboxGlNamespace,
  type MapboxMapInstance,
  type MapboxMarkerInstance,
} from "../../lib/mapbox";
import type { PropertyPayload } from "../../types";

interface PropertyLocationPickerProps {
  form: PropertyPayload;
  onUpdate: (patch: Partial<PropertyPayload>) => void;
}

interface DetectedPinPlace {
  label: string;
  state: string;
  city: string | null;
  area: string | null;
  address: string | null;
  source: string;
}

const NIGERIA_CENTER: [number, number] = [9.0765, 7.3986];
const HOUSE_PREFIX_RE = /^(?:plot|no\.?|number|house|flat|block)?\s*\d+[a-z]?(?:\/\d+)?[\s,.-]+/i;

function createPinElement(): HTMLDivElement {
  const el = document.createElement("div");
  el.style.cssText =
    "width:28px;height:28px;border-radius:999px;background:#023A2F;border:3px solid #fff;box-shadow:0 4px 14px rgba(0,0,0,0.32);display:flex;align-items:center;justify-content:center;cursor:grab;";
  const dot = document.createElement("div");
  dot.style.cssText = "width:8px;height:8px;border-radius:999px;background:#FE9A4E;";
  el.appendChild(dot);
  return el;
}

function createPinIcon() {
  return L.divIcon({
    className: "jajarent-draft-pin",
    html: `<div style="width:28px;height:28px;border-radius:999px;background:#023A2F;border:3px solid #fff;box-shadow:0 4px 14px rgba(0,0,0,0.32);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;border-radius:999px;background:#FE9A4E;"></div></div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

function getZoomForPlace(item: Pick<PlaceSuggestion, "level" | "address">): number {
  if (item.level === "state") return 8;
  if (item.address || item.level === "street" || item.level === "place") return 16;
  return 13;
}

export function PropertyLocationPicker({ form, onUpdate }: PropertyLocationPickerProps) {
  const { catalog } = useCatalog();

  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<PlaceSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [activeSearchIndex, setActiveSearchIndex] = useState(0);

  const [areaOpen, setAreaOpen] = useState(false);
  const [remoteAreaSuggestions, setRemoteAreaSuggestions] = useState<PlaceSuggestion[]>([]);
  const [cityOpen, setCityOpen] = useState(false);

  const [locatingGps, setLocatingGps] = useState(false);
  const [locatingAddress, setLocatingAddress] = useState(false);
  const [reversingPin, setReversingPin] = useState(false);
  const [autoFillFromPin, setAutoFillFromPin] = useState(true);
  const [pinDetected, setPinDetected] = useState<DetectedPinPlace | null>(null);
  const [statusNote, setStatusNote] = useState("");
  const [mapUnavailable, setMapUnavailable] = useState(false);
  const [mapReadyTick, setMapReadyTick] = useState(0);

  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const searchDropdownRef = useRef<HTMLDivElement | null>(null);
  const [searchCoords, setSearchCoords] = useState<{
    top: number;
    left: number;
    width: number;
  }>({ top: 0, left: 0, width: 320 });

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const mapboxMapRef = useRef<MapboxMapInstance | null>(null);
  const mapboxMarkerRef = useRef<MapboxMarkerInstance | null>(null);
  const mapboxLibRef = useRef<MapboxGlNamespace | null>(null);
  const fromMapInteractionRef = useRef(false);
  const pendingTargetZoomRef = useRef<number | null>(null);

  const searchReqIdRef = useRef(0);
  const reverseReqIdRef = useRef(0);

  const formRef = useRef(form);
  formRef.current = form;
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;
  const autoFillFromPinRef = useRef(autoFillFromPin);
  autoFillFromPinRef.current = autoFillFromPin;

  const canonicalizeState = useCallback(
    (rawState?: string | null): string => {
      const s = (rawState ?? "").trim();
      if (!s || s.toLowerCase() === "nigeria") return "";
      const low = s.toLowerCase();
      const match = catalog.locations.find(
        (loc) =>
          loc.state.toLowerCase() === low ||
          loc.state.toLowerCase() === low.replace(/\s+state$/i, "").trim(),
      );
      if (match) return match.state;
      if (low === "abuja" || low === "fct" || low === "federal capital territory") {
        return "Abuja (FCT)";
      }
      return s;
    },
    [catalog.locations],
  );

  const stateOptions = useMemo<ComboboxOption[]>(
    () => catalog.locations.map((s) => ({ value: s.state, label: s.state })),
    [catalog.locations],
  );

  const stateCities = useMemo<string[]>(() => {
    const st = catalog.locations.find(
      (s) => s.state.toLowerCase() === form.state.trim().toLowerCase(),
    );
    return (st?.cities ?? []).map((c) => c.city).filter(Boolean);
  }, [catalog.locations, form.state]);

  const filteredCitySuggestions = useMemo(() => {
    const q = form.city.trim().toLowerCase();
    if (!q) return stateCities.slice(0, 8);
    return stateCities.filter((c) => c.toLowerCase().includes(q)).slice(0, 8);
  }, [form.city, stateCities]);

  const localStateAreas = useMemo<Array<{ area: string; city: string }>>(() => {
    const st = catalog.locations.find(
      (s) => s.state.toLowerCase() === form.state.trim().toLowerCase(),
    );
    if (!st) return [];
    const out: Array<{ area: string; city: string }> = [];
    const seen = new Set<string>();
    for (const ct of st.cities) {
      if (form.city.trim() && ct.city.toLowerCase() !== form.city.trim().toLowerCase()) {
        continue;
      }
      for (const a of ct.areas) {
        if (!seen.has(a.toLowerCase())) {
          seen.add(a.toLowerCase());
          out.push({ area: a, city: ct.city });
        }
      }
    }
    if (out.length === 0 && form.city.trim()) {
      for (const ct of st.cities) {
        for (const a of ct.areas) {
          if (!seen.has(a.toLowerCase())) {
            seen.add(a.toLowerCase());
            out.push({ area: a, city: ct.city });
          }
        }
      }
    }
    return out;
  }, [catalog.locations, form.city, form.state]);

  const filteredLocalAreas = useMemo(() => {
    const q = form.area.trim().toLowerCase();
    if (!q) return localStateAreas.slice(0, 10);
    return localStateAreas.filter((item) => item.area.toLowerCase().includes(q)).slice(0, 10);
  }, [form.area, localStateAreas]);

  const applyDetectedToForm = useCallback(
    (detected: DetectedPinPlace, fillAll: boolean) => {
      const current = formRef.current;
      const patch: Partial<PropertyPayload> = {};
      const canonState = canonicalizeState(detected.state);
      if (canonState && (fillAll || !current.state.trim())) {
        patch.state = canonState;
      }
      if (detected.area && (fillAll || !current.area.trim())) {
        patch.area = detected.area;
      }
      const nextCity = detected.city || detected.area || "";
      if (nextCity && (fillAll || !current.city.trim())) {
        patch.city = nextCity;
      }
      if (detected.address && (fillAll || !current.address.trim())) {
        patch.address = detected.address;
      }
      if (Object.keys(patch).length > 0) {
        onUpdateRef.current(patch);
      }
    },
    [canonicalizeState],
  );

  const resolvePinAddress = useCallback(
    async (
      lat: number,
      lng: number,
      options: { autoFill: boolean; fillAll: boolean; preserveZoom?: boolean },
    ) => {
      const reqId = ++reverseReqIdRef.current;
      setReversingPin(true);
      try {
        const res = await catalogApi.reverseGeocode(lat, lng);
        if (reqId !== reverseReqIdRef.current) return;

        let detected: DetectedPinPlace | null = null;
        if (res.place) {
          const p = res.place;
          detected = {
            label: p.label,
            state: canonicalizeState(p.state) || p.state,
            city: p.city ?? null,
            area: p.area ?? null,
            address: p.address ?? null,
            source: p.source,
          };
        } else {
          const near = await catalogApi.nearestArea(lat, lng);
          if (reqId !== reverseReqIdRef.current) return;
          if (near.match) {
            detected = {
              label: `${near.match.area}, ${near.match.state}`,
              state: near.match.state,
              city: near.match.city,
              area: near.match.area,
              address: null,
              source: "local",
            };
          }
        }

        if (!detected) {
          setPinDetected(null);
          setStatusNote("Coordinates pinned. Enter state, area, and street manually.");
          return;
        }

        setPinDetected(detected);
        if (options.autoFill) {
          applyDetectedToForm(detected, options.fillAll);
          if (detected.address) {
            setStatusNote(`Filled from map: ${detected.label}`);
          } else {
            setStatusNote(
              "Area filled from map. Enter the street name manually.",
            );
          }
        } else {
          setStatusNote(`Pin detected: ${detected.label}`);
        }
      } catch {
        if (reqId === reverseReqIdRef.current) {
          setStatusNote("Coordinates pinned.");
        }
      } finally {
        if (reqId === reverseReqIdRef.current) {
          setReversingPin(false);
        }
      }
    },
    [applyDetectedToForm, canonicalizeState],
  );

  const resolvePinAddressRef = useRef(resolvePinAddress);
  resolvePinAddressRef.current = resolvePinAddress;

  // Position & outside-click listener for primary all-Nigeria search dropdown
  useEffect(() => {
    if (!searchOpen) return;

    function updatePosition() {
      const el = searchContainerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const width = Math.min(Math.max(rect.width, 300), window.innerWidth - 24);
      const left = Math.min(Math.max(12, rect.left), Math.max(12, window.innerWidth - width - 12));
      setSearchCoords({ top: rect.bottom + 6, left, width });
    }

    function handleOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (
        searchContainerRef.current?.contains(target) ||
        searchDropdownRef.current?.contains(target)
      ) {
        return;
      }
      setSearchOpen(false);
    }

    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setSearchOpen(false);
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
  }, [searchOpen]);

  // Debounced all-Nigeria place search with AbortController cancellation
  useEffect(() => {
    const q = searchQuery.trim();
    if (!searchOpen) return;
    if (q.length < 2) {
      searchReqIdRef.current += 1;
      setSearchResults([]);
      setSearching(false);
      setActiveSearchIndex(0);
      return;
    }

    const reqId = ++searchReqIdRef.current;
    const controller = new AbortController();
    setSearching(true);
    const timer = window.setTimeout(() => {
      catalogApi
        .searchPlaces(q, 8, undefined, controller.signal)
        .then((res) => {
          if (reqId === searchReqIdRef.current && !controller.signal.aborted) {
            setSearchResults(res.places);
            setActiveSearchIndex(0);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (reqId === searchReqIdRef.current && !controller.signal.aborted) {
            setSearching(false);
          }
        });
    }, 280);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchOpen, searchQuery]);

  // Debounced state-scoped area autocomplete with AbortController cancellation
  useEffect(() => {
    const q = form.area.trim();
    if (!areaOpen || q.length < 2) {
      setRemoteAreaSuggestions([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      catalogApi
        .searchPlaces(q, 6, form.state || undefined, controller.signal)
        .then((res) => {
          if (!controller.signal.aborted) setRemoteAreaSuggestions(res.places);
        })
        .catch(() => {});
    }, 280);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [areaOpen, form.area, form.state]);

  // Initialize map (Mapbox Standard Dusk with automatic Leaflet + OSM fallback) ONCE on mount
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapRef.current || mapboxMapRef.current) return;

    let cancelled = false;
    const initialForm = formRef.current;
    const hasInitialCoords =
      typeof initialForm.latitude === "number" && typeof initialForm.longitude === "number";
    const initialLat = hasInitialCoords ? (initialForm.latitude as number) : NIGERIA_CENTER[0];
    const initialLng = hasInitialCoords ? (initialForm.longitude as number) : NIGERIA_CENTER[1];
    const initialLeafletZoom = hasInitialCoords ? 13 : 6;

    const initLeafletOsm = () => {
      if (cancelled || !mapContainerRef.current || mapRef.current) return;
      mapContainerRef.current.innerHTML = "";
      const map = L.map(mapContainerRef.current, {
        center: [initialLat, initialLng],
        zoom: initialLeafletZoom,
        scrollWheelZoom: true,
        wheelDebounceTime: 40,
        wheelPxPerZoomLevel: 60,
      });
      mapRef.current = map;

      let tileErrors = 0;
      const tiles = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 18,
      });
      tiles.on("tileerror", () => {
        tileErrors += 1;
        if (tileErrors >= 4) {
          setMapUnavailable(true);
        }
      });
      tiles.addTo(map);

      map.on("click", (evt: L.LeafletMouseEvent) => {
        const lat = Number(evt.latlng.lat.toFixed(6));
        const lng = Number(evt.latlng.lng.toFixed(6));
        fromMapInteractionRef.current = true;
        onUpdateRef.current({ latitude: lat, longitude: lng });
        void resolvePinAddressRef.current(lat, lng, {
          autoFill: autoFillFromPinRef.current,
          fillAll: true,
          preserveZoom: true,
        });
      });

      setMapReadyTick((t) => t + 1);
    };

    const provider = resolveConfiguredMapProvider();
    const token = getMapboxToken();

    if (provider === "mapbox" && token) {
      loadMapboxGl()
        .then((mapboxgl) => {
          if (cancelled || !mapContainerRef.current) return;
          const preset = getMapboxLightPreset();
          mapboxgl.accessToken = token;
          mapboxLibRef.current = mapboxgl;

          const mbMap = new mapboxgl.Map({
            container: mapContainerRef.current,
            style: MAPBOX_STANDARD_STYLE,
            config: {
              basemap: {
                lightPreset: preset,
              },
            },
            center: [initialLng, initialLat],
            zoom: hasInitialCoords ? 12 : 5,
          });
          mapboxMapRef.current = mbMap;
          mbMap.addControl(new mapboxgl.NavigationControl({ showCompass: false }), "top-right");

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
              mapboxMarkerRef.current?.remove();
              mapboxMarkerRef.current = null;
              mapboxMapRef.current?.remove();
              mapboxMapRef.current = null;
              initLeafletOsm();
            }
          });

          mbMap.on("click", (evt) => {
            if (!evt.lngLat) return;
            const lat = Number(evt.lngLat.lat.toFixed(6));
            const lng = Number(evt.lngLat.lng.toFixed(6));
            fromMapInteractionRef.current = true;
            onUpdateRef.current({ latitude: lat, longitude: lng });
            void resolvePinAddressRef.current(lat, lng, {
              autoFill: autoFillFromPinRef.current,
              fillAll: true,
              preserveZoom: true,
            });
          });

          setMapReadyTick((t) => t + 1);
        })
        .catch(() => {
          if (!cancelled) initLeafletOsm();
        });
    } else {
      initLeafletOsm();
    }

    return () => {
      cancelled = true;
      mapboxMarkerRef.current?.remove();
      mapboxMarkerRef.current = null;
      mapboxMapRef.current?.remove();
      mapboxMapRef.current = null;
      mapboxLibRef.current = null;

      markerRef.current?.remove();
      markerRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  // Sync marker position & view when coordinates update
  useEffect(() => {
    const hasCoords = typeof form.latitude === "number" && typeof form.longitude === "number";

    const mbMap = mapboxMapRef.current;
    const mapboxgl = mapboxLibRef.current;
    if (mbMap && mapboxgl) {
      if (!hasCoords) {
        if (mapboxMarkerRef.current) {
          mapboxMarkerRef.current.remove();
          mapboxMarkerRef.current = null;
        }
        return;
      }

      const lat = form.latitude as number;
      const lng = form.longitude as number;

      if (!mapboxMarkerRef.current) {
        const marker = new mapboxgl.Marker({
          element: createPinElement(),
          draggable: true,
        })
          .setLngLat([lng, lat])
          .addTo(mbMap);
        marker.on("dragend", () => {
          const pos = marker.getLngLat();
          const nextLat = Number(pos.lat.toFixed(6));
          const nextLng = Number(pos.lng.toFixed(6));
          fromMapInteractionRef.current = true;
          onUpdateRef.current({
            latitude: nextLat,
            longitude: nextLng,
          });
          void resolvePinAddressRef.current(nextLat, nextLng, {
            autoFill: autoFillFromPinRef.current,
            fillAll: true,
            preserveZoom: true,
          });
        });
        mapboxMarkerRef.current = marker;
      } else {
        mapboxMarkerRef.current.setLngLat([lng, lat]);
      }

      if (fromMapInteractionRef.current) {
        fromMapInteractionRef.current = false;
        pendingTargetZoomRef.current = null;
        return;
      }

      const requestedZoom = pendingTargetZoomRef.current;
      pendingTargetZoomRef.current = null;

      if (requestedZoom !== null) {
        mbMap.easeTo({ center: [lng, lat], zoom: Math.max(1, requestedZoom - 1), duration: 500 });
      } else {
        mbMap.easeTo({ center: [lng, lat], duration: 400 });
      }
      return;
    }

    const map = mapRef.current;
    if (!map) return;

    if (!hasCoords) {
      if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
      }
      return;
    }

    const lat = form.latitude as number;
    const lng = form.longitude as number;

    if (!markerRef.current) {
      const marker = L.marker([lat, lng], {
        icon: createPinIcon(),
        draggable: true,
      }).addTo(map);
      marker.on("dragend", () => {
        const pos = marker.getLatLng();
        const nextLat = Number(pos.lat.toFixed(6));
        const nextLng = Number(pos.lng.toFixed(6));
        fromMapInteractionRef.current = true;
        onUpdateRef.current({
          latitude: nextLat,
          longitude: nextLng,
        });
        void resolvePinAddressRef.current(nextLat, nextLng, {
          autoFill: autoFillFromPinRef.current,
          fillAll: true,
          preserveZoom: true,
        });
      });
      markerRef.current = marker;
    } else {
      markerRef.current.setLatLng([lat, lng]);
    }

    if (fromMapInteractionRef.current) {
      fromMapInteractionRef.current = false;
      pendingTargetZoomRef.current = null;
      return;
    }

    const requestedZoom = pendingTargetZoomRef.current;
    pendingTargetZoomRef.current = null;

    if (requestedZoom !== null) {
      map.setView([lat, lng], requestedZoom, { animate: true });
    } else {
      map.panTo([lat, lng], { animate: true });
    }
  }, [form.latitude, form.longitude, mapReadyTick]);

  function applyPlaceSuggestion(item: PlaceSuggestion) {
    const current = formRef.current;
    const nextState = canonicalizeState(item.state) || current.state;
    const nextArea =
      item.level === "state" ? "" : (item.area || (item.address ? "" : item.name) || "").trim();
    const nextCity =
      (item.city || "").trim() ||
      (item.level !== "state" ? nextArea : "") ||
      "";
    pendingTargetZoomRef.current = getZoomForPlace(item);
    const hasCoords = typeof item.latitude === "number" && typeof item.longitude === "number";

    const patch: Partial<PropertyPayload> = {
      state: nextState,
      city: nextCity,
      area: nextArea,
      latitude: hasCoords ? item.latitude! : null,
      longitude: hasCoords ? item.longitude! : null,
    };
    if (item.address) {
      patch.address = item.address;
    }

    onUpdate(patch);
    setSearchQuery(item.label);
    setSearchOpen(false);
    setStatusNote(`Selected ${item.label}`);

    if (hasCoords) {
      const detected: DetectedPinPlace = {
        label: item.label,
        state: nextState,
        city: nextCity || null,
        area: nextArea || null,
        address: item.address ?? null,
        source: item.source,
      };
      setPinDetected(detected);
      if (item.level !== "state" && (!nextArea || !nextCity)) {
        void resolvePinAddress(item.latitude!, item.longitude!, {
          autoFill: true,
          fillAll: false,
        });
      }
    } else {
      setPinDetected(null);
    }
  }

  function handleUseCurrentLocation() {
    if (!navigator.geolocation) {
      setStatusNote("Geolocation is unavailable in this browser.");
      return;
    }
    setLocatingGps(true);
    setStatusNote("");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const lat = Number(pos.coords.latitude.toFixed(6));
          const lng = Number(pos.coords.longitude.toFixed(6));
          pendingTargetZoomRef.current = 15;
          onUpdateRef.current({ latitude: lat, longitude: lng });
          setSearchOpen(false);
          await resolvePinAddress(lat, lng, { autoFill: true, fillAll: true });
        } finally {
          setLocatingGps(false);
        }
      },
      () => {
        setLocatingGps(false);
        setStatusNote("Location permission declined. Search or click the map to pin.");
      },
      { timeout: 7000 },
    );
  }

  async function handleLocateAddressOnMap() {
    const current = formRef.current;
    const addr = current.address.trim();
    const area = current.area.trim();
    const city = current.city.trim();
    const state = current.state.trim();

    const baseParts = [addr, area, city, state].filter(Boolean);
    if (baseParts.length === 0) {
      setStatusNote("Enter a street address, area, or state first.");
      return;
    }

    const candidates: Array<{ query: string; fallbackKind: "exact" | "street" | "area" }> = [
      { query: baseParts.join(", "), fallbackKind: "exact" },
    ];
    const strippedStreet = addr.replace(HOUSE_PREFIX_RE, "").trim();
    if (addr && strippedStreet && strippedStreet !== addr) {
      candidates.push({
        query: [strippedStreet, area, city, state].filter(Boolean).join(", "),
        fallbackKind: "street",
      });
    }
    const areaParts = [area, city, state].filter(Boolean);
    if (addr && areaParts.length > 0) {
      candidates.push({
        query: areaParts.join(", "),
        fallbackKind: "area",
      });
    }

    setLocatingAddress(true);
    setStatusNote("");
    try {
      let matched: PlaceSuggestion | null = null;
      let matchedKind: "exact" | "street" | "area" = "exact";

      for (const candidate of candidates) {
        const res = await catalogApi.searchPlaces(
          candidate.query,
          3,
          state || undefined,
        );
        const hit = res.places.find(
          (p) => typeof p.latitude === "number" && typeof p.longitude === "number",
        );
        if (hit) {
          matched = hit;
          matchedKind = candidate.fallbackKind;
          break;
        }
      }

      if (!matched || typeof matched.latitude !== "number" || typeof matched.longitude !== "number") {
        setStatusNote(
          "Could not auto-locate street - click directly on the map to drop the pin.",
        );
        return;
      }

      const lat = Number(matched.latitude.toFixed(6));
      const lng = Number(matched.longitude.toFixed(6));
      pendingTargetZoomRef.current = getZoomForPlace(matched);

      const canonState = canonicalizeState(matched.state);
      const nextState = state || canonState;
      const nextArea = area || (matched.area || (matched.address ? "" : matched.name) || "").trim();
      const nextCity = city || (matched.city || "").trim() || nextArea;
      const nextAddress = addr || (matched.address || "").trim();

      const patch: Partial<PropertyPayload> = {
        latitude: lat,
        longitude: lng,
      };
      if (!state && nextState) patch.state = nextState;
      if (!area && nextArea) patch.area = nextArea;
      if (!city && nextCity) patch.city = nextCity;
      if (!addr && nextAddress) patch.address = nextAddress;
      onUpdate(patch);

      setPinDetected({
        label: matched.label,
        state: nextState || matched.state,
        city: nextCity || matched.city || null,
        area: nextArea || matched.area || null,
        address: matched.address ?? null,
        source: matched.source,
      });

      if (!nextArea || !nextCity || !nextState) {
        await resolvePinAddress(lat, lng, { autoFill: true, fillAll: false });
      }

      if (matchedKind === "exact") {
        setStatusNote(`Pinned to ${matched.label}`);
      } else {
        setStatusNote(
          `Pinned near ${matched.label}. Drag the pin to fine-tune the exact spot.`,
        );
      }
    } catch {
      setStatusNote("Could not resolve street right now - click the map to drop a pin.");
    } finally {
      setLocatingAddress(false);
    }
  }

  function handleApplyPinDetails() {
    if (!pinDetected) {
      if (typeof form.latitude === "number" && typeof form.longitude === "number") {
        void resolvePinAddress(form.latitude, form.longitude, { autoFill: true, fillAll: true });
      }
      return;
    }
    applyDetectedToForm(pinDetected, true);
    if (pinDetected.address) {
      setStatusNote(`Applied ${pinDetected.label} to fields`);
    } else {
      setStatusNote(
        "Applied area and state from pin. Enter the street name manually.",
      );
    }
  }

  const defaultPopularPlaces = useMemo(() => {
    const fromCatalog = (catalog.searchable_locations ?? []).slice(0, 6);
    return fromCatalog.map<PlaceSuggestion>((loc) => ({
      label: loc.label,
      name: loc.area || loc.state,
      level: loc.type,
      area: loc.area ?? null,
      city: loc.city ?? null,
      state: loc.state,
      count: loc.count,
      source: "local",
    }));
  }, [catalog.searchable_locations]);

  const isTypingSearch = searchQuery.trim().length >= 2;
  const activeDropdownItems = isTypingSearch ? searchResults : defaultPopularPlaces;
  const hasCoords = typeof form.latitude === "number" && typeof form.longitude === "number";

  const pinDiffersFromForm = useMemo(() => {
    if (!pinDetected) return false;
    const norm = (v?: string | null) => (v ?? "").trim().toLowerCase();
    if (pinDetected.state && norm(pinDetected.state) !== norm(form.state)) return true;
    if (pinDetected.area && norm(pinDetected.area) !== norm(form.area)) return true;
    if (pinDetected.city && norm(pinDetected.city) !== norm(form.city)) return true;
    if (pinDetected.address && norm(pinDetected.address) !== norm(form.address)) return true;
    return false;
  }, [form.address, form.area, form.city, form.state, pinDetected]);

  return (
    <div className="space-y-4">
      {/* Primary All-Nigeria Search Box */}
      <div ref={searchContainerRef} className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="block text-[11px] font-medium uppercase tracking-wider text-ink-muted">
            Search Any Nigerian Location
          </span>
          <button
            type="button"
            onClick={handleUseCurrentLocation}
            disabled={locatingGps}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted transition-colors hover:text-ink disabled:opacity-50"
          >
            <LocateFixed size={12} />
            {locatingGps ? "Detecting GPS..." : "Use GPS"}
          </button>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-line bg-white px-3.5 py-2.5 transition-colors focus-within:border-ink">
          <Search size={14} className="shrink-0 text-ink-faint" />
          <input
            type="text"
            value={searchQuery}
            onFocus={() => setSearchOpen(true)}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setSearchOpen(true);
            }}
            onKeyDown={(e) => {
              if (!searchOpen) return;
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveSearchIndex((prev) =>
                  Math.min(prev + 1, Math.max(activeDropdownItems.length - 1, 0)),
                );
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveSearchIndex((prev) => Math.max(prev - 1, 0));
              } else if (e.key === "Enter" && activeDropdownItems.length > 0) {
                e.preventDefault();
                const picked =
                  activeDropdownItems[activeSearchIndex] ?? activeDropdownItems[0];
                if (picked) applyPlaceSuggestion(picked);
              } else if (e.key === "Escape") {
                e.preventDefault();
                setSearchOpen(false);
              }
            }}
            placeholder="Search any Nigerian street, estate, area, LGA, or state..."
            className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-ink-faint"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Clear location search"
              onClick={() => {
                setSearchQuery("");
                setSearchResults([]);
                setActiveSearchIndex(0);
              }}
              className="rounded-full p-1 text-ink-faint hover:bg-stone hover:text-ink"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {searchOpen &&
        createPortal(
          <div
            ref={searchDropdownRef}
            style={{
              position: "fixed",
              top: searchCoords.top,
              left: searchCoords.left,
              width: searchCoords.width,
              zIndex: 9999,
            }}
            className="overflow-hidden rounded-2xl border border-line bg-white p-2 shadow-2xl"
          >
            <button
              type="button"
              onClick={handleUseCurrentLocation}
              disabled={locatingGps}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-ink transition-colors hover:bg-stone"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-stone text-ink">
                <LocateFixed size={13} />
              </span>
              <div>
                <p className="font-semibold">
                  {locatingGps ? "Detecting current location..." : "Use my current location"}
                </p>
                <p className="text-[11px] text-ink-muted">
                  Auto-fill state, area, street, and map pin via GPS
                </p>
              </div>
            </button>

            <div className="mt-1 border-t border-line pt-1.5">
              <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-ink-faint">
                {isTypingSearch
                  ? searching
                    ? "Searching across Nigeria..."
                    : "Matching Places"
                  : "Quick Locations"}
              </p>
              <div className="max-h-60 overflow-y-auto">
                {isTypingSearch ? (
                  searchResults.length > 0 ? (
                    searchResults.map((item, idx) => {
                      const subParts = [
                        item.address && item.address !== item.name ? item.address : null,
                        item.area && item.area !== item.name ? item.area : null,
                        item.city && item.city !== item.name && item.city !== item.area
                          ? item.city
                          : null,
                      ].filter(Boolean);
                      return (
                        <button
                          key={`${item.source}-${item.label}-${item.address ?? ""}-${idx}`}
                          type="button"
                          onMouseEnter={() => setActiveSearchIndex(idx)}
                          onClick={() => applyPlaceSuggestion(item)}
                          className={cn(
                            "flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition-colors",
                            idx === activeSearchIndex ? "bg-stone" : "hover:bg-stone/70",
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <MapPin size={13} className="shrink-0 text-ink-muted" />
                            <span className="min-w-0">
                              <strong className="block truncate font-medium text-ink">
                                {item.label}
                              </strong>
                              <span className="block truncate text-[11px] text-ink-faint capitalize">
                                {item.level}
                                {subParts.length > 0 ? ` · ${subParts.join(" · ")}` : ""}
                              </span>
                            </span>
                          </span>
                          <span className="flex shrink-0 items-center gap-1.5">
                            <span className="rounded-full bg-stone px-2 py-0.5 text-[10px] font-medium uppercase text-ink-muted">
                              {item.level}
                            </span>
                            {typeof item.latitude === "number" && (
                              <Crosshair size={12} className="text-emerald-700" />
                            )}
                          </span>
                        </button>
                      );
                    })
                  ) : (
                    <p className="px-3 py-3 text-xs text-ink-muted">
                      {searching
                        ? "Searching states, LGAs, estates & streets..."
                        : "No matches found - enter fields below or click directly on the map."}
                    </p>
                  )
                ) : (
                  defaultPopularPlaces.map((item, idx) => (
                    <button
                      key={`${item.level}-${item.label}`}
                      type="button"
                      onMouseEnter={() => setActiveSearchIndex(idx)}
                      onClick={() => applyPlaceSuggestion(item)}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition-colors",
                        idx === activeSearchIndex ? "bg-stone" : "hover:bg-stone/70",
                      )}
                    >
                      <span className="flex items-center gap-2">
                        <MapPin size={13} className="shrink-0 text-ink-muted" />
                        <span className="font-medium text-ink">{item.label}</span>
                      </span>
                      <span className="rounded-full bg-stone px-2 py-0.5 text-[10px] uppercase text-ink-muted">
                        {item.level}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Structured Editable Fields (All 36+FCT States + Custom City/Area) */}
      <div className="grid gap-3 sm:grid-cols-2">
        <Combobox
          label="State"
          options={stateOptions}
          value={form.state}
          onChange={(v) => {
            onUpdate({
              state: v,
              city: "",
              area: "",
              latitude: null,
              longitude: null,
            });
            setPinDetected(null);
            if (v) {
              catalogApi
                .searchPlaces(v, 1, v)
                .then((res) => {
                  const st = res.places[0];
                  if (st && typeof st.latitude === "number" && typeof st.longitude === "number") {
                    pendingTargetZoomRef.current = 8;
                    onUpdateRef.current({ latitude: st.latitude, longitude: st.longitude });
                  }
                })
                .catch(() => { });
            }
          }}
          placeholder="Select Nigerian state..."
          searchPlaceholder="Search all 36 states & FCT..."
        />

        {/* Freeform City / LGA with suggestions */}
        <div className="relative flex flex-col gap-1.5">
          <span className="text-xs font-medium text-ink">City / LGA</span>
          <input
            type="text"
            value={form.city}
            onFocus={() => setCityOpen(true)}
            onBlur={() => window.setTimeout(() => setCityOpen(false), 160)}
            onChange={(e) => {
              onUpdate({ city: e.target.value });
              setCityOpen(true);
            }}
            placeholder={form.state ? `Type city or LGA in ${form.state}...` : "Type city or LGA..."}
            className="w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-faint focus:border-ink focus:outline-none"
          />
          {cityOpen && filteredCitySuggestions.length > 0 && (
            <div className="absolute top-full left-0 z-30 mt-1 max-h-48 w-full overflow-y-auto rounded-xl border border-line bg-white p-1 shadow-lg">
              {filteredCitySuggestions.map((ct) => (
                <button
                  key={ct}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onUpdate({ city: ct });
                    setCityOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-ink hover:bg-stone"
                >
                  <span>{ct}</span>
                  <span className="text-[10px] text-ink-faint">City/LGA</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Freeform Neighborhood / Estate / Area with local + remote suggestions */}
      <div className="relative space-y-1.5">
        <span className="block text-[11px] font-medium uppercase tracking-wider text-ink-muted">
          Neighborhood / Estate / Area
        </span>
        <input
          type="text"
          value={form.area}
          onFocus={() => setAreaOpen(true)}
          onBlur={() => window.setTimeout(() => setAreaOpen(false), 160)}
          onChange={(e) => {
            onUpdate({ area: e.target.value });
            setAreaOpen(true);
          }}
          placeholder="Type any neighborhood, estate, or district (e.g. Osapa London, Ewet Housing Estate)"
          className="w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-faint focus:border-ink focus:outline-none"
        />
        {areaOpen && (filteredLocalAreas.length > 0 || remoteAreaSuggestions.length > 0) && (
          <div className="absolute top-full left-0 z-30 mt-1 max-h-52 w-full overflow-y-auto rounded-xl border border-line bg-white p-1.5 shadow-lg">
            {filteredLocalAreas.map((item) => (
              <button
                key={`local-${item.city}-${item.area}`}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onUpdate({
                    area: item.area,
                    city: form.city.trim() || item.city,
                  });
                  catalogApi
                    .searchPlaces(item.area, 1, form.state || undefined)
                    .then((res) => {
                      const match = res.places[0];
                      if (
                        match &&
                        typeof match.latitude === "number" &&
                        typeof match.longitude === "number"
                      ) {
                        pendingTargetZoomRef.current = 13;
                        onUpdateRef.current({
                          latitude: match.latitude,
                          longitude: match.longitude,
                        });
                      }
                    })
                    .catch(() => { });
                  setAreaOpen(false);
                }}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-ink hover:bg-stone"
              >
                <span className="font-medium">{item.area}</span>
                <span className="text-[11px] text-ink-faint">{item.city}</span>
              </button>
            ))}
            {remoteAreaSuggestions
              .filter(
                (r) =>
                  !filteredLocalAreas.some(
                    (l) => l.area.toLowerCase() === (r.area || r.name).toLowerCase(),
                  ),
              )
              .map((item) => (
                <button
                  key={`remote-${item.source}-${item.label}`}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pendingTargetZoomRef.current = getZoomForPlace(item);
                    onUpdate({
                      area: item.area || item.name,
                      city: form.city.trim() || item.city || item.area || item.name,
                      state: form.state.trim() || canonicalizeState(item.state),
                      address: form.address.trim() || item.address || "",
                      latitude: typeof item.latitude === "number" ? item.latitude : form.latitude,
                      longitude:
                        typeof item.longitude === "number" ? item.longitude : form.longitude,
                    });
                    setAreaOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-ink hover:bg-stone"
                >
                  <span className="truncate font-medium">{item.label}</span>
                  <span className="shrink-0 rounded-full bg-stone px-2 py-0.5 text-[10px] text-ink-muted">
                    {item.level}
                  </span>
                </button>
              ))}
          </div>
        )}
      </div>

      {/* Street Address + Locate on Map */}
      <div className="space-y-1.5">
        <span className="block text-[11px] font-medium uppercase tracking-wider text-ink-muted">
          Street Address
        </span>
        <div className="flex gap-2">
          <input
            type="text"
            value={form.address}
            onChange={(e) => onUpdate({ address: e.target.value })}
            placeholder="e.g. 18 Bourdillon Crescent, Old Ikoyi"
            className="w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-faint focus:border-ink focus:outline-none"
          />
          <button
            type="button"
            onClick={handleLocateAddressOnMap}
            disabled={locatingAddress}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-line bg-stone px-3 py-2 text-xs font-medium text-ink transition-colors hover:bg-stone/80 disabled:opacity-60"
          >
            <Navigation size={13} />
            {locatingAddress ? "Locating..." : "Locate on map"}
          </button>
        </div>
      </div>

      {/* Interactive Mini Leaflet Map Pin Picker */}
      <div className="space-y-2.5 rounded-2xl border border-line bg-stone/40 p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <span className="text-[11px] font-medium text-ink-muted">
            Click map or drag pin to set exact spot
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={autoFillFromPin}
              onClick={() => setAutoFillFromPin((prev) => !prev)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors",
                autoFillFromPin
                  ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                  : "border-line bg-white text-ink-muted hover:text-ink",
              )}
            >
              <Check size={11} className={autoFillFromPin ? "opacity-100" : "opacity-30"} />
              Auto-fill fields
            </button>
            {hasCoords && (
              <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[11px] font-medium text-ink shadow-xs">
                {form.latitude!.toFixed(4)}, {form.longitude!.toFixed(4)}
              </span>
            )}
          </div>
        </div>

        {!mapUnavailable ? (
          <div
            ref={mapContainerRef}
            className="h-52 w-full touch-none overflow-hidden rounded-xl border border-line bg-stone"
          />
        ) : (
          <div className="flex items-center justify-between rounded-xl border border-line bg-white px-3.5 py-3 text-xs text-ink-muted">
            <span>Map preview unavailable offline - coordinates are still saved with your draft.</span>
          </div>
        )}

        {(reversingPin || pinDetected || hasCoords || statusNote) && (
          <div className="space-y-2 rounded-xl border border-line/80 bg-white/85 px-3 py-2.5">
            {reversingPin ? (
              <div className="flex items-center gap-2 text-xs text-ink-muted">
                <RefreshCw size={12} className="animate-spin text-ink" />
                <span>Detecting street &amp; area for pin...</span>
              </div>
            ) : pinDetected ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-faint">
                    Detected from pin
                  </p>
                  <p className="truncate text-xs font-medium text-ink">
                    {[pinDetected.address, pinDetected.area, pinDetected.city, pinDetected.state]
                      .filter(Boolean)
                      .join(" · ") || pinDetected.label}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {(!autoFillFromPin || pinDiffersFromForm) && (
                    <button
                      type="button"
                      onClick={handleApplyPinDetails}
                      className="inline-flex items-center gap-1 rounded-full bg-ink px-3 py-1 text-[11px] font-medium text-white transition-opacity hover:opacity-90"
                    >
                      <Sparkles size={11} />
                      Apply to fields
                    </button>
                  )}
                  {hasCoords && (
                    <button
                      type="button"
                      onClick={() => {
                        onUpdate({ latitude: null, longitude: null });
                        setPinDetected(null);
                        setStatusNote("");
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2.5 py-1 text-[11px] font-medium text-ink-muted hover:text-ink"
                    >
                      <X size={11} /> Clear pin
                    </button>
                  )}
                </div>
              </div>
            ) : (
              hasCoords && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void resolvePinAddress(form.latitude!, form.longitude!, {
                        autoFill: true,
                        fillAll: true,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-full bg-ink px-3 py-1 text-[11px] font-medium text-white transition-opacity hover:opacity-90"
                  >
                    <Sparkles size={11} />
                    Detect address from pin
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onUpdate({ latitude: null, longitude: null });
                      setPinDetected(null);
                      setStatusNote("");
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2.5 py-1 text-[11px] font-medium text-ink-muted hover:text-ink"
                  >
                    <X size={11} /> Clear pin
                  </button>
                </div>
              )
            )}

            {/* {statusNote && !reversingPin && (
              <p className="text-[11px] text-ink-muted">{statusNote}</p>
            )} */}
          </div>
        )}
      </div>
    </div>
  );
}

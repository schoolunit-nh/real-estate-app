import type {
  AdminAnalytics,
  AreaSuggestion,
  CatalogPayload,
  SalesFunnelRange,
  SalesFunnelResponse,
  StudioAnalytics,
} from "../../types";
import { apiRequest, buildQuery } from "./client";

export interface PlaceSuggestion {
  label: string;
  name: string;
  level: string;
  area?: string | null;
  city?: string | null;
  state: string;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  count: number;
  source: string;
}

export interface ReverseGeocodePlace {
  label: string;
  state: string;
  city?: string | null;
  area?: string | null;
  address?: string | null;
  latitude: number;
  longitude: number;
  source: string;
}

export const catalogApi = {
  getCatalog: () => apiRequest<CatalogPayload>("/api/catalog/locations"),
  searchPlaces: (q: string, limit = 8, state?: string, signal?: AbortSignal) =>
    apiRequest<{ query: string; places: PlaceSuggestion[] }>(
      `/api/catalog/places${buildQuery({ q, limit, state })}`,
      signal ? { signal } : undefined,
    ),
  reverseGeocode: (lat: number, lng: number) =>
    apiRequest<{ place: ReverseGeocodePlace | null }>(
      `/api/catalog/reverse-geocode${buildQuery({ lat, lng })}`,
    ),
  suggestAreas: (q: string, limit = 5) =>
    apiRequest<{ query: string; suggestions: AreaSuggestion[] }>(
      `/api/catalog/area-suggest${buildQuery({ q, limit })}`,
    ),
  nearestArea: (lat: number, lng: number) =>
    apiRequest<{ match: { area: string; city: string; state: string; distance_km: number } | null }>(
      `/api/catalog/nearest-area${buildQuery({ lat, lng })}`,
    ),
  getAdminAnalytics: () => apiRequest<AdminAnalytics>("/api/analytics/admin"),
  getAdminIntegrations: () =>
    apiRequest<{
      app_name: string;
      app_version: string;
      services: Array<{
        key: string;
        name: string;
        category: string;
        provider: string;
        status: "connected" | "fallback" | "unconfigured";
        summary: string;
        details: Array<{ label: string; value: string }>;
        env_vars: string[];
      }>;
    }>("/api/analytics/integrations"),
  getStudioAnalytics: () => apiRequest<StudioAnalytics>("/api/analytics/studio"),
  recordFunnelEvents: (
    events: Array<{
      property_id: string;
      event_type: "impression" | "click" | "view";
      source?: string;
      session_key?: string;
    }>,
  ) =>
    apiRequest<{ recorded: number }>("/api/analytics/events", {
      method: "POST",
      body: JSON.stringify({ events }),
    }),
  getAdminFunnel: (params: {
    range: SalesFunnelRange;
    start_date?: string;
    end_date?: string;
    listing_type?: string;
  }) =>
    apiRequest<SalesFunnelResponse>(
      `/api/analytics/funnel/admin${buildQuery({
        range: params.range,
        start_date: params.start_date,
        end_date: params.end_date,
        listing_type: params.listing_type && params.listing_type !== "all" ? params.listing_type : undefined,
      })}`,
    ),
  getStudioFunnel: (params: {
    range: Exclude<SalesFunnelRange, "custom">;
    listing_type?: string;
  }) =>
    apiRequest<SalesFunnelResponse>(
      `/api/analytics/funnel/studio${buildQuery({
        range: params.range,
        listing_type: params.listing_type && params.listing_type !== "all" ? params.listing_type : undefined,
      })}`,
    ),
};

import type {
  Property,
  PropertyDetail,
  PropertyFilters,
  PropertyPayload,
  PropertySearchResponse,
  RecommendationsResponse,
  SavedPropertyItem,
  SearchAlertItem,
} from "../../types";
import { apiRequest, buildQuery } from "./client";

export const propertiesApi = {
  listPublic: (filters: PropertyFilters = {}) =>
    apiRequest<Property[]>(
      `/api/properties${buildQuery(filters as Record<string, string | number | boolean | undefined>)}`,
    ),
  searchPublic: (filters: PropertyFilters = {}) =>
    apiRequest<PropertySearchResponse>(
      `/api/properties/search${buildQuery(filters as Record<string, string | number | boolean | undefined>)}`,
    ),
  getRecommendations: (
    params: {
      recent_area?: string;
      recent_state?: string;
      recent_listing_type?: string;
      lat?: number;
      lng?: number;
      limit?: number;
    } = {},
  ) => apiRequest<RecommendationsResponse>(`/api/properties/recommendations${buildQuery(params)}`),
  getSimilar: (idOrSlug: string, limit = 4) =>
    apiRequest<Property[]>(`/api/properties/${idOrSlug}/similar${buildQuery({ limit })}`),
  listSaved: () => apiRequest<SavedPropertyItem[]>("/api/saved-properties"),
  saveProperty: (propertyId: string) =>
    apiRequest<SavedPropertyItem>(`/api/saved-properties/${propertyId}`, { method: "POST" }),
  unsaveProperty: (propertyId: string) =>
    apiRequest<void>(`/api/saved-properties/${propertyId}`, { method: "DELETE" }),
  listAlerts: () => apiRequest<SearchAlertItem[]>("/api/alerts"),
  createAlert: (payload: { label?: string; filters: Record<string, unknown> }) =>
    apiRequest<SearchAlertItem>("/api/alerts", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteAlert: (alertId: string) =>
    apiRequest<void>(`/api/alerts/${alertId}`, { method: "DELETE" }),
  listMine: (params?: string | { status?: string; limit?: number; offset?: number }) => {
    const query =
      typeof params === "string" ? { status: params || undefined } : (params ?? {});
    return apiRequest<Property[]>(`/api/properties/mine${buildQuery(query)}`);
  },
  listIncomingLandlordLinks: () =>
    apiRequest<Property[]>("/api/properties/landlord-requests/incoming"),
  respondLandlordLink: (id: string, payload: { decision: "approve" | "reject"; notes?: string }) =>
    apiRequest<PropertyDetail>(`/api/properties/${id}/landlord-link/respond`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listIncomingAgentLinks: () =>
    apiRequest<Property[]>("/api/properties/agent-requests/incoming"),
  respondAgentLink: (id: string, payload: { decision: "approve" | "reject"; notes?: string }) =>
    apiRequest<PropertyDetail>(`/api/properties/${id}/agent-link/respond`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  extendDraft: (id: string) =>
    apiRequest<PropertyDetail>(`/api/properties/${id}/extend-draft`, { method: "POST" }),
  listAdminAll: (
    params: { status?: string; listing_type?: string; q?: string; limit?: number; offset?: number } = {},
  ) =>
    apiRequest<Property[]>(`/api/properties/admin/all${buildQuery(params)}`),
  listReviewQueue: (status = "pending_review") =>
    apiRequest<PropertyDetail[]>(`/api/properties/admin/review-queue${buildQuery({ status })}`),
  getDetail: (idOrSlug: string, incrementView = false) =>
    apiRequest<PropertyDetail>(
      `/api/properties/${idOrSlug}${buildQuery({ increment_view: incrementView || undefined })}`,
    ),
  create: (payload: PropertyPayload) =>
    apiRequest<PropertyDetail>("/api/properties", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  update: (id: string, payload: Partial<PropertyPayload> & { is_featured?: boolean }) =>
    apiRequest<PropertyDetail>(`/api/properties/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  submitForReview: (id: string) =>
    apiRequest<PropertyDetail>(`/api/properties/${id}/submit`, { method: "POST" }),
  review: (
    id: string,
    payload: {
      decision: "approve" | "request_changes" | "reject";
      notes: string;
      title_verified?: boolean;
      title_verification_status?: "unverified" | "pending" | "verified" | "rejected";
      title_verification_notes?: string;
    },
  ) =>
    apiRequest<PropertyDetail>(`/api/properties/${id}/review`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  suspend: (id: string, reason: string) =>
    apiRequest<PropertyDetail>(`/api/properties/${id}/suspend`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  restore: (
    id: string,
    target_status: "published" | "pending_review" | "changes_requested" = "published",
    notes = "",
  ) =>
    apiRequest<PropertyDetail>(`/api/properties/${id}/restore`, {
      method: "POST",
      body: JSON.stringify({ target_status, notes }),
    }),
  promote: (id: string, tier: "featured_sale" | "premium_sale") =>
    apiRequest<{
      reference: string;
      authorization_url: string;
      amount_ngn: number;
      tier: string;
    }>(`/api/properties/${id}/promote`, {
      method: "POST",
      body: JSON.stringify({ tier }),
    }),
  deleteDraft: (id: string) =>
    apiRequest<void>(`/api/properties/${id}`, { method: "DELETE" }),
};

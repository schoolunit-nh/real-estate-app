import type { AmenityItem, AmenityPayload } from "../../types";
import { apiRequest } from "./client";

export const amenitiesApi = {
  listPublic: () => apiRequest<AmenityItem[]>("/api/amenities"),
  listAdmin: () => apiRequest<AmenityItem[]>("/api/amenities/admin"),
  create: (payload: AmenityPayload) =>
    apiRequest<AmenityItem>("/api/amenities", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  update: (amenityId: string, payload: Partial<AmenityPayload>) =>
    apiRequest<AmenityItem>(`/api/amenities/${amenityId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  remove: (amenityId: string) =>
    apiRequest<{ deleted: boolean; id: string; affected_properties: number }>(
      `/api/amenities/${amenityId}`,
      { method: "DELETE" },
    ),
};

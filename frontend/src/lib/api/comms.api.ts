import type {
  InquiryMessage,
  InquiryThread,
  Role,
  UserPage,
  UserPublic,
  UserStatusFilter,
  UserSummary,
} from "../../types";
import { API_BASE, apiRequest, buildQuery, getToken } from "./client";

export const usersApi = {
  directory: (role?: Role, q?: string) =>
    apiRequest<UserSummary[]>(`/api/users/directory${buildQuery({ role, q })}`),
  listAll: (role?: Role) =>
    apiRequest<UserPublic[]>(`/api/users${buildQuery({ role })}`),
  listPage: (params: {
    q?: string;
    role?: Role | "";
    status?: UserStatusFilter | "";
    limit?: number;
    offset?: number;
  }) => apiRequest<UserPage>(`/api/users/paged${buildQuery(params)}`),
  updateAdmin: (
    id: string,
    payload: {
      role?: Role;
      is_verified_partner?: boolean;
      is_active?: boolean;
      is_suspended?: boolean;
      agency_name?: string;
    },
  ) =>
    apiRequest<UserPublic>(`/api/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
};

export const inquiriesApi = {
  listThreads: () => apiRequest<InquiryThread[]>("/api/inquiries"),
  startOrGet: (property_id: string, initial_message: string) =>
    apiRequest<InquiryThread>("/api/inquiries", {
      method: "POST",
      body: JSON.stringify({ property_id, initial_message }),
    }),
  listMessages: (threadId: string) =>
    apiRequest<InquiryMessage[]>(`/api/inquiries/${threadId}/messages`),
  markRead: (threadId: string) =>
    apiRequest<{ read: boolean }>(`/api/inquiries/${threadId}/read`, { method: "POST" }),
  sendMessage: (threadId: string, content: string) =>
    apiRequest<InquiryMessage>(`/api/inquiries/${threadId}/messages`, {
      method: "POST",
      body: JSON.stringify({ content }),
    }),
  getWsTicket: (threadId: string) =>
    apiRequest<{ ticket: string }>(`/api/inquiries/${threadId}/ws-ticket`, { method: "POST" }),
  socketUrl: (threadId: string, ticket?: string): string => {
    const resolvedBase = API_BASE
      ? API_BASE
      : typeof window !== "undefined"
        ? window.location.origin
        : "http://127.0.0.1:8001";
    const wsBase = resolvedBase.replace(/^http/, "ws");
    if (ticket) {
      return `${wsBase}/ws/inquiries/${threadId}?ticket=${encodeURIComponent(ticket)}`;
    }
    const token = getToken();
    return `${wsBase}/ws/inquiries/${threadId}${token ? `?token=${encodeURIComponent(token)}` : ""}`;
  },
};

export interface UploadResponse {
  url: string;
  thumbnail_url?: string | null;
  filename: string;
  content_type: string;
  format?: string;
  width?: number;
  height?: number;
  thumb_width?: number;
  thumb_height?: number;
  size_bytes?: number;
  thumb_size_bytes?: number;
}

export const uploadsApi = {
  uploadFile: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return apiRequest<UploadResponse>("/api/uploads", {
      method: "POST",
      body: form,
    });
  },
};

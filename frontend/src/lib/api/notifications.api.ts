import type { NotificationPreferences } from "../../types";
import { apiRequest, buildQuery } from "./client";

export interface NotificationItem {
  id: string;
  category: string;
  title: string;
  body: string;
  target_route: string;
  metadata: Record<string, unknown>;
  is_read: boolean;
  created_at: string;
}

export const notificationsApi = {
  list: (params: boolean | { unreadOnly?: boolean; category?: string; limit?: number; offset?: number } = false) => {
    const opts = typeof params === "boolean" ? { unreadOnly: params } : params;
    return apiRequest<NotificationItem[]>(
      `/api/notifications${buildQuery({
        unread_only: opts.unreadOnly || undefined,
        category: opts.category || undefined,
        limit: opts.limit,
        offset: opts.offset,
      })}`,
    );
  },
  getPreferences: () => apiRequest<NotificationPreferences>("/api/notifications/preferences"),
  updatePreferences: (payload: Partial<NotificationPreferences>) =>
    apiRequest<NotificationPreferences>("/api/notifications/preferences", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  markRead: (id: string) =>
    apiRequest<NotificationItem>(`/api/notifications/${id}/read`, { method: "PATCH" }),
  markAllRead: () =>
    apiRequest<{ marked_read: number }>("/api/notifications/read-all", { method: "POST" }),
  registerPushToken: (token: string, device_label = "web") =>
    apiRequest<{ registered: boolean }>("/api/notifications/push-tokens", {
      method: "POST",
      body: JSON.stringify({ token, device_label }),
    }),
  unregisterPushToken: (token: string) =>
    apiRequest<void>(`/api/notifications/push-tokens${buildQuery({ token })}`, {
      method: "DELETE",
    }),
};

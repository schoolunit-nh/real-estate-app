import { apiRequest, buildQuery } from "./client";
import type { PropertyTiny, UserSummary } from "../../types";

export interface ReviewItem {
  id: string;
  property_id: string;
  agent_id: string;
  customer_id: string;
  rating: number;
  tags: string[];
  comment: string;
  moderation_status: "pending_moderation" | "published" | "held" | "removed";
  auto_flag_reason?: string | null;
  moderation_notes: string;
  created_at: string;
  customer?: UserSummary | null;
  agent?: UserSummary | null;
  property?: PropertyTiny | null;
  has_open_dispute: boolean;
  dispute_status?: string | null;
}

export interface ReviewSummary {
  average_rating: number | null;
  total_reviews: number;
  reviews: ReviewItem[];
}

export interface ReviewPromptItem {
  id: string;
  property_id: string;
  agent_id: string;
  inspection_id?: string | null;
  transaction_id?: string | null;
  trigger_type: string;
  dismiss_count: number;
  property?: PropertyTiny | null;
  agent?: UserSummary | null;
}

export interface ReviewEligibility {
  eligible: boolean;
  reason: string;
  already_reviewed: boolean;
  can_confirm_viewing_id?: string | null;
}

export const reviewsApi = {
  checkEligibility: (propertyId: string) =>
    apiRequest<ReviewEligibility>(`/api/reviews/property/${propertyId}/eligibility`),
  listPendingPrompts: () => apiRequest<ReviewPromptItem[]>("/api/reviews/pending-prompts"),
  dismissPrompt: (promptId: string) =>
    apiRequest<{ dismiss_count: number; message: string }>(
      `/api/reviews/prompts/${promptId}/dismiss`,
      { method: "POST" },
    ),
  create: (payload: {
    property_id: string;
    rating: number;
    tags: string[];
    comment: string;
    prompt_id?: string;
  }) =>
    apiRequest<ReviewItem>("/api/reviews", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listForProperty: (propertyId: string) =>
    apiRequest<ReviewSummary>(`/api/reviews/property/${propertyId}`),
  listForAgent: (agentId: string) =>
    apiRequest<ReviewSummary>(`/api/reviews/agent/${agentId}`),
  listMine: () => apiRequest<ReviewItem[]>("/api/reviews/mine"),
  listMyAgentReviews: () => apiRequest<ReviewItem[]>("/api/reviews/my-agent-reviews"),
  listModerationQueue: (status?: string, page: { limit?: number; offset?: number } = {}) =>
    apiRequest<ReviewItem[]>(`/api/reviews/admin/queue${buildQuery({ status, ...page })}`),
  moderate: (reviewId: string, payload: { decision: "publish" | "hold" | "remove"; notes?: string }) =>
    apiRequest<ReviewItem>(`/api/reviews/${reviewId}/moderate`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  dispute: (reviewId: string, reason: string) =>
    apiRequest<{ id: string; status: string }>(`/api/reviews/${reviewId}/dispute`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  resolveDispute: (disputeId: string, payload: { decision: "keep" | "remove"; notes?: string }) =>
    apiRequest<{ id: string; status: string }>(`/api/reviews/disputes/${disputeId}/resolve`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};

import { apiRequest, buildQuery } from "./client";
import type { UserSummary } from "../../types";

export interface OpsSettings {
  cancellation_threshold_count: number;
  cancellation_window_days: number;
  low_rating_threshold: number;
  low_rating_min_reviews: number;
  booking_response_window_hours: number;
  booking_payment_window_hours: number;
  booking_platform_fee_ngn: number;
  updated_at: string;
}

export interface OpsDisputedReviewSnippet {
  review_id: string;
  rating: number;
  comment: string;
  tags: string[];
  moderation_status: string;
  customer_name: string;
  property_title: string;
}

export interface OpsReviewCase {
  id: string;
  agent_id: string;
  trigger_type: "cancellation_pattern" | "low_rating_trend" | "review_dispute" | string;
  status: "open" | "resolved";
  summary: string;
  related_entity_id?: string | null;
  outcome?: string | null;
  resolution_notes: string;
  reviewed_by_id?: string | null;
  reviewed_by_name?: string | null;
  created_at: string;
  resolved_at?: string | null;
  agent?: UserSummary | null;
  disputed_review?: OpsDisputedReviewSnippet | null;
}

export interface AgentCancellationLog {
  id: string;
  inspection_id: string;
  reason: string;
  notice_minutes: number;
  is_no_show: boolean;
  created_at: string;
}

export interface AgentOpsRecord {
  agent: UserSummary;
  warning_count: number;
  ranking_penalty: number;
  is_suspended: boolean;
  cancellations_total: number;
  cancellation_logs: AgentCancellationLog[];
  open_cases_count: number;
  prior_cases?: OpsReviewCase[];
}

export interface OpsQueueCounts {
  cases_open: number;
  cases_resolved: number;
  reviews_pending_moderation: number;
  reviews_held: number;
  reviews_published: number;
  reviews_removed: number;
  payments_flagged_reconciliation: number;
  payments_resolved_reconciliation?: number;
  payments_all_reconciliation?: number;
}

export const opsApi = {
  getQueueCounts: () => apiRequest<OpsQueueCounts>("/api/ops/queue-counts"),
  getSettings: () => apiRequest<OpsSettings>("/api/ops/settings"),
  updateSettings: (payload: Partial<OpsSettings>) =>
    apiRequest<OpsSettings>("/api/ops/settings", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  listCases: (
    params: { status?: string; trigger_type?: string; q?: string; limit?: number; offset?: number } = {},
  ) =>
    apiRequest<OpsReviewCase[]>(`/api/ops/cases${buildQuery(params)}`),
  resolveCase: (
    caseId: string,
    payload: {
      outcome: "warning" | "lower_ranking" | "suspend" | "keep_review" | "remove_review" | "dismissed";
      notes: string;
    },
  ) =>
    apiRequest<OpsReviewCase>(`/api/ops/cases/${caseId}/resolve`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getAgentRecord: (agentId: string) =>
    apiRequest<AgentOpsRecord>(`/api/ops/agents/${agentId}/record`),
};

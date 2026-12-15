import { apiRequest } from "./client";

export interface KycSubmission {
  id: string;
  user_id: string;
  user_name?: string | null;
  user_email?: string | null;
  user_role?: string | null;
  id_type: "nin" | "bvn" | "passport" | "drivers_license" | "cac";
  id_number_masked: string;
  id_document_url: string;
  selfie_url?: string | null;
  business_name?: string | null;
  verification_source: "mono" | "manual_fallback";
  status: "verified" | "pending_manual_review" | "rejected";
  nin_verified_by_provider?: boolean;
  provider_reference?: string | null;
  provider_error?: string | null;
  reviewer_id?: string | null;
  review_notes?: string | null;
  submitted_at: string;
  reviewed_at?: string | null;
  notice?: string | null;
}

export const kycApi = {
  getMe: () => apiRequest<KycSubmission | null>("/api/kyc/me"),
  submit: (payload: {
    id_type: "nin" | "bvn" | "passport" | "drivers_license" | "cac";
    id_number: string;
    id_document_url: string;
    selfie_url?: string;
    business_name?: string;
  }) =>
    apiRequest<KycSubmission>("/api/kyc/submit", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listAdminQueue: (status?: string) =>
    apiRequest<KycSubmission[]>(
      `/api/kyc/admin/queue${status ? `?status=${encodeURIComponent(status)}` : ""}`,
    ),
  review: (id: string, payload: { decision: "approve" | "reject"; notes: string }) =>
    apiRequest<KycSubmission>(`/api/kyc/${id}/review`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};


import type {
  DealType,
  Inspection,
  InspectionMode,
  Offer,
  OfferStatus,
  PaymentMethod,
  PrioritySlotOption,
  ReconciliationPayment,
  Transaction,
} from "../../types";
import { apiRequest, buildQuery } from "./client";

export const offersApi = {
  create: (payload: {
    property_id: string;
    deal_type: DealType;
    offered_amount_ngn: number;
    message: string;
  }) =>
    apiRequest<Offer>("/api/offers", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  list: (status?: string) => apiRequest<Offer[]>(`/api/offers${buildQuery({ status })}`),
  updateStatus: (
    id: string,
    payload: {
      status: Exclude<OfferStatus, "submitted" | "countered" | "completed">;
      payment_reference_note?: string;
      proof_url?: string;
    },
  ) =>
    apiRequest<Offer>(`/api/offers/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  counter: (id: string, payload: { counter_amount_ngn: number; message?: string }) =>
    apiRequest<Offer>(`/api/offers/${id}/counter`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  acceptCounter: (id: string) =>
    apiRequest<Offer>(`/api/offers/${id}/accept-counter`, { method: "POST" }),
  confirmReceipt: (id: string) =>
    apiRequest<Offer>(`/api/offers/${id}/confirm-receipt`, { method: "POST" }),
  requestProofRevision: (id: string, notes: string) =>
    apiRequest<Offer>(`/api/offers/${id}/request-proof-revision`, {
      method: "POST",
      body: JSON.stringify({ notes }),
    }),
};

export const transactionsApi = {
  listAll: (
    filters: {
      transaction_type?: string;
      buyer_id?: string;
      agent_id?: string;
      landlord_id?: string;
      property_id?: string;
      payment_method?: string;
      q?: string;
      limit?: number;
      offset?: number;
    } = {},
  ) => apiRequest<Transaction[]>(`/api/transactions${buildQuery(filters)}`),
  listMine: () => apiRequest<Transaction[]>("/api/transactions/mine"),
  confirmOffer: (
    offerId: string,
    payload: {
      payment_method: PaymentMethod;
      payment_reference: string;
      agency_fee_ngn?: number;
      legal_fee_ngn?: number;
      caution_fee_ngn?: number;
      service_charge_ngn?: number;
      notes?: string;
    },
  ) =>
    apiRequest<Transaction>(`/api/transactions/confirm-offer/${offerId}`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  createDirect: (payload: {
    property_id: string;
    buyer_id: string;
    landlord_id?: string | null;
    agent_id?: string | null;
    transaction_type: DealType;
    base_amount_ngn: number;
    agency_fee_ngn: number;
    legal_fee_ngn: number;
    caution_fee_ngn: number;
    service_charge_ngn: number;
    payment_method: PaymentMethod;
    payment_reference: string;
    proof_url?: string;
    notes: string;
    closed_at?: string;
  }) =>
    apiRequest<Transaction>("/api/transactions", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};

export const inspectionsApi = {
  previewFee: (propertyId: string) =>
    apiRequest<{
      inspection_mode: string;
      inspection_fee_ngn: number;
      platform_fee_ngn: number;
      total_fee_ngn: number;
      currency: string;
    }>(`/api/inspections/fee-preview/${propertyId}`),
  book: (payload: {
    property_id: string;
    scheduled_at: string;
    mode: InspectionMode;
    notes: string;
  }) =>
    apiRequest<Inspection>("/api/inspections", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  list: (status?: string) =>
    apiRequest<Inspection[]>(`/api/inspections${buildQuery({ status })}`),
  get: (id: string) => apiRequest<Inspection>(`/api/inspections/${id}`),
  accept: (id: string, notes?: string) =>
    apiRequest<Inspection>(`/api/inspections/${id}/accept`, {
      method: "POST",
      body: JSON.stringify(notes ? { notes } : {}),
    }),
  decline: (id: string, reason = "") =>
    apiRequest<Inspection>(`/api/inspections/${id}/decline`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  proposeTime: (id: string, payload: { scheduled_at: string; note?: string }) =>
    apiRequest<Inspection>(`/api/inspections/${id}/propose-time`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  acceptProposal: (id: string) =>
    apiRequest<Inspection>(`/api/inspections/${id}/accept-proposal`, {
      method: "POST",
    }),
  initializePayment: (id: string, callback_url?: string) =>
    apiRequest<{
      booking_id: string;
      payment_id: string;
      reference: string;
      amount_ngn: number;
      currency: string;
      authorization_url: string;
      payment_deadline?: string | null;
    }>(`/api/inspections/${id}/pay`, {
      method: "POST",
      body: JSON.stringify(callback_url ? { callback_url } : {}),
    }),
  verifyPayment: (reference: string) =>
    apiRequest<{
      status: string;
      purpose: string;
      payment_id?: string;
      reference: string;
      amount_ngn?: number;
      booking_id?: string | null;
      booking_status?: string | null;
      reconciliation_status: string;
      reconciliation_reason?: string;
      needs_reconciliation?: boolean;
      already_applied?: boolean;
    }>(`/api/payments/paystack/verify${buildQuery({ reference })}`),
  update: (
    id: string,
    payload: { status: "accepted" | "confirmed" | "completed" | "cancelled"; notes?: string },
  ) =>
    apiRequest<Inspection>(`/api/inspections/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  cancelOrNoShow: (
    id: string,
    payload: { reason: string; is_no_show?: boolean; no_show_party?: "host" | "customer" },
  ) =>
    apiRequest<Inspection>(`/api/inspections/${id}/cancel-or-noshow`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getPrioritySlots: (id: string) =>
    apiRequest<PrioritySlotOption[]>(`/api/inspections/${id}/priority-slots`),
  priorityRebook: (
    id: string,
    payload: { host_id: string; scheduled_at: string; mode?: InspectionMode; notes?: string },
  ) =>
    apiRequest<Inspection>(`/api/inspections/${id}/priority-rebook`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};

export const paymentsApi = {
  listReconciliation: (
    params: { status?: "flagged" | "resolved" | "all"; limit?: number; offset?: number } = {},
  ) => apiRequest<ReconciliationPayment[]>(`/api/payments/reconciliation${buildQuery(params)}`),
  reconcile: (
    paymentId: string,
    payload: { action: "refund_marked" | "honor_booking" | "dismiss"; notes: string },
  ) =>
    apiRequest<ReconciliationPayment>(`/api/payments/${paymentId}/reconcile`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};

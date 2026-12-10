import type {
  DealType,
  Inspection,
  InspectionMode,
  Offer,
  OfferStatus,
  PaymentMethod,
  PrioritySlotOption,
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
      status: Exclude<OfferStatus, "submitted" | "completed">;
      payment_reference_note?: string;
      proof_url?: string;
    },
  ) =>
    apiRequest<Offer>(`/api/offers/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify(payload),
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
    notes: string;
  }) =>
    apiRequest<Transaction>("/api/transactions", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};

export const inspectionsApi = {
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
  update: (
    id: string,
    payload: { status: "confirmed" | "completed" | "cancelled"; notes?: string },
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

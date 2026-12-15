import type { UserSummary } from "./auth";

export interface PropertyTiny {
  id: string;
  slug: string;
  title: string;
  listing_type: string;
  property_type: string;
  state: string;
  city: string;
  area: string;
  price_ngn: number;
  inspection_fee_ngn?: number;
  inspection_mode?: string;
  status: string;
  cover_image?: string | null;
  cover_thumbnail?: string | null;
}

export type OfferStatus =
  | "submitted"
  | "countered"
  | "accepted"
  | "payment_pending_verification"
  | "completed"
  | "declined"
  | "cancelled";

export type DealType = "purchase" | "rental" | "shortlet";
export type PaymentMethod = "bank_transfer" | "escrow" | "cheque" | "cash_receipt";

export interface Offer {
  id: string;
  property_id: string;
  customer_id: string;
  deal_type: DealType;
  offered_amount_ngn: number;
  agency_fee_ngn?: number;
  legal_fee_ngn?: number;
  caution_fee_ngn?: number;
  service_charge_ngn?: number;
  message: string;
  payment_reference_note: string;
  proof_url?: string | null;
  status: OfferStatus;
  marked_paid_by_id?: string | null;
  counter_amount_ngn?: number | null;
  counter_by_id?: string | null;
  counter_message?: string;
  counter_at?: string | null;
  partner_confirmed_receipt?: boolean;
  partner_confirmed_receipt_at?: string | null;
  proof_revision_note?: string;
  created_at: string;
  updated_at: string;
  property?: PropertyTiny | null;
  customer?: UserSummary | null;
  landlord?: UserSummary | null;
  agent?: UserSummary | null;
}

export interface Transaction {
  id: string;
  reference_code: string;
  property_id: string;
  offer_id?: string | null;
  buyer_id: string;
  landlord_id?: string | null;
  agent_id?: string | null;
  confirmed_by_admin_id: string;
  transaction_type: DealType;
  base_amount_ngn: number;
  agency_fee_ngn: number;
  legal_fee_ngn: number;
  caution_fee_ngn: number;
  service_charge_ngn: number;
  total_paid_ngn: number;
  payment_method: PaymentMethod;
  payment_reference: string;
  proof_url?: string | null;
  notes: string;
  closed_at: string;
  property?: PropertyTiny | null;
  buyer?: UserSummary | null;
  landlord?: UserSummary | null;
  agent?: UserSummary | null;
  confirmed_by_admin?: UserSummary | null;
}

export type InspectionMode = "in_person" | "video_call";
export type InspectionStatus =
  | "pending_advertiser"
  | "reschedule_proposed"
  | "expired"
  | "declined"
  | "awaiting_payment"
  | "payment_failed"
  | "paid"
  | "completed"
  | "cancelled"
  | "requested"
  | "confirmed"
  | "no_show"
  | "rebooked";

export type PaymentStatus =
  | "initialized"
  | "succeeded"
  | "failed"
  | "abandoned"
  | "paid_late"
  | "refunded";

export type ReconciliationStatus =
  | "none"
  | "flagged"
  | "resolved_refunded"
  | "resolved_honored"
  | "resolved_dismissed";

export interface PaymentSummary {
  id: string;
  provider: string;
  purpose: string;
  reference: string;
  provider_transaction_id?: string | null;
  amount_ngn: number;
  currency: string;
  status: PaymentStatus;
  channel?: string | null;
  gateway_response: string;
  authorization_url?: string | null;
  verified_at?: string | null;
  paid_at?: string | null;
  reconciliation_status: ReconciliationStatus;
  reconciliation_reason: string;
  reconciled_at?: string | null;
  reconciliation_notes: string;
  created_at: string;
}

export interface ReconciliationPayment extends PaymentSummary {
  booking_id?: string | null;
  property_id?: string | null;
  payer_id: string;
  property?: PropertyTiny | null;
  payer?: UserSummary | null;
  booking_status?: string | null;
  booking_scheduled_at?: string | null;
  booking_payment_deadline?: string | null;
}

export interface PrioritySlotOption {
  host_id: string;
  host_name: string;
  agency_name?: string | null;
  is_same_agent: boolean;
  scheduled_at: string;
}

export interface Inspection {
  id: string;
  property_id: string;
  customer_id: string;
  host_id: string;
  scheduled_at: string;
  mode: InspectionMode;
  status: InspectionStatus;
  notes: string;
  proposed_scheduled_at?: string | null;
  proposed_by_role?: string | null;
  proposal_note?: string;
  customer_confirmed_at?: string | null;
  host_confirmed_at?: string | null;
  response_deadline?: string | null;
  accepted_at?: string | null;
  payment_deadline?: string | null;
  paid_at?: string | null;
  expired_at?: string | null;
  expired_reason?: string | null;
  declined_at?: string | null;
  decline_reason?: string;
  inspection_fee_ngn: number;
  platform_fee_ngn: number;
  total_fee_ngn: number;
  fee_currency: string;
  fee_snapshot_json?: Record<string, unknown>;
  payment_id?: string | null;
  payment_reference?: string | null;
  needs_reconciliation?: boolean;
  cancelled_by_role?: string | null;
  cancellation_reason?: string;
  notice_minutes?: number | null;
  is_no_show?: boolean;
  priority_rebook_eligible?: boolean;
  priority_rebook_of_id?: string | null;
  follow_up_prompted?: boolean;
  created_at: string;
  updated_at?: string;
  property?: PropertyTiny | null;
  customer?: UserSummary | null;
  host?: UserSummary | null;
  payment?: PaymentSummary | null;
}

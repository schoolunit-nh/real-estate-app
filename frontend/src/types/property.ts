import type { UserSummary } from "./auth";

export type ListingType = "buy" | "rent" | "shortlet" | "land" | "off_plan" | "commercial";
export type RentPeriod = "one_time" | "yearly" | "monthly" | "nightly";
export type FurnishingType = "unfurnished" | "semi_furnished" | "furnished";
export type PropertyStatus =
  | "draft"
  | "pending_review"
  | "changes_requested"
  | "rejected"
  | "published"
  | "reserved"
  | "sold"
  | "rented"
  | "suspended";

export type TitleVerificationStatus = "unverified" | "pending" | "verified" | "rejected";
export type ListingTier = "free" | "basic_sale" | "featured_sale" | "premium_sale";
export type TierPaymentStatus = "not_required" | "pending_payment" | "paid" | "failed";
export type FeeMode = "percent" | "fixed";
export type InspectionPolicyMode = "optional" | "required" | "disabled";
export type LandlordLinkStatus = "none" | "pending_approval" | "approved" | "rejected";
export type AgentLinkStatus = "none" | "pending_approval" | "approved" | "rejected";

export interface PropertyPhoto {
  url: string;
  thumbnail_url?: string | null;
  section: string;
  caption?: string;
}

export interface PropertyReviewLog {
  id: string;
  property_id: string;
  actor_id: string;
  actor_name: string;
  actor_role: string;
  from_status: string;
  to_status: string;
  notes: string;
  created_at: string;
}

export interface Property {
  id: string;
  slug: string;
  title: string;
  summary: string;
  description: string;
  listing_type: ListingType;
  property_type: string;
  price_ngn: number;
  rent_period: RentPeriod;
  agency_fee_ngn: number;
  agency_fee_mode?: FeeMode;
  agency_fee_pct?: number | null;
  legal_fee_ngn: number;
  legal_fee_mode?: FeeMode;
  legal_fee_pct?: number | null;
  caution_fee_ngn: number;
  caution_fee_mode?: FeeMode;
  caution_fee_pct?: number | null;
  service_charge_ngn: number;
  service_charge_mode?: FeeMode;
  service_charge_pct?: number | null;
  inspection_fee_ngn?: number;
  inspection_mode?: InspectionPolicyMode;
  total_initial_ngn: number;
  state: string;
  city: string;
  area: string;
  address: string;
  latitude?: number | null;
  longitude?: number | null;
  bedrooms: number;
  bathrooms: number;
  toilets: number;
  parking_spaces: number;
  floors: number;
  area_sqm: number;
  furnishing: FurnishingType;
  amenities: string[];
  images: string[];
  gallery?: PropertyPhoto[];
  cover_thumbnail?: string | null;
  title_document_type: string;
  title_document_url?: string | null;
  title_verified: boolean;
  title_verification_status?: TitleVerificationStatus;
  title_verification_notes?: string | null;
  listing_tier?: ListingTier;
  tier_payment_status?: TierPaymentStatus;
  tier_amount_ngn?: number;
  tier_payment_reference?: string | null;
  featured_until?: string | null;
  created_by_id: string;
  landlord_id?: string | null;
  agent_id?: string | null;
  landlord_link_status?: LandlordLinkStatus;
  landlord_mandate_url?: string | null;
  landlord_link_requested_by_id?: string | null;
  landlord_link_decided_at?: string | null;
  agent_link_status?: AgentLinkStatus;
  agent_link_requested_by_id?: string | null;
  agent_link_decided_at?: string | null;
  status: PropertyStatus;
  review_notes?: string | null;
  reviewed_by_id?: string | null;
  reviewed_at?: string | null;
  submitted_at?: string | null;
  published_at?: string | null;
  has_pending_edit?: boolean;
  pending_edit_json?: Record<string, unknown> | null;
  draft_expires_at?: string | null;
  is_featured: boolean;
  views_count: number;
  created_at: string;
  updated_at: string;
  creator?: UserSummary | null;
  landlord?: UserSummary | null;
  agent?: UserSummary | null;
  is_saved?: boolean;
}

export interface PropertyDetail extends Property {
  review_logs: PropertyReviewLog[];
}

export interface AreaSuggestion {
  area: string;
  city: string;
  state: string;
  score: number;
}

export interface HigherPriceOption {
  property: Property;
  price_gap_ngn: number;
  price_gap_pct: number;
}

export interface NearbyAreaOption {
  property: Property;
  from_area: string;
  distance_km: number;
  travel_time_mins: number;
}

export interface RelaxedFilterOption {
  relaxed_field: string;
  relaxed_label: string;
  items: Property[];
}

export interface TypicalPriceRange {
  area: string;
  listing_type?: string | null;
  min_price_ngn: number;
  median_price_ngn: number;
  max_price_ngn: number;
  sample_count: number;
}

export interface ClosestOptionsBundle {
  higher_price: HigherPriceOption[];
  nearby_areas: NearbyAreaOption[];
  relaxed_filter?: RelaxedFilterOption | null;
  typical_prices?: TypicalPriceRange | null;
}

export interface PropertySearchResponse {
  items: Property[];
  total?: number;
  page?: number;
  page_size?: number;
  has_more?: boolean;
  price_swapped: boolean;
  effective_min_price?: number | null;
  effective_max_price?: number | null;
  area_not_found: boolean;
  area_suggestions: AreaSuggestion[];
  closest_options?: ClosestOptionsBundle | null;
}

export interface SavedPropertyItem {
  id: string;
  property_id: string;
  created_at: string;
  property: Property;
}

export interface SearchAlertItem {
  id: string;
  user_id: string;
  label: string;
  filters: Record<string, string | number | boolean>;
  is_active: boolean;
  last_matched_at?: string | null;
  created_at: string;
}

export interface PropertyPayload {
  title: string;
  summary: string;
  description: string;
  listing_type: ListingType;
  property_type: string;
  price_ngn: number;
  rent_period: RentPeriod;
  agency_fee_ngn: number;
  agency_fee_mode?: FeeMode;
  agency_fee_pct?: number | null;
  legal_fee_ngn: number;
  legal_fee_mode?: FeeMode;
  legal_fee_pct?: number | null;
  caution_fee_ngn: number;
  caution_fee_mode?: FeeMode;
  caution_fee_pct?: number | null;
  service_charge_ngn: number;
  service_charge_mode?: FeeMode;
  service_charge_pct?: number | null;
  inspection_fee_ngn?: number;
  inspection_mode?: InspectionPolicyMode;
  state: string;
  city: string;
  area: string;
  address: string;
  latitude?: number | null;
  longitude?: number | null;
  bedrooms: number;
  bathrooms: number;
  toilets: number;
  parking_spaces: number;
  floors: number;
  area_sqm: number;
  furnishing: FurnishingType;
  amenities: string[];
  images: string[];
  gallery?: PropertyPhoto[];
  title_document_type: string;
  title_document_url?: string | null;
  landlord_id?: string | null;
  landlord_mandate_url?: string | null;
  agent_id?: string | null;
  submit_for_review?: boolean;
}

export interface PropertyFilters {
  listing_type?: string;
  property_type?: string;
  state?: string;
  city?: string;
  area?: string;
  min_price?: number;
  max_price?: number;
  bedrooms?: number;
  furnishing?: string;
  title_verified?: boolean;
  featured_only?: boolean;
  q?: string;
  sort?: string;
  lat?: number;
  lng?: number;
  radius_km?: number;
  place_label?: string;
  ne_lat?: number;
  ne_lng?: number;
  sw_lat?: number;
  sw_lng?: number;
  page?: number;
  page_size?: number;
  limit?: number;
  offset?: number;
}

export interface InferredLocation {
  area?: string | null;
  state?: string | null;
  source: string;
  reason_label: string;
}

export interface RecommendationsResponse {
  inferred_location: InferredLocation;
  recommended: Property[];
  active_markets: { state: string; listing_count: number; areas: string[] }[];
}

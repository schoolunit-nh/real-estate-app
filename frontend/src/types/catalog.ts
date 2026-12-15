export interface CityCatalogItem {
  city: string;
  areas: string[];
}

export interface StateCatalogItem {
  state: string;
  cities: CityCatalogItem[];
}

export interface CatalogChoice {
  value: string;
  label: string;
  description?: string;
}

export interface PopularAreaItem {
  area: string;
  city: string;
  state: string;
}

export interface SearchableLocation {
  type: "area" | "city" | "state";
  label: string;
  area?: string | null;
  city?: string | null;
  state: string;
  count: number;
}

export interface ActiveMarket {
  state: string;
  listing_count: number;
  areas: string[];
}

export interface AmenityItem {
  id: string;
  name: string;
  icon: string;
  category: string;
  is_active: boolean;
  display_order: number;
  usage_count?: number;
  created_at?: string;
  updated_at?: string;
}

export interface AmenityPayload {
  name: string;
  icon: string;
  category: string;
  is_active?: boolean;
  display_order?: number;
}

export interface CatalogPayload {
  locations: StateCatalogItem[];
  popular_areas?: PopularAreaItem[];
  area_coordinates?: Record<string, { latitude: number; longitude: number }>;
  active_markets?: ActiveMarket[];
  searchable_locations?: SearchableLocation[];
  listing_types: CatalogChoice[];
  property_types: CatalogChoice[];
  title_document_types: CatalogChoice[];
  furnishing_options: CatalogChoice[];
  amenities: string[];
  amenity_items?: AmenityItem[];
}

export interface AdminAnalytics {
  gmv_ngn: number;
  closed_deals_count: number;
  pending_review_count: number;
  pending_deal_verifications: number;
  published_count: number;
  draft_count: number;
  sold_or_rented_count: number;
  total_users: number;
  total_views: number;
  status_breakdown: Record<string, number>;
  state_breakdown: { state: string; count: number }[];
  role_breakdown: Record<"admin" | "landlord" | "agent" | "customer", number>;
  new_users_30d: number;
  new_listings_30d: number;
  listing_type_breakdown: { listing_type: string; count: number }[];
  kyc_pending_count: number;
  ops_open_count: number;
  monthly_series: AdminMonthlyPoint[];
}

export interface AdminMonthlyPoint {
  label: string;
  year: number;
  month: number;
  listings_created: number;
  listings_published: number;
  deals_closed: number;
  gmv_ngn: number;
}

export interface StudioAnalytics {
  total_listings: number;
  draft_count: number;
  pending_review_count: number;
  changes_requested_count: number;
  published_count: number;
  closed_count: number;
  total_views: number;
  portfolio_value_ngn: number;
  closed_volume_ngn: number;
  active_offers_count: number;
  upcoming_inspections_count: number;
}

export type SalesFunnelRange = "24h" | "7d" | "14d" | "30d" | "custom";

export interface FunnelStageMetric {
  count: number;
  previous_count: number;
  delta_pct: number | null;
}

export interface FunnelSeriesPoint {
  label: string;
  impressions: number;
  clicks: number;
  views: number;
  inspections: number;
  offers: number;
  conversions: number;
}

export interface FunnelPropertyRow {
  property_id: string;
  slug: string;
  title: string;
  area: string;
  state: string;
  listing_type: string;
  price_ngn: number;
  impressions: number;
  clicks: number;
  views: number;
  inspections: number;
  offers: number;
  conversions: number;
  ctr_pct: number;
  conversion_rate_pct: number;
}

export interface SalesFunnelResponse {
  scope: "admin" | "studio";
  range: SalesFunnelRange;
  range_label: string;
  start_date: string;
  end_date: string;
  listing_type: string;
  stages: {
    impressions: FunnelStageMetric;
    clicks: FunnelStageMetric;
    views: FunnelStageMetric;
    inspections: FunnelStageMetric;
    offers: FunnelStageMetric;
    conversions: FunnelStageMetric;
    closed_deals: number;
    closed_volume_ngn: number;
  };
  rates: {
    ctr_pct: number;
    click_to_view_pct: number;
    view_to_conversion_pct: number;
    overall_conversion_pct: number;
    inspection_share_pct: number;
    offer_share_pct: number;
  };
  series: FunnelSeriesPoint[];
  top_properties: FunnelPropertyRow[];
}

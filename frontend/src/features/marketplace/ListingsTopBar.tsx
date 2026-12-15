import {
  ArrowLeftRight,
  Bell,
  Building2,
  Calendar,
  HardHat,
  Home,
  KeyRound,
  LayoutGrid,
  Map as MapIcon,
  Search,
  SlidersHorizontal,
  Trees,
  X,
} from "lucide-react";
import { cn, formatNaira } from "../../lib/format";
import type { AreaSuggestion, PropertyFilters } from "../../types";
import { UnifiedWhereInput } from "./UnifiedWhereInput";

const CATEGORY_TABS = [
  { value: "", label: "All", icon: LayoutGrid },
  { value: "buy", label: "Buy", icon: Home },
  { value: "rent", label: "Rent", icon: KeyRound },
  { value: "shortlet", label: "Shortlet", icon: Calendar },
  { value: "land", label: "Land", icon: Trees },
  { value: "off_plan", label: "Off-Plan", icon: HardHat },
  { value: "commercial", label: "Commercial", icon: Building2 },
];

const SORT_OPTIONS = [
  { value: "newest", label: "Newest" },
  { value: "price_asc", label: "Price: Low to High" },
  { value: "price_desc", label: "Price: High to Low" },
  { value: "popular", label: "Most Viewed" },
];

interface ListingsTopBarProps {
  filters: PropertyFilters;
  onChange: (next: PropertyFilters) => void;
  onReset: () => void;
  onOpenFilters: () => void;
  viewMode: "list" | "map";
  onChangeViewMode: (mode: "list" | "map") => void;
  priceSwapped?: boolean;
  areaNotFound?: boolean;
  areaSuggestions?: AreaSuggestion[];
  onSaveSearch?: () => void;
  savingSearch?: boolean;
}

export function ListingsTopBar({
  filters,
  onChange,
  onReset,
  onOpenFilters,
  viewMode,
  onChangeViewMode,
  priceSwapped = false,
  areaNotFound = false,
  areaSuggestions = [],
  onSaveSearch,
  savingSearch = false,
}: ListingsTopBarProps) {
  const activeExtraFilterCount = [
    filters.min_price,
    filters.max_price,
    filters.bedrooms,
    filters.property_type,
    filters.furnishing,
  ].filter((v) => v !== undefined && v !== "").length;

  const chips: { key: string; label: string; clear: () => void }[] = [];
  if (filters.place_label) {
    chips.push({
      key: "place",
      label: `Within ${filters.radius_km ?? 8} km of ${filters.place_label}`,
      clear: () =>
        onChange({
          ...filters,
          lat: undefined,
          lng: undefined,
          radius_km: undefined,
          place_label: undefined,
        }),
    });
  }
  if (
    filters.ne_lat !== undefined &&
    filters.ne_lng !== undefined &&
    filters.sw_lat !== undefined &&
    filters.sw_lng !== undefined
  ) {
    chips.push({
      key: "bounds",
      label: "Custom map area",
      clear: () =>
        onChange({
          ...filters,
          ne_lat: undefined,
          ne_lng: undefined,
          sw_lat: undefined,
          sw_lng: undefined,
        }),
    });
  }
  if (filters.state) {
    chips.push({
      key: "state",
      label: filters.state,
      clear: () => onChange({ ...filters, state: undefined, city: undefined, area: undefined }),
    });
  }
  if (filters.area) {
    chips.push({
      key: "area",
      label: filters.area,
      clear: () => onChange({ ...filters, area: undefined }),
    });
  }
  if (filters.min_price !== undefined || filters.max_price !== undefined) {
    const minTxt = filters.min_price !== undefined ? formatNaira(filters.min_price) : "₦0";
    const maxTxt = filters.max_price !== undefined ? formatNaira(filters.max_price) : "Any";
    chips.push({
      key: "price",
      label: `${minTxt} to ${maxTxt}`,
      clear: () => onChange({ ...filters, min_price: undefined, max_price: undefined }),
    });
  }
  if (filters.bedrooms) {
    chips.push({
      key: "bedrooms",
      label: `${filters.bedrooms}+ beds`,
      clear: () => onChange({ ...filters, bedrooms: undefined }),
    });
  }
  if (filters.property_type) {
    chips.push({
      key: "property_type",
      label: filters.property_type.replaceAll("_", " "),
      clear: () => onChange({ ...filters, property_type: undefined }),
    });
  }
  if (filters.furnishing) {
    chips.push({
      key: "furnishing",
      label: filters.furnishing.replaceAll("_", " "),
      clear: () => onChange({ ...filters, furnishing: undefined }),
    });
  }
  if (filters.q) {
    chips.push({
      key: "q",
      label: `"${filters.q}"`,
      clear: () => onChange({ ...filters, q: undefined }),
    });
  }

  return (
    <div className="space-y-4 border-b border-line pb-5">
      {/* Row 1: Airbnb-style horizontal category icon strip */}
      <div className="flex items-center gap-6 overflow-x-auto pb-1">
        {CATEGORY_TABS.map((cat) => {
          const Icon = cat.icon;
          const active = (filters.listing_type ?? "") === cat.value;
          return (
            <button
              key={cat.label}
              type="button"
              onClick={() =>
                onChange({ ...filters, listing_type: cat.value || undefined })
              }
              className={cn(
                "flex shrink-0 flex-col items-center gap-1.5 border-b-2 pb-2 text-xs transition-colors",
                active
                  ? "border-ink font-semibold text-ink"
                  : "border-transparent font-medium text-ink-muted hover:border-line-strong hover:text-ink",
              )}
            >
              <Icon size={18} strokeWidth={active ? 2 : 1.75} />
              <span>{cat.label}</span>
            </button>
          );
        })}
      </div>

      {/* Row 2: Unified Where + Keyword + Sort + Filters Modal Trigger + Desktop List/Map */}
      <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
        <UnifiedWhereInput
          compact
          state={filters.state}
          area={filters.area}
          placeLabel={filters.place_label}
          placeholder="Location: Lagos, Lekki, Abuja..."
          onSelect={(loc) =>
            onChange({
              ...filters,
              state: loc.state,
              city: undefined,
              area: loc.area,
              lat: loc.lat,
              lng: loc.lng,
              radius_km: loc.radius_km,
              place_label: loc.place_label,
              ne_lat: undefined,
              ne_lng: undefined,
              sw_lat: undefined,
              sw_lng: undefined,
            })
          }
          className="min-w-[180px] flex-1 sm:max-w-xs"
        />

        <button
          type="button"
          onClick={onOpenFilters}
          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-line bg-white px-3.5 text-xs font-medium text-ink transition-colors hover:border-ink sm:hidden"
        >
          <SlidersHorizontal size={14} />
          <span>Filters</span>
          {activeExtraFilterCount > 0 && (
            <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-ink px-1.5 text-[10px] font-bold text-white">
              {activeExtraFilterCount}
            </span>
          )}
        </button>

        <div className="relative min-w-[160px] flex-1 sm:max-w-[230px]">
          <Search
            size={13}
            className="absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-muted"
          />
          <input
            type="text"
            value={filters.q ?? ""}
            onChange={(e) => onChange({ ...filters, q: e.target.value || undefined })}
            placeholder="Keywords: pool, terrace, estate..."
            aria-label="Filter by keywords"
            className="h-10 w-full rounded-xl border border-line bg-stone/80 pr-3 pl-9 text-xs text-ink placeholder:text-ink-muted transition-colors focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/15 focus:outline-none"
          />
        </div>

        <div className="ml-auto flex items-center gap-2">
          <select
            aria-label="Sort properties"
            value={filters.sort ?? "newest"}
            onChange={(e) => onChange({ ...filters, sort: e.target.value })}
            className="h-10 rounded-full border border-line bg-white px-3.5 text-xs font-medium text-ink focus:border-ink focus:outline-none"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                Sort: {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onOpenFilters}
            className="hidden h-10 items-center gap-2 rounded-full border border-line bg-white px-4 text-xs font-medium text-ink transition-colors hover:border-ink sm:inline-flex"
          >
            <SlidersHorizontal size={14} />
            <span>Filters</span>
            {activeExtraFilterCount > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-ink px-1.5 text-[10px] font-bold text-white">
                {activeExtraFilterCount}
              </span>
            )}
          </button>

          {onSaveSearch && (
            <button
              type="button"
              disabled={savingSearch}
              onClick={onSaveSearch}
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-line bg-white px-3.5 text-xs font-medium text-ink transition-colors hover:border-brand hover:text-brand disabled:opacity-60"
            >
              <Bell size={13} />
              <span className="hidden sm:inline">{savingSearch ? "Saving..." : "Save Search"}</span>
            </button>
          )}

          <div className="hidden h-10 items-center rounded-full border border-line bg-white p-1 lg:inline-flex">
            <button
              type="button"
              onClick={() => onChangeViewMode("list")}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors",
                viewMode === "list" ? "bg-ink text-white" : "text-ink-muted hover:text-ink",
              )}
            >
              <LayoutGrid size={13} /> List
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode("map")}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors",
                viewMode === "map" ? "bg-ink text-white" : "text-ink-muted hover:text-ink",
              )}
            >
              <MapIcon size={13} /> Map
            </button>
          </div>
        </div>
      </div>

      {/* Row 3: Active Filter Chips + Swap/Fuzzy Notices */}
      {chips.length > 0 && (
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0">
          {chips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={chip.clear}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-stone/70 px-3 py-1 text-xs font-medium capitalize text-ink hover:bg-stone"
            >
              <span>{chip.label}</span>
              <X size={11} />
            </button>
          ))}
          <button
            type="button"
            onClick={onReset}
            className="shrink-0 whitespace-nowrap px-2 text-xs font-semibold text-ink underline"
          >
            Clear all
          </button>
        </div>
      )}

      {priceSwapped && (
        <p className="inline-flex items-center gap-1.5 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900">
          <ArrowLeftRight size={13} /> Min &amp; max prices were backwards, so we swapped them for you.
        </p>
      )}

      {areaNotFound && areaSuggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          <span className="font-semibold">
            &ldquo;{filters.area}&rdquo; isn&apos;t in our listed areas. Closest matches:
          </span>
          {areaSuggestions.map((s) => (
            <button
              key={`${s.state}-${s.area}`}
              type="button"
              onClick={() => onChange({ ...filters, state: s.state, area: s.area })}
              className="rounded-full border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-amber-100"
            >
              {s.area}, {s.state}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

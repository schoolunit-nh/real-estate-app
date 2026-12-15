import { useMemo, useState } from "react";
import { ArrowLeftRight, RotateCcw, Search } from "lucide-react";
import { useCatalog } from "../../hooks/useCatalog";
import { cn } from "../../lib/format";
import type { AreaSuggestion, PropertyFilters } from "../../types";
import { Combobox, CurrencyInput, RoomStepper, type ComboboxOption } from "../../components/ui";

interface ListingsFilterPanelProps {
  filters: PropertyFilters;
  onChange: (next: PropertyFilters) => void;
  onReset: () => void;
  priceSwapped?: boolean;
  areaNotFound?: boolean;
  areaSuggestions?: AreaSuggestion[];
}

const SORT_OPTIONS: ComboboxOption[] = [
  { value: "newest", label: "Newest Published" },
  { value: "price_asc", label: "Price: Low to High (₦)" },
  { value: "price_desc", label: "Price: High to Low (₦)" },
  { value: "popular", label: "Most Viewed" },
];

export function ListingsFilterPanel({
  filters,
  onChange,
  onReset,
  priceSwapped = false,
  areaNotFound = false,
  areaSuggestions = [],
}: ListingsFilterPanelProps) {
  const { catalog } = useCatalog();
  const [localSwapNotice, setLocalSwapNotice] = useState(false);

  function handleNumericPriceChange(field: "min_price" | "max_price", parsed: number | undefined) {
    const nextMin = field === "min_price" ? parsed : filters.min_price;
    const nextMax = field === "max_price" ? parsed : filters.max_price;
    if (
      nextMin !== undefined &&
      nextMax !== undefined &&
      !Number.isNaN(nextMin) &&
      !Number.isNaN(nextMax) &&
      nextMin > nextMax
    ) {
      setLocalSwapNotice(true);
      onChange({ ...filters, min_price: nextMax, max_price: nextMin });
      return;
    }
    setLocalSwapNotice(false);
    onChange({
      ...filters,
      min_price: nextMin,
      max_price: nextMax,
    });
  }

  const stateOptions = useMemo<ComboboxOption[]>(
    () => catalog.locations.map((s) => ({ value: s.state, label: s.state })),
    [catalog.locations],
  );

  const cityOptions = useMemo<ComboboxOption[]>(() => {
    const selectedState = catalog.locations.find((s) => s.state === filters.state);
    const source = selectedState ? [selectedState] : catalog.locations;
    return source.flatMap((s) =>
      s.cities.map((c) => ({ value: c.city, label: c.city, subtitle: s.state })),
    );
  }, [catalog.locations, filters.state]);

  const areaOptions = useMemo<ComboboxOption[]>(() => {
    const areas: ComboboxOption[] = [];
    for (const s of catalog.locations) {
      if (filters.state && s.state !== filters.state) continue;
      for (const c of s.cities) {
        if (filters.city && c.city !== filters.city) continue;
        for (const area of c.areas) {
          areas.push({ value: area, label: area, subtitle: `${c.city} · ${s.state}` });
        }
      }
    }
    return areas;
  }, [catalog.locations, filters.state, filters.city]);

  const categoryOptions = useMemo<ComboboxOption[]>(
    () => catalog.listing_types.map((c) => ({ value: c.value, label: c.label, subtitle: c.description })),
    [catalog.listing_types],
  );

  const propertyTypeOptions = useMemo<ComboboxOption[]>(
    () => catalog.property_types.map((p) => ({ value: p.value, label: p.label })),
    [catalog.property_types],
  );

  const furnishingOptions = useMemo<ComboboxOption[]>(
    () => catalog.furnishing_options.map((f) => ({ value: f.value, label: f.label })),
    [catalog.furnishing_options],
  );

  return (
    <aside className="glass-bento space-y-5 rounded-3xl p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-ink">Filter Listings</h2>
        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink"
        >
          <RotateCcw size={12} /> Reset
        </button>
      </div>

      <div className="relative">
        <Search size={14} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-faint" />
        <input
          type="text"
          value={filters.q ?? ""}
          onChange={(e) => onChange({ ...filters, q: e.target.value })}
          placeholder="Search street, estate, keyword..."
          className="w-full rounded-xl border border-line bg-white py-2.5 pr-3 pl-9 text-sm text-ink placeholder:text-ink-faint"
        />
      </div>

      <Combobox
        label="Category"
        options={categoryOptions}
        value={filters.listing_type ?? ""}
        onChange={(v) => onChange({ ...filters, listing_type: v || undefined })}
        placeholder="All categories"
      />

      <div>
        <span className="mb-2 block text-[11px] font-medium uppercase tracking-wider text-ink-muted">
          Property Type
        </span>
        <Combobox
          options={propertyTypeOptions}
          value={filters.property_type ?? ""}
          onChange={(v) => onChange({ ...filters, property_type: v || undefined })}
          placeholder="All property types"
        />
      </div>

      <Combobox
        label="State"
        options={stateOptions}
        value={filters.state ?? ""}
        onChange={(v) =>
          onChange({ ...filters, state: v || undefined, city: undefined, area: undefined })
        }
        placeholder="All Nigerian states"
      />

      <Combobox
        label="City"
        options={cityOptions}
        value={filters.city ?? ""}
        onChange={(v) => onChange({ ...filters, city: v || undefined, area: undefined })}
        placeholder="All cities"
      />

      <Combobox
        label="District / Area"
        options={areaOptions}
        value={filters.area ?? ""}
        onChange={(v) => onChange({ ...filters, area: v || undefined })}
        placeholder="Ikoyi, Maitama, Lekki..."
      />

      {areaNotFound && areaSuggestions.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <p className="font-semibold">
            &ldquo;{filters.area}&rdquo; isn&apos;t in our listed areas. Closest matches:
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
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
        </div>
      )}

      {/* Budget Range with backwards auto-swap */}
      <div className="space-y-2">
        <span className="block text-[11px] font-medium uppercase tracking-wider text-ink-muted">
          Budget Range (₦)
        </span>
        <div className="grid grid-cols-2 gap-2">
          <CurrencyInput
            allowEmpty
            value={filters.min_price ?? ""}
            onChange={(val) =>
              handleNumericPriceChange("min_price", val === "" ? undefined : Math.max(0, val))
            }
            placeholder="Min"
            ariaLabel="Minimum budget"
            inputClassName="py-2 text-xs"
          />
          <CurrencyInput
            allowEmpty
            value={filters.max_price ?? ""}
            onChange={(val) =>
              handleNumericPriceChange("max_price", val === "" ? undefined : Math.max(0, val))
            }
            placeholder="Max"
            ariaLabel="Maximum budget"
            inputClassName="py-2 text-xs"
          />
        </div>
        {(priceSwapped || localSwapNotice) && (
          <p className="flex items-center gap-1.5 rounded-xl bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
            <ArrowLeftRight size={12} className="shrink-0" />
            Min &amp; max prices were backwards, so we swapped them for you.
          </p>
        )}
      </div>

      <RoomStepper
        label="Minimum Bedrooms"
        value={filters.bedrooms ?? 0}
        onChange={(val) => onChange({ ...filters, bedrooms: val || undefined })}
      />

      <Combobox
        label="Furnishing"
        options={furnishingOptions}
        value={filters.furnishing ?? ""}
        onChange={(v) => onChange({ ...filters, furnishing: v || undefined })}
        placeholder="Any furnishing"
      />

      <Combobox
        label="Sort By"
        options={SORT_OPTIONS}
        value={filters.sort ?? "newest"}
        onChange={(v) => onChange({ ...filters, sort: v || "newest" })}
        clearable={false}
      />

      <button
        type="button"
        onClick={() =>
          onChange({ ...filters, title_verified: filters.title_verified ? undefined : true })
        }
        className={cn(
          "flex w-full items-center justify-between rounded-2xl border px-3.5 py-2.5 text-xs font-medium transition-colors",
          filters.title_verified
            ? "border-emerald-300 bg-emerald-50 text-emerald-900"
            : "border-line bg-white text-ink-muted hover:text-ink",
        )}
      >
        <span>Admin-Verified Title Only</span>
        <span>{filters.title_verified ? "ON" : "OFF"}</span>
      </button>
    </aside>
  );
}

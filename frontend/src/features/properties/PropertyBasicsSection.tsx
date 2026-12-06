import { useMemo } from "react";
import { Sparkles } from "lucide-react";
import { Combobox, GlassBentoCard, type ComboboxOption } from "../../components/ui";
import { useCatalog } from "../../hooks/useCatalog";
import type { HeadlineClues } from "../../lib/property-inference";
import type { ListingType, PropertyPayload } from "../../types";

interface PropertyBasicsSectionProps {
  form: PropertyPayload;
  onUpdate: (patch: Partial<PropertyPayload>, markTouched?: boolean) => void;
  headlineClues?: HeadlineClues | null;
  onApplyHeadlineClues?: () => void;
  onListingTypeChange?: (listingType: ListingType) => void;
  onPropertyTypeChange?: (propertyType: string) => void;
}

export function PropertyBasicsSection({
  form,
  onUpdate,
  headlineClues,
  onApplyHeadlineClues,
  onListingTypeChange,
  onPropertyTypeChange,
}: PropertyBasicsSectionProps) {
  const { catalog } = useCatalog();

  const listingOptions = useMemo<ComboboxOption[]>(
    () =>
      catalog.listing_types.map((t) => ({
        value: t.value,
        label: t.label,
        subtitle: t.description,
      })),
    [catalog.listing_types],
  );

  const propertyTypeOptions = useMemo<ComboboxOption[]>(
    () => catalog.property_types.map((p) => ({ value: p.value, label: p.label })),
    [catalog.property_types],
  );

  const clueParts = useMemo(() => {
    if (!headlineClues) return [];
    const parts: string[] = [];
    if (
      headlineClues.bedrooms !== undefined &&
      headlineClues.bedrooms !== form.bedrooms
    ) {
      parts.push(`${headlineClues.bedrooms} bedroom${headlineClues.bedrooms === 1 ? "" : "s"}`);
    }
    if (
      headlineClues.property_type &&
      headlineClues.property_type !== form.property_type
    ) {
      const label =
        catalog.property_types.find((p) => p.value === headlineClues.property_type)?.label ??
        headlineClues.property_type.replaceAll("_", " ");
      parts.push(label);
    }
    const newAmenities = headlineClues.amenities.filter(
      (a) => !form.amenities.includes(a),
    );
    if (newAmenities.length > 0) {
      parts.push(newAmenities.join(", "));
    }
    return parts;
  }, [headlineClues, form.bedrooms, form.property_type, form.amenities, catalog.property_types]);

  return (
    <GlassBentoCard title="1. Listing Essentials">
      <div className="space-y-4">
        <div className="space-y-2">
          <label className="block space-y-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
              Property Headline
            </span>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) => onUpdate({ title: e.target.value })}
              placeholder="e.g. 4-Bedroom Semi-Detached Duplex with Pool, Old Ikoyi"
              className="w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm text-ink"
            />
          </label>

          {clueParts.length > 0 && onApplyHeadlineClues && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand/20 bg-brand-soft/60 px-3 py-2 text-xs text-brand">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Sparkles size={13} className="shrink-0" />
                Detected {clueParts.join(" · ")} from your headline
              </span>
              <button
                type="button"
                onClick={onApplyHeadlineClues}
                className="rounded-full bg-brand px-3 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-brand-hover"
              >
                Apply
              </button>
            </div>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Combobox
            label="Category"
            options={listingOptions}
            value={form.listing_type}
            onChange={(v) => {
              const next = (v as ListingType) || "buy";
              if (onListingTypeChange) {
                onListingTypeChange(next);
              } else {
                onUpdate({
                  listing_type: next,
                  rent_period:
                    next === "rent" || next === "commercial"
                      ? "yearly"
                      : next === "shortlet"
                        ? "nightly"
                        : "one_time",
                });
              }
            }}
            clearable={false}
          />
          <Combobox
            label="Property Type"
            options={propertyTypeOptions}
            value={form.property_type}
            onChange={(v) => {
              const next = v || "duplex";
              if (onPropertyTypeChange) {
                onPropertyTypeChange(next);
              } else {
                onUpdate({ property_type: next });
              }
            }}
            clearable={false}
          />
        </div>

        <label className="block space-y-1.5">
          <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
            One-Line Architectural Summary
          </span>
          <input
            type="text"
            value={form.summary}
            onChange={(e) => onUpdate({ summary: e.target.value })}
            placeholder="Five-bedroom residence with private pool and jetty access."
            className="w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm text-ink"
          />
        </label>

        <label className="block space-y-1.5">
          <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
            Full Description
          </span>
          <textarea
            rows={4}
            value={form.description}
            onChange={(e) => onUpdate({ description: e.target.value })}
            placeholder="Describe finishes, neighborhood access, power setup, and unique highlights..."
            className="w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm text-ink"
          />
        </label>
      </div>
    </GlassBentoCard>
  );
}

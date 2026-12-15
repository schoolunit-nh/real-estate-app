import { useMemo, useState } from "react";
import { Plus, RotateCcw, Sparkles } from "lucide-react";
import {
  Combobox,
  GlassBentoCard,
  MediaUploader,
  MultiCombobox,
  RoomStepper,
  type ComboboxOption,
} from "../../components/ui";
import { useCatalog } from "../../hooks/useCatalog";
import { getAmenityIcon } from "../../lib/amenities";
import { normalizePropertyGallery } from "../../lib/media";
import { getSuggestedPhotoSections, isLandListing } from "../../lib/property-inference";
import type { FurnishingType, PropertyPayload } from "../../types";

export interface DraftInferenceMeta {
  source: "history" | "baseline";
  reason: string;
  suggestedAmenities: string[];
  applied: boolean;
}

interface PropertySpecsMediaSectionProps {
  form: PropertyPayload;
  onUpdate: (patch: Partial<PropertyPayload>, markTouched?: boolean) => void;
  inferenceMeta?: DraftInferenceMeta | null;
  onApplyInferred?: () => void;
  onResetRooms?: () => void;
  onBedroomsChange?: (bedrooms: number) => void;
}

export function PropertySpecsMediaSection({
  form,
  onUpdate,
  inferenceMeta,
  onApplyInferred,
  onResetRooms,
  onBedroomsChange,
}: PropertySpecsMediaSectionProps) {
  const { catalog } = useCatalog();
  const [showLandRooms, setShowLandRooms] = useState(false);

  const isLand = isLandListing(form);
  const hasAnyRoomCount =
    form.bedrooms > 0 ||
    form.bathrooms > 0 ||
    form.toilets > 0 ||
    form.parking_spaces > 0 ||
    form.floors > 0;

  const furnishingOptions = useMemo<ComboboxOption[]>(
    () => catalog.furnishing_options.map((f) => ({ value: f.value, label: f.label })),
    [catalog.furnishing_options],
  );

  const amenityOptions = useMemo<ComboboxOption[]>(() => {
    if (catalog.amenity_items?.length) {
      const selected = new Set(form.amenities);
      return catalog.amenity_items
        .filter((item) => item.is_active || selected.has(item.name))
        .map((item) => ({
          value: item.name,
          label: item.name,
          group: item.category,
          icon: getAmenityIcon(item.name, item.icon),
        }));
    }
    return catalog.amenities.map((a) => ({
      value: a,
      label: a,
      icon: getAmenityIcon(a),
    }));
  }, [catalog.amenity_items, catalog.amenities, form.amenities]);

  const unaddedSuggestedAmenities = useMemo(() => {
    if (!inferenceMeta?.suggestedAmenities?.length) return [];
    const current = new Set(form.amenities);
    return inferenceMeta.suggestedAmenities.filter((a) => !current.has(a));
  }, [inferenceMeta, form.amenities]);

  const suggestedSections = useMemo(
    () => getSuggestedPhotoSections(form),
    [form],
  );

  const roomAction = (
    <div className="flex flex-wrap items-center gap-2">
      {inferenceMeta && (
        <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-medium text-brand">
          <Sparkles size={11} /> {inferenceMeta.reason}
        </span>
      )}
      {inferenceMeta && !inferenceMeta.applied && onApplyInferred && (
        <button
          type="button"
          onClick={onApplyInferred}
          className="rounded-full border border-brand/25 bg-white px-2.5 py-1 text-[11px] font-medium text-brand transition-colors hover:bg-brand-soft"
        >
          Apply defaults
        </button>
      )}
      {hasAnyRoomCount && onResetRooms && (
        <button
          type="button"
          onClick={onResetRooms}
          className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2.5 py-1 text-[11px] font-medium text-ink-muted transition-colors hover:bg-stone hover:text-ink"
        >
          <RotateCcw size={11} /> Reset to 0
        </button>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      <GlassBentoCard title="4. Room Configuration & Amenities" action={roomAction}>
        <div className="space-y-5">
          {isLand && !showLandRooms && !hasAnyRoomCount ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-stone/60 px-4 py-3 text-xs text-ink-muted">
              <span>
                Land listings focus on plot size (m²) rather than bedroom/bathroom counts.
              </span>
              <button
                type="button"
                onClick={() => setShowLandRooms(true)}
                className="rounded-full border border-line bg-white px-3 py-1 text-[11px] font-medium text-ink hover:bg-stone"
              >
                Include structure room counts
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <RoomStepper
                label="Bedrooms"
                value={form.bedrooms}
                onChange={(v) => {
                  if (onBedroomsChange) {
                    onBedroomsChange(v);
                  } else {
                    onUpdate({ bedrooms: v });
                  }
                }}
              />
              <RoomStepper
                label="Bathrooms"
                value={form.bathrooms}
                onChange={(v) => onUpdate({ bathrooms: v })}
              />
              <RoomStepper
                label="Toilets"
                value={form.toilets}
                onChange={(v) => onUpdate({ toilets: v })}
              />
              <RoomStepper
                label="Parking"
                value={form.parking_spaces}
                onChange={(v) => onUpdate({ parking_spaces: v })}
              />
              <RoomStepper
                label="Floors (Optional)"
                min={0}
                value={form.floors}
                onChange={(v) => onUpdate({ floors: v })}
              />
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                {isLand ? "Plot Area (m²)" : "Total Floor / Land Area (m²) (Optional)"}
              </span>
              <input
                type="number"
                min={0}
                value={form.area_sqm === 0 ? "" : form.area_sqm}
                placeholder={isLand ? "e.g. 600" : "e.g. 340"}
                onChange={(e) =>
                  onUpdate({
                    area_sqm:
                      e.target.value === "" ? 0 : Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full rounded-xl border border-line bg-white px-3.5 py-2.5 font-mono text-sm text-ink placeholder:text-ink-faint"
              />
            </label>
            <Combobox
              label="Furnishing Status"
              options={furnishingOptions}
              value={form.furnishing}
              onChange={(v) => onUpdate({ furnishing: (v as FurnishingType) || "unfurnished" })}
              clearable={false}
            />
          </div>

          <div className="space-y-2.5">
            {unaddedSuggestedAmenities.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-line bg-stone/45 px-3.5 py-2.5">
                <span className="mr-1 text-[11px] font-medium text-ink-muted">
                  Frequently used in your listings:
                </span>
                {unaddedSuggestedAmenities.map((amenity) => (
                  <button
                    key={amenity}
                    type="button"
                    onClick={() =>
                      onUpdate({ amenities: [...form.amenities, amenity] })
                    }
                    className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2.5 py-1 text-[11px] font-medium text-ink transition-colors hover:border-brand hover:bg-brand-soft hover:text-brand"
                  >
                    <Plus size={10} /> {amenity}
                  </button>
                ))}
              </div>
            )}

            <MultiCombobox
              label="Amenities & Estate Features"
              options={amenityOptions}
              values={form.amenities}
              onChange={(amenities) => onUpdate({ amenities })}
              placeholder="Select power, pool, security, BQ..."
              searchPlaceholder="Search amenities..."
            />
          </div>
        </div>
      </GlassBentoCard>

      <GlassBentoCard title="Photography & Room Tour Sections">
        <MediaUploader
          gallery={normalizePropertyGallery(form.gallery, form.images)}
          suggestedSections={suggestedSections}
          propertyTitle={form.title}
          onChange={(gallery) =>
            onUpdate({
              gallery,
              images: gallery.map((photo) => photo.url),
            })
          }
        />
      </GlassBentoCard>
    </div>
  );
}

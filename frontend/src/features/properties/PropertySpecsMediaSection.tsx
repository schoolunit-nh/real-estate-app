import { useMemo } from "react";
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
import type { FurnishingType, PropertyPayload } from "../../types";

interface PropertySpecsMediaSectionProps {
  form: PropertyPayload;
  onUpdate: (patch: Partial<PropertyPayload>) => void;
}

export function PropertySpecsMediaSection({ form, onUpdate }: PropertySpecsMediaSectionProps) {
  const { catalog } = useCatalog();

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

  return (
    <GlassBentoCard title="4. Room Configuration, Amenities & Photos">
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <RoomStepper
            label="Bedrooms"
            value={form.bedrooms}
            onChange={(v) => onUpdate({ bedrooms: v })}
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

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
              Total Floor / Land Area (m²) (Optional)
            </span>
            <input
              type="number"
              min={0}
              value={form.area_sqm === 0 ? "" : form.area_sqm}
              placeholder="e.g. 340"
              onChange={(e) =>
                onUpdate({
                  area_sqm: e.target.value === "" ? 0 : Math.max(0, Number(e.target.value) || 0),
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

        <MultiCombobox
          label="Amenities & Estate Features"
          options={amenityOptions}
          values={form.amenities}
          onChange={(amenities) => onUpdate({ amenities })}
          placeholder="Select power, pool, security, BQ..."
          searchPlaceholder="Search amenities..."
        />

        <div>
          <span className="mb-2 block text-[11px] font-medium uppercase tracking-wider text-ink-muted">
            Architectural Photography & Room Tour Sections
          </span>
          <MediaUploader
            gallery={normalizePropertyGallery(form.gallery, form.images)}
            onChange={(gallery) =>
              onUpdate({
                gallery,
                images: gallery.map((photo) => photo.url),
              })
            }
          />
        </div>
      </div>
    </GlassBentoCard>
  );
}

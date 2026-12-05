import { useState } from "react";
import { Modal } from "../../components/ui";
import { useCatalog } from "../../hooks/useCatalog";
import { resolveAmenityIcon } from "../../lib/amenities";

interface AmenitiesSectionProps {
  amenities: string[];
}

export function AmenitiesSection({ amenities }: AmenitiesSectionProps) {
  const [showAll, setShowAll] = useState(false);
  const { catalog } = useCatalog();

  if (!amenities.length) return null;

  const preview = amenities.slice(0, 8);
  const hasMore = amenities.length > 8;

  return (
    <section className="border-t border-line pt-7">
      <h2 className="font-display text-xl font-semibold text-ink">What this place offers</h2>

      <div className="mt-5 grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
        {preview.map((item) => {
          const Icon = resolveAmenityIcon(item, catalog.amenity_items);
          return (
            <div key={item} className="flex items-center gap-3.5 text-sm text-ink">
              <Icon size={20} strokeWidth={1.75} className="shrink-0 text-ink-muted" />
              <span>{item}</span>
            </div>
          );
        })}
      </div>

      {hasMore && (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="mt-6 rounded-xl border border-ink px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-stone"
        >
          Show all {amenities.length} amenities
        </button>
      )}

      <Modal
        open={showAll}
        onClose={() => setShowAll(false)}
        title="What this place offers"
        subtitle={`${amenities.length} features & estate amenities`}
      >
        <div className="max-h-[60vh] divide-y divide-line overflow-y-auto pr-1">
          {amenities.map((item) => {
            const Icon = resolveAmenityIcon(item, catalog.amenity_items);
            return (
              <div key={item} className="flex items-center gap-3.5 py-3.5 text-sm text-ink">
                <Icon size={20} strokeWidth={1.75} className="shrink-0 text-ink-muted" />
                <span>{item}</span>
              </div>
            );
          })}
        </div>
      </Modal>
    </section>
  );
}

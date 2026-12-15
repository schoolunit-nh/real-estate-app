import { useState } from "react";
import { Bell, CheckCircle2, Clock, Compass, SearchX, SlidersHorizontal } from "lucide-react";
import { EmptyState } from "../../components/ui";
import { formatNaira } from "../../lib/format";
import type { ClosestOptionsBundle, PropertyFilters } from "../../types";
import { PropertyCard } from "./PropertyCard";

interface ClosestOptionsPanelProps {
  filters: PropertyFilters;
  bundle: ClosestOptionsBundle;
  onSetAlert: () => Promise<void>;
  onApplyFilterRelax: (field: string) => void;
  onRestoreOriginalSearch: () => void;
  onClearAll?: () => void;
  onToggleSave?: (propertyId: string, currentlySaved: boolean) => void;
}

export function ClosestOptionsPanel({
  filters,
  bundle,
  onSetAlert,
  onApplyFilterRelax,
  onRestoreOriginalSearch,
  onClearAll,
  onToggleSave,
}: ClosestOptionsPanelProps) {
  const [alertSaved, setAlertSaved] = useState(false);
  const [savingAlert, setSavingAlert] = useState(false);

  async function handleAlertClick() {
    setSavingAlert(true);
    try {
      await onSetAlert();
      setAlertSaved(true);
    } finally {
      setSavingAlert(false);
    }
  }

  const filterSummaryParts = [
    filters.listing_type ? filters.listing_type.replaceAll("_", " ") : null,
    filters.area || filters.state || null,
    filters.bedrooms ? `${filters.bedrooms}+ beds` : null,
    filters.max_price ? `up to ${formatNaira(filters.max_price)}` : null,
  ].filter(Boolean);

  return (
    <div className="space-y-8">
      <EmptyState
        icon={<SearchX size={22} />}
        title="No matching properties right now"
        description={
          filterSummaryParts.length > 0
            ? `No active listings match ${filterSummaryParts.join(" · ")}. Adjust your filters or save an alert to get notified when one publishes.`
            : "No active listings match your current filters. Try widening your search or save an alert."
        }
        action={
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onRestoreOriginalSearch}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-line bg-white px-4 text-xs font-semibold text-ink hover:bg-stone"
            >
              <SlidersHorizontal size={13} /> Adjust Filters
            </button>
            {onClearAll && (
              <button
                type="button"
                onClick={onClearAll}
                className="inline-flex h-10 items-center rounded-xl border border-line bg-stone px-4 text-xs font-semibold text-ink hover:bg-stone/70"
              >
                Clear All
              </button>
            )}
            <button
              type="button"
              disabled={savingAlert || alertSaved}
              onClick={handleAlertClick}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-70"
            >
              {alertSaved ? (
                <>
                  <CheckCircle2 size={13} /> Search Saved
                </>
              ) : (
                <>
                  <Bell size={13} /> {savingAlert ? "Saving..." : "Save Search Alert"}
                </>
              )}
            </button>
          </div>
        }
      />

      {bundle.nearby_areas.length > 0 && (
        <section className="space-y-3">
          <div>
            <h3 className="flex items-center gap-1.5 text-base font-semibold text-ink">
              <Compass size={16} /> Nearby areas in your budget
            </h3>
            <p className="text-xs text-ink-muted">
              Close neighbourhoods matching your budget.
            </p>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {bundle.nearby_areas.map((opt) => (
              <div key={opt.property.id} className="space-y-2">
                <div className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-stone px-2.5 py-1 text-xs font-medium text-ink">
                  <Clock size={12} /> ~{opt.travel_time_mins} min ({opt.distance_km} km) from {opt.from_area}
                </div>
                <PropertyCard property={opt.property} onToggleSave={onToggleSave} />
              </div>
            ))}
          </div>
        </section>
      )}

      {bundle.higher_price.length > 0 && (
        <section className="space-y-3">
          <div>
            <h3 className="text-base font-semibold text-ink">
              Same area, slightly above budget
            </h3>
            <p className="text-xs text-ink-muted">
              Listed in {filters.area || filters.state || "this area"} above {filters.max_price ? formatNaira(filters.max_price) : "your budget"}.
            </p>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {bundle.higher_price.map((opt) => (
              <div key={opt.property.id} className="space-y-2">
                <div className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-stone px-2.5 py-1 text-xs font-medium text-ink">
                  +{formatNaira(opt.price_gap_ngn)} above budget
                </div>
                <PropertyCard property={opt.property} onToggleSave={onToggleSave} />
              </div>
            ))}
          </div>
        </section>
      )}

      {bundle.relaxed_filter && bundle.relaxed_filter.items.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-1.5 text-base font-semibold text-ink">
                <SlidersHorizontal size={15} /> Similar listings if you widen one filter
              </h3>
              <p className="text-xs text-ink-muted">
                {bundle.relaxed_filter.relaxed_label}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onApplyFilterRelax(bundle.relaxed_filter!.relaxed_field)}
              className="rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-medium text-ink hover:bg-stone"
            >
              Apply relaxed filter
            </button>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {bundle.relaxed_filter.items.map((prop) => (
              <PropertyCard key={prop.id} property={prop} onToggleSave={onToggleSave} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

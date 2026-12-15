import { useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import { CurrencyInput, Modal, RoomStepper } from "../../components/ui";
import { useCatalog } from "../../hooks/useCatalog";
import { cn } from "../../lib/format";
import type { PropertyFilters } from "../../types";

interface FiltersModalProps {
  open: boolean;
  onClose: () => void;
  filters: PropertyFilters;
  onApply: (next: PropertyFilters) => void;
  onResetAll: () => void;
}

export function FiltersModal({
  open,
  onClose,
  filters,
  onApply,
  onResetAll,
}: FiltersModalProps) {
  const { catalog } = useCatalog();
  const [draft, setDraft] = useState<PropertyFilters>(filters);
  const [swappedNotice, setSwappedNotice] = useState(false);

  // Sync when modal opens with external filter changes
  function handleOpenSync() {
    setDraft(filters);
    setSwappedNotice(false);
  }

  function handlePriceChange(field: "min_price" | "max_price", val: number | "") {
    setDraft((prev) => ({
      ...prev,
      [field]: val === "" ? undefined : Math.max(0, val),
    }));
  }

  function handleSave() {
    const next = { ...draft };
    if (
      next.min_price !== undefined &&
      next.max_price !== undefined &&
      next.min_price > next.max_price
    ) {
      const tmp = next.min_price;
      next.min_price = next.max_price;
      next.max_price = tmp;
      setSwappedNotice(true);
    }
    onApply(next);
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        handleOpenSync();
        onClose();
      }}
      title="Filters"
      subtitle="Refine homes, plots, and commercial spaces by budget and specs"
    >
      <div className="space-y-6">
        {/* Price Range */}
        <div className="space-y-2.5">
          <span className="block text-xs font-semibold text-ink">Price Range (₦)</span>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[11px] text-ink-muted">Minimum</span>
              <CurrencyInput
                allowEmpty
                value={draft.min_price ?? ""}
                onChange={(val) => handlePriceChange("min_price", val)}
                placeholder="No min"
                ariaLabel="Minimum price"
                inputClassName="py-2.5 text-xs"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-ink-muted">Maximum</span>
              <CurrencyInput
                allowEmpty
                value={draft.max_price ?? ""}
                onChange={(val) => handlePriceChange("max_price", val)}
                placeholder="No max"
                ariaLabel="Maximum price"
                inputClassName="py-2.5 text-xs"
              />
            </label>
          </div>
          {(swappedNotice ||
            (draft.min_price !== undefined &&
              draft.max_price !== undefined &&
              draft.min_price > draft.max_price)) && (
              <p className="flex items-center gap-1.5 rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900">
                <ArrowLeftRight size={12} className="shrink-0" />
                Min &amp; max are backwards - we&apos;ll automatically swap them when applied.
              </p>
            )}
        </div>

        {/* Bedrooms */}
        <div className="border-t border-line pt-4">
          <RoomStepper
            label="Minimum Bedrooms"
            value={draft.bedrooms ?? 0}
            onChange={(val) => setDraft((prev) => ({ ...prev, bedrooms: val || undefined }))}
          />
        </div>

        {/* Property Type Chips */}
        <div className="space-y-2.5 border-t border-line pt-4">
          <span className="block text-xs font-semibold text-ink">Property Type</span>
          <div className="flex flex-wrap gap-2">
            {catalog.property_types.map((pt) => {
              const active = draft.property_type === pt.value;
              return (
                <button
                  key={pt.value}
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      property_type: active ? undefined : pt.value,
                    }))
                  }
                  className={cn(
                    "rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors",
                    active
                      ? "border-ink bg-ink text-white"
                      : "border-line bg-white text-ink-muted hover:text-ink",
                  )}
                >
                  {pt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Furnishing Chips */}
        <div className="space-y-2.5 border-t border-line pt-4">
          <span className="block text-xs font-semibold text-ink">Furnishing</span>
          <div className="flex flex-wrap gap-2">
            {catalog.furnishing_options.map((f) => {
              const active = draft.furnishing === f.value;
              return (
                <button
                  key={f.value}
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      furnishing: active ? undefined : f.value,
                    }))
                  }
                  className={cn(
                    "rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors",
                    active
                      ? "border-ink bg-ink text-white"
                      : "border-line bg-white text-ink-muted hover:text-ink",
                  )}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Verified Title Only */}
        <div className="flex items-center justify-between border-t border-line pt-4">
          <div>
            <span className="block text-xs font-semibold text-ink">Verified Title Documents Only</span>
            <span className="block text-[11px] text-ink-muted">
              Only show listings whose title document was verified by JajaRent.com
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(draft.title_verified)}
            onClick={() =>
              setDraft((prev) => ({
                ...prev,
                title_verified: prev.title_verified ? undefined : true,
              }))
            }
            className={cn(
              "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors",
              draft.title_verified ? "bg-emerald-600" : "bg-stone-300",
            )}
          >
            <span
              className={cn(
                "inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform",
                draft.title_verified ? "translate-x-6" : "translate-x-1",
              )}
            />
          </button>
        </div>

        <div className="flex items-center justify-between border-t border-line pt-4">
          <button
            type="button"
            onClick={() => {
              setDraft({});
              onResetAll();
              onClose();
            }}
            className="text-xs font-semibold text-ink underline"
          >
            Clear all
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="rounded-xl bg-ink px-5 py-2.5 text-xs font-medium text-white hover:opacity-90"
          >
            Show properties
          </button>
        </div>
      </div>
    </Modal>
  );
}

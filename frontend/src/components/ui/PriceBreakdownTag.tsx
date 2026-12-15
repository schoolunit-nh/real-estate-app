import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Tag, X } from "lucide-react";
import { cn, formatNaira } from "../../lib/format";
import { FeeBreakdownCard } from "./FeeBreakdownCard";

interface PriceBreakdownTagProps {
  priceNgn: number;
  totalInitialNgn: number;
  agencyFeeNgn: number;
  legalFeeNgn: number;
  cautionFeeNgn: number;
  serviceChargeNgn: number;
  compact?: boolean;
  labelPrefix?: string;
  className?: string;
}

export function PriceBreakdownTag({
  priceNgn,
  totalInitialNgn,
  agencyFeeNgn,
  legalFeeNgn,
  cautionFeeNgn,
  serviceChargeNgn,
  compact = false,
  labelPrefix = "Total upfront",
  className,
}: PriceBreakdownTagProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 12,
    width: 340,
  });
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const extraFees = Math.max(0, totalInitialNgn - priceNgn);
  const hasExtraFees = extraFees > 0;

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    function updatePosition() {
      if (!triggerRef.current) return;
      const rect = triggerRef.current.getBoundingClientRect();
      const width = Math.min(352, Math.max(280, window.innerWidth - 24));
      const estimatedHeight = 290;
      const spaceBelow = window.innerHeight - rect.bottom;
      const openAbove = spaceBelow < estimatedHeight && rect.top >= estimatedHeight;
      const top = openAbove
        ? Math.max(12, rect.top - estimatedHeight - 8)
        : Math.min(window.innerHeight - estimatedHeight - 12, rect.bottom + 8);
      const rawLeft = rect.right - width;
      const left = Math.max(12, Math.min(window.innerWidth - width - 12, rawLeft));
      setCoords({ top, left, width });
    }
    updatePosition();
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);
    return () => {
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!popoverRef.current || !popoverRef.current.contains(target))
      ) {
        setOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  function toggle(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setOpen((prev) => !prev);
  }

  return (
    <div ref={containerRef} className={cn("relative inline-block", className)}>
      <button
        ref={triggerRef}
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full border transition-all",
          compact
            ? "border-line bg-stone/80 px-2.5 py-1 text-[11px] font-medium text-ink hover:border-ink/40 hover:bg-stone"
            : "w-full justify-between border-line bg-stone/60 px-3.5 py-2 text-xs font-medium text-ink hover:border-ink/40 hover:bg-stone",
          open && "border-ink bg-stone",
        )}
      >
        <span className="inline-flex items-center gap-1.5 truncate">
          <Tag size={compact ? 11 : 13} className="shrink-0 text-brand" />
          {compact ? (
            <span className="font-mono tabular-nums">
              {hasExtraFees ? `+${formatNaira(extraFees, true)} fees` : "All-in price"}
            </span>
          ) : (
            <span>
              {labelPrefix}:{" "}
              <strong className="font-mono tabular-nums">{formatNaira(totalInitialNgn)}</strong>
            </span>
          )}
        </span>
        <span className="inline-flex shrink-0 items-center gap-0.5 text-[11px] text-ink-muted">
          {!compact && <span>{hasExtraFees ? "View fees" : "Breakdown"}</span>}
          <ChevronDown
            size={12}
            className={cn("transition-transform duration-150", open && "rotate-180")}
          />
        </span>
      </button>

      {/* Desktop Portaled Floating Popover (never clipped by card overflow or viewport edge) */}
      {open &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Fee breakdown"
            style={{ top: coords.top, left: coords.left, width: coords.width }}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            className="hidden md:block fixed z-[90]"
          >
            <FeeBreakdownCard
              baseAmount={priceNgn}
              agencyFee={agencyFeeNgn}
              legalFee={legalFeeNgn}
              cautionFee={cautionFeeNgn}
              serviceCharge={serviceChargeNgn}
              variant="popover"
              onClose={() => setOpen(false)}
            />
          </div>,
          document.body,
        )}

      {/* Mobile Bottom Sheet Portal */}
      {open &&
        createPortal(
          <div
            className="fixed inset-0 z-[90] flex items-end bg-black/45 backdrop-blur-xs md:hidden"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setOpen(false);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Price & Fee Breakdown"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              className="w-full rounded-t-3xl bg-white p-5 pb-8 shadow-2xl"
            >
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-stone-300" />
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-ink">
                  Upfront Price Breakdown
                </h3>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close breakdown"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-line text-ink-muted hover:text-ink"
                >
                  <X size={15} />
                </button>
              </div>
              <FeeBreakdownCard
                baseAmount={priceNgn}
                agencyFee={agencyFeeNgn}
                legalFee={legalFeeNgn}
                cautionFee={cautionFeeNgn}
                serviceCharge={serviceChargeNgn}
              />
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

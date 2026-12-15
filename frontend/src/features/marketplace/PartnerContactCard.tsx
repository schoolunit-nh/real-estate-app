import { Calendar, HandCoins, MessageSquare, Star } from "lucide-react";
import { NairaPrice, PriceBreakdownTag } from "../../components/ui";
import type { PropertyDetail } from "../../types";

interface PartnerContactCardProps {
  property: PropertyDetail;
  onBookInspection: () => void;
  onMakeOffer: () => void;
  onStartChat: () => void;
  canTransact: boolean;
  agentRating?: number | null;
  agentReviewCount?: number;
}

export function PartnerContactCard({
  property,
  onBookInspection,
  onMakeOffer,
  onStartChat,
  canTransact,
  agentRating = null,
  agentReviewCount = 0,
}: PartnerContactCardProps) {
  return (
    <div className="surface-elevated rounded-3xl bg-white p-6">
      <div className="border-b border-line pb-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <NairaPrice
            amount={property.price_ngn}
            period={property.rent_period}
            className="text-2xl font-bold"
          />

          <div className="flex items-center gap-1 text-xs font-medium tabular-nums text-ink">
            <Star size={13} className="fill-amber-400 text-amber-400" />
            {agentRating !== null && agentReviewCount > 0 ? (
              <>
                <span className="font-semibold">{agentRating.toFixed(1)}</span>
                <span className="text-ink-muted">
                  ({agentReviewCount} {agentReviewCount === 1 ? "review" : "reviews"})
                </span>
              </>
            ) : (
              <span className="text-ink-muted">New</span>
            )}
          </div>
        </div>

        <div className="mt-3">
          <PriceBreakdownTag
            priceNgn={property.price_ngn}
            totalInitialNgn={property.total_initial_ngn}
            agencyFeeNgn={property.agency_fee_ngn}
            legalFeeNgn={property.legal_fee_ngn}
            cautionFeeNgn={property.caution_fee_ngn}
            serviceChargeNgn={property.service_charge_ngn}
          />
        </div>
      </div>

      <div className="mt-5 space-y-2.5">
        <button
          type="button"
          onClick={onMakeOffer}
          disabled={!canTransact}
          className="btn-primary w-full px-4 py-3 text-sm"
        >
          <HandCoins size={16} /> Make Offer / Reserve
        </button>

        {property.inspection_mode !== "disabled" && (
          <button
            type="button"
            onClick={onBookInspection}
            disabled={!canTransact}
            className="btn-secondary w-full px-4 py-3 text-sm"
          >
            <Calendar size={16} /> Book Viewing
          </button>
        )}

        {property.inspection_mode === "required" && canTransact && (
          <p className="rounded-xl bg-stone/70 px-3 py-2 text-[11px] text-ink-muted">
            A viewing is required before placing an offer on this property.
          </p>
        )}

        <button
          type="button"
          onClick={onStartChat}
          className="btn-tertiary w-full px-4 py-2.5 text-xs"
        >
          <MessageSquare size={14} /> Message Agent
        </button>

        {!canTransact && (
          <p className="rounded-xl border border-line bg-stone/60 px-3 py-2 text-center text-[11px] text-ink-muted">
            {property.status === "reserved"
              ? "Currently reserved pending deal verification."
              : "This property is closed and no longer accepting offers."}
          </p>
        )}
      </div>
    </div>
  );
}

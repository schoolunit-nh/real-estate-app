import { useState } from "react";
import { Bath, BedDouble, Building2, Heart, MapPin, Maximize2 } from "lucide-react";
import { Link } from "react-router-dom";
import { cn, listingTypeLabel } from "../../lib/format";
import { getPropertyCoverThumb } from "../../lib/media";
import type { Property } from "../../types";
import { NairaPrice, PriceBreakdownTag, StatusPill } from "../../components/ui";
import { getCertificateLabel } from "./CertificatesModal";

const AREA_SQM_LISTING_TYPES = new Set(["buy", "land", "off_plan", "commercial"]);

interface PropertyCardProps {
  property: Property;
  onToggleSave?: (propertyId: string, currentlySaved: boolean) => void;
}

export function PropertyCard({ property, onToggleSave }: PropertyCardProps) {
  const cover = getPropertyCoverThumb(property);
  const [imgFailed, setImgFailed] = useState(false);
  const showAreaSqm =
    property.area_sqm > 0 && AREA_SQM_LISTING_TYPES.has(property.listing_type);
  const hasAdditionalMoveInFees = property.total_initial_ngn > property.price_ngn;

  return (
    <Link
      to={`/properties/${property.slug}`}
      className="surface-card group flex flex-col overflow-hidden rounded-3xl bg-white hover:-translate-y-0.5"
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-stone">
        {cover && !imgFailed ? (
          <img
            src={cover}
            alt={property.title}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-1.5 text-xs text-ink-faint">
            <Building2 size={22} />
            <span>{imgFailed ? "Image unavailable" : "No photo"}</span>
          </div>
        )}
        <div className="absolute top-3 left-3 flex items-center gap-1.5">
          <span className="rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-ink shadow-xs backdrop-blur-xs">
            {listingTypeLabel(property.listing_type)}
          </span>
          {property.status === "reserved" && <StatusPill status="reserved" />}
        </div>
        {onToggleSave && (
          <button
            type="button"
            aria-label={property.is_saved ? "Remove saved listing" : "Save listing"}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onToggleSave(property.id, Boolean(property.is_saved));
            }}
            className={cn(
              "absolute top-3 right-3 flex h-8 w-8 items-center justify-center rounded-full bg-white/95 shadow-xs backdrop-blur-xs transition-transform hover:scale-105 hover:bg-white",
              property.is_saved ? "text-rose-600" : "text-ink-muted hover:text-ink",
            )}
          >
            <Heart size={14} className={property.is_saved ? "fill-rose-600" : ""} />
          </button>
        )}
        <div className="absolute bottom-3 left-3">
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium shadow-xs backdrop-blur-xs",
              property.title_verified
                ? "bg-emerald-50/95 text-emerald-800"
                : "bg-white/95 text-ink-muted",
            )}
          >
            {getCertificateLabel(property.title_document_type).split(" (")[0]}
            <span className="text-[10px] opacity-80">
              · {property.title_verified ? "Verified" : "Declared"}
            </span>
          </span>
        </div>
      </div>

      <div className="flex flex-1 flex-col justify-between p-5">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <NairaPrice
              amount={property.price_ngn}
              period={property.rent_period}
              className="text-xl font-semibold"
            />
            {hasAdditionalMoveInFees && (
              <PriceBreakdownTag
                compact
                priceNgn={property.price_ngn}
                totalInitialNgn={property.total_initial_ngn}
                agencyFeeNgn={property.agency_fee_ngn}
                legalFeeNgn={property.legal_fee_ngn}
                cautionFeeNgn={property.caution_fee_ngn}
                serviceChargeNgn={property.service_charge_ngn}
              />
            )}
          </div>
          <h3 className="mt-1.5 line-clamp-1 text-base font-semibold text-ink group-hover:underline">
            {property.title}
          </h3>
          <p className="mt-1 flex items-center gap-1 text-xs text-ink-muted">
            <MapPin size={12} className="shrink-0" />
            <span className="truncate">
              {property.area ? `${property.area}, ` : ""}
              {property.city}, {property.state}
            </span>
          </p>
        </div>

        <div className="mt-4 flex items-center gap-4 border-t border-line/80 pt-3 text-xs text-ink-muted">
          {property.bedrooms > 0 && (
            <span className="inline-flex items-center gap-1 tabular-nums">
              <BedDouble size={13} /> {property.bedrooms} bd
            </span>
          )}
          {property.bathrooms > 0 && (
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Bath size={13} /> {property.bathrooms} ba
            </span>
          )}
          {showAreaSqm && (
            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
              <Maximize2 size={12} /> {property.area_sqm} m²
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}

import { useEffect, useRef, useState } from "react";
import { Building2, Heart, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { cn, listingTypeLabel } from "../../lib/format";
import { trackPropertyClick, trackPropertyImpression } from "../../lib/funnel-tracker";
import { getPropertyCoverThumb } from "../../lib/media";
import type { Property } from "../../types";
import { NairaPrice, PriceBreakdownTag, StatusPill } from "../../components/ui";
import { getCertificateLabel } from "./CertificatesModal";

const AREA_SQM_LISTING_TYPES = new Set(["buy", "land", "off_plan", "commercial"]);

interface PropertyCardProps {
  property: Property;
  onToggleSave?: (propertyId: string, currentlySaved: boolean) => void;
  trackingSource?: string;
}

export function PropertyCard({ property, onToggleSave, trackingSource = "feed" }: PropertyCardProps) {
  const cover = getPropertyCoverThumb(property);
  const [imgFailed, setImgFailed] = useState(false);
  const cardRef = useRef<HTMLAnchorElement | null>(null);

  useEffect(() => {
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          trackPropertyImpression(property.id, trackingSource);
          observer.disconnect();
        }
      },
      { threshold: 0.45 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [property.id, trackingSource]);
  const showAreaSqm =
    property.area_sqm > 0 && AREA_SQM_LISTING_TYPES.has(property.listing_type);
  const hasAdditionalMoveInFees = property.total_initial_ngn > property.price_ngn;

  const specParts: string[] = [];
  if (property.bedrooms > 0) specParts.push(`${property.bedrooms} bd`);
  if (property.bathrooms > 0) specParts.push(`${property.bathrooms} ba`);
  if (showAreaSqm) specParts.push(`${property.area_sqm} m²`);

  const shortCert = getCertificateLabel(property.title_document_type).split(" (")[0];

  return (
    <Link
      ref={cardRef}
      to={`/properties/${property.slug}`}
      onClick={() => trackPropertyClick(property.id, trackingSource)}
      className="group flex flex-col rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-4"
    >
      {/* Photo-first unboxed Airbnb-style media frame */}
      <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-stone">
        {cover && !imgFailed ? (
          <img
            src={cover}
            alt={property.title}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover transition-transform duration-500 ease-[var(--ease-slick)] group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-1.5 text-xs text-ink-faint">
            <Building2 size={22} />
            <span>{imgFailed ? "Image unavailable" : "No photo"}</span>
          </div>
        )}

        <div className="absolute top-3 left-3 flex items-center gap-1.5">
          <span className="rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-ink shadow-xs">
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
              "absolute top-2.5 right-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-white/95 shadow-xs transition-transform duration-150 hover:scale-105 hover:bg-white",
              property.is_saved ? "text-rose-600" : "text-ink-muted hover:text-ink",
            )}
          >
            <Heart size={16} className={property.is_saved ? "fill-rose-600" : ""} />
          </button>
        )}
      </div>

      {/* Clean typographic metadata stack below the photo */}
      <div className="flex flex-1 flex-col justify-between pt-3">
        <div className="space-y-0.5">
          <div className="flex items-start justify-between gap-2">
            <h3 className="line-clamp-1 text-[15px] font-semibold leading-snug text-ink decoration-line-strong underline-offset-4 group-hover:underline">
              {property.title}
            </h3>
            {property.title_verified && (
              <span
                title={`${shortCert}: Title Verified`}
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-verified"
              >
                <ShieldCheck size={12} />
                Verified
              </span>
            )}
          </div>

          <p className="truncate text-xs text-ink-muted">
            {property.area ? `${property.area}, ` : ""}
            {property.city}, {property.state}
          </p>

          <p className="truncate text-xs text-ink-faint tabular-nums">
            {specParts.length > 0 ? specParts.join(" · ") : shortCert}
            {specParts.length > 0 && !property.title_verified ? ` · ${shortCert}` : ""}
          </p>
        </div>

        <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
          <NairaPrice
            amount={property.price_ngn}
            period={property.rent_period}
            className="text-base font-semibold"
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
      </div>
    </Link>
  );
}

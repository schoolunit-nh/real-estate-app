import { useState } from "react";
import { Bath, BedDouble, Building2, Eye, MapPin, Maximize2 } from "lucide-react";
import { NairaPrice } from "../../components/ui";
import { cn, formatNaira, listingTypeLabel } from "../../lib/format";
import { getPhotoThumbUrl, normalizePropertyGallery } from "../../lib/media";
import type { PropertyPayload } from "../../types";
import { getCertificateLabel } from "../marketplace/CertificatesModal";

const AREA_SQM_LISTING_TYPES = new Set(["buy", "land", "off_plan", "commercial"]);

interface PropertyBasicsLivePreviewProps {
  form: PropertyPayload;
}

export function PropertyBasicsLivePreview({ form }: PropertyBasicsLivePreviewProps) {
  const [viewMode, setViewMode] = useState<"card" | "detail">("card");

  const gallery = normalizePropertyGallery(form.gallery, form.images);
  const cover = gallery[0];
  const coverUrl = getPhotoThumbUrl(cover);

  const locationText = [form.area.trim(), form.city.trim(), form.state.trim()]
    .filter(Boolean)
    .join(", ");

  const totalInitial =
    form.price_ngn +
    form.agency_fee_ngn +
    form.legal_fee_ngn +
    form.caution_fee_ngn +
    form.service_charge_ngn;
  const hasAdditionalMoveInFees = form.price_ngn > 0 && totalInitial > form.price_ngn;

  const showAreaSqm = form.area_sqm > 0 && AREA_SQM_LISTING_TYPES.has(form.listing_type);
  const certShortLabel = getCertificateLabel(form.title_document_type).split(" (")[0];
  const propertyTypeLabel = form.property_type
    .replaceAll("_", " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());

  const detailSpecs: string[] = [];
  if (form.bedrooms > 0) detailSpecs.push(`${form.bedrooms} ${form.bedrooms === 1 ? "bed" : "beds"}`);
  if (form.bathrooms > 0) {
    detailSpecs.push(`${form.bathrooms} ${form.bathrooms === 1 ? "bath" : "baths"}`);
  }
  if (form.parking_spaces > 0) detailSpecs.push(`${form.parking_spaces} parking`);
  if (showAreaSqm) detailSpecs.push(`${form.area_sqm} m²`);

  return (
    <aside className="rounded-3xl border border-line bg-white/80 p-4 shadow-xs backdrop-blur-md">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
          <Eye size={14} className="text-brand" />
          <span>Buyer Preview</span>
        </div>

        <div className="inline-flex rounded-full border border-line bg-stone/70 p-0.5 text-[11px] font-medium">
          <button
            type="button"
            onClick={() => setViewMode("card")}
            className={cn(
              "rounded-full px-2.5 py-1 transition-colors",
              viewMode === "card" ? "bg-white text-ink shadow-xs" : "text-ink-muted hover:text-ink",
            )}
          >
            Listing Card
          </button>
          <button
            type="button"
            onClick={() => setViewMode("detail")}
            className={cn(
              "rounded-full px-2.5 py-1 transition-colors",
              viewMode === "detail"
                ? "bg-white text-ink shadow-xs"
                : "text-ink-muted hover:text-ink",
            )}
          >
            Detail Snippet
          </button>
        </div>
      </div>

      {viewMode === "card" ? (
        <div className="surface-card overflow-hidden rounded-3xl bg-white">
          <div className="relative aspect-[4/3] overflow-hidden bg-stone">
            {coverUrl ? (
              <img
                src={coverUrl}
                alt={form.title.trim() || "Property cover preview"}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-1.5 px-4 text-center text-xs text-ink-faint">
                <Building2 size={22} />
                <span>Cover photo appears here (Step 4)</span>
              </div>
            )}

            <div className="absolute top-3 left-3 flex items-center gap-1.5">
              <span className="rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-ink shadow-xs backdrop-blur-xs">
                {listingTypeLabel(form.listing_type)}
              </span>
            </div>

            {certShortLabel && (
              <div className="absolute bottom-3 left-3">
                <span className="rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-medium text-ink shadow-xs backdrop-blur-xs">
                  {certShortLabel}
                </span>
              </div>
            )}
          </div>

          <div className="p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
              {form.price_ngn > 0 ? (
                <NairaPrice
                  amount={form.price_ngn}
                  period={form.rent_period}
                  className="text-lg font-semibold"
                />
              ) : (
                <span className="text-sm font-medium text-ink-faint">Price set in Step 3</span>
              )}
              {hasAdditionalMoveInFees && (
                <span className="font-mono text-[11px] tabular-nums text-ink-faint">
                  Total {formatNaira(totalInitial, true)}
                </span>
              )}
            </div>

            <h3
              className={cn(
                "mt-1.5 line-clamp-1 text-base font-semibold",
                form.title.trim() ? "text-ink" : "text-ink-faint",
              )}
            >
              {form.title.trim() || "Your property headline appears here"}
            </h3>

            <p className="mt-1 flex items-center gap-1 text-xs text-ink-muted">
              <MapPin size={12} className="shrink-0" />
              <span className="truncate">
                {locationText || "Location set in Step 2"}
              </span>
            </p>

            {(form.bedrooms > 0 || form.bathrooms > 0 || showAreaSqm) && (
              <div className="mt-3.5 flex items-center gap-3.5 border-t border-line/80 pt-3 text-xs text-ink-muted">
                {form.bedrooms > 0 && (
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <BedDouble size={13} /> {form.bedrooms} bd
                  </span>
                )}
                {form.bathrooms > 0 && (
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Bath size={13} /> {form.bathrooms} ba
                  </span>
                )}
                {showAreaSqm && (
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                    <Maximize2 size={12} /> {form.area_sqm} m²
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3 rounded-2xl border border-line bg-white p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-stone px-2.5 py-0.5 text-[11px] font-semibold text-ink">
              {listingTypeLabel(form.listing_type)}
            </span>
            <span className="rounded-full border border-line px-2.5 py-0.5 text-[11px] text-ink-muted">
              {propertyTypeLabel}
            </span>
          </div>

          <div>
            <h3
              className={cn(
                "font-display text-lg font-semibold leading-snug",
                form.title.trim() ? "text-ink" : "text-ink-faint",
              )}
            >
              {form.title.trim() || "Your property headline appears here"}
            </h3>
            <p className="mt-1 flex items-center gap-1 text-xs text-ink-muted">
              <MapPin size={12} className="shrink-0" />
              <span>{locationText || "Location set in Step 2"}</span>
            </p>
          </div>

          {detailSpecs.length > 0 && (
            <p className="border-y border-line/70 py-2 text-xs font-medium text-ink-muted">
              {detailSpecs.join(" · ")}
            </p>
          )}

          {form.summary.trim() ? (
            <p className="rounded-xl bg-stone/70 px-3 py-2 text-xs font-medium text-ink">
              {form.summary.trim()}
            </p>
          ) : (
            <p className="text-xs italic text-ink-faint">
              One-line architectural summary will highlight here.
            </p>
          )}

          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
              About this property
            </p>
            <p
              className={cn(
                "mt-1 line-clamp-5 text-xs leading-relaxed",
                form.description.trim() ? "text-ink-muted" : "italic text-ink-faint",
              )}
            >
              {form.description.trim() ||
                "Describe finishes, neighborhood access, power setup, and unique highlights..."}
            </p>
          </div>
        </div>
      )}

      <p className="mt-3 text-center text-[11px] text-ink-faint">
        Live buyer preview · Updates as you type
      </p>
    </aside>
  );
}

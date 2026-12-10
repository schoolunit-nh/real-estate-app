import { useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, FileWarning, XCircle } from "lucide-react";
import { FeeBreakdownCard, GlassBentoCard, StatusPill, TitleBadge } from "../../components/ui";
import { propertiesApi, resolveMediaUrl } from "../../lib/api";
import { formatDateTime } from "../../lib/format";
import { getPhotoThumbUrl, normalizePropertyGallery } from "../../lib/media";
import type { PropertyDetail } from "../../types";

interface ReviewInspectorPaneProps {
  property: PropertyDetail;
  onReviewed: () => void;
}

export function ReviewInspectorPane({ property, onReviewed }: ReviewInspectorPaneProps) {
  const [notes, setNotes] = useState("");
  const [titleVerified, setTitleVerified] = useState(property.title_verified);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setNotes("");
    setTitleVerified(property.title_verified);
    setError("");
  }, [property.id, property.title_verified]);

  async function submitDecision(decision: "approve" | "request_changes" | "reject") {
    setError("");
    setBusy(true);
    try {
      await propertiesApi.review(property.id, {
        decision,
        notes:
          notes.trim() ||
          (decision === "approve"
            ? titleVerified
              ? "Approved & title verified by Admin."
              : "Approved by Admin."
            : ""),
        title_verified: titleVerified,
      });
      setNotes("");
      onReviewed();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Review action failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <GlassBentoCard className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill status={property.status} />
            <TitleBadge docType={property.title_document_type} verified={titleVerified} />
          </div>
          <h3 className="mt-2 text-xl font-semibold text-ink">{property.title}</h3>
          <p className="text-xs text-ink-muted">
            {property.address || `${property.area}, ${property.city}, ${property.state}`} · Submitted{" "}
            {formatDateTime(property.submitted_at)}
          </p>
        </div>
        <div className="text-right text-xs text-ink-muted">
          <p>
            Creator: <strong className="text-ink">{property.creator?.name}</strong> (
            {property.creator?.role})
          </p>
          {property.landlord && <p>Landlord: {property.landlord.name}</p>}
          {property.agent && <p>Agent: {property.agent.name}</p>}
        </div>
      </div>

      {property.images.length > 0 && (
        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5">
          {normalizePropertyGallery(property.gallery, property.images)
            .slice(0, 5)
            .map((photo, i) => (
              <div key={`${photo.url}-${i}`} className="relative overflow-hidden rounded-xl bg-stone">
                <img
                  src={getPhotoThumbUrl(photo)}
                  alt={photo.caption || `Preview ${i + 1}`}
                  loading="lazy"
                  className="aspect-[4/3] w-full object-cover"
                />
                <span className="absolute bottom-1.5 left-1.5 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-medium text-white">
                  {photo.section}
                </span>
              </div>
            ))}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-3 rounded-2xl border border-line bg-white p-4 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Description & Title Document
          </p>
          <p className="text-ink-muted">{property.description || property.summary}</p>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-ink">
              <input
                type="checkbox"
                checked={titleVerified}
                onChange={(e) => setTitleVerified(e.target.checked)}
                className="h-4 w-4 accent-emerald-600"
              />
              Mark Title Document Verified
            </label>
            {property.title_document_url && (
              <a
                href={resolveMediaUrl(property.title_document_url)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
              >
                Open Title Doc <ExternalLink size={12} />
              </a>
            )}
          </div>
        </div>

        <FeeBreakdownCard
          baseAmount={property.price_ngn}
          agencyFee={property.agency_fee_ngn}
          legalFee={property.legal_fee_ngn}
          cautionFee={property.caution_fee_ngn}
          serviceCharge={property.service_charge_ngn}
        />
      </div>

      <div className="space-y-3 border-t border-line pt-4">
        <textarea
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Admin review notes (required when requesting changes or rejecting)..."
          className="w-full rounded-2xl border border-line bg-white px-4 py-2.5 text-sm text-ink"
        />
        {error && <p className="text-xs text-danger">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => submitDecision("approve")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <CheckCircle2 size={15} /> Approve & Publish
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => submitDecision("request_changes")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
          >
            <FileWarning size={15} /> Request Changes
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => submitDecision("reject")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-danger hover:bg-red-100 disabled:opacity-50"
          >
            <XCircle size={15} /> Reject
          </button>
        </div>
      </div>

      {property.review_logs.length > 0 && (
        <div className="space-y-2 border-t border-line pt-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
            Pipeline Audit History
          </p>
          {property.review_logs.map((log) => (
            <div key={log.id} className="flex items-start justify-between gap-3 text-xs text-ink-muted">
              <span>
                <strong className="text-ink">{log.actor_name}</strong> ({log.from_status} →{" "}
                <strong className="text-ink">{log.to_status}</strong>): {log.notes}
              </span>
              <span className="shrink-0 font-mono text-[11px] text-ink-faint">
                {formatDateTime(log.created_at)}
              </span>
            </div>
          ))}
        </div>
      )}
    </GlassBentoCard>
  );
}

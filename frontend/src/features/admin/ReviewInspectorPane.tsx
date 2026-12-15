import { useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, FileText, FileWarning, Maximize2, ShieldAlert, XCircle } from "lucide-react";
import { FeeBreakdownCard, GlassBentoCard, Modal, StatusPill, TitleBadge } from "../../components/ui";
import { propertiesApi, resolveMediaUrl } from "../../lib/api";
import { formatDateTime, titleDocLabel } from "../../lib/format";
import { getPhotoThumbUrl, normalizePropertyGallery } from "../../lib/media";
import type { PropertyDetail } from "../../types";

function isPdfUrl(url?: string | null): boolean {
  if (!url) return false;
  return /\.pdf($|\?)/i.test(url);
}

interface ReviewInspectorPaneProps {
  property: PropertyDetail;
  onReviewed: () => void;
}

export function ReviewInspectorPane({ property, onReviewed }: ReviewInspectorPaneProps) {
  const [notes, setNotes] = useState("");
  const [titleVerified, setTitleVerified] = useState(property.title_verified);
  const [titleNotes, setTitleNotes] = useState(property.title_verification_notes ?? "");
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [confirmRejectOpen, setConfirmRejectOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setNotes("");
    setTitleVerified(property.title_verified);
    setTitleNotes(property.title_verification_notes ?? "");
    setConfirmRejectOpen(false);
    setLightboxUrl(null);
    setError("");
  }, [property.id, property.title_verified, property.title_verification_notes]);

  const titleDocResolved = property.title_document_url
    ? resolveMediaUrl(property.title_document_url) ?? property.title_document_url
    : null;
  const hasTitleDoc = Boolean(titleDocResolved);
  const isReviewingPendingEdit = Boolean(
    property.has_pending_edit && (property.status === "published" || property.status === "reserved"),
  );
  const pendingDiffEntries =
    property.has_pending_edit && property.pending_edit_json
      ? Object.entries(property.pending_edit_json).filter(([field, nextVal]) => {
          const currentVal = (property as unknown as Record<string, unknown>)[field];
          return JSON.stringify(currentVal ?? null) !== JSON.stringify(nextVal ?? null);
        })
      : [];

  async function submitDecision(decision: "approve" | "request_changes" | "reject") {
    if ((decision === "request_changes" || decision === "reject") && !notes.trim()) {
      setError(
        decision === "reject"
          ? "Please enter a clear reason before permanently rejecting this listing."
          : "Please list the changes required before returning this listing to the creator.",
      );
      return;
    }
    setError("");
    setBusy(true);
    try {
      await propertiesApi.review(property.id, {
        decision,
        notes:
          notes.trim() ||
          (decision === "approve"
            ? titleVerified && hasTitleDoc
              ? "Approved & title verified by Admin."
              : "Approved by Admin."
            : ""),
        title_verified: hasTitleDoc ? titleVerified : false,
        title_verification_status:
          hasTitleDoc && titleVerified
            ? "verified"
            : decision === "reject"
              ? "rejected"
              : "unverified",
        title_verification_notes: titleNotes.trim() || undefined,
      });
      setNotes("");
      setConfirmRejectOpen(false);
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
            <TitleBadge
              docType={property.title_document_type}
              verified={titleVerified}
              verificationStatus={
                hasTitleDoc && titleVerified
                  ? "verified"
                  : property.title_verification_status ?? "unverified"
              }
            />
            {property.has_pending_edit && (
              <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800">
                Pending Live Edit
              </span>
            )}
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
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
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

      {pendingDiffEntries.length > 0 && (
        <div className="space-y-2.5 rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-950">
              Pending Edit Comparison
            </p>
            <p className="text-xs text-indigo-900/80">
              This published listing stays live while you review the proposed changes below.
            </p>
          </div>
          <div className="overflow-x-auto rounded-xl border border-indigo-200/80 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-stone/70 text-[11px] uppercase tracking-wider text-ink-muted">
                <tr>
                  <th className="px-3 py-2 font-semibold">Field</th>
                  <th className="px-3 py-2 font-semibold">Current Live</th>
                  <th className="px-3 py-2 font-semibold">Proposed Change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {pendingDiffEntries.map(([field, nextVal]) => {
                  const currentVal = (property as unknown as Record<string, unknown>)[field];
                  return (
                    <tr key={field}>
                      <td className="px-3 py-2 font-mono text-[11px] font-medium text-ink">
                        {field}
                      </td>
                      <td className="max-w-[200px] truncate px-3 py-2 text-ink-muted">
                        {typeof currentVal === "object"
                          ? JSON.stringify(currentVal)
                          : String(currentVal ?? "-")}
                      </td>
                      <td className="max-w-[220px] truncate px-3 py-2 font-medium text-indigo-900">
                        {typeof nextVal === "object"
                          ? JSON.stringify(nextVal)
                          : String(nextVal ?? "-")}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Prominent Title Document Verification Card */}
      <div className="space-y-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/30 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-ink">
              Title Document Verification
            </p>
            <p className="text-xs text-ink-muted">
              Declared document:{" "}
              <strong className="text-ink">
                {titleDocLabel(property.title_document_type)}
              </strong>
            </p>
          </div>
          {titleDocResolved && (
            <div className="flex items-center gap-2">
              {!isPdfUrl(titleDocResolved) && (
                <button
                  type="button"
                  onClick={() => setLightboxUrl(titleDocResolved)}
                  className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-stone"
                >
                  <Maximize2 size={12} /> Zoom Preview
                </button>
              )}
              <a
                href={titleDocResolved}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-stone"
              >
                Open Document <ExternalLink size={12} />
              </a>
            </div>
          )}
        </div>

        {!titleDocResolved ? (
          <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            <ShieldAlert size={15} className="shrink-0 text-amber-700" />
            <span>
              No title document file has been uploaded for this listing. Title verification is disabled until a file is attached.
            </span>
          </div>
        ) : isPdfUrl(titleDocResolved) ? (
          <div className="flex items-center justify-between rounded-xl border border-line bg-white px-3.5 py-3 text-xs">
            <span className="inline-flex items-center gap-2 font-medium text-ink">
              <FileText size={16} className="text-brand" /> PDF Title Document Ready for Inspection
            </span>
            <a
              href={titleDocResolved}
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-brand underline"
            >
              View PDF
            </a>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setLightboxUrl(titleDocResolved)}
            className="group relative block w-full overflow-hidden rounded-xl border border-line bg-white text-left"
          >
            <img
              src={titleDocResolved}
              alt="Uploaded property title document"
              className="max-h-56 w-full object-contain bg-stone/40"
            />
            <span className="absolute right-2 bottom-2 rounded-lg bg-black/75 px-2.5 py-1 text-[11px] font-medium text-white opacity-90 group-hover:opacity-100">
              Click to zoom
            </span>
          </button>
        )}

        <div className="grid gap-3 pt-1 sm:grid-cols-2 sm:items-center">
          <label
            className={`flex items-center gap-2 text-xs font-medium ${
              hasTitleDoc ? "cursor-pointer text-ink" : "cursor-not-allowed text-ink-faint"
            }`}
          >
            <input
              type="checkbox"
              disabled={!hasTitleDoc}
              checked={hasTitleDoc ? titleVerified : false}
              onChange={(e) => setTitleVerified(e.target.checked)}
              className="h-4 w-4 accent-emerald-600"
            />
            Mark Title Document Verified
          </label>
          <input
            type="text"
            value={titleNotes}
            onChange={(e) => setTitleNotes(e.target.value)}
            placeholder="Title verification note (optional)..."
            className="input-field py-1.5 text-xs"
          />
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-3 rounded-2xl border border-line bg-white p-4 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Property Description
          </p>
          <p className="text-ink-muted">{property.description || property.summary}</p>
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
            <CheckCircle2 size={15} />{" "}
            {isReviewingPendingEdit ? "Approve & Apply Live Edits" : "Approve & Publish"}
          </button>
          {isReviewingPendingEdit ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => submitDecision("request_changes")}
              title="Discards pending edits while keeping the published listing live"
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
            >
              <FileWarning size={15} /> Decline Pending Edits (Keep Live)
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => submitDecision("request_changes")}
                title="Allows the agent or landlord to edit and resubmit"
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
              >
                <FileWarning size={15} /> Request Changes (Resubmittable)
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (!notes.trim()) {
                    setError("Please enter a clear rejection reason before rejecting.");
                    return;
                  }
                  setConfirmRejectOpen(true);
                }}
                title="Terminal rejection. Listing cannot be resubmitted unless an admin restores it."
                className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-danger hover:bg-red-100 disabled:opacity-50"
              >
                <XCircle size={15} /> Reject Permanently
              </button>
            </>
          )}
        </div>
      </div>

      <Modal
        open={confirmRejectOpen}
        onClose={() => !busy && setConfirmRejectOpen(false)}
        title="Confirm Permanent Rejection"
        subtitle={property.title}
      >
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-ink-muted">
            Rejecting permanently closes this listing so the advertiser cannot edit or resubmit it without an administrator restoring it. Use{" "}
            <strong className="text-ink">Request Changes</strong> instead if they just need to fix details.
          </p>
          <div className="rounded-xl bg-stone/70 p-3 text-xs text-ink">
            <strong>Rejection reason:</strong> {notes}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmRejectOpen(false)}
              className="rounded-xl border border-line px-4 py-2 text-xs font-medium text-ink-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void submitDecision("reject")}
              className="rounded-xl bg-danger px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              {busy ? "Rejecting..." : "Confirm Permanent Reject"}
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(lightboxUrl)}
        onClose={() => setLightboxUrl(null)}
        title="Title Document Preview"
        subtitle={titleDocLabel(property.title_document_type)}
        maxWidthClass="max-w-3xl"
      >
        {lightboxUrl && (
          <div className="space-y-3">
            <img
              src={lightboxUrl}
              alt="Title document enlarged"
              className="max-h-[70vh] w-full rounded-xl bg-stone object-contain"
            />
            <div className="flex justify-end">
              <a
                href={lightboxUrl}
                target="_blank"
                rel="noreferrer"
                className="btn-tertiary px-3.5 py-2 text-xs"
              >
                Open Original <ExternalLink size={12} />
              </a>
            </div>
          </div>
        )}
      </Modal>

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

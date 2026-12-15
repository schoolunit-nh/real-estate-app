import { useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, FileText, Maximize2, ShieldAlert, ShieldCheck, XCircle } from "lucide-react";
import { Link } from "react-router-dom";
import { Combobox, EmptyState, GlassBentoCard, Modal, PageHeader, StatusPill, type ComboboxOption } from "../../components/ui";
import { kycApi, resolveMediaUrl, type KycSubmission } from "../../lib/api";
import { formatDateTime } from "../../lib/format";

function isPdfUrl(url?: string | null): boolean {
  return Boolean(url && /\.pdf($|\?)/i.test(url));
}

const FILTER_OPTS: ComboboxOption[] = [
  { value: "", label: "All KYC Submissions" },
  { value: "pending_manual_review", label: "Pending Manual Review" },
  { value: "verified", label: "Verified" },
  { value: "rejected", label: "Rejected" },
];

export function AdminKycQueuePage() {
  const [statusFilter, setStatusFilter] = useState("pending_manual_review");
  const [items, setItems] = useState<KycSubmission[]>([]);
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});
  const [lightbox, setLightbox] = useState<{ url: string; label: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  function load() {
    setError("");
    kycApi
      .listAdminQueue(statusFilter || undefined)
      .then(setItems)
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load KYC queue"));
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  async function handleReview(id: string, decision: "approve" | "reject") {
    const notes = (notesMap[id] ?? "").trim();
    if (decision === "reject" && !notes) {
      setError("Please enter a rejection reason before rejecting.");
      return;
    }
    setError("");
    setBusyId(id);
    try {
      await kycApi.review(id, { decision, notes });
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to review KYC submission");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeader
        title="Advertiser KYC"
        description="Verify landlord and agent identities."
        actions={
          <div className="w-full sm:w-56">
            <Combobox options={FILTER_OPTS} value={statusFilter} onChange={setStatusFilter} />
          </div>
        }
      />

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-danger">
          {error}
        </div>
      )}

      {items.length === 0 ? (
        <EmptyState
          variant="queue"
          title={statusFilter ? "No KYC submissions in this stage" : "No KYC submissions yet"}
          description={
            statusFilter
              ? "Switch back to all KYC submissions or check the property review queue."
              : "Identity verification requests from landlords and agents will appear here."
          }
          action={
            statusFilter ? (
              <button
                type="button"
                onClick={() => setStatusFilter("")}
                className="btn-primary px-4 py-2 text-xs"
              >
                Show All Submissions
              </button>
            ) : (
              <Link to="/admin/review-queue" className="btn-primary px-4 py-2 text-xs">
                Review Listings Queue
              </Link>
            )
          }
          secondaryAction={
            statusFilter ? (
              <Link to="/admin/review-queue" className="btn-tertiary px-4 py-2 text-xs">
                Review Listings Queue
              </Link>
            ) : (
              <Link to="/admin" className="btn-tertiary px-4 py-2 text-xs">
                Admin Overview
              </Link>
            )
          }
        />
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <GlassBentoCard key={item.id} className="space-y-4 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold text-ink">{item.user_name || item.user_id}</h2>
                    <StatusPill status={item.status} />
                  </div>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    {item.user_email} · <span className="capitalize">{item.user_role}</span>
                    {item.business_name ? ` · ${item.business_name}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {item.id_type === "nin" ? (
                    item.nin_verified_by_provider ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-800">
                        <ShieldCheck size={12} /> Mono NIN Verified
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] font-semibold text-amber-900">
                        <ShieldAlert size={12} /> Manual Review: NIN Not Auto-Verified
                      </span>
                    )
                  ) : (
                    <span className="rounded-full border border-line bg-stone px-3 py-1 text-[11px] font-medium text-ink">
                      {item.verification_source === "mono" ? "Mono Verified" : "Manual Review"}
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 rounded-2xl bg-stone/60 p-3.5 text-xs text-ink-muted sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  ID Type: <strong className="uppercase text-ink">{item.id_type.replace("_", " ")}</strong>
                </div>
                <div>
                  Masked No: <strong className="font-mono text-ink">{item.id_number_masked}</strong>
                </div>
                <div>
                  Submitted: <strong className="text-ink">{new Date(item.submitted_at).toLocaleDateString()}</strong>
                </div>
                {item.provider_reference && (
                  <div className="truncate">
                    Provider Ref: <strong className="font-mono text-ink">{item.provider_reference}</strong>
                  </div>
                )}
              </div>

              {item.provider_error && (
                <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  <strong>Provider lookup note:</strong> {item.provider_error}
                </p>
              )}

              {/* Side-by-side ID Document & Live Selfie Previews */}
              {(() => {
                const docUrl = resolveMediaUrl(item.id_document_url) ?? item.id_document_url;
                const selfieUrl = item.selfie_url ? resolveMediaUrl(item.selfie_url) ?? item.selfie_url : null;
                return (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-2 rounded-2xl border border-line bg-white p-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-ink">Government ID / CAC Document</span>
                        <a
                          href={docUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-brand hover:underline"
                        >
                          Open <ExternalLink size={11} />
                        </a>
                      </div>
                      {isPdfUrl(docUrl) ? (
                        <div className="flex h-36 items-center justify-center rounded-xl bg-stone/60 text-xs text-ink-muted">
                          <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                            <FileText size={15} /> PDF Document
                          </span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setLightbox({ url: docUrl, label: "Government ID Document" })}
                          className="group relative block w-full overflow-hidden rounded-xl bg-stone/50"
                        >
                          <img
                            src={docUrl}
                            alt="Submitted government ID"
                            className="h-36 w-full object-contain"
                          />
                          <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-black/70 px-2 py-0.5 text-[10px] text-white">
                            <Maximize2 size={10} /> Zoom
                          </span>
                        </button>
                      )}
                    </div>

                    <div className="space-y-2 rounded-2xl border border-line bg-white p-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-ink">Live Selfie</span>
                        {selfieUrl && (
                          <a
                            href={selfieUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-brand hover:underline"
                          >
                            Open <ExternalLink size={11} />
                          </a>
                        )}
                      </div>
                      {selfieUrl ? (
                        <button
                          type="button"
                          onClick={() => setLightbox({ url: selfieUrl, label: "Advertiser Live Selfie" })}
                          className="group relative block w-full overflow-hidden rounded-xl bg-stone/50"
                        >
                          <img
                            src={selfieUrl}
                            alt="Submitted advertiser selfie"
                            className="h-36 w-full object-contain"
                          />
                          <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-black/70 px-2 py-0.5 text-[10px] text-white">
                            <Maximize2 size={10} /> Zoom
                          </span>
                        </button>
                      ) : (
                        <div className="flex h-36 items-center justify-center rounded-xl border border-dashed border-line-strong bg-stone/40 text-xs text-ink-faint">
                          No selfie submitted
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {(item.review_notes || item.reviewed_at) && item.status !== "pending_manual_review" && (
                <div className="rounded-xl bg-stone/60 px-3.5 py-2.5 text-xs text-ink-muted">
                  {item.reviewed_at && (
                    <span className="block text-[11px] text-ink-faint">
                      Reviewed {formatDateTime(item.reviewed_at)}
                    </span>
                  )}
                  {item.review_notes && <p className="mt-0.5 text-ink">{item.review_notes}</p>}
                </div>
              )}

              {item.status === "pending_manual_review" && (
                <div className="space-y-3 border-t border-line pt-3">
                  <input
                    type="text"
                    value={notesMap[item.id] ?? ""}
                    onChange={(e) => setNotesMap((prev) => ({ ...prev, [item.id]: e.target.value }))}
                    placeholder="Admin review notes (required for rejection)..."
                    className="input-field min-h-[40px]"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => handleReview(item.id, "approve")}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <CheckCircle2 size={14} /> Approve KYC
                    </button>
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => handleReview(item.id, "reject")}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      <XCircle size={14} /> Reject KYC
                    </button>
                  </div>
                </div>
              )}
            </GlassBentoCard>
          ))}
        </div>
      )}
      <Modal
        open={Boolean(lightbox)}
        onClose={() => setLightbox(null)}
        title={lightbox?.label ?? "Document Preview"}
        maxWidthClass="max-w-3xl"
      >
        {lightbox && (
          <img
            src={lightbox.url}
            alt={lightbox.label}
            className="max-h-[70vh] w-full rounded-xl bg-stone object-contain"
          />
        )}
      </Modal>
    </div>
  );
}


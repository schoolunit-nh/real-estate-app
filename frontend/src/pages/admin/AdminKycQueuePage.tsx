import { useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, XCircle } from "lucide-react";
import { Combobox, GlassBentoCard, StatusPill, type ComboboxOption } from "../../components/ui";
import { kycApi, resolveMediaUrl, type KycSubmission } from "../../lib/api";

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
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink">Advertiser KYC Queue</h1>
          <p className="text-sm text-ink-muted">
            Review advertiser identity submissions when Mono automated lookup falls back to manual review.
          </p>
        </div>
        <div className="w-full sm:w-56">
          <Combobox options={FILTER_OPTS} value={statusFilter} onChange={setStatusFilter} />
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-danger">
          {error}
        </div>
      )}

      {items.length === 0 ? (
        <GlassBentoCard className="p-8 text-center text-sm text-ink-muted">
          No KYC submissions match this filter.
        </GlassBentoCard>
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
                <span className="rounded-full border border-line bg-stone px-3 py-1 text-[11px] font-medium text-ink">
                  {item.verification_source === "mono" ? "Mono Verified" : "Manual Fallback"}
                </span>
              </div>

              <div className="grid gap-2 rounded-2xl bg-stone/60 p-3.5 text-xs text-ink-muted sm:grid-cols-3">
                <div>
                  ID Type: <strong className="uppercase text-ink">{item.id_type.replace("_", " ")}</strong>
                </div>
                <div>
                  Masked No: <strong className="font-mono text-ink">{item.id_number_masked}</strong>
                </div>
                <div>
                  Submitted: <strong className="text-ink">{new Date(item.submitted_at).toLocaleDateString()}</strong>
                </div>
              </div>

              {item.provider_error && (
                <p className="text-xs text-amber-800">
                  <strong>Mono fallback note:</strong> {item.provider_error}
                </p>
              )}

              <div className="flex flex-wrap gap-2">
                <a
                  href={resolveMediaUrl(item.id_document_url) ?? item.id_document_url}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-secondary px-3.5 py-2 text-xs"
                >
                  Open ID Document <ExternalLink size={12} />
                </a>
                {item.selfie_url && (
                  <a
                    href={resolveMediaUrl(item.selfie_url) ?? item.selfie_url}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-secondary px-3.5 py-2 text-xs"
                  >
                    Open Selfie <ExternalLink size={12} />
                  </a>
                )}
              </div>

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
    </div>
  );
}


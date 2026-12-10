import { useEffect, useState } from "react";
import { Clock, FileUp, ShieldAlert, ShieldCheck, ShieldX } from "lucide-react";
import { Combobox, GlassBentoCard, StatusPill, type ComboboxOption } from "../../components/ui";
import { kycApi, resolveMediaUrl, uploadsApi, type KycSubmission } from "../../lib/api";

const ID_TYPE_OPTIONS: ComboboxOption[] = [
  { value: "nin", label: "National Identification Number (NIN)" },
  { value: "bvn", label: "Bank Verification Number (BVN)" },
  { value: "passport", label: "International Passport" },
  { value: "drivers_license", label: "Driver's License" },
  { value: "cac", label: "CAC Business Registration" },
];

export function StudioKycPage() {
  const [current, setCurrent] = useState<KycSubmission | null>(null);
  const [loading, setLoading] = useState(true);
  const [idType, setIdType] = useState<KycSubmission["id_type"]>("nin");
  const [idNumber, setIdNumber] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [idDocumentUrl, setIdDocumentUrl] = useState("");
  const [selfieUrl, setSelfieUrl] = useState("");
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    kycApi
      .getMe()
      .then(setCurrent)
      .catch(() => { })
      .finally(() => setLoading(false));
  }, []);

  async function handleFileUpload(file: File, target: "doc" | "selfie") {
    setError("");
    setUploadingDoc(true);
    try {
      const res = await uploadsApi.uploadFile(file);
      if (target === "doc") setIdDocumentUrl(res.url);
      else setSelfieUrl(res.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploadingDoc(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const created = await kycApi.submit({
        id_type: idType,
        id_number: idNumber.trim(),
        id_document_url: idDocumentUrl,
        selfie_url: selfieUrl || undefined,
        business_name: businessName.trim() || undefined,
      });
      setCurrent(created);
      setIdNumber("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "KYC submission failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-ink">Advertiser Identity Verification (KYC)</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Identity verification is separate from property title documents. Verified advertisers receive a trust badge on JajaRent.com.
        </p>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-danger">
          {error}
        </div>
      )}

      {loading ? (
        <div className="skeleton-shimmer h-48 rounded-3xl" />
      ) : current && (
        <GlassBentoCard className="space-y-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {current.status === "verified" ? (
                <ShieldCheck size={18} className="text-emerald-600" />
              ) : current.status === "rejected" ? (
                <ShieldX size={18} className="text-danger" />
              ) : (
                <Clock size={18} className="text-amber-600" />
              )}
              <h2 className="text-sm font-semibold text-ink">Current KYC Status</h2>
            </div>
            <StatusPill status={current.status} />
          </div>

          {current.status === "pending_manual_review" && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
              <p className="font-semibold">Manual Review in Progress - Wait up to 3 Business Days</p>
              <p className="mt-1 leading-relaxed">
                {current.notice ||
                  "Automated identity check could not be completed. Your documents are with our compliance team - please allow up to 3 business days for verification."}
              </p>
            </div>
          )}

          {current.status === "rejected" && current.review_notes && (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-900">
              <p className="font-semibold">Rejection Reason</p>
              <p className="mt-1">{current.review_notes}</p>
            </div>
          )}

          <div className="grid gap-2 text-xs text-ink-muted sm:grid-cols-3">
            <div>
              <span className="text-ink-faint">ID Type:</span>{" "}
              <strong className="uppercase text-ink">{current.id_type.replace("_", " ")}</strong>
            </div>
            <div>
              <span className="text-ink-faint">ID Number:</span>{" "}
              <strong className="font-mono text-ink">{current.id_number_masked}</strong>
            </div>
            <div>
              <span className="text-ink-faint">Source:</span>{" "}
              <strong className="text-ink">
                {current.verification_source === "mono" ? "Mono Instant Check" : "Manual Admin Review"}
              </strong>
            </div>
          </div>

          {current.id_document_url && (
            <a
              href={resolveMediaUrl(current.id_document_url) ?? current.id_document_url}
              target="_blank"
              rel="noreferrer"
              className="inline-block text-xs font-medium text-ink underline"
            >
              View uploaded ID document
            </a>
          )}
        </GlassBentoCard>
      )}

      {(!current || current.status === "rejected") && (
        <GlassBentoCard className="p-6">
          <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-line bg-stone/60 p-3.5 text-xs text-ink-muted">
            <ShieldAlert size={16} className="mt-0.5 shrink-0 text-ink" />
            <p>
              We first run an automated identity check via <strong>Mono</strong>. If automated lookup is unavailable or inconclusive, your submission automatically enters manual admin review (<strong>up to 3 business days</strong>).
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-ink">Identity Document Type</span>
                <Combobox
                  options={ID_TYPE_OPTIONS}
                  value={idType}
                  onChange={(v) => setIdType(v as KycSubmission["id_type"])}
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-ink">ID Number</span>
                <input
                  type="text"
                  required
                  value={idNumber}
                  onChange={(e) => setIdNumber(e.target.value)}
                  placeholder="Enter NIN / BVN / Passport No."
                  className="input-field min-h-[44px]"
                />
              </label>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-ink">Agency or Business Name (optional)</span>
              <input
                type="text"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="e.g., Lagos Prime Realty Ltd"
                className="input-field min-h-[44px]"
              />
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-ink">Government ID / CAC Scan *</span>
                <label className="flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-line-strong bg-stone/50 px-4 py-3 text-xs font-medium text-ink hover:bg-stone">
                  <FileUp size={15} />
                  {uploadingDoc ? "Uploading..." : idDocumentUrl ? "ID Uploaded ✓ (Replace)" : "Upload ID Scan"}
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleFileUpload(f, "doc");
                    }}
                  />
                </label>
              </div>

              <div className="space-y-1.5">
                <span className="text-xs font-medium text-ink">Selfie / Portrait (optional)</span>
                <label className="flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-line-strong bg-stone/50 px-4 py-3 text-xs font-medium text-ink hover:bg-stone">
                  <FileUp size={15} />
                  {selfieUrl ? "Selfie Uploaded ✓ (Replace)" : "Upload Selfie"}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleFileUpload(f, "selfie");
                    }}
                  />
                </label>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || uploadingDoc || !idDocumentUrl || !idNumber.trim()}
              className="btn-primary min-h-[44px] w-full py-3 text-sm sm:w-auto sm:px-6"
            >
              {submitting ? "Verifying via Mono..." : "Submit Identity Verification"}
            </button>
          </form>
        </GlassBentoCard>
      )}
    </div>
  );
}


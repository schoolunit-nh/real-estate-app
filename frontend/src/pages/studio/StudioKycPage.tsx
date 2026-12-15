import { useEffect, useState } from "react";
import { Clock, FileUp, ShieldCheck, ShieldX } from "lucide-react";
import { Combobox, GlassBentoCard, PageHeader, StatusPill, type ComboboxOption } from "../../components/ui";
import { kycApi, resolveMediaUrl, uploadsApi, type KycSubmission } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";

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
  const [uploadingSelfie, setUploadingSelfie] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const { refreshUser } = useAuth();

  useEffect(() => {
    kycApi
      .getMe()
      .then(setCurrent)
      .catch(() => { })
      .finally(() => setLoading(false));
  }, []);

  async function handleFileUpload(file: File, target: "doc" | "selfie") {
    setError("");
    if (target === "doc") setUploadingDoc(true);
    else setUploadingSelfie(true);
    try {
      const res = await uploadsApi.uploadFile(file);
      if (target === "doc") setIdDocumentUrl(res.url);
      else setSelfieUrl(res.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      if (target === "doc") setUploadingDoc(false);
      else setUploadingSelfie(false);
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
      // An instant pass lifts test mode right away (badge + banner).
      if (created.status === "verified") void refreshUser();
    } catch (err) {
      setError(err instanceof Error ? err.message : "KYC submission failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4 sm:space-y-6">
      <PageHeader
        title="Identity Verification"
        description="Verify once to take your listings live and get a trust badge."
      />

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
              <h2 className="text-sm font-semibold text-ink">Verification status</h2>
            </div>
            <StatusPill status={current.status} />
          </div>

          {current.status === "pending_manual_review" && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              {current.notice || "We're reviewing your documents. This takes up to 3 business days."}
            </p>
          )}

          {current.status === "verified" && (
            <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
              You're verified. Listings you submit can now be published.
            </p>
          )}

          {current.status === "rejected" && current.review_notes && (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-900">
              <p className="font-semibold">What needs fixing</p>
              <p className="mt-1">{current.review_notes}</p>
            </div>
          )}

          <div className="grid gap-2 text-xs text-ink-muted sm:grid-cols-2">
            <div>
              <span className="text-ink-faint">ID type:</span>{" "}
              <strong className="uppercase text-ink">{current.id_type.replace("_", " ")}</strong>
            </div>
            <div>
              <span className="text-ink-faint">ID number:</span>{" "}
              <strong className="font-mono text-ink">{current.id_number_masked}</strong>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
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
            {current.selfie_url && (
              <div className="flex items-center gap-2.5">
                <img
                  src={resolveMediaUrl(current.selfie_url) ?? current.selfie_url}
                  alt="Submitted selfie"
                  className="h-10 w-10 rounded-full border border-line object-cover"
                />
                <a
                  href={resolveMediaUrl(current.selfie_url) ?? current.selfie_url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-medium text-ink underline"
                >
                  View submitted selfie
                </a>
              </div>
            )}
          </div>
        </GlassBentoCard>
      )}

      {(!current || current.status === "rejected") && (
        <GlassBentoCard className="p-6">
          <p className="mb-4 flex items-center gap-2 text-xs text-ink-muted">
            <Clock size={14} className="shrink-0 text-ink-faint" />
            Verification takes up to 3 business days.
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-ink">Document type</span>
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
              <span className="text-xs font-medium text-ink">Agency or business name (optional)</span>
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
                <span className="text-xs font-medium text-ink">Government ID or CAC scan</span>
                <label className="flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-line-strong bg-stone/50 px-4 py-3 text-xs font-medium text-ink hover:bg-stone">
                  <FileUp size={15} />
                  {uploadingDoc ? "Uploading ID..." : idDocumentUrl ? "ID Uploaded (Replace)" : "Upload ID Scan"}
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
                {idDocumentUrl && !/\.pdf($|\?)/i.test(idDocumentUrl) && (
                  <img
                    src={resolveMediaUrl(idDocumentUrl) ?? idDocumentUrl}
                    alt="Uploaded ID preview"
                    className="h-24 w-full rounded-xl border border-line bg-stone/40 object-contain"
                  />
                )}
              </div>

              <div className="space-y-1.5">
                <span className="text-xs font-medium text-ink">Selfie (optional)</span>
                <label className="flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-line-strong bg-stone/50 px-4 py-3 text-xs font-medium text-ink hover:bg-stone">
                  <FileUp size={15} />
                  {uploadingSelfie ? "Uploading Selfie..." : selfieUrl ? "Selfie Uploaded (Replace)" : "Upload Selfie"}
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleFileUpload(f, "selfie");
                    }}
                  />
                </label>
                {selfieUrl && (
                  <img
                    src={resolveMediaUrl(selfieUrl) ?? selfieUrl}
                    alt="Uploaded selfie preview"
                    className="h-24 w-full rounded-xl border border-line bg-stone/40 object-contain"
                  />
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || uploadingDoc || uploadingSelfie || !idDocumentUrl || !idNumber.trim()}
              className="btn-primary min-h-[44px] w-full py-3 text-sm sm:w-auto sm:px-6"
            >
              {submitting ? "Submitting..." : "Submit for verification"}
            </button>
          </form>
        </GlassBentoCard>
      )}
    </div>
  );
}


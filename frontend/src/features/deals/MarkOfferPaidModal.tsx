import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Modal } from "../../components/ui";
import { offersApi, uploadsApi } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";
import { formatNaira } from "../../lib/format";
import type { Offer } from "../../types";

interface MarkOfferPaidModalProps {
  offer: Offer | null;
  onClose: () => void;
  onSuccess: () => void;
}

export function MarkOfferPaidModal({ offer, onClose, onSuccess }: MarkOfferPaidModalProps) {
  const { user } = useAuth();
  const isBuyer = user?.role === "customer";
  const [reference, setReference] = useState("");
  const [proofUrl, setProofUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setReference(offer?.payment_reference_note ?? "");
    setProofUrl(offer?.proof_url ?? "");
    setError("");
    setUploading(false);
    setSaving(false);
  }, [offer?.id, offer?.payment_reference_note, offer?.proof_url]);

  if (!offer) return null;

  async function handleFileUpload(file?: File) {
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadsApi.uploadFile(file);
      setProofUrl(res.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!offer) return;
    setError("");
    setSaving(true);
    try {
      await offersApi.updateStatus(offer.id, {
        status: "payment_pending_verification",
        payment_reference_note: reference.trim(),
        proof_url: proofUrl || undefined,
      });
      onSuccess();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit payment proof");
    } finally {
      setSaving(false);
    }
  }

  const totalAmount =
    offer.offered_amount_ngn +
    (offer.agency_fee_ngn ?? 0) +
    (offer.legal_fee_ngn ?? 0) +
    (offer.caution_fee_ngn ?? 0) +
    (offer.service_charge_ngn ?? 0);

  return (
    <Modal
      open={Boolean(offer)}
      onClose={onClose}
      title={isBuyer ? "Submit Bank Transfer Proof" : "Record Offline Payment Proof"}
      subtitle={`${offer.property?.title ?? ""} · ${formatNaira(totalAmount)}`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {offer.proof_revision_note && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-700" />
            <div>
              <p className="font-semibold">Admin requested clearer proof</p>
              <p className="mt-0.5 text-amber-800">{offer.proof_revision_note}</p>
            </div>
          </div>
        )}

        <p className="rounded-xl bg-stone/70 px-3 py-2 text-xs text-ink-muted">
          {isBuyer
            ? "JajaRent does not process closing funds directly. Transfer directly to the verified recipient, then enter your bank reference and upload your receipt for confirmation."
            : "Record the offline bank transfer reference and receipt so Admin can verify and close this deal."}
        </p>
        <label className="block space-y-1.5">
          <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
            Bank Transfer / Escrow Reference
          </span>
          <input
            type="text"
            required
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder="e.g. GTB-NIP-4410299"
            className="w-full rounded-xl border border-line bg-white px-3.5 py-2.5 font-mono text-sm text-ink"
          />
        </label>

        <label className="block space-y-1.5">
          <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
            Payment Receipt Upload (Optional)
          </span>
          <input
            type="file"
            accept=".jpg,.jpeg,.png,.webp,.pdf"
            onChange={(e) => handleFileUpload(e.target.files?.[0])}
            className="w-full rounded-xl border border-line bg-stone px-3 py-2 text-xs text-ink"
          />
          {uploading && <p className="text-xs text-ink-muted">Uploading receipt...</p>}
          {proofUrl && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-xs text-emerald-800">
              <span className="truncate">Receipt attached</span>
              <a
                href={proofUrl}
                target="_blank"
                rel="noreferrer"
                className="ml-auto shrink-0 font-semibold underline"
              >
                Open file
              </a>
            </div>
          )}
        </label>

        {error && <p className="text-xs text-danger">{error}</p>}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-line px-4 py-2 text-sm text-ink-muted hover:bg-stone"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || uploading}
            className="rounded-xl bg-ink px-5 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            {saving ? "Submitting..." : "Submit Proof for Verification"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

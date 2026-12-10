import { useEffect, useState } from "react";
import { Modal } from "../../components/ui";
import { offersApi, uploadsApi } from "../../lib/api";
import { formatNaira } from "../../lib/format";
import type { Offer } from "../../types";

interface MarkOfferPaidModalProps {
  offer: Offer | null;
  onClose: () => void;
  onSuccess: () => void;
}

export function MarkOfferPaidModal({ offer, onClose, onSuccess }: MarkOfferPaidModalProps) {
  const [reference, setReference] = useState("");
  const [proofUrl, setProofUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setReference("");
    setProofUrl("");
    setError("");
    setUploading(false);
    setSaving(false);
  }, [offer?.id]);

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
        payment_reference_note: reference,
        proof_url: proofUrl || undefined,
      });
      onSuccess();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to flag payment");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={Boolean(offer)}
      onClose={onClose}
      title="Flag Offline Payment for Admin Verification"
      subtitle={`${offer.property?.title ?? ""} · ${formatNaira(offer.offered_amount_ngn)}`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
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
          {proofUrl && <p className="text-xs text-emerald-700">Receipt attached: {proofUrl}</p>}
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
            {saving ? "Sending..." : "Send to Admin Ledger"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

import { useState } from "react";
import { CheckCircle2, Clock, ExternalLink, XCircle } from "lucide-react";
import { Combobox, DashCard, StatusPill, type ComboboxOption } from "../../components/ui";
import { offersApi, resolveMediaUrl, transactionsApi } from "../../lib/api";
import { formatNaira } from "../../lib/format";
import type { Offer, PaymentMethod } from "../../types";

const PAYMENT_OPTIONS: ComboboxOption[] = [
  { value: "bank_transfer", label: "Bank Transfer" },
  { value: "escrow", label: "Escrow" },
  { value: "cheque", label: "Certified Cheque" },
  { value: "cash_receipt", label: "Cash Receipt" },
];

interface PendingConfirmationsStripProps {
  offers: Offer[];
  onConfirmed: () => void;
}

export function PendingConfirmationsStrip({ offers, onConfirmed }: PendingConfirmationsStripProps) {
  const [methods, setMethods] = useState<Record<string, PaymentMethod>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  if (offers.length === 0) return null;

  async function handleConfirm(offer: Offer) {
    setError("");
    setBusyId(offer.id);
    try {
      await transactionsApi.confirmOffer(offer.id, {
        payment_method: methods[offer.id] ?? "bank_transfer",
        payment_reference: offer.payment_reference_note || "ADMIN-VERIFIED",
        notes: offer.message,
      });
      onConfirmed();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not finalize transaction");
    } finally {
      setBusyId(null);
    }
  }

  async function handleReject(offer: Offer) {
    if (!window.confirm("Reject this offline payment proof and decline the offer?")) return;
    setError("");
    setBusyId(offer.id);
    try {
      await offersApi.updateStatus(offer.id, { status: "declined" });
      onConfirmed();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reject payment proof");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <DashCard
      title={
        <span className="flex items-center gap-2">
          <Clock size={15} className="shrink-0 text-amber-600" />
          Pending deal confirmations
          <span className="rounded-md bg-chart-2/20 px-1.5 text-[11px] font-semibold text-amber-800">
            {offers.length}
          </span>
        </span>
      }
      subtitle="Verify offline payments before they enter the ledger."
    >
      {error && (
        <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-danger">{error}</div>
      )}
      <div className="grid gap-3 lg:grid-cols-2">
        {offers.map((offer) => {
          const safeProof =
            offer.proof_url && (offer.proof_url.startsWith("/uploads/") || offer.proof_url.startsWith("https://"))
              ? resolveMediaUrl(offer.proof_url)
              : null;
          const busy = busyId === offer.id;
          return (
            <div
              key={offer.id}
              className="flex min-w-0 flex-col gap-3 rounded-xl border border-amber-200/80 bg-amber-50/40 p-3.5 sm:p-4"
            >
              <div className="flex min-w-0 flex-col-reverse items-start gap-2 sm:flex-row sm:justify-between sm:gap-3">
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-semibold break-words text-ink">
                    {offer.property?.title ?? offer.property_id}
                  </p>
                  <p className="text-xs text-ink-muted">
                    Buyer: <strong className="text-ink">{offer.customer?.name}</strong>
                  </p>
                  {offer.customer?.email && (
                    <p className="text-xs break-all text-ink-faint">{offer.customer.email}</p>
                  )}
                  <p className="pt-0.5 font-mono text-xs break-all text-ink-muted">
                    Ref: {offer.payment_reference_note || "No ref provided"} ·{" "}
                    <strong className="text-ink">{formatNaira(offer.offered_amount_ngn)}</strong>
                  </p>
                  {safeProof && (
                    <a
                      href={safeProof}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 pt-1 text-xs font-semibold text-chart-1 underline"
                    >
                      View payment proof <ExternalLink size={12} />
                    </a>
                  )}
                </div>
                <StatusPill status={offer.status} />
              </div>

              <div className="grid gap-2 sm:flex sm:flex-wrap sm:items-center">
                <div className="w-full sm:w-44">
                  <Combobox
                    options={PAYMENT_OPTIONS}
                    value={methods[offer.id] ?? "bank_transfer"}
                    onChange={(v) =>
                      setMethods((prev) => ({
                        ...prev,
                        [offer.id]: (v as PaymentMethod) || "bank_transfer",
                      }))
                    }
                    clearable={false}
                  />
                </div>
                <div className="grid grid-cols-[1fr_auto] gap-2 sm:flex">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleConfirm(offer)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-xs font-medium text-white hover:bg-brand-hover disabled:opacity-50"
                  >
                    <CheckCircle2 size={14} />
                    {busy ? "Finalizing..." : "Finalize to ledger"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleReject(offer)}
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-red-200 bg-white px-3 py-2.5 text-xs font-medium text-danger hover:bg-red-50 disabled:opacity-50"
                  >
                    <XCircle size={14} /> Reject
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </DashCard>
  );
}

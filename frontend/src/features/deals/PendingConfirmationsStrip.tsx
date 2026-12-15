import { useState } from "react";
import { CheckCircle2, Clock, ExternalLink, RotateCcw, XCircle } from "lucide-react";
import { Combobox, CurrencyInput, DashCard, StatusPill, type ComboboxOption } from "../../components/ui";
import { offersApi, resolveMediaUrl, transactionsApi } from "../../lib/api";
import { formatNaira } from "../../lib/format";
import type { Offer, PaymentMethod } from "../../types";

const PAYMENT_OPTIONS: ComboboxOption[] = [
  { value: "bank_transfer", label: "Bank Transfer" },
  { value: "escrow", label: "Escrow" },
  { value: "cheque", label: "Certified Cheque" },
  { value: "cash_receipt", label: "Cash Receipt" },
];

interface OfferEditState {
  reference: string;
  agencyFee: number;
  legalFee: number;
  cautionFee: number;
  serviceCharge: number;
  notes: string;
}

interface PendingConfirmationsStripProps {
  offers: Offer[];
  onConfirmed: () => void;
}

export function PendingConfirmationsStrip({ offers, onConfirmed }: PendingConfirmationsStripProps) {
  const [methods, setMethods] = useState<Record<string, PaymentMethod>>({});
  const [edits, setEdits] = useState<Record<string, OfferEditState>>({});
  const [revisionOfferId, setRevisionOfferId] = useState<string | null>(null);
  const [revisionNote, setRevisionNote] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  if (offers.length === 0) return null;

  function getEdit(offer: Offer): OfferEditState {
    return (
      edits[offer.id] ?? {
        reference: offer.payment_reference_note || "ADMIN-VERIFIED",
        agencyFee: offer.agency_fee_ngn ?? 0,
        legalFee: offer.legal_fee_ngn ?? 0,
        cautionFee: offer.caution_fee_ngn ?? 0,
        serviceCharge: offer.service_charge_ngn ?? 0,
        notes: offer.message ?? "",
      }
    );
  }

  function setOfferEdit(offer: Offer, patch: Partial<OfferEditState>) {
    const current = getEdit(offer);
    setEdits((prev) => ({ ...prev, [offer.id]: { ...current, ...patch } }));
  }

  async function handleConfirm(offer: Offer) {
    const draft = getEdit(offer);
    setError("");
    setBusyId(offer.id);
    try {
      await transactionsApi.confirmOffer(offer.id, {
        payment_method: methods[offer.id] ?? "bank_transfer",
        payment_reference: draft.reference.trim() || offer.payment_reference_note || "ADMIN-VERIFIED",
        agency_fee_ngn: draft.agencyFee,
        legal_fee_ngn: draft.legalFee,
        caution_fee_ngn: draft.cautionFee,
        service_charge_ngn: draft.serviceCharge,
        notes: draft.notes.trim(),
      });
      onConfirmed();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not finalize transaction");
    } finally {
      setBusyId(null);
    }
  }

  async function handleRequestRevision(offer: Offer) {
    if (!revisionNote.trim()) {
      setError("Please explain what proof or clarification is needed.");
      return;
    }
    setError("");
    setBusyId(offer.id);
    try {
      await offersApi.requestProofRevision(offer.id, revisionNote.trim());
      setRevisionOfferId(null);
      setRevisionNote("");
      onConfirmed();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not request proof revision");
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
      subtitle="Verify bank transfer proofs, adjust fees if negotiated, and finalize to the ledger."
    >
      {error && (
        <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-danger">
          {error}
        </div>
      )}
      <div className="grid gap-3 lg:grid-cols-2">
        {offers.map((offer) => {
          const safeProof =
            offer.proof_url &&
            (offer.proof_url.startsWith("/uploads/") || offer.proof_url.startsWith("https://"))
              ? resolveMediaUrl(offer.proof_url)
              : null;
          const draft = getEdit(offer);
          const totalAmount =
            offer.offered_amount_ngn +
            draft.agencyFee +
            draft.legalFee +
            draft.cautionFee +
            draft.serviceCharge;
          const busy = busyId === offer.id;
          const isRevising = revisionOfferId === offer.id;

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
                    {offer.customer?.email ? ` (${offer.customer.email})` : ""}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                    <span className="font-mono font-semibold text-ink">
                      Base: {formatNaira(offer.offered_amount_ngn)}
                    </span>
                    <span className="font-mono text-emerald-800">
                      Total: {formatNaira(totalAmount)}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        offer.partner_confirmed_receipt
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-stone text-ink-muted"
                      }`}
                    >
                      {offer.partner_confirmed_receipt
                        ? "Host confirmed receipt"
                        : "Awaiting host receipt check"}
                    </span>
                  </div>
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

              <div className="grid gap-2 rounded-xl border border-line bg-white p-3 sm:grid-cols-2">
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                    Payment Reference
                  </span>
                  <input
                    type="text"
                    value={draft.reference}
                    onChange={(e) => setOfferEdit(offer, { reference: e.target.value })}
                    className="input-field py-1.5 font-mono text-xs"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                    Agency Fee (NGN)
                  </span>
                  <CurrencyInput
                    min={0}
                    value={draft.agencyFee}
                    onChange={(v) => setOfferEdit(offer, { agencyFee: Number(v) || 0 })}
                    inputClassName="py-1.5 text-xs"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                    Legal Fee (NGN)
                  </span>
                  <CurrencyInput
                    min={0}
                    value={draft.legalFee}
                    onChange={(v) => setOfferEdit(offer, { legalFee: Number(v) || 0 })}
                    inputClassName="py-1.5 text-xs"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                    Caution Deposit (NGN)
                  </span>
                  <CurrencyInput
                    min={0}
                    value={draft.cautionFee}
                    onChange={(v) => setOfferEdit(offer, { cautionFee: Number(v) || 0 })}
                    inputClassName="py-1.5 text-xs"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                    Service Charge (NGN)
                  </span>
                  <CurrencyInput
                    min={0}
                    value={draft.serviceCharge}
                    onChange={(v) => setOfferEdit(offer, { serviceCharge: Number(v) || 0 })}
                    inputClassName="py-1.5 text-xs"
                  />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                    Closing Notes
                  </span>
                  <input
                    type="text"
                    value={draft.notes}
                    onChange={(e) => setOfferEdit(offer, { notes: e.target.value })}
                    placeholder="Ledger notes..."
                    className="input-field py-1.5 text-xs"
                  />
                </label>
              </div>

              {isRevising && (
                <div className="space-y-2 rounded-xl border border-amber-300 bg-white p-3">
                  <input
                    type="text"
                    value={revisionNote}
                    onChange={(e) => setRevisionNote(e.target.value)}
                    placeholder="Tell buyer what clearer transfer proof or ref is needed..."
                    className="input-field py-1.5 text-xs"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setRevisionOfferId(null);
                        setRevisionNote("");
                      }}
                      className="rounded-lg border border-line px-3 py-1.5 text-xs text-ink-muted"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRequestRevision(offer)}
                      className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-50"
                    >
                      Send Back to Buyer
                    </button>
                  </div>
                </div>
              )}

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
                <div className="flex flex-wrap gap-2">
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
                    onClick={() => {
                      setRevisionOfferId(isRevising ? null : offer.id);
                      setRevisionNote("");
                      setError("");
                    }}
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-amber-300 bg-white px-3 py-2.5 text-xs font-medium text-amber-900 hover:bg-amber-50 disabled:opacity-50"
                  >
                    <RotateCcw size={13} /> Request Better Proof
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

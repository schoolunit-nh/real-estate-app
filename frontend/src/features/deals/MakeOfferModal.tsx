import { useMemo, useState } from "react";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Combobox, CurrencyInput, Modal, type ComboboxOption } from "../../components/ui";
import { useFormDraft } from "../../hooks/useFormDraft";
import { offersApi } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";
import { formatNaira } from "../../lib/format";
import type { DealType, PropertyDetail } from "../../types";

const DEAL_OPTIONS: ComboboxOption[] = [
  { value: "purchase", label: "Outright Purchase" },
  { value: "rental", label: "Annual Rental Lease" },
  { value: "shortlet", label: "Shortlet Reservation" },
];

interface MakeOfferModalProps {
  open: boolean;
  onClose: () => void;
  property: PropertyDetail;
  onSuccess: () => void;
}

export function MakeOfferModal({ open, onClose, property, onSuccess }: MakeOfferModalProps) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const expectedType: DealType =
    property.listing_type === "rent"
      ? "rental"
      : property.listing_type === "shortlet"
        ? "shortlet"
        : "purchase";

  const draftInit = useMemo(
    () => ({
      dealType: expectedType as string,
      amount: String(property.price_ngn),
      message: "",
    }),
    [expectedType, property.price_ngn],
  );
  const {
    values: draft,
    setValues: setDraft,
    restored,
    clearDraft,
  } = useFormDraft(`offer:${user?.id ?? "anon"}:${property.id}`, draftInit);
  const dealType = expectedType;
  const amount = draft.amount;
  const message = draft.message;
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [submittedAmount, setSubmittedAmount] = useState<number | null>(null);

  const numericAmount = Number(amount) || 0;
  const askingPrice = property.price_ngn;
  const deltaNgn = numericAmount - askingPrice;
  const deltaPct = askingPrice > 0 ? Math.round((deltaNgn / askingPrice) * 1000) / 10 : 0;
  const effectiveBase = numericAmount > 0 ? numericAmount : askingPrice;

  const agencyFee =
    property.agency_fee_mode === "percent" && (property.agency_fee_pct ?? 0) > 0
      ? Math.round((effectiveBase * (property.agency_fee_pct ?? 0)) / 100)
      : property.agency_fee_ngn;
  const legalFee =
    property.legal_fee_mode === "percent" && (property.legal_fee_pct ?? 0) > 0
      ? Math.round((effectiveBase * (property.legal_fee_pct ?? 0)) / 100)
      : property.legal_fee_ngn;
  const cautionFee =
    property.caution_fee_mode === "percent" && (property.caution_fee_pct ?? 0) > 0
      ? Math.round((effectiveBase * (property.caution_fee_pct ?? 0)) / 100)
      : property.caution_fee_ngn;
  const serviceCharge =
    property.service_charge_mode === "percent" && (property.service_charge_pct ?? 0) > 0
      ? Math.round((effectiveBase * (property.service_charge_pct ?? 0)) / 100)
      : property.service_charge_ngn;

  const ancillaryFees = agencyFee + legalFee + cautionFee + serviceCharge;
  const estimatedTotalOutlay = effectiveBase + ancillaryFees;

  const presets = [
    { label: "Asking price", value: askingPrice },
    { label: "5% below", value: Math.round(askingPrice * 0.95) },
    { label: "10% below", value: Math.round(askingPrice * 0.9) },
  ];

  function handleClose() {
    setSubmittedAmount(null);
    setError("");
    onClose();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const offered = Math.round(Number(amount));
    if (!Number.isFinite(offered) || offered <= 0) {
      setError("Please enter an offer amount greater than ₦0.");
      return;
    }
    setSubmitting(true);
    try {
      await offersApi.create({
        property_id: property.id,
        deal_type: dealType,
        offered_amount_ngn: offered,
        message,
      });
      clearDraft();
      setSubmittedAmount(offered);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit offer");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={submittedAmount !== null ? "Offer Submitted!" : "Make Offer / Reserve Property"}
      subtitle={`${property.title} · Asking ${formatNaira(property.price_ngn)}`}
    >
      {submittedAmount !== null ? (
        <div className="space-y-5">
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-emerald-700" />
              <div>
                <p className="text-sm font-semibold text-emerald-950">
                  Your offer of {formatNaira(submittedAmount)} has been sent
                </p>
                <p className="mt-1 text-xs text-emerald-900/80">
                  The agent and landlord have received your offer and will respond shortly.
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-2 rounded-2xl border border-line bg-stone/50 p-4 text-xs text-ink-muted">
            <p className="font-semibold text-ink">What happens next</p>
            <p>1. Agent / landlord reviews and accepts your offer.</p>
            <p>2. Payment proof is submitted and verified.</p>
            <p>3. Your official purchase/rental receipt appears in your Customer Portal.</p>
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={handleClose}
              className="rounded-xl border border-line px-4 py-2 text-xs font-medium text-ink-muted hover:bg-stone"
            >
              Continue Browsing
            </button>
            <button
              type="button"
              onClick={() => {
                handleClose();
                navigate("/account");
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-5 py-2 text-xs font-medium text-white hover:opacity-90"
            >
              Track Offer in My Portal <ArrowRight size={13} />
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {restored && (
            <div className="flex items-center justify-between rounded-xl bg-stone px-3 py-2 text-[11px] text-ink-muted">
              <span>Draft restored from your previous session.</span>
              <button type="button" onClick={clearDraft} className="font-semibold text-ink underline">
                Clear draft
              </button>
            </div>
          )}
          <Combobox
            label="Deal Type"
            options={DEAL_OPTIONS.filter((o) => o.value === expectedType)}
            value={dealType}
            onChange={() => {}}
            clearable={false}
          />

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="offer-base-amount" className="text-xs font-medium text-ink">
                Your Offered Base Amount (₦)
              </label>
              {numericAmount > 0 && (
                <span
                  className={
                    deltaNgn === 0
                      ? "rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800"
                      : deltaNgn < 0
                        ? "rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800"
                        : "rounded-full bg-stone px-2.5 py-0.5 text-[11px] font-medium text-ink"
                  }
                >
                  {deltaNgn === 0
                    ? "Matches asking price"
                    : deltaNgn < 0
                      ? `${Math.abs(deltaPct)}% below asking`
                      : `+${deltaPct}% above asking`}
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {presets.map((preset) => {
                const isSelected = numericAmount === preset.value;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, amount: String(preset.value) }))}
                    className={
                      isSelected
                        ? "rounded-lg border border-ink bg-ink px-2.5 py-1 text-xs font-medium text-white"
                        : "rounded-lg border border-line bg-stone/70 px-2.5 py-1 text-xs font-medium text-ink-muted transition-colors hover:border-line-strong hover:text-ink"
                    }
                  >
                    {preset.label} ·{" "}
                    <span className="font-mono tabular-nums">{formatNaira(preset.value, true)}</span>
                  </button>
                );
              })}
            </div>

            <CurrencyInput
              id="offer-base-amount"
              min={1000}
              required
              allowEmpty
              value={numericAmount || ""}
              onChange={(nextVal) =>
                setDraft((prev) => ({
                  ...prev,
                  amount: nextVal !== "" ? String(nextVal) : "",
                }))
              }
            />

            <div className="space-y-1.5 rounded-xl border border-line bg-stone/60 px-3.5 py-3 text-xs">
              <div className="flex items-center justify-between text-ink-muted">
                <span>Base Offer Amount</span>
                <span className="font-mono tabular-nums text-ink">{formatNaira(effectiveBase)}</span>
              </div>
              {agencyFee > 0 && (
                <div className="flex items-center justify-between text-ink-muted">
                  <span>
                    Agency Fee
                    {property.agency_fee_mode === "percent" && property.agency_fee_pct
                      ? ` (${property.agency_fee_pct}% of offer)`
                      : ""}
                  </span>
                  <span className="font-mono tabular-nums text-ink">{formatNaira(agencyFee)}</span>
                </div>
              )}
              {legalFee > 0 && (
                <div className="flex items-center justify-between text-ink-muted">
                  <span>
                    Legal / Agreement Fee
                    {property.legal_fee_mode === "percent" && property.legal_fee_pct
                      ? ` (${property.legal_fee_pct}% of offer)`
                      : ""}
                  </span>
                  <span className="font-mono tabular-nums text-ink">{formatNaira(legalFee)}</span>
                </div>
              )}
              {cautionFee > 0 && (
                <div className="flex items-center justify-between text-ink-muted">
                  <span>
                    Caution / Security Deposit
                    {property.caution_fee_mode === "percent" && property.caution_fee_pct
                      ? ` (${property.caution_fee_pct}% of offer)`
                      : ""}
                  </span>
                  <span className="font-mono tabular-nums text-ink">{formatNaira(cautionFee)}</span>
                </div>
              )}
              {serviceCharge > 0 && (
                <div className="flex items-center justify-between text-ink-muted">
                  <span>
                    Service Charge
                    {property.service_charge_mode === "percent" && property.service_charge_pct
                      ? ` (${property.service_charge_pct}% of offer)`
                      : ""}
                  </span>
                  <span className="font-mono tabular-nums text-ink">
                    {formatNaira(serviceCharge)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between border-t border-line/70 pt-1.5 font-medium text-ink">
                <span>
                  Est. Total Initial Outlay {ancillaryFees > 0 ? "(incl. fees)" : ""}
                </span>
                <span className="font-mono text-sm font-semibold tabular-nums text-ink">
                  {formatNaira(estimatedTotalOutlay)}
                </span>
              </div>
            </div>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-ink">
              Terms &amp; Notes for Agent / Landlord{" "}
              <span className="font-normal text-ink-faint">(Optional)</span>
            </span>
            <textarea
              rows={3}
              value={message}
              onChange={(e) => setDraft((prev) => ({ ...prev, message: e.target.value }))}
              placeholder="Share proposed payment timeline, move-in date, or legal review note..."
              className="input-field"
            />
          </label>

          {error && <p className="text-xs text-danger">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={handleClose}
              className="btn-tertiary px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="btn-primary px-5 py-2 text-sm"
            >
              {submitting ? "Submitting..." : "Submit Offer"}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

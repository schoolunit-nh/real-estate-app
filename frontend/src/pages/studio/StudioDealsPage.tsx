import { useCallback, useEffect, useState } from "react";
import { Calendar, Check, Clock, Flag, HandCoins, Star, X } from "lucide-react";
import { Link } from "react-router-dom";
import { CurrencyInput, EmptyState, GlassBentoCard, Modal, PageHeader, StatusPill } from "../../components/ui";
import { MarkOfferPaidModal } from "../../features/deals";
import { inspectionsApi, offersApi, reviewsApi, type ReviewItem } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";
import { formatDateTime, formatNaira } from "../../lib/format";
import type { Inspection, Offer } from "../../types";

export function StudioDealsPage() {
  const { user } = useAuth();
  const [offers, setOffers] = useState<Offer[]>([]);
  const [inspections, setInspections] = useState<Inspection[]>([]);
  const [agentReviews, setAgentReviews] = useState<ReviewItem[]>([]);
  const [payingOffer, setPayingOffer] = useState<Offer | null>(null);
  const [counterOffer, setCounterOffer] = useState<Offer | null>(null);
  const [counterAmount, setCounterAmount] = useState<number | undefined>(undefined);
  const [counterMessage, setCounterMessage] = useState("");
  const [proposingInsp, setProposingInsp] = useState<Inspection | null>(null);
  const [proposedDateTime, setProposedDateTime] = useState("");
  const [proposedNote, setProposedNote] = useState("");
  const [cancellingInsp, setCancellingInsp] = useState<Inspection | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelIsNoShow, setCancelIsNoShow] = useState(false);
  const [noShowParty, setNoShowParty] = useState<"host" | "customer">("customer");
  const [disputingReview, setDisputingReview] = useState<ReviewItem | null>(null);
  const [disputeReason, setDisputeReason] = useState("");
  const [decliningInsp, setDecliningInsp] = useState<Inspection | null>(null);
  const [declineReason, setDeclineReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const [sectionLimits, setSectionLimits] = useState({ offers: 5, inspections: 5, reviews: 5 });
  const bumpLimit = (key: "offers" | "inspections" | "reviews") =>
    setSectionLimits((prev) => ({ ...prev, [key]: prev[key] + 10 }));

  const load = useCallback(() => {
    offersApi.list().then(setOffers).catch(() => {});
    inspectionsApi.list().then(setInspections).catch(() => {});
    if (user) {
      reviewsApi.listMyAgentReviews().then(setAgentReviews).catch(() => {});
    }
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeader title="Offers & Viewings" description="Respond to offers and viewing requests." />

      {toast && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
          {toast}
        </div>
      )}
      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-danger">
          {error}
        </div>
      )}

      <GlassBentoCard title={`Incoming Customer Offers (${offers.length})`} icon={<HandCoins size={15} />}>
        <div className="space-y-3">
          {offers.length === 0 ? (
            <EmptyState
              compact
              variant="deals"
              title="No customer offers received yet"
              description="When buyers or tenants submit an offer or reservation on your live listings, you can accept or counter here."
              action={
                <Link to="/studio/properties" className="btn-primary px-4 py-2 text-xs">
                  View My Listings
                </Link>
              }
              secondaryAction={
                <Link to="/messages" className="btn-tertiary px-4 py-2 text-xs">
                  Open Messages
                </Link>
              }
            />
          ) : (
            <>
              {offers.slice(0, sectionLimits.offers).map((offer) => (
              <div
                key={offer.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-line bg-white/80 p-4 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill status={offer.status} />
                    <span className="font-mono text-sm font-semibold text-ink">
                      {formatNaira(offer.offered_amount_ngn)}
                    </span>
                    {offer.status === "countered" && offer.counter_amount_ngn && (
                      <span className="rounded-md bg-amber-50 px-2 py-0.5 font-mono text-xs font-semibold text-amber-900">
                        Countered: {formatNaira(offer.counter_amount_ngn)}
                      </span>
                    )}
                  </div>
                  {offer.property?.slug ? (
                    <Link
                      to={`/properties/${offer.property.slug}`}
                      className="mt-1 inline-block text-sm font-medium text-ink hover:text-brand hover:underline"
                    >
                      {offer.property.title}
                    </Link>
                  ) : (
                    <p className="mt-1 text-sm font-medium text-ink">{offer.property?.title}</p>
                  )}
                  <p className="text-xs text-ink-muted">
                    Customer: {offer.customer?.name} ({offer.customer?.phone || offer.customer?.email})
                  </p>
                  {offer.message && <p className="mt-1 text-xs text-ink-faint">&ldquo;{offer.message}&rdquo;</p>}
                  {offer.status === "accepted" && (
                    <p className="mt-1 text-xs text-amber-800">
                      Awaiting buyer bank transfer proof, or record an offline settlement below.
                    </p>
                  )}
                  {offer.status === "countered" && (
                    <p className="mt-1 text-xs text-ink-muted">
                      Waiting for buyer response
                      {offer.counter_message ? `: "${offer.counter_message}"` : "."}
                    </p>
                  )}
                  {offer.status === "payment_pending_verification" && (
                    <div className="mt-2 space-y-1 rounded-xl border border-line bg-stone/60 px-3 py-2 text-xs">
                      <p className="text-ink-muted">
                        Transfer Ref:{" "}
                        <strong className="font-mono text-ink">
                          {offer.payment_reference_note || "Submitted"}
                        </strong>
                      </p>
                      {offer.proof_url && (
                        <a
                          href={offer.proof_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-block font-medium text-ink underline"
                        >
                          View Buyer Receipt
                        </a>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {offer.status === "submitted" && (
                    <>
                      <button
                        type="button"
                        onClick={async () => {
                          setError("");
                          try {
                            await offersApi.updateStatus(offer.id, { status: "accepted" });
                            setToast("Offer accepted. Buyer can now submit transfer proof.");
                            load();
                          } catch (err) {
                            setError(err instanceof Error ? err.message : "Could not accept offer");
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-full bg-ink px-3.5 py-1.5 text-xs font-medium text-white"
                      >
                        <Check size={12} /> Accept Offer
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCounterOffer(offer);
                          setCounterAmount(offer.offered_amount_ngn);
                          setCounterMessage("");
                          setError("");
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-3.5 py-1.5 text-xs font-medium text-ink hover:bg-stone"
                      >
                        Counter Offer
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setError("");
                          try {
                            await offersApi.updateStatus(offer.id, { status: "declined" });
                            setToast("Offer declined.");
                            load();
                          } catch (err) {
                            setError(err instanceof Error ? err.message : "Could not decline offer");
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-line px-3 py-1.5 text-xs text-danger hover:bg-red-50"
                      >
                        <X size={12} /> Decline
                      </button>
                    </>
                  )}
                  {offer.status === "accepted" && (
                    <button
                      type="button"
                      onClick={() => setPayingOffer(offer)}
                      className="rounded-full border border-line bg-white px-3.5 py-1.5 text-xs font-medium text-ink hover:bg-stone"
                    >
                      Record Offline Payment Proof
                    </button>
                  )}
                  {offer.status === "payment_pending_verification" &&
                    (offer.partner_confirmed_receipt ? (
                      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800">
                        Receipt Confirmed · Awaiting Admin Finalization
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          setError("");
                          try {
                            await offersApi.confirmReceipt(offer.id);
                            setToast("Payment receipt confirmed. Admin can now finalize this deal.");
                            load();
                          } catch (err) {
                            setError(
                              err instanceof Error ? err.message : "Could not confirm receipt",
                            );
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
                      >
                        <Check size={12} /> Confirm Payment Received
                      </button>
                    ))}
                </div>
              </div>
            ))}
              {offers.length > sectionLimits.offers && (
                <button
                  type="button"
                  onClick={() => bumpLimit("offers")}
                  className="w-full rounded-xl border border-line bg-white py-2 text-xs font-medium text-ink hover:bg-stone"
                >
                  Show more offers ({sectionLimits.offers} of {offers.length})
                </button>
              )}
            </>
          )}
        </div>
      </GlassBentoCard>

      <GlassBentoCard title={`Scheduled Inspections (${inspections.length})`} icon={<Calendar size={15} />}>
        <div className="space-y-3">
          {inspections.length === 0 ? (
            <EmptyState
              compact
              variant="calendar"
              title="No inspections scheduled"
              description="Requested in-person and video viewings from prospective customers will appear here."
              action={
                <Link to="/studio/properties" className="btn-primary px-4 py-2 text-xs">
                  View My Listings
                </Link>
              }
              secondaryAction={
                <Link to="/studio/properties/new" className="btn-tertiary px-4 py-2 text-xs">
                  New Listing Draft
                </Link>
              }
            />
          ) : (
            <>
              {inspections.slice(0, sectionLimits.inspections).map((insp) => {
                const isPendingResponse =
                  insp.status === "pending_advertiser" || insp.status === "requested";
                const isAwaitingPayment =
                  insp.status === "awaiting_payment" || insp.status === "payment_failed";
                const isConfirmedViewing =
                  insp.status === "paid" || insp.status === "confirmed";
                const isActive = isPendingResponse || isAwaitingPayment || isConfirmedViewing;
                return (
              <div
                key={insp.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-line bg-white/80 p-4 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill status={insp.status} />
                    <span className="font-mono text-xs text-ink">{formatDateTime(insp.scheduled_at)}</span>
                    {insp.total_fee_ngn > 0 && (
                      <span className="rounded-md bg-stone px-2 py-0.5 font-mono text-[11px] font-medium text-ink">
                        Fee: {formatNaira(insp.total_fee_ngn)}
                      </span>
                    )}
                  </div>
                  {insp.property?.slug ? (
                    <Link
                      to={`/properties/${insp.property.slug}`}
                      className="mt-1 inline-block text-sm font-medium text-ink hover:text-brand hover:underline"
                    >
                      {insp.property.title}
                    </Link>
                  ) : (
                    <p className="mt-1 text-sm font-medium text-ink">{insp.property?.title}</p>
                  )}
                  <p className="text-xs text-ink-muted">
                    Visitor: {insp.customer?.name} · Mode: {insp.mode.replace("_", " ")}
                  </p>
                  {isPendingResponse && insp.response_deadline && (
                    <p className="mt-0.5 text-[11px] text-amber-800">
                      Respond by {formatDateTime(insp.response_deadline)}
                    </p>
                  )}
                  {insp.status === "reschedule_proposed" && insp.proposed_scheduled_at && (
                    <p className="mt-0.5 text-[11px] text-amber-900">
                      Proposed new time: {formatDateTime(insp.proposed_scheduled_at)} (waiting for buyer response)
                    </p>
                  )}
                  {isAwaitingPayment && insp.payment_deadline && (
                    <p className="mt-0.5 text-[11px] text-indigo-800">
                      Waiting for renter payment ({formatNaira(insp.total_fee_ngn)}) by{" "}
                      {formatDateTime(insp.payment_deadline)}
                    </p>
                  )}
                  {insp.needs_reconciliation && (
                    <p className="mt-0.5 text-[11px] font-medium text-orange-800">
                      Late payment flagged for Ops reconciliation ({insp.payment_reference})
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {isPendingResponse && (
                    <>
                      <button
                        type="button"
                        onClick={async () => {
                          setError("");
                          try {
                            await inspectionsApi.accept(insp.id);
                            load();
                          } catch (err) {
                            setError(err instanceof Error ? err.message : "Could not accept slot");
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-full bg-ink px-3.5 py-1.5 text-xs font-medium text-white"
                      >
                        <Check size={12} /> Accept Slot
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDecliningInsp(insp);
                          setDeclineReason("");
                          setError("");
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-line px-3 py-1.5 text-xs text-danger hover:bg-red-50"
                      >
                        <X size={12} /> Decline
                      </button>
                    </>
                  )}
                  {(isPendingResponse || isConfirmedViewing) && (
                    <button
                      type="button"
                      onClick={() => {
                        setProposingInsp(insp);
                        setProposedDateTime("");
                        setProposedNote("");
                        setError("");
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-3.5 py-1.5 text-xs font-medium text-ink hover:bg-stone"
                    >
                      <Clock size={12} /> Propose New Time
                    </button>
                  )}
                  {isConfirmedViewing && (
                    <button
                      type="button"
                      onClick={async () => {
                        setError("");
                        try {
                          await inspectionsApi.update(insp.id, { status: "completed" });
                          load();
                        } catch (err) {
                          setError(err instanceof Error ? err.message : "Could not complete viewing");
                        }
                      }}
                      className="rounded-full border border-emerald-300 bg-emerald-50 px-3.5 py-1.5 text-xs font-medium text-emerald-800"
                    >
                      Mark Completed
                    </button>
                  )}
                  {isActive && (
                    <button
                      type="button"
                      onClick={() => {
                        setCancellingInsp(insp);
                        setCancelReason("");
                        setCancelIsNoShow(false);
                        setNoShowParty("customer");
                        setError("");
                      }}
                      className="rounded-full border border-line px-3 py-1.5 text-xs text-danger hover:bg-red-50"
                    >
                      Cancel / No-Show
                    </button>
                  )}
                </div>
              </div>
                );
              })}
              {inspections.length > sectionLimits.inspections && (
                <button
                  type="button"
                  onClick={() => bumpLimit("inspections")}
                  className="w-full rounded-xl border border-line bg-white py-2 text-xs font-medium text-ink hover:bg-stone"
                >
                  Show more inspections ({sectionLimits.inspections} of {inspections.length})
                </button>
              )}
            </>
          )}
        </div>
      </GlassBentoCard>

      <GlassBentoCard title={`My Published Reviews (${agentReviews.length})`} icon={<Star size={15} />}>
        <div className="space-y-3">
          {agentReviews.length === 0 ? (
            <EmptyState
              compact
              variant="notifications"
              title="No published customer reviews yet"
              description="After a customer completes a viewing or closes a deal, their verified rating appears here."
              action={
                <Link to="/studio/properties" className="btn-tertiary px-4 py-2 text-xs">
                  View My Listings
                </Link>
              }
            />
          ) : (
            <>
              {agentReviews.slice(0, sectionLimits.reviews).map((rev) => (
              <div
                key={rev.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-line bg-white/80 p-4 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                      <Star size={12} className="fill-amber-400 text-amber-400" /> {rev.rating}.0
                    </span>
                    {rev.property?.slug ? (
                      <Link
                        to={`/properties/${rev.property.slug}`}
                        className="text-xs font-medium text-ink hover:text-brand hover:underline"
                      >
                        {rev.property.title}
                      </Link>
                    ) : (
                      <span className="text-xs font-medium text-ink">{rev.property?.title}</span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">{rev.comment}</p>
                  {rev.tags && rev.tags.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {rev.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full bg-stone px-2.5 py-0.5 text-[10px] font-medium text-ink-muted"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                {rev.has_open_dispute ? (
                  <span className="rounded-full bg-amber-50 px-3 py-1 text-[11px] font-medium text-amber-900">
                    Dispute under Ops review
                  </span>
                ) : rev.dispute_status === "kept" ? (
                  <span className="rounded-full bg-stone px-3 py-1 text-[11px] font-medium text-ink-muted">
                    Upheld by Ops
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setDisputingReview(rev);
                      setDisputeReason("");
                      setError("");
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-line px-3 py-1.5 text-xs text-ink-muted hover:text-ink"
                  >
                    <Flag size={12} /> Dispute Review
                  </button>
                )}
              </div>
            ))}
              {agentReviews.length > sectionLimits.reviews && (
                <button
                  type="button"
                  onClick={() => bumpLimit("reviews")}
                  className="w-full rounded-xl border border-line bg-white py-2 text-xs font-medium text-ink hover:bg-stone"
                >
                  Show more reviews ({sectionLimits.reviews} of {agentReviews.length})
                </button>
              )}
            </>
          )}
        </div>
      </GlassBentoCard>

      <MarkOfferPaidModal
        offer={payingOffer}
        onClose={() => setPayingOffer(null)}
        onSuccess={() => {
          setToast("Payment proof recorded for admin verification.");
          load();
        }}
      />

      <Modal
        open={Boolean(counterOffer)}
        onClose={() => !submitting && setCounterOffer(null)}
        title="Send Counter-Offer"
        subtitle={counterOffer?.property?.title ?? ""}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!counterOffer || !counterAmount || counterAmount <= 0 || submitting) return;
            setSubmitting(true);
            setError("");
            try {
              await offersApi.counter(counterOffer.id, {
                counter_amount_ngn: counterAmount,
                message: counterMessage.trim(),
              });
              setCounterOffer(null);
              setToast("Counter-offer sent to buyer.");
              load();
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not send counter-offer");
            } finally {
              setSubmitting(false);
            }
          }}
          className="space-y-4"
        >
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-ink">Counter Price (NGN)</span>
            <CurrencyInput
              required
              allowEmpty
              min={1000}
              value={counterAmount ?? ""}
              onChange={(v) => setCounterAmount(v === "" ? undefined : v)}
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-ink">
              Message to Buyer <span className="font-normal text-ink-faint">(Optional)</span>
            </span>
            <textarea
              rows={3}
              value={counterMessage}
              onChange={(e) => setCounterMessage(e.target.value)}
              placeholder="Explain the adjusted terms or payment schedule..."
              className="input-field"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setCounterOffer(null)}
              className="rounded-xl border border-line px-4 py-2 text-xs text-ink-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-ink px-4 py-2 text-xs font-medium text-white disabled:opacity-50"
            >
              {submitting ? "Sending..." : "Send Counter-Offer"}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(proposingInsp)}
        onClose={() => !submitting && setProposingInsp(null)}
        title="Propose Another Viewing Time"
        subtitle={proposingInsp?.property?.title ?? ""}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!proposingInsp || !proposedDateTime || submitting) return;
            const parsed = new Date(proposedDateTime);
            if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
              setError("Proposed viewing time must be in the future.");
              return;
            }
            setSubmitting(true);
            setError("");
            try {
              await inspectionsApi.proposeTime(proposingInsp.id, {
                scheduled_at: parsed.toISOString(),
                note: proposedNote.trim(),
              });
              setProposingInsp(null);
              setToast("Proposed new viewing time sent to customer.");
              load();
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not propose new time");
            } finally {
              setSubmitting(false);
            }
          }}
          className="space-y-4"
        >
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-ink">Proposed Date &amp; Time</span>
            <input
              type="datetime-local"
              required
              value={proposedDateTime}
              onChange={(e) => setProposedDateTime(e.target.value)}
              className="input-field font-mono tabular-nums"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-ink">
              Note for Customer <span className="font-normal text-ink-faint">(Optional)</span>
            </span>
            <textarea
              rows={2}
              value={proposedNote}
              onChange={(e) => setProposedNote(e.target.value)}
              placeholder="e.g. Keys are available from 2 PM..."
              className="input-field"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setProposingInsp(null)}
              className="rounded-xl border border-line px-4 py-2 text-xs text-ink-muted"
            >
              Back
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-ink px-4 py-2 text-xs font-medium text-white disabled:opacity-50"
            >
              {submitting ? "Sending..." : "Send Proposed Time"}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(cancellingInsp)}
        onClose={() => !submitting && setCancellingInsp(null)}
        title="Cancel Viewing or Log No-Show"
        subtitle="If you cancel, the customer is notified with priority rebook slots. If the customer failed to show up, mark Customer No-Show."
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!cancellingInsp || !cancelReason.trim() || submitting) return;
            setSubmitting(true);
            setError("");
            try {
              await inspectionsApi.cancelOrNoShow(cancellingInsp.id, {
                reason: cancelReason.trim(),
                is_no_show: cancelIsNoShow,
                no_show_party: cancelIsNoShow ? noShowParty : "host",
              });
              setCancellingInsp(null);
              load();
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not update inspection");
            } finally {
              setSubmitting(false);
            }
          }}
          className="space-y-4"
        >
          <label className="flex items-center gap-2 text-xs text-ink">
            <input
              type="checkbox"
              checked={cancelIsNoShow}
              onChange={(e) => setCancelIsNoShow(e.target.checked)}
            />
            Mark as a viewing no-show
          </label>
          {cancelIsNoShow && (
            <div className="flex gap-2 text-xs">
              <button
                type="button"
                onClick={() => setNoShowParty("customer")}
                className={`rounded-lg border px-3 py-1.5 font-medium ${
                  noShowParty === "customer"
                    ? "border-ink bg-ink text-white"
                    : "border-line bg-white text-ink-muted"
                }`}
              >
                Customer No-Show
              </button>
              <button
                type="button"
                onClick={() => setNoShowParty("host")}
                className={`rounded-lg border px-3 py-1.5 font-medium ${
                  noShowParty === "host"
                    ? "border-ink bg-ink text-white"
                    : "border-line bg-white text-ink-muted"
                }`}
              >
                Host Unavailable
              </button>
            </div>
          )}
          <label className="block space-y-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
              Reason (Required)
            </span>
            <textarea
              required
              rows={3}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Explain why the viewing could not proceed..."
              className="w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm text-ink"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setCancellingInsp(null)}
              className="rounded-xl border border-line px-4 py-2 text-xs text-ink-muted"
            >
              Back
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-danger px-4 py-2 text-xs font-medium text-white disabled:opacity-50"
            >
              {submitting ? "Saving..." : "Confirm Update"}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(decliningInsp)}
        onClose={() => !submitting && setDecliningInsp(null)}
        title="Decline Viewing Request"
        subtitle="The renter will be notified so they can request another slot."
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!decliningInsp || submitting) return;
            setSubmitting(true);
            setError("");
            try {
              await inspectionsApi.decline(decliningInsp.id, declineReason.trim());
              setDecliningInsp(null);
              load();
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not decline request");
            } finally {
              setSubmitting(false);
            }
          }}
          className="space-y-4"
        >
          <textarea
            rows={3}
            value={declineReason}
            onChange={(e) => setDeclineReason(e.target.value)}
            placeholder="Optional reason or suggested time..."
            className="w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm text-ink"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setDecliningInsp(null)}
              className="rounded-xl border border-line px-4 py-2 text-xs text-ink-muted"
            >
              Back
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-danger px-4 py-2 text-xs font-medium text-white disabled:opacity-50"
            >
              {submitting ? "Declining..." : "Decline Request"}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(disputingReview)}
        onClose={() => !submitting && setDisputingReview(null)}
        title="Dispute Published Review"
        subtitle="Ops will review your dispute and either keep or remove the review."
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!disputingReview || !disputeReason.trim() || submitting) return;
            setSubmitting(true);
            setError("");
            try {
              await reviewsApi.dispute(disputingReview.id, disputeReason.trim());
              setDisputingReview(null);
              load();
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not submit dispute");
            } finally {
              setSubmitting(false);
            }
          }}
          className="space-y-4"
        >
          <textarea
            required
            rows={3}
            value={disputeReason}
            onChange={(e) => setDisputeReason(e.target.value)}
            placeholder="Explain why this review is inaccurate or violates policy..."
            className="w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm text-ink"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setDisputingReview(null)}
              className="rounded-xl border border-line px-4 py-2 text-xs text-ink-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-ink px-4 py-2 text-xs font-medium text-white disabled:opacity-50"
            >
              {submitting ? "Submitting..." : "Submit Dispute to Ops"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

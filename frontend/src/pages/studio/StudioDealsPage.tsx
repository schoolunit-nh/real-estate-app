import { useCallback, useEffect, useState } from "react";
import { Calendar, Check, Flag, HandCoins, Star, X } from "lucide-react";
import { GlassBentoCard, Modal, StatusPill } from "../../components/ui";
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
  const [cancellingInsp, setCancellingInsp] = useState<Inspection | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelIsNoShow, setCancelIsNoShow] = useState(false);
  const [noShowParty, setNoShowParty] = useState<"host" | "customer">("customer");
  const [disputingReview, setDisputingReview] = useState<ReviewItem | null>(null);
  const [disputeReason, setDisputeReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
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
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-ink">Offers & Viewings</h1>
        <p className="text-sm text-ink-muted">
          Accept customer offers, mark offline payments for Admin confirmation, and manage viewings.
        </p>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-danger">
          {error}
        </div>
      )}

      <GlassBentoCard title={`Incoming Customer Offers (${offers.length})`} icon={<HandCoins size={15} />}>
        <div className="space-y-3">
          {offers.length === 0 ? (
            <p className="text-xs text-ink-muted">No customer offers received yet.</p>
          ) : (
            <>
              {offers.slice(0, sectionLimits.offers).map((offer) => (
              <div
                key={offer.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-line bg-white/80 p-4 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <StatusPill status={offer.status} />
                    <span className="font-mono text-sm font-semibold text-ink">
                      {formatNaira(offer.offered_amount_ngn)}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-medium text-ink">{offer.property?.title}</p>
                  <p className="text-xs text-ink-muted">
                    Customer: {offer.customer?.name} ({offer.customer?.phone || offer.customer?.email})
                  </p>
                  {offer.message && <p className="mt-1 text-xs text-ink-faint">&ldquo;{offer.message}&rdquo;</p>}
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
                        onClick={async () => {
                          setError("");
                          try {
                            await offersApi.updateStatus(offer.id, { status: "declined" });
                            load();
                          } catch (err) {
                            setError(err instanceof Error ? err.message : "Could not decline offer");
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-line px-3 py-1.5 text-xs text-danger"
                      >
                        <X size={12} /> Decline
                      </button>
                    </>
                  )}
                  {(offer.status === "accepted" || offer.status === "submitted") && (
                    <button
                      type="button"
                      onClick={() => setPayingOffer(offer)}
                      className="rounded-full border border-amber-300 bg-amber-50 px-3.5 py-1.5 text-xs font-medium text-amber-900"
                    >
                      Mark Paid → Admin Verify
                    </button>
                  )}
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
            <p className="text-xs text-ink-muted">No inspections scheduled.</p>
          ) : (
            <>
              {inspections.slice(0, sectionLimits.inspections).map((insp) => (
              <div
                key={insp.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-line bg-white/80 p-4 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <StatusPill status={insp.status} />
                    <span className="font-mono text-xs text-ink">{formatDateTime(insp.scheduled_at)}</span>
                  </div>
                  <p className="mt-1 text-sm font-medium text-ink">{insp.property?.title}</p>
                  <p className="text-xs text-ink-muted">
                    Visitor: {insp.customer?.name} · Mode: {insp.mode.replace("_", " ")}
                  </p>
                </div>
                <div className="flex gap-2">
                  {insp.status === "requested" && (
                    <button
                      type="button"
                      onClick={async () => {
                        setError("");
                        try {
                          await inspectionsApi.update(insp.id, { status: "confirmed" });
                          load();
                        } catch (err) {
                          setError(err instanceof Error ? err.message : "Could not confirm slot");
                        }
                      }}
                      className="rounded-full bg-ink px-3.5 py-1.5 text-xs font-medium text-white"
                    >
                      Confirm Slot
                    </button>
                  )}
                  {insp.status === "confirmed" && (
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
                  {(insp.status === "requested" || insp.status === "confirmed") && (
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
            ))}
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
            <p className="text-xs text-ink-muted">No published customer reviews yet.</p>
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
                    <span className="text-xs font-medium text-ink">{rev.property?.title}</span>
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">{rev.comment}</p>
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
        onSuccess={load}
      />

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

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  Building2,
  Calendar,
  CreditCard,
  HandCoins,
  Heart,
  MessageSquare,
  ReceiptText,
  Star,
  Trash2,
} from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { EmptyState, GlassBentoCard, PageHeader, StatusPill } from "../../components/ui";
import { MarkOfferPaidModal, PriorityRebookModal, TransactionDetailDrawer } from "../../features/deals";
import { ReviewModal } from "../../features/reviews/ReviewModal";
import {
  inspectionsApi,
  offersApi,
  propertiesApi,
  reviewsApi,
  transactionsApi,
  type ReviewItem,
  type ReviewPromptItem,
} from "../../lib/api";
import { formatDate, formatDateTime, formatNaira } from "../../lib/format";
import { getPhotoThumbUrl, getPropertyCoverThumb } from "../../lib/media";
import type {
  Inspection,
  Offer,
  SavedPropertyItem,
  SearchAlertItem,
  Transaction,
} from "../../types";

export function CustomerPortalPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [offers, setOffers] = useState<Offer[]>([]);
  const [txns, setTxns] = useState<Transaction[]>([]);
  const [inspections, setInspections] = useState<Inspection[]>([]);
  const [saved, setSaved] = useState<SavedPropertyItem[]>([]);
  const [alerts, setAlerts] = useState<SearchAlertItem[]>([]);
  const [prompts, setPrompts] = useState<ReviewPromptItem[]>([]);
  const [myReviews, setMyReviews] = useState<ReviewItem[]>([]);
  const [mobileTab, setMobileTab] = useState<"offers" | "deals" | "inspections" | "saved" | "alerts" | "reviews">("offers");
  const [sectionLimits, setSectionLimits] = useState<Record<string, number>>({
    offers: 5,
    deals: 5,
    inspections: 5,
    saved: 6,
    alerts: 5,
    reviews: 5,
  });
  const bumpSectionLimit = (key: string, step = 10) =>
    setSectionLimits((prev) => ({ ...prev, [key]: (prev[key] ?? 5) + step }));
  const [activePrompt, setActivePrompt] = useState<ReviewPromptItem | null>(null);
  const [rebookInsp, setRebookInsp] = useState<Inspection | null>(null);
  const [payingOffer, setPayingOffer] = useState<Offer | null>(null);
  const [selectedTxn, setSelectedTxn] = useState<Transaction | null>(null);
  const [toast, setToast] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [payingInspId, setPayingInspId] = useState<string | null>(null);

  const load = useCallback(() => {
    offersApi.list().then(setOffers).catch(() => {});
    transactionsApi.listMine().then(setTxns).catch(() => {});
    inspectionsApi.list().then(setInspections).catch(() => {});
    propertiesApi.listSaved().then(setSaved).catch(() => {});
    propertiesApi.listAlerts().then(setAlerts).catch(() => {});
    reviewsApi.listPendingPrompts().then(setPrompts).catch(() => {});
    reviewsApi.listMine().then(setMyReviews).catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const payRef = searchParams.get("reference") || searchParams.get("trxref");
    if (!payRef) return;
    let active = true;
    inspectionsApi
      .verifyPayment(payRef)
      .then((res) => {
        if (!active) return;
        if (res.reconciliation_status === "flagged" || res.status === "paid_late") {
          setToast(
            `Payment ${res.reference} was recorded after the booking deadline and flagged for Ops reconciliation.`,
          );
        } else {
          setToast(`Viewing payment (${res.reference}) confirmed!`);
        }
        load();
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(
          err instanceof Error ? err.message : "Could not verify Paystack payment.",
        );
        load();
      })
      .finally(() => {
        if (!active) return;
        const next = new URLSearchParams(searchParams);
        next.delete("reference");
        next.delete("trxref");
        setSearchParams(next, { replace: true });
      });
    return () => {
      active = false;
    };
  }, [searchParams, setSearchParams, load]);

  useEffect(() => {
    const deepRebookId = searchParams.get("priority_rebook");
    if (deepRebookId && inspections.length > 0) {
      const match = inspections.find(
        (r) => r.id === deepRebookId && r.priority_rebook_eligible,
      );
      if (match) setRebookInsp(match);
    }
    const reviewInspId = searchParams.get("review_inspection");
    if (reviewInspId && prompts.length > 0) {
      const matchPrompt = prompts.find((p) => p.inspection_id === reviewInspId);
      if (matchPrompt) setActivePrompt(matchPrompt);
    }
  }, [searchParams, inspections, prompts]);

  const activeOffersCount = offers.filter(
    (o) =>
      o.status === "submitted" ||
      o.status === "countered" ||
      o.status === "accepted" ||
      o.status === "payment_pending_verification",
  ).length;
  const upcomingInspectionsCount = inspections.filter(
    (i) =>
      i.status === "pending_advertiser" ||
      i.status === "reschedule_proposed" ||
      i.status === "requested" ||
      i.status === "awaiting_payment" ||
      i.status === "payment_failed" ||
      i.status === "paid" ||
      i.status === "confirmed",
  ).length;

  function jumpToSection(
    tab: "offers" | "deals" | "inspections" | "saved" | "alerts",
    elementId: string,
  ) {
    setMobileTab(tab);
    requestAnimationFrame(() => {
      document.getElementById(elementId)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeader
        title="My Portal"
        description="Your offers, viewings, saved homes and receipts."
        actions={
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <Link to="/messages" className="btn-tertiary px-3.5 py-2.5 text-xs">
              <MessageSquare size={14} /> Messages
            </Link>
            <Link to="/properties" className="btn-primary flex-1 px-4 py-2.5 text-xs sm:flex-initial">
              Explore listings <ArrowUpRight size={14} />
            </Link>
          </div>
        }
      />

      {/* Interactive KPI summary cards */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => jumpToSection("offers", "section-offers")}
          className="surface-card rounded-2xl bg-white p-4 text-left"
        >
          <div className="flex items-center justify-between text-xs text-ink-muted">
            <span>Active Offers</span>
            <HandCoins size={14} />
          </div>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-ink">
            {activeOffersCount}
          </p>
        </button>
        <button
          type="button"
          onClick={() => jumpToSection("inspections", "section-inspections")}
          className="surface-card rounded-2xl bg-white p-4 text-left"
        >
          <div className="flex items-center justify-between text-xs text-ink-muted">
            <span>Scheduled Viewings</span>
            <Calendar size={14} />
          </div>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-ink">
            {upcomingInspectionsCount}
          </p>
        </button>
        <button
          type="button"
          onClick={() => jumpToSection("saved", "section-saved")}
          className="surface-card rounded-2xl bg-white p-4 text-left"
        >
          <div className="flex items-center justify-between text-xs text-ink-muted">
            <span>Saved Homes</span>
            <Heart size={14} />
          </div>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-ink">
            {saved.length}
          </p>
        </button>
        <button
          type="button"
          onClick={() => jumpToSection("alerts", "section-alerts")}
          className="surface-card rounded-2xl bg-white p-4 text-left"
        >
          <div className="flex items-center justify-between text-xs text-ink-muted">
            <span>Search Alerts</span>
            <Bell size={14} />
          </div>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-ink">
            {alerts.length}
          </p>
        </button>
      </div>

      {toast && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
          {toast}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-danger">
          {errorMsg}
        </div>
      )}

      {prompts.length > 0 && (
        <div className="space-y-2.5">
          {prompts.map((prompt) => (
            <div
              key={prompt.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3.5"
            >
              <div className="flex items-center gap-2.5">
                <Star size={16} className="fill-amber-400 text-amber-500" />
                <div>
                  <p className="text-xs font-semibold text-ink">
                    {prompt.trigger_type === "rebook_followup"
                      ? "How did your priority rebooked viewing go?"
                      : "Share a verified review for your recent viewing"}
                  </p>
                  <p className="text-[11px] text-ink-muted">
                    {prompt.property?.title} · Host: {prompt.agent?.name}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActivePrompt(prompt)}
                  className="rounded-full bg-ink px-3.5 py-1.5 text-xs font-medium text-white"
                >
                  Rate &amp; Write
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await reviewsApi.dismissPrompt(prompt.id);
                    setToast(res.message);
                    load();
                  }}
                  className="rounded-full border border-line bg-white px-3 py-1.5 text-xs text-ink-muted hover:text-ink"
                >
                  {prompt.dismiss_count === 0 ? "Remind me once later" : "No thanks"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Mobile Pill Tab Switcher (prevents 6-section vertical scroll on phones) */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar md:hidden">
        {(
          [
            { key: "offers", label: "Offers", count: offers.length },
            { key: "deals", label: "Deals", count: txns.length },
            { key: "inspections", label: "Viewings", count: inspections.length },
            { key: "saved", label: "Saved", count: saved.length },
            { key: "alerts", label: "Alerts", count: alerts.length },
            ...(myReviews.length > 0
              ? [{ key: "reviews" as const, label: "Reviews", count: myReviews.length }]
              : []),
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setMobileTab(tab.key)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-medium transition-colors ${
              mobileTab === tab.key
                ? "border-ink bg-ink text-white"
                : "border-line bg-white text-ink-muted"
            }`}
          >
            <span>{tab.label}</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                mobileTab === tab.key ? "bg-white/20 text-white" : "bg-stone text-ink"
              }`}
            >
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      <div id="section-offers" className={mobileTab === "offers" ? "block scroll-mt-20" : "hidden scroll-mt-20 md:block"}>
        <GlassBentoCard title={`My Offers & Reservations (${offers.length})`} icon={<HandCoins size={15} />}>
        <div className="space-y-3">
          {offers.length === 0 ? (
            <EmptyState
              compact
              variant="deals"
              title="No offers submitted yet"
              description="When you make an offer or reserve a property, live status updates appear here."
              action={
                <Link to="/properties" className="btn-primary px-4 py-2 text-xs">
                  Browse Homes
                </Link>
              }
            />
          ) : (
            <>
              {offers.slice(0, sectionLimits.offers).map((offer) => {
              const thumb = getPhotoThumbUrl(
                offer.property?.cover_thumbnail || offer.property?.cover_image,
              );
              const ancillary =
                (offer.agency_fee_ngn ?? 0) +
                (offer.legal_fee_ngn ?? 0) +
                (offer.caution_fee_ngn ?? 0) +
                (offer.service_charge_ngn ?? 0);
              const totalOutlay = offer.offered_amount_ngn + ancillary;
              const currentStep =
                offer.status === "completed"
                  ? 4
                  : offer.status === "payment_pending_verification"
                    ? 3
                    : offer.status === "accepted"
                      ? 2
                      : 1;
              const isTerminalOffer = offer.status === "declined" || offer.status === "cancelled";

              return (
                <div
                  key={offer.id}
                  className="space-y-3 rounded-2xl border border-line bg-white/85 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5">
                      <div className="flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-stone text-ink-faint">
                        {thumb ? (
                          <img src={thumb} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <Building2 size={16} />
                        )}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusPill status={offer.status} />
                          <span className="font-mono text-sm font-semibold tabular-nums text-ink">
                            {formatNaira(offer.offered_amount_ngn)}
                          </span>
                          {ancillary > 0 && (
                            <span className="font-mono text-xs tabular-nums text-ink-muted">
                              (Total outlay: {formatNaira(totalOutlay)})
                            </span>
                          )}
                        </div>
                        {offer.property?.slug ? (
                          <Link
                            to={`/properties/${offer.property.slug}`}
                            className="mt-1 block text-sm font-medium text-ink hover:underline"
                          >
                            {offer.property.title}
                          </Link>
                        ) : (
                          <p className="mt-1 text-sm font-medium text-ink">
                            {offer.property?.title ?? offer.property_id}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {offer.status === "countered" && (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              setErrorMsg("");
                              try {
                                await offersApi.acceptCounter(offer.id);
                                setToast("Counter-offer accepted! You can now arrange bank transfer.");
                                load();
                              } catch (err) {
                                setErrorMsg(
                                  err instanceof Error ? err.message : "Could not accept counter-offer",
                                );
                              }
                            }}
                            className="rounded-xl bg-ink px-3.5 py-2 text-xs font-medium text-white hover:opacity-90"
                          >
                            Accept Counter ({formatNaira(offer.counter_amount_ngn ?? offer.offered_amount_ngn)})
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              setErrorMsg("");
                              try {
                                await offersApi.updateStatus(offer.id, { status: "cancelled" });
                                setToast("Offer declined and withdrawn.");
                                load();
                              } catch (err) {
                                setErrorMsg(err instanceof Error ? err.message : "Could not decline offer");
                              }
                            }}
                            className="rounded-xl border border-line bg-white px-3 py-2 text-xs font-medium text-danger transition-colors hover:bg-red-50"
                          >
                            Decline &amp; Withdraw
                          </button>
                        </>
                      )}

                      {offer.status === "accepted" && (
                        <button
                          type="button"
                          onClick={() => setPayingOffer(offer)}
                          className="rounded-xl bg-ink px-3.5 py-2 text-xs font-medium text-white hover:opacity-90"
                        >
                          Submit Bank Transfer Proof
                        </button>
                      )}

                      {(offer.status === "submitted" || offer.status === "accepted") && (
                        <button
                          type="button"
                          onClick={async () => {
                            setErrorMsg("");
                            try {
                              await offersApi.updateStatus(offer.id, { status: "cancelled" });
                              setToast("Offer cancelled.");
                              load();
                            } catch (err) {
                              setErrorMsg(err instanceof Error ? err.message : "Could not cancel offer");
                            }
                          }}
                          className="rounded-xl border border-line bg-white px-3 py-2 text-xs font-medium text-danger transition-colors hover:bg-red-50"
                        >
                          Cancel Offer
                        </button>
                      )}
                    </div>
                  </div>

                  {!isTerminalOffer && (
                    <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] font-medium sm:grid-cols-4 sm:gap-1.5 sm:text-[10px]">
                      {["Offer Sent", "Terms Agreed", "Payment Proof", "Deal Closed"].map((label, idx) => {
                        const active = idx + 1 <= currentStep;
                        return (
                          <div key={label} className="space-y-1">
                            <div
                              className={`h-1.5 rounded-full ${
                                active ? "bg-emerald-600" : "bg-stone-300"
                              }`}
                            />
                            <span className={active ? "text-ink" : "text-ink-faint"}>{label}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {ancillary > 0 && (
                    <div className="flex flex-wrap gap-x-4 gap-y-1 rounded-xl bg-stone/60 px-3 py-2 font-mono text-[11px] tabular-nums text-ink-muted">
                      <span>Base: {formatNaira(offer.offered_amount_ngn)}</span>
                      {(offer.agency_fee_ngn ?? 0) > 0 && (
                        <span>Agency: {formatNaira(offer.agency_fee_ngn ?? 0)}</span>
                      )}
                      {(offer.legal_fee_ngn ?? 0) > 0 && (
                        <span>Legal: {formatNaira(offer.legal_fee_ngn ?? 0)}</span>
                      )}
                      {(offer.caution_fee_ngn ?? 0) > 0 && (
                        <span>Caution: {formatNaira(offer.caution_fee_ngn ?? 0)}</span>
                      )}
                      {(offer.service_charge_ngn ?? 0) > 0 && (
                        <span>Service: {formatNaira(offer.service_charge_ngn ?? 0)}</span>
                      )}
                    </div>
                  )}

                  {offer.status === "countered" && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-950">
                      <p className="font-semibold">
                        Host proposed {formatNaira(offer.counter_amount_ngn ?? 0)}
                      </p>
                      {offer.counter_message && (
                        <p className="mt-0.5 text-amber-900">{offer.counter_message}</p>
                      )}
                    </div>
                  )}

                  {offer.status === "accepted" && offer.proof_revision_note && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      <strong>Proof revision requested:</strong> {offer.proof_revision_note}
                    </div>
                  )}

                  {offer.status === "payment_pending_verification" && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-stone/50 px-3 py-2 text-xs">
                      <div className="space-y-0.5 text-ink-muted">
                        <span>
                          Bank Ref: <strong className="font-mono text-ink">{offer.payment_reference_note || "Recorded"}</strong>
                        </span>
                        <span className="block text-[11px]">
                          {offer.partner_confirmed_receipt
                            ? "Host confirmed receipt · Awaiting final Admin verification"
                            : "Awaiting host receipt confirmation & Admin ledger verification"}
                        </span>
                      </div>
                      {offer.proof_url && (
                        <a
                          href={offer.proof_url}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-ink underline"
                        >
                          View Receipt
                        </a>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
              {offers.length > sectionLimits.offers && (
                <button
                  type="button"
                  onClick={() => bumpSectionLimit("offers")}
                  className="w-full rounded-xl border border-line bg-white py-2 text-xs font-medium text-ink hover:bg-stone"
                >
                  Show more offers ({sectionLimits.offers} of {offers.length})
                </button>
              )}
            </>
          )}
        </div>
      </GlassBentoCard>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div id="section-deals" className={mobileTab === "deals" ? "block scroll-mt-20" : "hidden scroll-mt-20 md:block"}>
        <GlassBentoCard title={`My Closed Deals (${txns.length})`} icon={<ReceiptText size={15} />}>
          <div className="space-y-3">
            {txns.length === 0 ? (
              <EmptyState
                compact
                variant="deals"
                title="No finalized receipts yet"
                description="Completed purchases and rental agreements generate verified NGN receipts here."
                action={
                  offers.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => jumpToSection("offers", "section-offers")}
                      className="btn-tertiary px-4 py-2 text-xs"
                    >
                      View Active Offers
                    </button>
                  ) : (
                    <Link to="/properties" className="btn-primary px-4 py-2 text-xs">
                      Explore Properties
                    </Link>
                  )
                }
              />
            ) : (
              <>
                {txns.slice(0, sectionLimits.deals).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedTxn(t)}
                  className="block w-full rounded-2xl border border-line bg-white/85 p-4 text-left transition-colors hover:border-line-strong hover:bg-white"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-semibold text-ink">{t.reference_code}</span>
                    <span className="tabular-nums text-ink-faint">{formatDate(t.closed_at)}</span>
                  </div>
                  <p className="mt-1 font-medium text-ink">{t.property?.title}</p>
                  <div className="mt-1 flex items-center justify-between">
                    <p className="font-mono text-sm font-semibold tabular-nums text-emerald-700">
                      Total Paid: {formatNaira(t.total_paid_ngn)}
                    </p>
                    <span className="text-[11px] font-medium text-ink underline">View Receipt</span>
                  </div>
                </button>
              ))}
                {txns.length > sectionLimits.deals && (
                  <button
                    type="button"
                    onClick={() => bumpSectionLimit("deals")}
                    className="w-full rounded-xl border border-line bg-white py-2 text-xs font-medium text-ink hover:bg-stone"
                  >
                    Show more deals ({sectionLimits.deals} of {txns.length})
                  </button>
                )}
              </>
            )}
          </div>
        </GlassBentoCard>
        </div>

        <div id="section-inspections" className={mobileTab === "inspections" ? "block scroll-mt-20" : "hidden scroll-mt-20 md:block"}>
        <GlassBentoCard title={`My Inspections (${inspections.length})`} icon={<Calendar size={15} />}>
          <div className="space-y-3">
            {inspections.length === 0 ? (
              <EmptyState
                compact
                variant="calendar"
                title="No viewings scheduled"
                description="Book an in-person or live video walkthrough on any listing."
                action={
                  <Link to="/properties" className="btn-primary px-4 py-2 text-xs">
                    Find a Property
                  </Link>
                }
              />
            ) : (
              <>
                {inspections.slice(0, sectionLimits.inspections).map((i) => {
                const isCancellable =
                  i.status === "pending_advertiser" ||
                  i.status === "reschedule_proposed" ||
                  i.status === "requested" ||
                  i.status === "awaiting_payment" ||
                  i.status === "payment_failed" ||
                  i.status === "paid" ||
                  i.status === "confirmed";
                const isConfirmedViewing = i.status === "paid" || i.status === "confirmed";
                const isPastViewing = new Date(i.scheduled_at).getTime() <= Date.now();
                const canPay =
                  (i.status === "awaiting_payment" || i.status === "payment_failed") &&
                  i.total_fee_ngn > 0;
                return (
                <div key={i.id} className="space-y-2 rounded-2xl border border-line bg-white/85 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <StatusPill status={i.status} />
                    <span className="font-mono text-xs tabular-nums text-ink-muted">
                      {formatDateTime(i.scheduled_at)}
                    </span>
                  </div>
                  {i.property?.slug ? (
                    <Link
                      to={`/properties/${i.property.slug}`}
                      className="block font-medium text-ink hover:text-brand hover:underline"
                    >
                      {i.property.title}
                    </Link>
                  ) : (
                    <p className="font-medium text-ink">{i.property?.title}</p>
                  )}
                  <p className="text-xs text-ink-muted">Host: {i.host?.name}</p>

                  {i.total_fee_ngn > 0 && (
                    <p className="text-xs font-mono text-ink-muted">
                      Fee snapshot: <strong className="text-ink">{formatNaira(i.total_fee_ngn)}</strong>
                      {i.payment_reference ? ` · Ref: ${i.payment_reference}` : ""}
                    </p>
                  )}

                  {(i.status === "pending_advertiser" || i.status === "requested") &&
                    i.response_deadline && (
                      <p className="text-[11px] text-amber-800">
                        Advertiser response deadline: {formatDateTime(i.response_deadline)}
                      </p>
                    )}

                  {i.status === "reschedule_proposed" && i.proposed_scheduled_at && (
                    <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                      <p className="font-semibold">
                        Host proposed a new time: {formatDateTime(i.proposed_scheduled_at)}
                      </p>
                      {i.proposal_note && <p className="text-amber-900">{i.proposal_note}</p>}
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            setErrorMsg("");
                            try {
                              await inspectionsApi.acceptProposal(i.id);
                              setToast("New viewing time accepted!");
                              load();
                            } catch (err) {
                              setErrorMsg(
                                err instanceof Error ? err.message : "Could not accept proposed time",
                              );
                            }
                          }}
                          className="rounded-lg bg-ink px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
                        >
                          Accept New Time
                        </button>
                      </div>
                    </div>
                  )}

                  {canPay && i.payment_deadline && (
                    <p className="text-[11px] font-medium text-indigo-800">
                      Pay before {formatDateTime(i.payment_deadline)} to keep your slot.
                    </p>
                  )}

                  {i.status === "expired" && (
                    <div className="rounded-xl bg-stone/70 px-3 py-2 text-xs text-ink-muted">
                      {i.expired_reason === "payment_timeout"
                        ? "Payment deadline elapsed before checkout completed."
                        : "Advertiser did not respond within 24 hours."}
                      {i.property?.slug && (
                        <>
                          {" "}
                          <Link
                            to={`/properties/${i.property.slug}`}
                            className="font-medium text-ink underline"
                          >
                            Request another time
                          </Link>
                        </>
                      )}
                    </div>
                  )}

                  {i.status === "declined" && (
                    <div className="rounded-xl bg-red-50/70 px-3 py-2 text-xs text-red-900">
                      {i.decline_reason
                        ? `Declined: ${i.decline_reason}`
                        : "The advertiser could not accommodate this slot."}
                      {i.property?.slug && (
                        <>
                          {" "}
                          <Link
                            to={`/properties/${i.property.slug}`}
                            className="font-medium underline"
                          >
                            Pick another time
                          </Link>
                        </>
                      )}
                    </div>
                  )}

                  {i.needs_reconciliation && (
                    <div className="rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-xs text-orange-900">
                      Late payment recorded ({i.payment_reference ?? "Paystack"}) and flagged for Ops reconciliation or refund.
                    </div>
                  )}

                  {canPay && (
                    <button
                      type="button"
                      disabled={payingInspId === i.id}
                      onClick={async () => {
                        setErrorMsg("");
                        setPayingInspId(i.id);
                        try {
                          const init = await inspectionsApi.initializePayment(
                            i.id,
                            `${window.location.origin}/account`,
                          );
                          if (init.authorization_url) {
                            window.location.href = init.authorization_url;
                          } else {
                            setErrorMsg("Paystack did not return a checkout URL.");
                          }
                        } catch (err) {
                          setErrorMsg(
                            err instanceof Error ? err.message : "Could not initialize payment",
                          );
                          load();
                        } finally {
                          setPayingInspId(null);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-3.5 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
                    >
                      <CreditCard size={13} />
                      {payingInspId === i.id
                        ? "Redirecting..."
                        : i.status === "payment_failed"
                          ? `Retry Payment (${formatNaira(i.total_fee_ngn)})`
                          : `Pay ${formatNaira(i.total_fee_ngn)} via Paystack`}
                    </button>
                  )}

                  {i.priority_rebook_eligible && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                      <p className="flex items-center gap-1.5 font-semibold">
                        <AlertTriangle size={13} /> We&apos;re sorry: this viewing was{" "}
                        {i.is_no_show ? "missed" : "cancelled"} by the agent.
                      </p>
                      {i.cancellation_reason && (
                        <p className="mt-0.5 text-[11px]">{i.cancellation_reason}</p>
                      )}
                      <button
                        type="button"
                        onClick={() => setRebookInsp(i)}
                        className="btn-primary mt-2 px-3.5 py-1.5 text-[11px]"
                      >
                        Priority Rebook (Pick Earliest Slot)
                      </button>
                    </div>
                  )}

                  {isCancellable && (
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      {isConfirmedViewing && isPastViewing && (
                        <button
                          type="button"
                          onClick={async () => {
                            setErrorMsg("");
                            try {
                              await inspectionsApi.update(i.id, { status: "completed" });
                              setToast("Viewing marked attended! You can now share a verified review.");
                              load();
                            } catch (err) {
                              setErrorMsg(
                                err instanceof Error
                                  ? err.message
                                  : "Could not confirm viewing attendance",
                              );
                            }
                          }}
                          className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
                        >
                          Confirm Viewing Attended
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          setErrorMsg("");
                          try {
                            await inspectionsApi.update(i.id, { status: "cancelled" });
                            setToast("Viewing cancelled.");
                            load();
                          } catch (err) {
                            setErrorMsg(
                              err instanceof Error ? err.message : "Could not cancel viewing",
                            );
                          }
                        }}
                        className="text-[11px] font-medium text-ink-muted underline hover:text-danger"
                      >
                        Cancel Viewing
                      </button>
                      {isConfirmedViewing && isPastViewing && (
                          <button
                            type="button"
                            onClick={async () => {
                              setErrorMsg("");
                              try {
                                await inspectionsApi.cancelOrNoShow(i.id, {
                                  reason: "Agent did not arrive for the scheduled viewing.",
                                  is_no_show: true,
                                });
                                setToast(
                                  "No-show logged. We've unlocked priority rebook slots for you.",
                                );
                                load();
                              } catch (err) {
                                setErrorMsg(
                                  err instanceof Error
                                    ? err.message
                                    : "Could not report agent no-show",
                                );
                              }
                            }}
                            className="text-[11px] font-medium text-danger underline"
                          >
                            Report Agent No-Show
                          </button>
                        )}
                    </div>
                  )}
                </div>
                );
              })}
                {inspections.length > sectionLimits.inspections && (
                  <button
                    type="button"
                    onClick={() => bumpSectionLimit("inspections")}
                    className="w-full rounded-xl border border-line bg-white py-2 text-xs font-medium text-ink hover:bg-stone"
                  >
                    Show more inspections ({sectionLimits.inspections} of {inspections.length})
                  </button>
                )}
              </>
            )}
          </div>
        </GlassBentoCard>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div id="section-saved" className={mobileTab === "saved" ? "block scroll-mt-20" : "hidden scroll-mt-20 md:block"}>
        <GlassBentoCard title={`Saved Listings (${saved.length})`} icon={<Heart size={15} />}>
          <div className="space-y-3">
            {saved.length === 0 ? (
              <EmptyState
                compact
                variant="listings"
                title="Your shortlist is empty"
                description="Tap the heart icon on any listing to compare your favourites here."
                action={
                  <Link to="/properties" className="btn-primary px-4 py-2 text-xs">
                    Explore Properties
                  </Link>
                }
              />
            ) : (
              <>
                {saved.slice(0, sectionLimits.saved).map((item) => {
                const cover = getPropertyCoverThumb(item.property);
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-white/85 p-3.5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-stone text-ink-faint">
                        {cover ? (
                          <img src={cover} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <Building2 size={16} />
                        )}
                      </div>
                      <div className="min-w-0">
                        <Link
                          to={`/properties/${item.property.slug}`}
                          className="block truncate text-sm font-medium text-ink hover:underline"
                        >
                          {item.property.title}
                        </Link>
                        <p className="truncate text-xs tabular-nums text-ink-muted">
                          {item.property.area}, {item.property.state} ·{" "}
                          <span className="font-mono font-medium text-ink">
                            {formatNaira(item.property.price_ngn)}
                          </span>
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await propertiesApi.unsaveProperty(item.property_id);
                        load();
                      }}
                      className="rounded-full p-2 text-ink-muted transition-colors hover:bg-stone hover:text-danger"
                      aria-label="Remove saved listing"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                );
              })}
                {saved.length > sectionLimits.saved && (
                  <button
                    type="button"
                    onClick={() => bumpSectionLimit("saved", 6)}
                    className="w-full rounded-xl border border-line bg-white py-2 text-xs font-medium text-ink hover:bg-stone"
                  >
                    Show more saved ({sectionLimits.saved} of {saved.length})
                  </button>
                )}
              </>
            )}
          </div>
        </GlassBentoCard>
        </div>

        <div id="section-alerts" className={mobileTab === "alerts" ? "block scroll-mt-20" : "hidden scroll-mt-20 md:block"}>
        <GlassBentoCard title={`Saved Searches & Alerts (${alerts.length})`} icon={<Bell size={15} />}>
          <p className="mb-3 text-xs text-ink-muted">
            Get notified when new listings match your saved search filters.
          </p>
          <div className="space-y-3">
            {alerts.length === 0 ? (
              <EmptyState
                compact
                variant="search"
                title="No saved searches yet"
                description="Apply your filters on Explore Listings and save a search to track new matches."
                action={
                  <Link to="/properties" className="btn-primary px-4 py-2 text-xs">
                    Create Saved Search
                  </Link>
                }
              />
            ) : (
              <>
                {alerts.slice(0, sectionLimits.alerts).map((alert) => {
                  const params = new URLSearchParams();
                  Object.entries(alert.filters ?? {}).forEach(([k, v]) => {
                    if (v !== undefined && v !== null && String(v).trim() !== "") {
                      params.set(k, String(v));
                    }
                  });
                  const queryStr = params.toString();
                  const searchHref = queryStr ? `/properties?${queryStr}` : "/properties";
                  return (
                <div
                  key={alert.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-white/85 p-3.5"
                >
                  <div className="min-w-0">
                    <Link to={searchHref} className="block truncate text-sm font-medium text-ink hover:underline">
                      {alert.label}
                    </Link>
                    <p className="text-[11px] tabular-nums text-ink-faint">
                      Saved {formatDate(alert.created_at)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Link
                      to={searchHref}
                      className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-stone"
                    >
                      Run Search
                    </Link>
                    <button
                      type="button"
                      onClick={async () => {
                        await propertiesApi.deleteAlert(alert.id);
                        load();
                      }}
                      className="rounded-full p-2 text-ink-muted transition-colors hover:bg-stone hover:text-danger"
                      aria-label="Delete saved search alert"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
                  );
                })}
                {alerts.length > sectionLimits.alerts && (
                  <button
                    type="button"
                    onClick={() => bumpSectionLimit("alerts")}
                    className="w-full rounded-xl border border-line bg-white py-2 text-xs font-medium text-ink hover:bg-stone"
                  >
                    Show more alerts ({sectionLimits.alerts} of {alerts.length})
                  </button>
                )}
              </>
            )}
          </div>
        </GlassBentoCard>
        </div>
      </div>

      {myReviews.length > 0 && (
        <div className={mobileTab === "reviews" ? "block" : "hidden md:block"}>
        <GlassBentoCard title={`My Submitted Reviews (${myReviews.length})`} icon={<Star size={15} />}>
          <div className="space-y-3">
            {myReviews.slice(0, sectionLimits.reviews).map((rev) => (
              <div key={rev.id} className="rounded-2xl border border-line bg-white/85 p-4 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {rev.property?.slug ? (
                    <Link
                      to={`/properties/${rev.property.slug}`}
                      className="text-sm font-medium text-ink hover:text-brand hover:underline"
                    >
                      {rev.property.title}
                    </Link>
                  ) : (
                    <span className="text-sm font-medium text-ink">
                      {rev.property?.title ?? rev.property_id}
                    </span>
                  )}
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                      <Star size={12} className="fill-amber-400 text-amber-400" /> {rev.rating}.0
                    </span>
                    <StatusPill status={rev.moderation_status} />
                  </div>
                </div>
                <p className="text-xs text-ink-muted">{rev.comment}</p>
                {rev.tags && rev.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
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
                {rev.auto_flag_reason && rev.moderation_status === "held" && (
                  <p className="rounded-xl bg-amber-50 px-3 py-1.5 text-[11px] text-amber-900">
                    Moderation flag: {rev.auto_flag_reason}
                  </p>
                )}
                {rev.moderation_notes && (
                  <p className="text-[11px] text-ink-faint">Moderator note: {rev.moderation_notes}</p>
                )}
              </div>
            ))}
            {myReviews.length > sectionLimits.reviews && (
              <button
                type="button"
                onClick={() => bumpSectionLimit("reviews")}
                className="w-full rounded-xl border border-line bg-white py-2 text-xs font-medium text-ink hover:bg-stone"
              >
                Show more reviews ({sectionLimits.reviews} of {myReviews.length})
              </button>
            )}
          </div>
        </GlassBentoCard>
        </div>
      )}

      <PriorityRebookModal
        inspection={rebookInsp}
        onClose={() => {
          setRebookInsp(null);
          if (searchParams.has("priority_rebook")) {
            const next = new URLSearchParams(searchParams);
            next.delete("priority_rebook");
            setSearchParams(next, { replace: true });
          }
        }}
        onSuccess={() => {
          setToast("Priority viewing confirmed! We'll check in with you afterward.");
          load();
        }}
      />

      <MarkOfferPaidModal
        offer={payingOffer}
        onClose={() => setPayingOffer(null)}
        onSuccess={() => {
          setToast("Payment proof submitted for host & admin confirmation.");
          load();
        }}
      />

      <TransactionDetailDrawer
        transaction={selectedTxn}
        onClose={() => setSelectedTxn(null)}
      />

      {activePrompt && (
        <ReviewModal
          key={`portal-review-${activePrompt.id}`}
          open={Boolean(activePrompt)}
          onClose={() => {
            setActivePrompt(null);
            if (searchParams.has("review_inspection")) {
              const next = new URLSearchParams(searchParams);
              next.delete("review_inspection");
              setSearchParams(next, { replace: true });
            }
          }}
          propertyId={activePrompt.property_id}
          propertyTitle={activePrompt.property?.title ?? "Property"}
          promptId={activePrompt.id}
          onSubmitted={(status, flagReason) => {
            if (status === "held") {
              setToast(`Your review was held by moderation: ${flagReason ?? "Policy check"}`);
            } else {
              setToast("Thank you! Your verified review has been sent for quick moderation.");
            }
            load();
          }}
        />
      )}
    </div>
  );
}

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  Building2,
  Calendar,
  HandCoins,
  Heart,
  ReceiptText,
  Star,
  Trash2,
} from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { GlassBentoCard, StatusPill } from "../../components/ui";
import { PriorityRebookModal, TransactionDetailDrawer } from "../../features/deals";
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
  const [selectedTxn, setSelectedTxn] = useState<Transaction | null>(null);
  const [toast, setToast] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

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
      o.status === "accepted" ||
      o.status === "payment_pending_verification",
  ).length;
  const upcomingInspectionsCount = inspections.filter(
    (i) => i.status === "requested" || i.status === "confirmed",
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink">
            Customer Portal
          </h1>
          <p className="text-sm text-ink-muted">
            Track your offers, booked viewings, saved listings, search alerts, and verified receipts.
          </p>
        </div>
        <Link to="/properties" className="btn-primary px-4 py-2.5 text-xs">
          Explore Listings <ArrowUpRight size={14} />
        </Link>
      </div>

      {/* At-a-glance KPI Summary Strip (uxpeak metric hierarchy) */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <div className="surface-card rounded-2xl bg-white p-4">
          <div className="flex items-center justify-between text-xs text-ink-muted">
            <span>Active Offers</span>
            <HandCoins size={14} />
          </div>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-ink">
            {activeOffersCount}
          </p>
        </div>
        <div className="surface-card rounded-2xl bg-white p-4">
          <div className="flex items-center justify-between text-xs text-ink-muted">
            <span>Scheduled Viewings</span>
            <Calendar size={14} />
          </div>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-ink">
            {upcomingInspectionsCount}
          </p>
        </div>
        <div className="surface-card rounded-2xl bg-white p-4">
          <div className="flex items-center justify-between text-xs text-ink-muted">
            <span>Saved Homes</span>
            <Heart size={14} />
          </div>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-ink">
            {saved.length}
          </p>
        </div>
        <div className="surface-card rounded-2xl bg-white p-4">
          <div className="flex items-center justify-between text-xs text-ink-muted">
            <span>Search Alerts</span>
            <Bell size={14} />
          </div>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-ink">
            {alerts.length}
          </p>
        </div>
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

      <div className={mobileTab === "offers" ? "block" : "hidden md:block"}>
        <GlassBentoCard title={`My Offers & Reservations (${offers.length})`} icon={<HandCoins size={15} />}>
        <div className="space-y-3">
          {offers.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-line-strong bg-white/60 p-4">
              <div>
                <p className="text-xs font-medium text-ink">No offers submitted yet</p>
                <p className="mt-0.5 text-xs text-ink-muted">
                  When you make an offer or reserve a property, live status updates appear here.
                </p>
              </div>
              <Link to="/properties" className="btn-tertiary px-3.5 py-1.5 text-xs">
                Browse Homes
              </Link>
            </div>
          ) : (
            <>
              {offers.slice(0, sectionLimits.offers).map((offer) => {
              const thumb = getPhotoThumbUrl(
                offer.property?.cover_thumbnail || offer.property?.cover_image,
              );
              return (
                <div
                  key={offer.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-white/85 p-4"
                >
                  <div className="flex items-center gap-3.5">
                    <div className="flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-stone text-ink-faint">
                      {thumb ? (
                        <img src={thumb} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <Building2 size={16} />
                      )}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <StatusPill status={offer.status} />
                        <span className="font-mono text-sm font-semibold tabular-nums text-ink">
                          {formatNaira(offer.offered_amount_ngn)}
                        </span>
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
                  {offer.status === "submitted" && (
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
                      className="rounded-xl border border-line bg-white px-3 py-1.5 text-xs font-medium text-danger transition-colors hover:bg-red-50"
                    >
                      Cancel Offer
                    </button>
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
        <div className={mobileTab === "deals" ? "block" : "hidden md:block"}>
        <GlassBentoCard title={`My Closed Deals (${txns.length})`} icon={<ReceiptText size={15} />}>
          <div className="space-y-3">
            {txns.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-line-strong bg-white/60 p-4">
                <p className="text-xs font-medium text-ink">No finalized receipts yet</p>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Completed purchases and rental agreements generate verified NGN receipts here.
                </p>
              </div>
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

        <div className={mobileTab === "inspections" ? "block" : "hidden md:block"}>
        <GlassBentoCard title={`My Inspections (${inspections.length})`} icon={<Calendar size={15} />}>
          <div className="space-y-3">
            {inspections.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-line-strong bg-white/60 p-4">
                <div>
                  <p className="text-xs font-medium text-ink">No viewings scheduled</p>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Book an in-person or live video walkthrough on any listing.
                  </p>
                </div>
                <Link to="/properties" className="btn-tertiary px-3 py-1.5 text-xs">
                  Find a Property
                </Link>
              </div>
            ) : (
              <>
                {inspections.slice(0, sectionLimits.inspections).map((i) => (
                <div key={i.id} className="space-y-2 rounded-2xl border border-line bg-white/85 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <StatusPill status={i.status} />
                    <span className="font-mono text-xs tabular-nums text-ink-muted">
                      {formatDateTime(i.scheduled_at)}
                    </span>
                  </div>
                  <p className="font-medium text-ink">{i.property?.title}</p>
                  <p className="text-xs text-ink-muted">Host: {i.host?.name}</p>

                  {i.priority_rebook_eligible && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                      <p className="flex items-center gap-1.5 font-semibold">
                        <AlertTriangle size={13} /> We&apos;re sorry - this viewing was{" "}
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

                  {(i.status === "requested" || i.status === "confirmed") && (
                    <div className="flex flex-wrap items-center gap-3 pt-1">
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
                      {i.status === "confirmed" &&
                        new Date(i.scheduled_at).getTime() < Date.now() && (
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
              ))}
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
        <div className={mobileTab === "saved" ? "block" : "hidden md:block"}>
        <GlassBentoCard title={`Saved Listings (${saved.length})`} icon={<Heart size={15} />}>
          <div className="space-y-3">
            {saved.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-line-strong bg-white/60 p-4">
                <div>
                  <p className="text-xs font-medium text-ink">Your shortlist is empty</p>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Tap the heart icon on any listing to compare your favourites here.
                  </p>
                </div>
                <Link to="/properties" className="btn-tertiary px-3 py-1.5 text-xs">
                  Explore
                </Link>
              </div>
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

        <div className={mobileTab === "alerts" ? "block" : "hidden md:block"}>
        <GlassBentoCard title={`Watched Search Alerts (${alerts.length})`} icon={<Bell size={15} />}>
          <div className="space-y-3">
            {alerts.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-line-strong bg-white/60 p-4">
                <div>
                  <p className="text-xs font-medium text-ink">No active search alerts</p>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Save a filtered search to get notified the moment matching properties publish.
                  </p>
                </div>
                <Link to="/properties" className="btn-tertiary px-3 py-1.5 text-xs">
                  Search &amp; Watch
                </Link>
              </div>
            ) : (
              <>
                {alerts.slice(0, sectionLimits.alerts).map((alert) => (
                <div
                  key={alert.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-white/85 p-3.5"
                >
                  <div>
                    <p className="text-sm font-medium text-ink">{alert.label}</p>
                    <p className="text-[11px] tabular-nums text-ink-faint">
                      Watching since {formatDate(alert.created_at)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await propertiesApi.deleteAlert(alert.id);
                      load();
                    }}
                    className="rounded-full p-2 text-ink-muted transition-colors hover:bg-stone hover:text-danger"
                    aria-label="Delete search alert"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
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
                  <span className="text-sm font-medium text-ink">
                    {rev.property?.title ?? rev.property_id}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                      <Star size={12} className="fill-amber-400 text-amber-400" /> {rev.rating}.0
                    </span>
                    <StatusPill status={rev.moderation_status} />
                  </div>
                </div>
                <p className="text-xs text-ink-muted">{rev.comment}</p>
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

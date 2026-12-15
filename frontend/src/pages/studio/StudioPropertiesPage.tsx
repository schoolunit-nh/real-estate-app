import { useEffect, useState } from "react";
import { Check, Clock, Edit3, ExternalLink, Plus, Send, ShieldAlert, Sparkles, Trash2, X } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { Combobox, EmptyState, GlassBentoCard, Modal, NairaPrice, PageHeader, PaginationBar, StatusPill, TitleBadge, type ComboboxOption } from "../../components/ui";
import { propertiesApi } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";
import { formatDate } from "../../lib/format";
import { getPropertyCoverThumb } from "../../lib/media";
import type { Property } from "../../types";

const STATUS_OPTIONS: ComboboxOption[] = [
  { value: "", label: "All Statuses" },
  { value: "draft", label: "Drafts" },
  { value: "pending_review", label: "Pending Review" },
  { value: "changes_requested", label: "Changes Requested" },
  { value: "published", label: "Published Live" },
  { value: "reserved", label: "Reserved" },
  { value: "suspended", label: "Suspended" },
  { value: "sold", label: "Sold" },
  { value: "rented", label: "Rented" },
];

const STUDIO_PAGE_SIZE = 15;

export function StudioPropertiesPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const statusFilter = searchParams.get("status") ?? "";
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [items, setItems] = useState<Property[]>([]);
  const [incomingLinks, setIncomingLinks] = useState<Property[]>([]);
  const [incomingAgentLinks, setIncomingAgentLinks] = useState<Property[]>([]);
  const [promoteTarget, setPromoteTarget] = useState<Property | null>(null);
  const [promoteBusy, setPromoteBusy] = useState(false);
  const [promoteError, setPromoteError] = useState("");
  const [actionError, setActionError] = useState("");
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [respondingLinkId, setRespondingLinkId] = useState<string | null>(null);

  function load() {
    propertiesApi
      .listMine({
        status: statusFilter || undefined,
        limit: STUDIO_PAGE_SIZE + 1,
        offset: (page - 1) * STUDIO_PAGE_SIZE,
      })
      .then((rows) => {
        setHasNext(rows.length > STUDIO_PAGE_SIZE);
        setItems(rows.slice(0, STUDIO_PAGE_SIZE));
      })
      .catch(() => {});
    propertiesApi
      .listIncomingLandlordLinks()
      .then(setIncomingLinks)
      .catch(() => {});
    propertiesApi
      .listIncomingAgentLinks()
      .then(setIncomingAgentLinks)
      .catch(() => {});
  }

  useEffect(() => {
    setPage(1);
  }, [statusFilter]);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, page]);

  async function handlePromote(tier: "featured_sale" | "premium_sale") {
    if (!promoteTarget) return;
    setPromoteError("");
    setPromoteBusy(true);
    try {
      const res = await propertiesApi.promote(promoteTarget.id, tier);
      if (res.authorization_url) {
        window.location.href = res.authorization_url;
      }
    } catch (err) {
      setPromoteError(
        err instanceof Error ? err.message : "Could not initialize Paystack payment.",
      );
    } finally {
      setPromoteBusy(false);
    }
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeader
        title="My Listings"
        description="Drafts, listings in review and live properties."
        actions={
          <>
            <div className="w-full sm:w-52">
              <Combobox
                options={STATUS_OPTIONS}
                value={statusFilter}
                onChange={(v) => setSearchParams(v ? { status: v } : {})}
                placeholder="All stages"
              />
            </div>
            <Link
              to="/studio/properties/new"
              className="hidden min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-medium text-white shadow-sm transition-colors hover:bg-brand-hover sm:inline-flex"
            >
              <Plus size={14} /> New draft
            </Link>
          </>
        }
      />

      {actionError && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-danger">
          {actionError}
          {/verify your identity/i.test(actionError) && (
            <>
              {" "}
              <Link to="/studio/kyc" className="font-semibold underline">
                Verify now
              </Link>
            </>
          )}
        </p>
      )}

      {incomingLinks.length > 0 && (
        <div className="space-y-2.5 rounded-2xl border border-amber-300 bg-amber-50/70 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-950">
            <ShieldAlert size={15} className="text-amber-700" />
            <span>Incoming Landlord Link Requests ({incomingLinks.length})</span>
          </div>
          <p className="text-xs text-amber-900">
            Agents listed you as the property landlord. Approve only if you authorized this listing.
          </p>
          <div className="space-y-2">
            {incomingLinks.map((reqProp) => (
              <div
                key={reqProp.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-white px-4 py-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-ink">{reqProp.title}</p>
                  <p className="text-ink-muted">
                    Requested by {reqProp.creator?.name || "Agent"} · {reqProp.area || reqProp.city}, {reqProp.state}
                  </p>
                  {reqProp.landlord_mandate_url && (
                    <a
                      href={reqProp.landlord_mandate_url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-flex items-center gap-1 font-medium text-brand underline"
                    >
                      View Mandate Letter <ExternalLink size={11} />
                    </a>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={respondingLinkId === reqProp.id}
                    onClick={async () => {
                      setRespondingLinkId(reqProp.id);
                      try {
                        await propertiesApi.respondLandlordLink(reqProp.id, { decision: "approve" });
                        load();
                      } catch (err) {
                        setActionError(err instanceof Error ? err.message : "Could not approve link");
                      } finally {
                        setRespondingLinkId(null);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    <Check size={12} /> Approve Link
                  </button>
                  <button
                    type="button"
                    disabled={respondingLinkId === reqProp.id}
                    onClick={async () => {
                      setRespondingLinkId(reqProp.id);
                      try {
                        await propertiesApi.respondLandlordLink(reqProp.id, { decision: "reject" });
                        load();
                      } catch (err) {
                        setActionError(err instanceof Error ? err.message : "Could not decline link");
                      } finally {
                        setRespondingLinkId(null);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 font-semibold text-danger hover:bg-red-50 disabled:opacity-50"
                  >
                    <X size={12} /> Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {incomingAgentLinks.length > 0 && (
        <div className="space-y-2.5 rounded-2xl border border-emerald-300 bg-emerald-50/70 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-950">
            <ShieldAlert size={15} className="text-emerald-700" />
            <span>Incoming Agent Representation Requests ({incomingAgentLinks.length})</span>
          </div>
          <p className="text-xs text-emerald-900">
            A property owner requested to assign you as the licensed agent. Accept only if you have agreed to market this listing.
          </p>
          <div className="space-y-2">
            {incomingAgentLinks.map((reqProp) => (
              <div
                key={reqProp.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-white px-4 py-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-ink">{reqProp.title}</p>
                  <p className="text-ink-muted">
                    Requested by {reqProp.creator?.name || "Landlord"} · {reqProp.area || reqProp.city}, {reqProp.state}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={respondingLinkId === reqProp.id}
                    onClick={async () => {
                      setRespondingLinkId(reqProp.id);
                      try {
                        await propertiesApi.respondAgentLink(reqProp.id, { decision: "approve" });
                        load();
                      } catch (err) {
                        setActionError(err instanceof Error ? err.message : "Could not accept assignment");
                      } finally {
                        setRespondingLinkId(null);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-brand px-3 py-1.5 font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
                  >
                    <Check size={12} /> Accept Representation
                  </button>
                  <button
                    type="button"
                    disabled={respondingLinkId === reqProp.id}
                    onClick={async () => {
                      setRespondingLinkId(reqProp.id);
                      try {
                        await propertiesApi.respondAgentLink(reqProp.id, { decision: "reject" });
                        load();
                      } catch (err) {
                        setActionError(err instanceof Error ? err.message : "Could not decline assignment");
                      } finally {
                        setRespondingLinkId(null);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 font-semibold text-danger hover:bg-red-50 disabled:opacity-50"
                  >
                    <X size={12} /> Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <EmptyState
          variant="listings"
          title={statusFilter ? "No listings in this stage" : "No listings yet"}
          description={
            statusFilter
              ? "Switch back to all listings or start a new property draft."
              : "Create a new property draft and submit it to the Admin review pipeline."
          }
          action={
            statusFilter ? (
              <button
                type="button"
                onClick={() => setSearchParams({})}
                className="btn-primary px-4 py-2 text-xs"
              >
                Show All Listings
              </button>
            ) : (
              <Link to="/studio/properties/new" className="btn-primary px-4 py-2 text-xs">
                <Plus size={14} /> Create First Listing
              </Link>
            )
          }
          secondaryAction={
            statusFilter ? (
              <Link to="/studio/properties/new" className="btn-tertiary px-4 py-2 text-xs">
                New Property Draft
              </Link>
            ) : !user?.is_verified_partner ? (
              <Link to="/studio/kyc" className="btn-tertiary px-4 py-2 text-xs">
                Verify Identity
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {items.map((prop) => {
            const isSale = prop.listing_type !== "rent" && prop.listing_type !== "shortlet";
            const tierLabel =
              prop.listing_tier === "premium_sale"
                ? "Premium Sale"
                : prop.listing_tier === "featured_sale"
                  ? "Featured Sale"
                  : isSale
                    ? "Free Basic Sale"
                    : "Free Rental";

            return (
              <GlassBentoCard key={prop.id} className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3.5 sm:items-center sm:gap-4">
                  <img
                    src={getPropertyCoverThumb(prop)}
                    alt={prop.title}
                    loading="lazy"
                    className="h-20 w-24 shrink-0 rounded-2xl bg-stone object-cover"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusPill status={prop.status} />
                      {prop.has_pending_edit && (
                        <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
                          Edit Pending Review
                        </span>
                      )}
                      {prop.landlord_id && prop.landlord_link_status === "pending_approval" && (
                        <StatusPill status="pending_approval" />
                      )}
                      {prop.agent_id && prop.agent_link_status === "pending_approval" && (
                        <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
                          Agent Acceptance Pending
                        </span>
                      )}
                      <TitleBadge
                        docType={prop.title_document_type}
                        verified={prop.title_verified}
                        verificationStatus={prop.title_verification_status}
                        compact
                      />
                      <span className="rounded-full border border-line bg-stone/70 px-2 py-0.5 text-[10px] font-medium text-ink-muted">
                        {tierLabel}
                      </span>
                    </div>
                    <h3 className="mt-1.5 line-clamp-1 font-semibold text-ink">{prop.title}</h3>
                    <p className="text-xs text-ink-muted">
                      {prop.area || prop.city}, {prop.state} ·{" "}
                      <NairaPrice amount={prop.price_ngn} period={prop.rent_period} />
                      {prop.draft_expires_at && (prop.status === "draft" || prop.status === "changes_requested") && (
                        <span> · Expires {formatDate(prop.draft_expires_at)}</span>
                      )}
                    </p>
                    {prop.review_notes &&
                      (prop.status === "changes_requested" || prop.status === "rejected" || prop.status === "suspended") && (
                        <p className="mt-1 text-xs text-orange-800">Note: {prop.review_notes}</p>
                      )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {(prop.status === "draft" || prop.status === "changes_requested") && (
                    <>
                      <button
                        type="button"
                        onClick={async () => {
                          setActionError("");
                          try {
                            await propertiesApi.extendDraft(prop.id);
                            load();
                          } catch (err) {
                            setActionError(err instanceof Error ? err.message : "Could not extend draft.");
                          }
                        }}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-full border border-line bg-white px-3 py-2 text-xs font-medium text-ink hover:bg-stone"
                      >
                        <Clock size={12} /> +30d
                      </button>
                      <button
                        type="button"
                        disabled={submittingId === prop.id}
                        onClick={async () => {
                          setActionError("");
                          setSubmittingId(prop.id);
                          try {
                            await propertiesApi.submitForReview(prop.id);
                            load();
                          } catch (err) {
                            setActionError(err instanceof Error ? err.message : "Could not submit this listing.");
                          } finally {
                            setSubmittingId(null);
                          }
                        }}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-full bg-ink px-3.5 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
                      >
                        <Send size={12} /> Submit Review
                      </button>
                    </>
                  )}
                  {isSale && prop.tier_payment_status !== "paid" && prop.status !== "sold" && (
                    <button
                      type="button"
                      onClick={() => {
                        setPromoteError("");
                        setPromoteTarget(prop);
                      }}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900 hover:bg-amber-100"
                    >
                      <Sparkles size={12} /> Promote Sale
                    </button>
                  )}
                  <Link
                    to={`/studio/properties/${prop.id}/edit`}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-full border border-line bg-white px-3.5 py-2 text-xs font-medium text-ink hover:bg-stone"
                  >
                    <Edit3 size={12} /> Edit
                  </Link>
                  {(prop.status === "draft" || prop.status === "rejected") && (
                    <button
                      type="button"
                      onClick={async () => {
                        await propertiesApi.deleteDraft(prop.id);
                        load();
                      }}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-full border border-red-200 bg-white px-3 py-2 text-xs font-medium text-danger hover:bg-red-50"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </GlassBentoCard>
            );
          })}
        </div>
      )}

      <PaginationBar
        page={page}
        hasNext={hasNext}
        currentCount={items.length}
        onPageChange={setPage}
      />

      <Modal
        open={Boolean(promoteTarget)}
        onClose={() => setPromoteTarget(null)}
        title="Promote Sale Listing"
        subtitle={promoteTarget?.title}
      >
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-ink-muted">
            Rental advertisements and Basic Sale advertisements are <strong>free</strong> on JajaRent.com. Upgrade this sale listing via <strong>Paystack</strong> for priority placement:
          </p>

          {promoteError && (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-3 text-xs text-danger">
              {promoteError}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col justify-between rounded-2xl border border-line bg-stone/40 p-4">
              <div>
                <p className="text-sm font-semibold text-ink">Featured Sale</p>
                <p className="mt-1 font-mono text-lg font-bold text-ink">₦25,000</p>
                <p className="mt-1 text-xs text-ink-muted">
                  Priority placement in search results and Featured badge for 30 days.
                </p>
              </div>
              <button
                type="button"
                disabled={promoteBusy}
                onClick={() => handlePromote("featured_sale")}
                className="btn-secondary mt-4 w-full py-2.5 text-xs"
              >
                {promoteBusy ? "Connecting Paystack..." : "Pay ₦25,000 with Paystack"}
              </button>
            </div>

            <div className="flex flex-col justify-between rounded-2xl border border-ink bg-white p-4 shadow-xs">
              <div>
                <p className="text-sm font-semibold text-ink">Premium Sale</p>
                <p className="mt-1 font-mono text-lg font-bold text-ink">₦50,000</p>
                <p className="mt-1 text-xs text-ink-muted">
                  Top homepage &amp; search placement, Featured badge, and boosted visibility for 60 days.
                </p>
              </div>
              <button
                type="button"
                disabled={promoteBusy}
                onClick={() => handlePromote("premium_sale")}
                className="btn-primary mt-4 w-full py-2.5 text-xs"
              >
                {promoteBusy ? "Connecting Paystack..." : "Pay ₦50,000 with Paystack"}
              </button>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}

import { useEffect, useState } from "react";
import { CalendarCheck, FilePenLine, HandCoins, Plus, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { compactNumber } from "../../components/charts";
import { AttentionList, DashCard, StatTile, type AttentionItem } from "../../components/ui";
import { UpcomingViewingsList } from "../../features/studio";
import { catalogApi, inspectionsApi, kycApi, offersApi, type KycSubmission } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";
import { formatNaira } from "../../lib/format";
import type { Inspection, Offer, StudioAnalytics } from "../../types";

function greeting(date = new Date()): string {
  const h = date.getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

export function StudioOverviewPage() {
  const { user } = useAuth();
  const [analytics, setAnalytics] = useState<StudioAnalytics | null>(null);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [inspections, setInspections] = useState<Inspection[]>([]);
  // undefined = loading, null = never submitted
  const [kyc, setKyc] = useState<KycSubmission | null | undefined>(undefined);
  const [error, setError] = useState("");

  useEffect(() => {
    catalogApi
      .getStudioAnalytics()
      .then(setAnalytics)
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load your studio"));
    offersApi.list().then(setOffers).catch(() => {});
    inspectionsApi.list().then(setInspections).catch(() => {});
    kycApi
      .getMe()
      .then(setKyc)
      .catch(() => setKyc(null));
  }, []);

  if (error) {
    return <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-danger">{error}</div>;
  }

  if (!analytics) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="skeleton-shimmer h-10 w-64 rounded-xl" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="skeleton-shimmer h-20 rounded-[18px]" />
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="skeleton-shimmer h-56 rounded-[18px] lg:col-span-5" />
          <div className="skeleton-shimmer h-56 rounded-[18px] lg:col-span-7" />
        </div>
      </div>
    );
  }

  const firstName = user?.name?.split(" ")[0] ?? "there";
  const newOffers = offers.filter((o) => o.status === "submitted").length;
  const acceptedOffers = offers.filter((o) => o.status === "accepted").length;
  const viewingRequests = inspections.filter((i) =>
    ["pending_advertiser", "requested"].includes(i.status),
  ).length;
  const kycNeeded = kyc !== undefined && (kyc === null || kyc.status === "rejected") ? 1 : 0;

  const todo: AttentionItem[] = [
    {
      key: "changes",
      label: "Listings needing changes",
      hint: "Fix and resubmit for review",
      count: analytics.changes_requested_count,
      to: "/studio/properties?status=changes_requested",
      icon: <FilePenLine size={15} />,
      tone: "red",
    },
    {
      key: "offers",
      label: "New offers",
      hint: "Accept or decline",
      count: newOffers,
      to: "/studio/deals",
      icon: <HandCoins size={15} />,
    },
    {
      key: "paid",
      label: "Accepted offers awaiting buyer proof",
      hint: "Buyer submits transfer ref or record offline payment",
      count: acceptedOffers,
      to: "/studio/deals",
      icon: <HandCoins size={15} />,
      tone: "teal",
    },
    {
      key: "viewings",
      label: "Viewing requests",
      hint: "Confirm or reschedule",
      count: viewingRequests,
      to: "/studio/deals",
      icon: <CalendarCheck size={15} />,
    },
    {
      key: "kyc",
      label: kyc?.status === "rejected" ? "Identity check rejected" : "Verify your identity",
      hint: "Earn the verified badge",
      count: kycNeeded,
      to: "/studio/kyc",
      icon: <ShieldCheck size={15} />,
      tone: "teal",
    },
  ];
  const openItems = todo.reduce((acc, t) => acc + t.count, 0);

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate font-display text-lg font-semibold text-ink sm:text-2xl">
            {greeting()}, {firstName}
          </h1>
          <p className="mt-0.5 text-sm text-ink-muted">
            {openItems > 0
              ? `${openItems} ${openItems === 1 ? "thing needs" : "things need"} your attention.`
              : "You're all caught up."}
          </p>
        </div>
        <Link
          to="/studio/properties/new"
          className="hidden shrink-0 items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-medium text-white shadow-sm transition-colors hover:bg-brand-hover sm:inline-flex"
        >
          <Plus size={14} /> New draft
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Live"
          value={analytics.published_count}
          meta={`of ${analytics.total_listings} listings`}
          to="/studio/properties?status=published"
        />
        <StatTile
          label="In review"
          value={analytics.pending_review_count}
          meta="With admin"
          to="/studio/properties?status=pending_review"
        />
        <StatTile
          label="Needs changes"
          value={analytics.changes_requested_count}
          meta={analytics.changes_requested_count > 0 ? "Action needed" : "None"}
          to="/studio/properties?status=changes_requested"
          highlight={analytics.changes_requested_count > 0}
        />
        <StatTile label="Drafts" value={analytics.draft_count} meta="Private" to="/studio/properties?status=draft" />
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <DashCard title="To do" className="lg:col-span-5">
          <AttentionList items={todo} />
        </DashCard>
        <DashCard
          title="Upcoming viewings"
          className="lg:col-span-7"
          action={
            <Link to="/studio/deals" className="text-[11px] font-semibold text-chart-1 hover:underline">
              All deals
            </Link>
          }
        >
          <UpcomingViewingsList inspections={inspections} />
        </DashCard>
      </div>

      <DashCard
        title="Performance"
        action={
          <Link to="/studio/funnel" className="text-[11px] font-semibold text-chart-1 hover:underline">
            Sales funnel
          </Link>
        }
      >
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            {
              label: "Portfolio value",
              value: formatNaira(analytics.portfolio_value_ngn, true),
              hint: "Live listings",
              to: "/studio/properties?status=published",
            },
            {
              label: "Closed volume",
              value: formatNaira(analytics.closed_volume_ngn, true),
              hint: `${analytics.closed_count} sold / rented`,
              to: "/studio/properties?status=sold",
            },
            {
              label: "Listing views",
              value: compactNumber(analytics.total_views),
              hint: "All time",
              to: "/studio/properties",
            },
            {
              label: "Active offers",
              value: analytics.active_offers_count,
              hint: `${analytics.upcoming_inspections_count} viewings booked`,
              to: "/studio/deals",
            },
          ].map((s) => (
            <Link
              key={s.label}
              to={s.to}
              className="group min-w-0 rounded-xl p-2 transition-colors hover:bg-stone/70"
            >
              <dt className="truncate text-xs text-ink-muted group-hover:text-ink">{s.label}</dt>
              <dd className="mt-0.5 truncate font-display text-lg font-semibold tabular-nums text-ink">{s.value}</dd>
              <dd className="truncate text-[11px] text-ink-faint">{s.hint}</dd>
            </Link>
          ))}
        </dl>
      </DashCard>
    </div>
  );
}

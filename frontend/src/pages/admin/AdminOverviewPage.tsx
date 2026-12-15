import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, ClipboardCheck, Download, ReceiptText, ShieldAlert, UserCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { CHART_COLORS, HBarList, StackedBarChart, compactNumber, type HBarRow } from "../../components/charts";
import { AttentionList, DashCard, SegmentedControl, StatTile, type AttentionItem } from "../../components/ui";
import { RecentUsersList } from "../../features/admin";
import { RecentDealsList, TransactionDetailDrawer } from "../../features/deals";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { catalogApi, transactionsApi, usersApi } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";
import { formatNaira, listingTypeLabel } from "../../lib/format";
import type { AdminAnalytics, Transaction, UserPublic } from "../../types";

type ActivityView = "listings" | "volume";
type InventoryView = "stage" | "state" | "type";
type RecentView = "accounts" | "deals";

const STAGES: { status: string; label: string; color: string }[] = [
  { status: "published", label: "Live", color: CHART_COLORS.primary },
  { status: "pending_review", label: "Pending review", color: CHART_COLORS.amber },
  { status: "changes_requested", label: "Changes requested", color: CHART_COLORS.orange },
  { status: "draft", label: "Drafts", color: CHART_COLORS.soft },
  { status: "reserved", label: "Reserved", color: CHART_COLORS.mint },
];

function greeting(date = new Date()): string {
  const h = date.getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

function exportAnalyticsCsv(analytics: AdminAnalytics) {
  const rows: (string | number)[][] = [
    ["Metric", "Value"],
    ["Total users", analytics.total_users],
    ["New users (30 days)", analytics.new_users_30d],
    ["Live listings", analytics.published_count],
    ["Pending review", analytics.pending_review_count],
    ["Closed deals", analytics.closed_deals_count],
    ["Closed deal volume (NGN)", analytics.gmv_ngn],
    ["Pending KYC", analytics.kyc_pending_count],
    ["Open ops cases", analytics.ops_open_count],
    [],
    ["Month", "Year", "Listings created", "Listings published", "Deals closed", "Volume (NGN)"],
    ...analytics.monthly_series.map((m) => [
      m.label,
      m.year,
      m.listings_created,
      m.listings_published,
      m.deals_closed,
      m.gmv_ngn,
    ]),
  ];
  const csv = rows.map((r) => r.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `jajarent-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function AdminOverviewPage() {
  const { user, hasPermission } = useAuth();
  const canManageUsers = hasPermission("users.manage");
  const isWide = useMediaQuery("(min-width: 640px)");

  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [recentTxns, setRecentTxns] = useState<Transaction[]>([]);
  const [recentUsers, setRecentUsers] = useState<UserPublic[] | null>(null);
  const [selectedTxn, setSelectedTxn] = useState<Transaction | null>(null);
  const [activityView, setActivityView] = useState<ActivityView>("listings");
  const [inventoryView, setInventoryView] = useState<InventoryView>("stage");
  const [recentView, setRecentView] = useState<RecentView>(canManageUsers ? "accounts" : "deals");
  const [error, setError] = useState("");

  useEffect(() => {
    catalogApi
      .getAdminAnalytics()
      .then(setAnalytics)
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load analytics"));
    transactionsApi
      .listAll({ limit: 5 })
      .then(setRecentTxns)
      .catch(() => {});
    if (canManageUsers) {
      usersApi
        .listPage({ limit: 5 })
        .then((res) => setRecentUsers(res.items))
        .catch(() => setRecentUsers([]));
    }
  }, [canManageUsers]);

  const view = useMemo(() => {
    if (!analytics) return null;
    const roles = analytics.role_breakdown ?? { admin: 0, landlord: 0, agent: 0, customer: 0 };
    const totalListings = Object.values(analytics.status_breakdown).reduce<number>((a, b) => a + Number(b), 0);

    const attention: AttentionItem[] = [
      {
        key: "reviews",
        label: "Listings to review",
        hint: "Approve or request changes",
        count: analytics.pending_review_count,
        to: "/admin/reviews",
        icon: <ClipboardCheck size={15} />,
      },
      {
        key: "payments",
        label: "Payments to confirm",
        hint: "Offline payments awaiting the ledger",
        count: analytics.pending_deal_verifications,
        to: "/admin/ledger",
        icon: <ReceiptText size={15} />,
      },
      {
        key: "kyc",
        label: "Identity checks",
        hint: "Landlords & agents awaiting KYC",
        count: analytics.kyc_pending_count ?? 0,
        to: "/admin/kyc",
        icon: <UserCheck size={15} />,
      },
      {
        key: "ops",
        label: "Ops cases",
        hint: "Cancellations, ratings & disputes",
        count: analytics.ops_open_count ?? 0,
        to: "/admin/ops",
        icon: <ShieldAlert size={15} />,
        tone: "red",
      },
    ];

    const stageRows: HBarRow[] = [
      ...STAGES.map((s) => ({
        label: s.label,
        value: analytics.status_breakdown[s.status] ?? 0,
        color: s.color,
        to: `/admin/properties?status=${s.status}`,
      })),
      { label: "Sold / rented", value: analytics.sold_or_rented_count, color: "var(--color-ink)", to: "/admin/ledger" },
    ];
    const stateRows: HBarRow[] = [...analytics.state_breakdown]
      .sort((a, b) => b.count - a.count)
      .slice(0, 6)
      .map((r) => ({ label: r.state, value: r.count }));
    const typeRows: HBarRow[] = (analytics.listing_type_breakdown ?? []).map((t) => ({
      label: listingTypeLabel(t.listing_type),
      value: t.count,
    }));
    const inventory: Record<InventoryView, HBarRow[]> = { stage: stageRows, state: stateRows, type: typeRows };

    return {
      advertisers: roles.landlord + roles.agent,
      totalListings,
      attention,
      openItems: attention.reduce((acc, a) => acc + a.count, 0),
      inventory,
      series: analytics.monthly_series ?? [],
    };
  }, [analytics]);

  if (error) {
    return <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-danger">{error}</div>;
  }

  if (!analytics || !view) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="skeleton-shimmer h-10 w-64 rounded-xl" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="skeleton-shimmer h-20 rounded-[18px]" />
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="skeleton-shimmer h-64 rounded-[18px] lg:col-span-4" />
          <div className="skeleton-shimmer h-64 rounded-[18px] lg:col-span-8" />
        </div>
      </div>
    );
  }

  const firstName = user?.name?.split(" ")[0] ?? "Admin";
  // Twelve bars are unreadable on a phone; show the last six months there.
  const series = isWide ? view.series : view.series.slice(-6);
  const inventoryRows = view.inventory[inventoryView];

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate font-display text-lg font-semibold text-ink sm:text-2xl">
            {greeting()}, {firstName}
          </h1>
          <p className="mt-0.5 text-sm text-ink-muted">
            {view.openItems > 0
              ? `${view.openItems} ${view.openItems === 1 ? "item needs" : "items need"} your attention.`
              : "Nothing is waiting on you."}
          </p>
        </div>
        <div className="hidden shrink-0 items-center gap-2 sm:inline-flex">
          <Link
            to="/admin/funnel"
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-medium text-ink hover:bg-stone"
          >
            Sales funnel
          </Link>
          <button
            type="button"
            onClick={() => exportAnalyticsCsv(analytics)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-medium text-ink hover:bg-stone"
          >
            <Download size={14} /> Export CSV
          </button>
        </div>
      </div>

      {/* Key numbers: 2×2 on phones, 4-up on desktop */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Live listings"
          value={analytics.published_count}
          meta={`+${analytics.new_listings_30d} new in 30 days`}
          to="/admin/properties?status=published"
        />
        <StatTile
          label="Accounts"
          value={analytics.total_users}
          meta={`${view.advertisers} landlords & agents`}
          to={canManageUsers ? "/admin/users" : undefined}
        />
        <StatTile
          label="Closed volume"
          value={formatNaira(analytics.gmv_ngn, true)}
          meta={`${analytics.closed_deals_count} deals`}
          to="/admin/ledger"
        />
        <StatTile label="Listing views" value={compactNumber(analytics.total_views)} meta="All time" />
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <DashCard title="Needs attention" className="lg:col-span-4">
          <AttentionList items={view.attention} emptyLabel="All queues are clear." />
        </DashCard>

        <DashCard
          title="Activity"
          subtitle={isWide ? "Last 12 months" : "Last 6 months"}
          className="lg:col-span-8"
          action={
            <SegmentedControl
              ariaLabel="Activity view"
              value={activityView}
              onChange={setActivityView}
              options={[
                { value: "listings", label: "Listings" },
                { value: "volume", label: "Volume" },
              ]}
            />
          }
        >
          {activityView === "listings" ? (
            <StackedBarChart
              height={isWide ? 200 : 160}
              data={series.map((m) => ({ label: m.label, primary: m.listings_published, secondary: m.listings_created }))}
              primaryLabel="Published"
              secondaryLabel="New listings"
            />
          ) : (
            <StackedBarChart
              height={isWide ? 200 : 160}
              data={series.map((m) => ({ label: m.label, primary: m.gmv_ngn }))}
              primaryLabel="Closed volume"
              formatValue={(v) => formatNaira(v, true)}
            />
          )}
        </DashCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <DashCard
          title="Inventory"
          subtitle={`${view.totalListings} listings`}
          className="lg:col-span-5"
          action={
            <SegmentedControl
              ariaLabel="Inventory breakdown"
              value={inventoryView}
              onChange={setInventoryView}
              options={[
                { value: "stage", label: "Stage" },
                { value: "state", label: "State" },
                { value: "type", label: "Type" },
              ]}
            />
          }
        >
          {inventoryRows.length === 0 ? (
            <p className="text-xs text-ink-faint">No listings yet.</p>
          ) : (
            <HBarList rows={inventoryRows} showShare={inventoryView !== "stage"} />
          )}
        </DashCard>

        <DashCard
          title="Recent"
          className="lg:col-span-7"
          action={
            <div className="flex items-center gap-3">
              {canManageUsers && (
                <SegmentedControl
                  ariaLabel="Recent activity"
                  value={recentView}
                  onChange={setRecentView}
                  options={[
                    { value: "accounts", label: "Accounts" },
                    { value: "deals", label: "Deals" },
                  ]}
                />
              )}
              <Link
                to={recentView === "accounts" ? "/admin/users" : "/admin/ledger"}
                aria-label="View all"
                className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-chart-1 hover:underline"
              >
                <span className="hidden sm:inline">View all</span> <ArrowUpRight size={13} />
              </Link>
            </div>
          }
        >
          {recentView === "accounts" ? (
            <RecentUsersList users={recentUsers} />
          ) : (
            <RecentDealsList transactions={recentTxns} onSelect={setSelectedTxn} />
          )}
        </DashCard>
      </div>

      <TransactionDetailDrawer transaction={selectedTxn} onClose={() => setSelectedTxn(null)} />
    </div>
  );
}

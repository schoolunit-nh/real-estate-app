import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Download,
  RefreshCw,
} from "lucide-react";
import { catalogApi } from "../../lib/api";
import { cn, formatNaira, listingTypeLabel } from "../../lib/format";
import type {
  FunnelStageMetric,
  SalesFunnelRange,
  SalesFunnelResponse,
} from "../../types/catalog";
import { StackedBarChart } from "../../components/charts";
import {
  DashCard,
  EmptyState,
  PageHeader,
  SegmentedControl,
  StatTile,
} from "../../components/ui";

interface SalesFunnelPageProps {
  scope: "admin" | "studio";
}

type TrendMetricKey = "impressions" | "clicks" | "views" | "conversions";

const BASE_RANGE_OPTIONS: { value: Exclude<SalesFunnelRange, "custom">; label: string }[] = [
  { value: "24h", label: "24h" },
  { value: "7d", label: "1 week" },
  { value: "14d", label: "2 weeks" },
  { value: "30d", label: "30 days" },
];

const ADMIN_RANGE_OPTIONS: { value: SalesFunnelRange; label: string }[] = [
  ...BASE_RANGE_OPTIONS,
  { value: "custom", label: "Custom" },
];

const TREND_METRIC_OPTIONS: { value: TrendMetricKey; label: string }[] = [
  { value: "impressions", label: "Impressions" },
  { value: "clicks", label: "Clicks" },
  { value: "views", label: "Views" },
  { value: "conversions", label: "Conversions" },
];

const LISTING_TYPE_OPTIONS = [
  { value: "", label: "All listing types" },
  { value: "buy", label: "For Sale" },
  { value: "rent", label: "For Rent" },
  { value: "shortlet", label: "Shortlet" },
  { value: "land", label: "Land" },
  { value: "off_plan", label: "Off-Plan" },
  { value: "commercial", label: "Commercial" },
];

function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function defaultCustomDates(): { start: string; end: string } {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - 29);
  return { start: toIsoDate(start), end: toIsoDate(end) };
}

function validateCustomDates(start: string, end: string): string | null {
  if (!start || !end) return "Select both start and end dates.";
  if (end < start) return "End date cannot be earlier than start date.";
  const diffDays =
    Math.round(
      (new Date(`${end}T00:00:00`).getTime() - new Date(`${start}T00:00:00`).getTime()) /
        86_400_000,
    ) + 1;
  if (diffDays > 365) return "Custom range cannot exceed 365 days.";
  return null;
}

function formatDeltaLabel(metric: FunnelStageMetric): string {
  if (metric.delta_pct === null) {
    return metric.previous_count === 0 ? "No prior baseline" : "New activity";
  }
  const sign = metric.delta_pct > 0 ? "+" : "";
  return `${sign}${metric.delta_pct.toFixed(1)}% vs prev (${metric.previous_count.toLocaleString()})`;
}

function escapeCsvCell(value: string | number): string {
  const raw = String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function exportFunnelCsv(data: SalesFunnelResponse) {
  const rows: string[] = [];
  rows.push(["Sales Funnel Report", data.scope.toUpperCase(), data.range_label].map(escapeCsvCell).join(","));
  rows.push(["Window", `${data.start_date} to ${data.end_date}`, "Listing Type", data.listing_type || "all"].map(escapeCsvCell).join(","));
  rows.push("");
  rows.push(["Stage", "Count", "Previous Period", "Delta %"].map(escapeCsvCell).join(","));
  const stageRows: [string, FunnelStageMetric][] = [
    ["Impressions", data.stages.impressions],
    ["Clicks", data.stages.clicks],
    ["Listing Views", data.stages.views],
    ["Inspections", data.stages.inspections],
    ["Offers", data.stages.offers],
    ["Total Conversions", data.stages.conversions],
  ];
  for (const [label, metric] of stageRows) {
    rows.push(
      [
        label,
        metric.count,
        metric.previous_count,
        metric.delta_pct === null ? "N/A" : `${metric.delta_pct}%`,
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  rows.push(["Closed Deals", data.stages.closed_deals, "", ""].map(escapeCsvCell).join(","));
  rows.push(["Closed Volume (NGN)", data.stages.closed_volume_ngn, "", ""].map(escapeCsvCell).join(","));
  rows.push("");
  rows.push(
    ["Bucket", "Impressions", "Clicks", "Views", "Inspections", "Offers", "Conversions"]
      .map(escapeCsvCell)
      .join(","),
  );
  for (const pt of data.series) {
    rows.push(
      [pt.label, pt.impressions, pt.clicks, pt.views, pt.inspections, pt.offers, pt.conversions]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  rows.push("");
  rows.push(
    [
      "Property",
      "Location",
      "Type",
      "Price (NGN)",
      "Impressions",
      "Clicks",
      "CTR %",
      "Views",
      "Inspections",
      "Offers",
      "Conversions",
      "Conversion Rate %",
    ]
      .map(escapeCsvCell)
      .join(","),
  );
  for (const row of data.top_properties) {
    rows.push(
      [
        row.title,
        `${row.area}, ${row.state}`,
        listingTypeLabel(row.listing_type),
        row.price_ngn,
        row.impressions,
        row.clicks,
        row.ctr_pct,
        row.views,
        row.inspections,
        row.offers,
        row.conversions,
        row.conversion_rate_pct,
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }

  const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `sales-funnel-${data.scope}-${data.start_date}-to-${data.end_date}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function SalesFunnelPage({ scope }: SalesFunnelPageProps) {
  const isAdmin = scope === "admin";
  const initialCustom = useMemo(() => defaultCustomDates(), []);

  const [range, setRange] = useState<SalesFunnelRange>("30d");
  const [listingType, setListingType] = useState<string>("");
  const [draftStart, setDraftStart] = useState<string>(initialCustom.start);
  const [draftEnd, setDraftEnd] = useState<string>(initialCustom.end);
  const [appliedStart, setAppliedStart] = useState<string>(initialCustom.start);
  const [appliedEnd, setAppliedEnd] = useState<string>(initialCustom.end);
  const [customError, setCustomError] = useState<string | null>(null);

  const [trendMetric, setTrendMetric] = useState<TrendMetricKey>("impressions");
  const [data, setData] = useState<SalesFunnelResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchFunnel = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = isAdmin
        ? await catalogApi.getAdminFunnel({
            range,
            start_date: range === "custom" ? appliedStart : undefined,
            end_date: range === "custom" ? appliedEnd : undefined,
            listing_type: listingType || undefined,
          })
        : await catalogApi.getStudioFunnel({
            range: range === "custom" ? "30d" : range,
            listing_type: listingType || undefined,
          });
      setData(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load sales funnel data.");
    } finally {
      setLoading(false);
    }
  }, [isAdmin, range, appliedStart, appliedEnd, listingType]);

  useEffect(() => {
    void fetchFunnel();
  }, [fetchFunnel]);

  const handleRangeChange = (next: SalesFunnelRange) => {
    setCustomError(null);
    setRange(next);
  };

  const handleApplyCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateCustomDates(draftStart, draftEnd);
    if (validation) {
      setCustomError(validation);
      return;
    }
    setCustomError(null);
    setAppliedStart(draftStart);
    setAppliedEnd(draftEnd);
  };

  const trendSeries = useMemo(() => {
    if (!data) return [];
    return data.series.map((point) => ({
      label: point.label,
      primary: point[trendMetric],
      secondary: 0,
    }));
  }, [data, trendMetric]);

  const trendLabel =
    TREND_METRIC_OPTIONS.find((opt) => opt.value === trendMetric)?.label ?? "Impressions";

  const funnelSteps = useMemo(() => {
    if (!data) return [];
    const baseline = Math.max(
      data.stages.impressions.count,
      data.stages.clicks.count,
      data.stages.views.count,
      data.stages.conversions.count,
      1,
    );
    const barWidth = (count: number) =>
      count <= 0 ? 0 : Math.max(6, Math.min(100, Math.round((count / baseline) * 100)));

    return [
      {
        key: "impressions",
        label: "Impressions",
        sublabel: "Listing cards viewed in feed or search",
        count: data.stages.impressions.count,
        widthPct: barWidth(data.stages.impressions.count),
        barClass: "bg-brand",
        transitionLabel: `${data.rates.ctr_pct.toFixed(1)}% click-through (CTR)`,
      },
      {
        key: "clicks",
        label: "Clicks",
        sublabel: "Card selections opening a listing",
        count: data.stages.clicks.count,
        widthPct: barWidth(data.stages.clicks.count),
        barClass: "bg-chart-1",
        transitionLabel: `${data.rates.click_to_view_pct.toFixed(1)}% click to full view`,
      },
      {
        key: "views",
        label: "Listing Views",
        sublabel: "Full property detail page loads",
        count: data.stages.views.count,
        widthPct: barWidth(data.stages.views.count),
        barClass: "bg-emerald-600",
        transitionLabel: `${data.rates.view_to_conversion_pct.toFixed(1)}% view to lead conversion`,
      },
      {
        key: "conversions",
        label: "Conversions (Inspections + Offers)",
        sublabel: `${data.stages.inspections.count.toLocaleString()} inspections / ${data.stages.offers.count.toLocaleString()} offers`,
        count: data.stages.conversions.count,
        widthPct: barWidth(data.stages.conversions.count),
        barClass: "bg-amber-600",
        transitionLabel: `${data.rates.overall_conversion_pct.toFixed(2)}% overall impression to lead`,
      },
    ];
  }, [data]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Sales Funnel"
        description={
          isAdmin
            ? "Track marketplace impressions, clicks, detail views, inspections, offers, and closed deals."
            : "Measure how your listings turn search impressions into clicks, views, inspections, and offers."
        }
      />

      {/* Single-row controls bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="no-scrollbar -mx-1 overflow-x-auto px-1">
          <SegmentedControl
            value={range}
            options={isAdmin ? ADMIN_RANGE_OPTIONS : BASE_RANGE_OPTIONS}
            onChange={handleRangeChange}
            ariaLabel="Funnel time range"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by listing type"
            value={listingType}
            onChange={(e) => setListingType(e.target.value)}
            className="h-9 rounded-xl border border-line bg-white px-3 text-xs font-medium text-ink outline-none transition-colors focus:border-brand"
          >
            {LISTING_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value || "all"} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void fetchFunnel()}
            disabled={loading}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-white px-3 text-xs font-medium text-ink transition-colors hover:bg-stone disabled:opacity-60"
          >
            <RefreshCw size={13} className={cn(loading && "animate-spin")} />
            <span>Refresh</span>
          </button>

          {isAdmin && data && (
            <button
              type="button"
              onClick={() => exportFunnelCsv(data)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-white px-3 text-xs font-medium text-ink transition-colors hover:bg-stone"
            >
              <Download size={13} />
              <span>Export CSV</span>
            </button>
          )}
        </div>
      </div>

      {/* Admin Custom Date Range Bar */}
      {isAdmin && range === "custom" && (
        <form
          onSubmit={handleApplyCustom}
          className="dash-card flex flex-col gap-3 p-3.5 sm:flex-row sm:items-end sm:justify-between"
        >
          <div className="grid grid-cols-1 gap-3 sm:flex sm:flex-wrap sm:items-end">
            <label className="flex flex-col gap-1 text-[11px] font-medium text-ink-muted">
              <span>Start date</span>
              <input
                type="date"
                value={draftStart}
                max={draftEnd || undefined}
                onChange={(e) => setDraftStart(e.target.value)}
                className="h-9 rounded-xl border border-line bg-white px-3 font-mono text-xs text-ink outline-none focus:border-brand"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] font-medium text-ink-muted">
              <span>End date</span>
              <input
                type="date"
                value={draftEnd}
                min={draftStart || undefined}
                onChange={(e) => setDraftEnd(e.target.value)}
                className="h-9 rounded-xl border border-line bg-white px-3 font-mono text-xs text-ink outline-none focus:border-brand"
              />
            </label>
            <button
              type="submit"
              className="inline-flex h-9 items-center justify-center rounded-xl bg-brand px-4 text-xs font-medium text-white transition-colors hover:bg-brand-hover"
            >
              Apply range
            </button>
          </div>
          {customError ? (
            <p className="text-xs font-medium text-red-600">{customError}</p>
          ) : (
            <p className="font-mono text-[11px] tabular-nums text-ink-faint">
              Active: {appliedStart} to {appliedEnd} (max 365 days)
            </p>
          )}
        </form>
      )}

      {error && (
        <div className="dash-card flex flex-col gap-3 border-red-200 bg-red-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5 text-red-800">
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold">Unable to load sales funnel data</p>
              <p className="text-xs text-red-700">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void fetchFunnel()}
            className="inline-flex shrink-0 items-center justify-center rounded-xl border border-red-200 bg-white px-3.5 py-2 text-xs font-medium text-red-800 hover:bg-red-50"
          >
            Try again
          </button>
        </div>
      )}

      {loading && !data ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="dash-card h-24 animate-pulse bg-stone/60 p-4" />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="dash-card h-72 animate-pulse bg-stone/60 lg:col-span-7" />
            <div className="dash-card h-72 animate-pulse bg-stone/60 lg:col-span-5" />
          </div>
        </div>
      ) : (
        data && (
          <>
            {/* Top 4 KPI Tiles */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatTile
                label="Impressions"
                value={data.stages.impressions.count.toLocaleString()}
                meta={formatDeltaLabel(data.stages.impressions)}
              />
              <StatTile
                label="Clicks"
                value={data.stages.clicks.count.toLocaleString()}
                meta={`${data.rates.ctr_pct.toFixed(1)}% CTR | ${formatDeltaLabel(data.stages.clicks)}`}
              />
              <StatTile
                label="Listing Views"
                value={data.stages.views.count.toLocaleString()}
                meta={`${data.rates.click_to_view_pct.toFixed(1)}% from clicks | ${formatDeltaLabel(data.stages.views)}`}
              />
              <StatTile
                label="Conversions"
                value={data.stages.conversions.count.toLocaleString()}
                meta={`${data.rates.view_to_conversion_pct.toFixed(1)}% of views | ${data.stages.inspections.count} insp. / ${data.stages.offers.count} offers`}
                highlight={data.stages.conversions.count > 0}
              />
            </div>

            {/* Funnel Stage Progression + Conversion Mix */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <DashCard
                className="lg:col-span-7"
                title="Funnel progression"
                subtitle={`${data.range_label} (${data.start_date} to ${data.end_date})`}
                action={
                  <span className="rounded-lg bg-stone px-2.5 py-1 font-mono text-[11px] font-medium tabular-nums text-ink-muted">
                    {data.stages.closed_deals.toLocaleString()} closed deals
                  </span>
                }
              >
                <div className="space-y-4">
                  {funnelSteps.map((step, index) => (
                    <div key={step.key} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-3">
                        <div className="min-w-0">
                          <span className="text-xs font-semibold text-ink">{step.label}</span>
                          <p className="truncate text-[11px] text-ink-faint">{step.sublabel}</p>
                        </div>
                        <span className="shrink-0 font-mono text-sm font-semibold tabular-nums text-ink">
                          {step.count.toLocaleString()}
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-stone">
                        <div
                          className={cn("h-full rounded-full transition-all duration-300", step.barClass)}
                          style={{ width: `${step.widthPct}%` }}
                        />
                      </div>
                      {index < funnelSteps.length - 1 ? (
                        <div className="flex items-center gap-1.5 text-[11px] text-ink-muted">
                          <ArrowRight size={11} className="text-ink-faint" />
                          <span className="font-mono tabular-nums">{step.transitionLabel}</span>
                        </div>
                      ) : (
                        <p className="font-mono text-[11px] tabular-nums text-ink-muted">
                          {step.transitionLabel}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </DashCard>

              <DashCard
                className="lg:col-span-5"
                title="Conversion mix & deals"
                subtitle="Split between scheduled inspections and offers"
              >
                <div className="flex h-full flex-col justify-between gap-4">
                  <div className="space-y-4">
                    <div>
                      <div className="mb-1.5 flex items-center justify-between text-xs">
                        <span className="font-medium text-ink">Inspections vs Offers</span>
                        <span className="font-mono tabular-nums text-ink-muted">
                          {data.rates.inspection_share_pct.toFixed(1)}% / {data.rates.offer_share_pct.toFixed(1)}%
                        </span>
                      </div>
                      <div className="flex h-3 w-full overflow-hidden rounded-full bg-stone">
                        <div
                          className="h-full bg-brand transition-all duration-300"
                          style={{ width: `${data.rates.inspection_share_pct}%` }}
                        />
                        <div
                          className="h-full bg-amber-500 transition-all duration-300"
                          style={{ width: `${data.rates.offer_share_pct}%` }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                      <div className="rounded-xl border border-line bg-stone/40 p-3">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-medium text-ink-muted">Inspections</span>
                          <span className="h-2 w-2 rounded-full bg-brand" />
                        </div>
                        <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-ink">
                          {data.stages.inspections.count.toLocaleString()}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-ink-faint">
                          {formatDeltaLabel(data.stages.inspections)}
                        </p>
                      </div>

                      <div className="rounded-xl border border-line bg-stone/40 p-3">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-medium text-ink-muted">Formal Offers</span>
                          <span className="h-2 w-2 rounded-full bg-amber-500" />
                        </div>
                        <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-ink">
                          {data.stages.offers.count.toLocaleString()}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-ink-faint">
                          {formatDeltaLabel(data.stages.offers)}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-line bg-stone/50 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-medium uppercase tracking-wider text-ink-faint">
                          Closed deals in window
                        </p>
                        <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-ink">
                          {data.stages.closed_deals.toLocaleString()} deals (
                          {formatNaira(data.stages.closed_volume_ngn, true)})
                        </p>
                      </div>
                      <Link
                        to={isAdmin ? "/admin/ledger" : "/studio/deals"}
                        className="shrink-0 rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11px] font-medium text-ink transition-colors hover:bg-stone"
                      >
                        {isAdmin ? "Buyer ledger" : "Offers & viewings"}
                      </Link>
                    </div>
                  </div>
                </div>
              </DashCard>
            </div>

            {/* Funnel Trend Chart */}
            <DashCard
              title="Funnel trend"
              subtitle={`Daily or hourly ${trendLabel.toLowerCase()} across ${data.range_label.toLowerCase()}`}
              action={
                <div className="no-scrollbar max-w-full overflow-x-auto">
                  <SegmentedControl
                    value={trendMetric}
                    options={TREND_METRIC_OPTIONS}
                    onChange={setTrendMetric}
                    ariaLabel="Trend chart metric"
                  />
                </div>
              }
            >
              {trendSeries.length === 0 ? (
                <div className="flex h-44 items-center justify-center text-xs text-ink-faint">
                  No time-series buckets for this range.
                </div>
              ) : (
                <StackedBarChart data={trendSeries} primaryLabel={trendLabel} />
              )}
            </DashCard>

            {/* Top Performing Properties */}
            <DashCard
              title="Top performing properties"
              subtitle={
                isAdmin
                  ? "Ranked by conversions, views, clicks, and impressions across the marketplace"
                  : "Ranked by conversions, views, clicks, and impressions for your portfolio"
              }
              action={
                <span className="inline-flex items-center gap-1 text-[11px] text-ink-faint">
                  <BarChart3 size={12} />
                  <span>{data.top_properties.length} shown</span>
                </span>
              }
            >
              {data.top_properties.length === 0 ? (
                <EmptyState
                  compact
                  variant="listings"
                  title="No funnel activity in this window"
                  description="Try expanding the date range or switching the listing type filter to inspect traffic and conversion activity."
                  action={
                    <Link
                      to={isAdmin ? "/admin/properties" : "/studio/properties"}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-medium text-white hover:bg-brand-hover"
                    >
                      View listings
                    </Link>
                  }
                />
              ) : (
                <>
                  {/* Mobile Stacked Cards */}
                  <div className="space-y-2.5 md:hidden">
                    {data.top_properties.map((row) => (
                      <div key={row.property_id} className="rounded-xl border border-line bg-white p-3.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <Link
                              to={`/properties/${row.slug}`}
                              className="line-clamp-1 text-sm font-semibold text-ink hover:text-brand hover:underline"
                            >
                              {row.title}
                            </Link>
                            <p className="mt-0.5 text-xs text-ink-muted">
                              {row.area}, {row.state} | {listingTypeLabel(row.listing_type)}
                            </p>
                          </div>
                          <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-ink">
                            {formatNaira(row.price_ngn, true)}
                          </span>
                        </div>
                        <div className="mt-3 grid grid-cols-4 gap-2 border-t border-line pt-2.5 text-center">
                          <div>
                            <p className="text-[10px] text-ink-faint">Impr.</p>
                            <p className="font-mono text-xs font-semibold tabular-nums text-ink">
                              {row.impressions.toLocaleString()}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] text-ink-faint">Clicks</p>
                            <p className="font-mono text-xs font-semibold tabular-nums text-ink">
                              {row.clicks.toLocaleString()}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] text-ink-faint">Views</p>
                            <p className="font-mono text-xs font-semibold tabular-nums text-ink">
                              {row.views.toLocaleString()}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] text-ink-faint">Conv.</p>
                            <p className="font-mono text-xs font-semibold tabular-nums text-brand">
                              {row.conversions.toLocaleString()}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop Table */}
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-line text-[11px] font-medium uppercase tracking-wider text-ink-faint">
                          <th className="py-2.5 pr-4">Property</th>
                          <th className="px-3 py-2.5">Type</th>
                          <th className="px-3 py-2.5 text-right">Price</th>
                          <th className="px-3 py-2.5 text-right">Impressions</th>
                          <th className="px-3 py-2.5 text-right">Clicks</th>
                          <th className="px-3 py-2.5 text-right">CTR</th>
                          <th className="px-3 py-2.5 text-right">Views</th>
                          <th className="px-3 py-2.5 text-right">Inspections</th>
                          <th className="px-3 py-2.5 text-right">Offers</th>
                          <th className="py-2.5 pl-3 text-right">Conv. rate</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {data.top_properties.map((row) => (
                          <tr key={row.property_id} className="transition-colors hover:bg-stone/40">
                            <td className="py-3 pr-4">
                              <Link
                                to={`/properties/${row.slug}`}
                                className="block max-w-[240px] truncate font-semibold text-ink hover:text-brand hover:underline"
                              >
                                {row.title}
                              </Link>
                              <span className="text-[11px] text-ink-faint">
                                {row.area}, {row.state}
                              </span>
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap text-ink-muted">
                              {listingTypeLabel(row.listing_type)}
                            </td>
                            <td className="px-3 py-3 text-right font-mono tabular-nums text-ink">
                              {formatNaira(row.price_ngn, true)}
                            </td>
                            <td className="px-3 py-3 text-right font-mono tabular-nums text-ink">
                              {row.impressions.toLocaleString()}
                            </td>
                            <td className="px-3 py-3 text-right font-mono tabular-nums text-ink">
                              {row.clicks.toLocaleString()}
                            </td>
                            <td className="px-3 py-3 text-right font-mono tabular-nums text-ink-muted">
                              {row.ctr_pct.toFixed(1)}%
                            </td>
                            <td className="px-3 py-3 text-right font-mono tabular-nums text-ink">
                              {row.views.toLocaleString()}
                            </td>
                            <td className="px-3 py-3 text-right font-mono tabular-nums text-ink">
                              {row.inspections.toLocaleString()}
                            </td>
                            <td className="px-3 py-3 text-right font-mono tabular-nums text-ink">
                              {row.offers.toLocaleString()}
                            </td>
                            <td className="py-3 pl-3 text-right font-mono font-semibold tabular-nums text-brand">
                              {row.conversion_rate_pct.toFixed(1)}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </DashCard>
          </>
        )
      )}
    </div>
  );
}

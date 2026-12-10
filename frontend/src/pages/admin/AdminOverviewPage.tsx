import { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";
import { GlassBentoCard } from "../../components/ui";
import { AdminKpiGrid } from "../../features/admin";
import { BuyerLedgerTable, TransactionDetailDrawer } from "../../features/deals";
import { catalogApi, transactionsApi } from "../../lib/api";
import type { AdminAnalytics, Transaction } from "../../types";

export function AdminOverviewPage() {
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [recentTxns, setRecentTxns] = useState<Transaction[]>([]);
  const [selectedTxn, setSelectedTxn] = useState<Transaction | null>(null);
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
  }, []);

  if (error) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-danger">
        {error}
      </div>
    );
  }

  if (!analytics) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="skeleton-shimmer h-12 w-80 rounded-2xl" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="skeleton-shimmer h-28 rounded-3xl" />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="skeleton-shimmer h-56 rounded-3xl lg:col-span-1" />
          <div className="skeleton-shimmer h-56 rounded-3xl lg:col-span-2" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink">
            Admin Governance Console
          </h1>
          <p className="text-sm text-ink-muted">
            Monitor review pipelines, verified deals, state distribution, and who bought what.
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            to="/admin/reviews"
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-4 py-2 text-xs font-medium text-ink hover:bg-stone"
          >
            Review Queue ({analytics.pending_review_count}) <ArrowUpRight size={13} />
          </Link>
          <Link
            to="/admin/ledger"
            className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-medium text-white"
          >
            Buyer Ledger <ArrowUpRight size={13} />
          </Link>
        </div>
      </div>

      <AdminKpiGrid analytics={analytics} />

      <div className="grid gap-6 lg:grid-cols-3">
        <GlassBentoCard title="Inventory by Nigerian State" className="lg:col-span-1">
          <div className="space-y-2.5">
            {analytics.state_breakdown.map((row) => (
              <div key={row.state} className="flex items-center justify-between text-sm">
                <span className="text-ink-muted">{row.state}</span>
                <span className="rounded-full bg-stone px-2.5 py-0.5 font-mono text-xs font-semibold text-ink">
                  {row.count}
                </span>
              </div>
            ))}
          </div>
        </GlassBentoCard>

        <GlassBentoCard title="Pipeline Status Distribution" className="lg:col-span-2">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {Object.entries(analytics.status_breakdown).map(([status, count]) => (
              <div key={status} className="rounded-2xl border border-line bg-white/75 p-3.5">
                <p className="text-[11px] uppercase tracking-wider text-ink-faint">
                  {status.replaceAll("_", " ")}
                </p>
                <p className="mt-1 font-mono text-2xl font-semibold text-ink">{count}</p>
              </div>
            ))}
          </div>
        </GlassBentoCard>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-ink-muted">
            Latest Closed Purchases & Rentals
          </h2>
          <Link to="/admin/ledger" className="text-xs font-semibold text-ink underline">
            Open Full Buyer Ledger
          </Link>
        </div>
        <BuyerLedgerTable transactions={recentTxns} onSelect={setSelectedTxn} />
      </div>

      <TransactionDetailDrawer
        transaction={selectedTxn}
        onClose={() => setSelectedTxn(null)}
      />
    </div>
  );
}

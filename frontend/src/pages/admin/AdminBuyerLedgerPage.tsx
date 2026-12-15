import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Plus } from "lucide-react";
import {
  BuyerLedgerFilters,
  BuyerLedgerTable,
  PendingConfirmationsStrip,
  RecordOfflineDealModal,
  TransactionDetailDrawer,
  type LedgerFilterState,
} from "../../features/deals";
import { offersApi, propertiesApi, transactionsApi, usersApi } from "../../lib/api";
import { formatNaira } from "../../lib/format";
import type { Offer, Property, Transaction, UserSummary } from "../../types";
import { PageHeader } from "../../components/ui";

const INITIAL_FILTERS: LedgerFilterState = {
  q: "",
  transaction_type: "",
  buyer_id: "",
  agent_id: "",
  landlord_id: "",
  property_id: "",
  payment_method: "",
  date_from: "",
  date_to: "",
};

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = String(value ?? "");
  if (/[",\n\r]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

export function AdminBuyerLedgerPage() {
  const [filters, setFilters] = useState<LedgerFilterState>(INITIAL_FILTERS);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [pendingOffers, setPendingOffers] = useState<Offer[]>([]);
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [properties, setProperties] = useState<Property[]>([]);
  const [selectedTxn, setSelectedTxn] = useState<Transaction | null>(null);
  const [recordOpen, setRecordOpen] = useState(false);
  const [debouncedQ, setDebouncedQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQ(filters.q), 250);
    return () => window.clearTimeout(t);
  }, [filters.q]);

  const loadLedger = useCallback(() => {
    setLoading(true);
    setError("");
    transactionsApi
      .listAll({
        q: debouncedQ || undefined,
        transaction_type: filters.transaction_type || undefined,
        buyer_id: filters.buyer_id || undefined,
        agent_id: filters.agent_id || undefined,
        landlord_id: filters.landlord_id || undefined,
        property_id: filters.property_id || undefined,
        payment_method: filters.payment_method || undefined,
      })
      .then(setTransactions)
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Could not load buyer ledger.");
      })
      .finally(() => setLoading(false));
  }, [
    debouncedQ,
    filters.transaction_type,
    filters.buyer_id,
    filters.agent_id,
    filters.landlord_id,
    filters.property_id,
    filters.payment_method,
  ]);

  const loadSupporting = useCallback(() => {
    offersApi.list("payment_pending_verification").then(setPendingOffers).catch(() => {});
    usersApi.directory().then(setUsers).catch(() => {});
    propertiesApi.listAdminAll().then(setProperties).catch(() => {});
  }, []);

  const loadAll = useCallback(() => {
    loadLedger();
    loadSupporting();
  }, [loadLedger, loadSupporting]);

  useEffect(() => {
    loadSupporting();
  }, [loadSupporting]);

  useEffect(() => {
    loadLedger();
  }, [loadLedger]);

  const visibleTransactions = useMemo(() => {
    return transactions.filter((txn) => {
      const closedDate = txn.closed_at ? txn.closed_at.slice(0, 10) : "";
      if (filters.date_from && closedDate < filters.date_from) return false;
      if (filters.date_to && closedDate > filters.date_to) return false;
      return true;
    });
  }, [transactions, filters.date_from, filters.date_to]);

  const totalVolume = visibleTransactions.reduce((sum, t) => sum + (t.total_paid_ngn || 0), 0);
  const avgDealSize =
    visibleTransactions.length > 0 ? Math.round(totalVolume / visibleTransactions.length) : 0;

  function handleExportCsv() {
    const header = [
      "Reference",
      "Closed Date",
      "Property",
      "Deal Type",
      "Buyer",
      "Landlord",
      "Agent",
      "Base NGN",
      "Total Paid NGN",
      "Method",
      "Payment Ref",
    ];
    const lines = [
      header.map(escapeCsvCell).join(","),
      ...visibleTransactions.map((t) =>
        [
          t.reference_code,
          t.closed_at,
          t.property?.title ?? t.property_id,
          t.transaction_type,
          t.buyer?.name ?? t.buyer_id,
          t.landlord?.name ?? "",
          t.agent?.name ?? "",
          t.base_amount_ngn,
          t.total_paid_ngn,
          t.payment_method,
          t.payment_reference,
        ]
          .map(escapeCsvCell)
          .join(","),
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `jajarent-buyer-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        title="Buyer & Tenant Ledger"
        description="Closed sales and rentals, plus offline payments waiting for confirmation."
        actions={
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={visibleTransactions.length === 0}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2.5 text-xs font-medium text-ink transition-colors hover:bg-stone disabled:opacity-50 sm:flex-none"
            >
              <Download size={14} /> Export CSV
            </button>
            <button
              type="button"
              onClick={() => setRecordOpen(true)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand px-3.5 py-2.5 text-xs font-medium text-white shadow-sm transition-colors hover:bg-brand-hover sm:flex-none"
            >
              <Plus size={14} /> Record offline deal
            </button>
          </div>
        }
      />

      {error && (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-danger">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <div className="surface-card rounded-2xl bg-white p-4">
          <p className="text-xs text-ink-muted">Total Closed Volume</p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-ink sm:text-2xl">
            {formatNaira(totalVolume, true)}
          </p>
        </div>
        <div className="surface-card rounded-2xl bg-white p-4">
          <p className="text-xs text-ink-muted">Deals Closed</p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-ink sm:text-2xl">
            {visibleTransactions.length}
          </p>
        </div>
        <div className="surface-card rounded-2xl bg-white p-4">
          <p className="text-xs text-ink-muted">Pending Proofs</p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-amber-700 sm:text-2xl">
            {pendingOffers.length}
          </p>
        </div>
        <div className="surface-card rounded-2xl bg-white p-4">
          <p className="text-xs text-ink-muted">Average Deal Size</p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-ink sm:text-2xl">
            {formatNaira(avgDealSize, true)}
          </p>
        </div>
      </div>

      <PendingConfirmationsStrip offers={pendingOffers} onConfirmed={loadAll} />

      <BuyerLedgerFilters
        filters={filters}
        onChange={setFilters}
        users={users}
        properties={properties}
      />

      {loading ? (
        <div className="skeleton-shimmer h-56 rounded-2xl" />
      ) : (
        <BuyerLedgerTable
          transactions={visibleTransactions}
          onSelect={setSelectedTxn}
          onResetFilters={
            Object.values(filters).some((v) => Boolean(v))
              ? () => setFilters(INITIAL_FILTERS)
              : undefined
          }
          onRecordOffline={() => setRecordOpen(true)}
        />
      )}

      <TransactionDetailDrawer
        transaction={selectedTxn}
        onClose={() => setSelectedTxn(null)}
      />

      <RecordOfflineDealModal
        open={recordOpen}
        onClose={() => setRecordOpen(false)}
        onCreated={loadAll}
      />
    </div>
  );
}

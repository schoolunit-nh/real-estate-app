import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import {
  BuyerLedgerFilters,
  BuyerLedgerTable,
  PendingConfirmationsStrip,
  RecordOfflineDealModal,
  TransactionDetailDrawer,
  type LedgerFilterState,
} from "../../features/deals";
import { offersApi, propertiesApi, transactionsApi, usersApi } from "../../lib/api";
import type { Offer, Property, Transaction, UserSummary } from "../../types";

const INITIAL_FILTERS: LedgerFilterState = {
  q: "",
  transaction_type: "",
  buyer_id: "",
  agent_id: "",
  property_id: "",
  payment_method: "",
};

export function AdminBuyerLedgerPage() {
  const [filters, setFilters] = useState<LedgerFilterState>(INITIAL_FILTERS);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [pendingOffers, setPendingOffers] = useState<Offer[]>([]);
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [properties, setProperties] = useState<Property[]>([]);
  const [selectedTxn, setSelectedTxn] = useState<Transaction | null>(null);
  const [recordOpen, setRecordOpen] = useState(false);
  const [debouncedQ, setDebouncedQ] = useState("");

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQ(filters.q), 250);
    return () => window.clearTimeout(t);
  }, [filters.q]);

  const loadLedger = useCallback(() => {
    transactionsApi
      .listAll({ ...filters, q: debouncedQ })
      .then(setTransactions)
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    debouncedQ,
    filters.transaction_type,
    filters.buyer_id,
    filters.agent_id,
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink">
            Admin Buyer & Tenant Ledger
          </h1>
          <p className="text-sm text-ink-muted">
            Full audit log of who bought or rented every property, total ₦ fees paid, and pending
            offline confirmations.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setRecordOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2.5 text-xs font-medium text-white hover:opacity-90"
        >
          <Plus size={14} /> Record Offline Sale / Rental
        </button>
      </div>

      <PendingConfirmationsStrip offers={pendingOffers} onConfirmed={loadAll} />

      <BuyerLedgerFilters
        filters={filters}
        onChange={setFilters}
        users={users}
        properties={properties}
      />

      <BuyerLedgerTable transactions={transactions} onSelect={setSelectedTxn} />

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

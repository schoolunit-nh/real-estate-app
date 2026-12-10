import { useEffect, useState } from "react";
import { Eye, ReceiptText } from "lucide-react";
import { EmptyState, GlassBentoCard, PaginationBar } from "../../components/ui";
import { formatDate, formatNaira } from "../../lib/format";
import type { Transaction } from "../../types";

interface BuyerLedgerTableProps {
  transactions: Transaction[];
  onSelect: (txn: Transaction) => void;
}

export function BuyerLedgerTable({ transactions, onSelect }: BuyerLedgerTableProps) {
  const [page, setPage] = useState(1);
  const pageSize = 15;

  useEffect(() => {
    setPage(1);
  }, [transactions.length]);

  if (transactions.length === 0) {
    return (
      <EmptyState
        icon={<ReceiptText size={20} />}
        title="No matching transactions"
        description="No closed purchases or rentals match your current Buyer Ledger filters."
      />
    );
  }

  const pageTxns = transactions.slice((page - 1) * pageSize, page * pageSize);

  return (
    <GlassBentoCard className="overflow-hidden p-0">
      {/* Mobile Card List */}
      <div className="divide-y divide-line md:hidden">
        {pageTxns.map((txn) => (
          <div
            key={txn.id}
            onClick={() => onSelect(txn)}
            className="cursor-pointer space-y-2.5 p-4 transition-colors active:bg-stone/50"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-mono text-xs font-semibold text-ink">{txn.reference_code}</p>
                <p className="mt-0.5 line-clamp-1 text-sm font-semibold text-ink">
                  {txn.property?.title ?? txn.property_id}
                </p>
                <p className="text-xs text-ink-muted">
                  Buyer: {txn.buyer?.name ?? txn.buyer_id}
                </p>
              </div>
              <span className="shrink-0 rounded-full border border-line bg-stone px-2.5 py-0.5 text-[11px] font-medium capitalize text-ink">
                {txn.transaction_type}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-line/70 pt-2.5">
              <div>
                <p className="font-mono text-sm font-bold text-ink">
                  {formatNaira(txn.total_paid_ngn)}
                </p>
                <p className="text-[11px] text-ink-faint">{formatDate(txn.closed_at)}</p>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(txn);
                }}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-line bg-white px-3.5 py-1.5 text-xs font-medium text-ink"
              >
                <Eye size={12} /> Inspect
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Desktop Table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[920px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-line bg-stone/70 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              <th className="px-5 py-3.5">Ref Code</th>
              <th className="px-5 py-3.5">Buyer / Tenant</th>
              <th className="px-5 py-3.5">Property Acquired</th>
              <th className="px-5 py-3.5">Type</th>
              <th className="px-5 py-3.5">Agent / Landlord</th>
              <th className="px-5 py-3.5 text-right">Total Paid (₦)</th>
              <th className="px-5 py-3.5">Closed</th>
              <th className="px-5 py-3.5 text-right">Receipt</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {pageTxns.map((txn) => (
              <tr
                key={txn.id}
                onClick={() => onSelect(txn)}
                className="cursor-pointer transition-colors hover:bg-white/70"
              >
                <td className="px-5 py-4 font-mono text-xs font-semibold text-ink">
                  {txn.reference_code}
                </td>
                <td className="px-5 py-4">
                  <p className="font-medium text-ink">{txn.buyer?.name ?? txn.buyer_id}</p>
                  <p className="text-xs text-ink-faint">{txn.buyer?.email}</p>
                </td>
                <td className="px-5 py-4">
                  <p className="font-medium text-ink">{txn.property?.title ?? txn.property_id}</p>
                  <p className="text-xs text-ink-muted">
                    {txn.property?.area || txn.property?.city}, {txn.property?.state}
                  </p>
                </td>
                <td className="px-5 py-4">
                  <span className="rounded-full border border-line bg-stone px-2.5 py-0.5 text-[11px] font-medium capitalize text-ink">
                    {txn.transaction_type}
                  </span>
                </td>
                <td className="px-5 py-4 text-xs text-ink-muted">
                  <p>{txn.agent?.name ?? "Direct Landlord"}</p>
                  {txn.landlord && <p className="text-ink-faint">Owner: {txn.landlord.name}</p>}
                </td>
                <td className="px-5 py-4 text-right font-mono font-semibold text-ink">
                  {formatNaira(txn.total_paid_ngn)}
                </td>
                <td className="px-5 py-4 text-xs text-ink-muted">{formatDate(txn.closed_at)}</td>
                <td className="px-5 py-4 text-right">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelect(txn);
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-3 py-1 text-xs font-medium text-ink hover:bg-stone"
                  >
                    <Eye size={12} /> Inspect
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <PaginationBar
        page={page}
        hasNext={page * pageSize < transactions.length}
        totalItems={transactions.length}
        pageSize={pageSize}
        currentCount={pageTxns.length}
        onPageChange={setPage}
        className="rounded-none border-x-0 border-b-0"
      />
    </GlassBentoCard>
  );
}

import { useEffect, useState } from "react";
import { ChevronRight, Eye } from "lucide-react";
import { EmptyState, PaginationBar } from "../../components/ui";
import { cn, formatDate, formatNaira } from "../../lib/format";
import type { Transaction } from "../../types";

interface BuyerLedgerTableProps {
  transactions: Transaction[];
  onSelect: (txn: Transaction) => void;
  /** Render without its own card chrome (when placed inside another card). */
  embedded?: boolean;
  onResetFilters?: () => void;
  onRecordOffline?: () => void;
}

const TYPE_STYLES: Record<string, string> = {
  purchase: "border-chart-3/50 bg-chart-4/50 text-chart-1",
  rental: "border-chart-2/50 bg-chart-2/15 text-amber-800",
  shortlet: "border-line bg-stone text-ink-muted",
};

function TypeChip({ type }: { type: string }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize",
        TYPE_STYLES[type] ?? "border-line bg-stone text-ink-muted",
      )}
    >
      {type}
    </span>
  );
}

function locationOf(txn: Transaction): string {
  const p = txn.property;
  if (!p) return "";
  return [p.area || p.city, p.state].filter(Boolean).join(", ");
}

/**
 * Buyer & tenant ledger. Cards below `xl` (the table needs ~900px, which the content
 * column only has beside the sidebar from 1280px up), full table from `xl`.
 */
export function BuyerLedgerTable({
  transactions,
  onSelect,
  embedded = false,
  onResetFilters,
  onRecordOffline,
}: BuyerLedgerTableProps) {
  const [page, setPage] = useState(1);
  const pageSize = 15;

  useEffect(() => {
    setPage(1);
  }, [transactions.length]);

  if (transactions.length === 0) {
    return (
      <EmptyState
        variant="deals"
        title="No matching transactions"
        description="No closed purchases or rentals match your current Buyer Ledger filters."
        action={
          onResetFilters ? (
            <button type="button" onClick={onResetFilters} className="btn-primary px-4 py-2 text-xs">
              Reset Filters
            </button>
          ) : undefined
        }
        secondaryAction={
          onRecordOffline ? (
            <button type="button" onClick={onRecordOffline} className="btn-tertiary px-4 py-2 text-xs">
              Record Offline Deal
            </button>
          ) : undefined
        }
      />
    );
  }

  const pageTxns = transactions.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className={cn("min-w-0", !embedded && "dash-card overflow-hidden")}>
      {/* Cards: phones, tablets, small laptops */}
      <ul className={cn("grid gap-3 md:grid-cols-2 xl:hidden", !embedded && "p-3 sm:p-4")}>
        {pageTxns.map((txn) => (
          <li key={txn.id} className="min-w-0">
            <button
              type="button"
              onClick={() => onSelect(txn)}
              className="flex w-full min-w-0 flex-col gap-3 rounded-xl border border-line bg-white p-3.5 text-left transition-colors hover:border-line-strong active:bg-stone/50"
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="truncate font-mono text-[11px] font-semibold text-ink-muted">
                  {txn.reference_code}
                </span>
                <TypeChip type={txn.transaction_type} />
              </div>

              <div className="w-full min-w-0">
                <p className="truncate text-sm font-semibold text-ink">
                  {txn.property?.title ?? txn.property_id}
                </p>
                {locationOf(txn) && <p className="truncate text-xs text-ink-faint">{locationOf(txn)}</p>}
              </div>

              <dl className="grid w-full grid-cols-2 gap-x-3 gap-y-1 text-xs">
                <dt className="text-ink-faint">Buyer / tenant</dt>
                <dd className="truncate text-right font-medium text-ink">{txn.buyer?.name ?? txn.buyer_id}</dd>
                <dt className="text-ink-faint">Agent</dt>
                <dd className="truncate text-right text-ink-muted">{txn.agent?.name ?? "Direct landlord"}</dd>
              </dl>

              <div className="flex w-full items-end justify-between gap-2 border-t border-line pt-2.5">
                <div className="min-w-0">
                  <p className="truncate font-mono text-sm font-semibold tabular-nums text-ink">
                    {formatNaira(txn.total_paid_ngn)}
                  </p>
                  <p className="text-[11px] text-ink-faint">Closed {formatDate(txn.closed_at)}</p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold text-chart-1">
                  Receipt <ChevronRight size={13} />
                </span>
              </div>
            </button>
          </li>
        ))}
      </ul>

      {/* Table: wide screens */}
      <div className={cn("hidden overflow-x-auto xl:block", embedded && "-mx-4 sm:-mx-5")}>
        <table className="w-full min-w-[880px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-y border-line bg-stone/50 text-xs text-ink-faint">
              <th className="px-5 py-2.5 font-medium">Reference</th>
              <th className="px-4 py-2.5 font-medium">Buyer / tenant</th>
              <th className="px-4 py-2.5 font-medium">Property</th>
              <th className="px-4 py-2.5 font-medium">Type</th>
              <th className="px-4 py-2.5 font-medium">Agent / landlord</th>
              <th className="px-4 py-2.5 text-right font-medium">Total paid</th>
              <th className="px-4 py-2.5 font-medium">Closed</th>
              <th className="px-5 py-2.5 text-right font-medium">
                <span className="sr-only">Receipt</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {pageTxns.map((txn) => (
              <tr
                key={txn.id}
                onClick={() => onSelect(txn)}
                className="cursor-pointer transition-colors hover:bg-stone/40"
              >
                <td className="px-5 py-3 font-mono text-xs font-semibold text-ink-muted">{txn.reference_code}</td>
                <td className="max-w-[200px] px-4 py-3">
                  <p className="truncate font-medium text-ink">{txn.buyer?.name ?? txn.buyer_id}</p>
                  <p className="truncate text-xs text-ink-faint">{txn.buyer?.email}</p>
                </td>
                <td className="max-w-[240px] px-4 py-3">
                  <p className="truncate font-medium text-ink">{txn.property?.title ?? txn.property_id}</p>
                  <p className="truncate text-xs text-ink-faint">{locationOf(txn)}</p>
                </td>
                <td className="px-4 py-3">
                  <TypeChip type={txn.transaction_type} />
                </td>
                <td className="max-w-[180px] px-4 py-3 text-xs text-ink-muted">
                  <p className="truncate">{txn.agent?.name ?? "Direct landlord"}</p>
                  {txn.landlord && <p className="truncate text-ink-faint">Owner: {txn.landlord.name}</p>}
                </td>
                <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap text-ink">
                  {formatNaira(txn.total_paid_ngn)}
                </td>
                <td className="px-4 py-3 text-xs whitespace-nowrap text-ink-muted">{formatDate(txn.closed_at)}</td>
                <td className="px-5 py-3 text-right">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelect(txn);
                    }}
                    aria-label={`Open receipt ${txn.reference_code}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-medium text-ink hover:bg-stone"
                  >
                    <Eye size={12} /> View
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
        className={cn("rounded-none border-x-0 border-b-0", embedded && "mt-3")}
      />
    </div>
  );
}

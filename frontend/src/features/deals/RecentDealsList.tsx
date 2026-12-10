import { formatDate, formatNaira } from "../../lib/format";
import type { Transaction } from "../../types";

const TYPE_LABEL: Record<string, string> = {
  purchase: "Sale",
  rental: "Rental",
  shortlet: "Shortlet",
};

/** Compact list of recently closed deals; each row opens the receipt. */
export function RecentDealsList({
  transactions,
  onSelect,
}: {
  transactions: Transaction[];
  onSelect: (txn: Transaction) => void;
}) {
  if (transactions.length === 0) {
    return <p className="py-6 text-center text-xs text-ink-faint">No closed deals yet.</p>;
  }

  return (
    <ul className="-mx-1 divide-y divide-line">
      {transactions.map((txn) => (
        <li key={txn.id}>
          <button
            type="button"
            onClick={() => onSelect(txn)}
            className="flex w-full items-center gap-3 rounded-lg px-1 py-2.5 text-left transition-colors hover:bg-stone/60"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-ink">
                {txn.property?.title ?? txn.reference_code}
              </span>
              <span className="block truncate text-xs text-ink-faint">
                {TYPE_LABEL[txn.transaction_type] ?? txn.transaction_type} · {txn.buyer?.name ?? "Buyer"} ·{" "}
                {formatDate(txn.closed_at)}
              </span>
            </span>
            <span className="shrink-0 font-mono text-sm font-semibold tabular-nums text-ink">
              {formatNaira(txn.total_paid_ngn, true)}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

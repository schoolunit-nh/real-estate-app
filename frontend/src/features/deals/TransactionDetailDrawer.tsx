import { Drawer, FeeBreakdownCard } from "../../components/ui";
import { formatDateTime } from "../../lib/format";
import type { Transaction } from "../../types";

interface TransactionDetailDrawerProps {
  transaction: Transaction | null;
  onClose: () => void;
}

export function TransactionDetailDrawer({
  transaction,
  onClose,
}: TransactionDetailDrawerProps) {
  return (
    <Drawer
      open={Boolean(transaction)}
      onClose={onClose}
      title={transaction ? `Receipt ${transaction.reference_code}` : "Receipt"}
      subtitle={transaction ? `Closed ${formatDateTime(transaction.closed_at)}` : undefined}
    >
      {transaction && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-line bg-stone p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
              Property Acquired
            </p>
            <h4 className="mt-1 text-base font-semibold text-ink">
              {transaction.property?.title}
            </h4>
            <p className="text-xs text-ink-muted">
              {transaction.property?.area || transaction.property?.city},{" "}
              {transaction.property?.state} ·{" "}
              <span className="capitalize">{transaction.transaction_type}</span>
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="min-w-0 rounded-2xl border border-line p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
                Buyer / Tenant
              </p>
              <p className="mt-1 text-sm font-semibold text-ink">{transaction.buyer?.name}</p>
              <p className="text-xs break-all text-ink-muted">{transaction.buyer?.email}</p>
              <p className="text-xs text-ink-muted">{transaction.buyer?.phone}</p>
            </div>
            <div className="rounded-2xl border border-line p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
                Counterparties & Admin
              </p>
              <p className="mt-1 text-xs text-ink">
                Landlord: <strong>{transaction.landlord?.name ?? "-"}</strong>
              </p>
              <p className="text-xs text-ink">
                Agent: <strong>{transaction.agent?.name ?? "-"}</strong>
              </p>
              <p className="mt-1 text-xs text-emerald-700">
                Confirmed by Admin: <strong>{transaction.confirmed_by_admin?.name}</strong>
              </p>
            </div>
          </div>

          <FeeBreakdownCard
            baseAmount={transaction.base_amount_ngn}
            agencyFee={transaction.agency_fee_ngn}
            legalFee={transaction.legal_fee_ngn}
            cautionFee={transaction.caution_fee_ngn}
            serviceCharge={transaction.service_charge_ngn}
          />

          <div className="rounded-2xl border border-line p-4 text-xs text-ink-muted">
            <p>
              Payment Method:{" "}
              <strong className="capitalize text-ink">
                {transaction.payment_method.replace("_", " ")}
              </strong>
            </p>
            <p className="mt-1 font-mono break-all">
              Payment Ref: <strong className="text-ink">{transaction.payment_reference}</strong>
            </p>
            {transaction.notes && (
              <p className="mt-2 border-t border-line pt-2 text-ink">{transaction.notes}</p>
            )}
          </div>
        </div>
      )}
    </Drawer>
  );
}

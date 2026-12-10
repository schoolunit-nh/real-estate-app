import { RotateCcw, Search } from "lucide-react";
import { Combobox, type ComboboxOption } from "../../components/ui";
import type { Property, UserSummary } from "../../types";

export interface LedgerFilterState {
  q: string;
  transaction_type: string;
  buyer_id: string;
  agent_id: string;
  property_id: string;
  payment_method: string;
}

interface BuyerLedgerFiltersProps {
  filters: LedgerFilterState;
  onChange: (next: LedgerFilterState) => void;
  users: UserSummary[];
  properties: Property[];
}

const DEAL_OPTIONS: ComboboxOption[] = [
  { value: "purchase", label: "Purchases (Sold)" },
  { value: "rental", label: "Annual Rentals" },
  { value: "shortlet", label: "Shortlet Stays" },
];

const PAYMENT_OPTIONS: ComboboxOption[] = [
  { value: "bank_transfer", label: "Bank Transfer" },
  { value: "escrow", label: "Escrow" },
  { value: "cheque", label: "Certified Cheque" },
  { value: "cash_receipt", label: "Cash Receipt" },
];

export function BuyerLedgerFilters({
  filters,
  onChange,
  users,
  properties,
}: BuyerLedgerFiltersProps) {
  const buyers = users.map((u) => ({
    value: u.id,
    label: u.name,
    subtitle: `${u.role}${u.email ? ` · ${u.email}` : ""}`,
  }));
  const agents = users
    .filter((u) => u.role === "agent")
    .map((u) => ({ value: u.id, label: u.name, subtitle: u.agency_name || u.email }));
  const propOpts = properties.map((p) => ({
    value: p.id,
    label: p.title,
    subtitle: `${p.area || p.city}, ${p.state}`,
  }));

  return (
    <div className="glass-bento rounded-3xl p-4">
      <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-6">
        <div className="relative flex flex-col justify-end">
          <span className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-ink-muted">
            Search Ref / Name
          </span>
          <div className="relative">
            <Search size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-faint" />
            <input
              type="text"
              value={filters.q}
              onChange={(e) => onChange({ ...filters, q: e.target.value })}
              placeholder="TXN-2026, buyer..."
              className="w-full rounded-xl border border-line bg-white py-2.5 pr-3 pl-9 text-sm text-ink placeholder:text-ink-faint"
            />
          </div>
        </div>

        <Combobox
          label="Buyer / Tenant"
          options={buyers}
          value={filters.buyer_id}
          onChange={(v) => onChange({ ...filters, buyer_id: v })}
          placeholder="All buyers"
        />

        <Combobox
          label="Property"
          options={propOpts}
          value={filters.property_id}
          onChange={(v) => onChange({ ...filters, property_id: v })}
          placeholder="All properties"
        />

        <Combobox
          label="Agent"
          options={agents}
          value={filters.agent_id}
          onChange={(v) => onChange({ ...filters, agent_id: v })}
          placeholder="All agents"
        />

        <Combobox
          label="Deal Type"
          options={DEAL_OPTIONS}
          value={filters.transaction_type}
          onChange={(v) => onChange({ ...filters, transaction_type: v })}
          placeholder="All types"
        />

        <div className="flex items-end gap-2">
          <div className="flex-1">
            <Combobox
              label="Payment"
              options={PAYMENT_OPTIONS}
              value={filters.payment_method}
              onChange={(v) => onChange({ ...filters, payment_method: v })}
              placeholder="All methods"
            />
          </div>
          <button
            type="button"
            onClick={() =>
              onChange({
                q: "",
                transaction_type: "",
                buyer_id: "",
                agent_id: "",
                property_id: "",
                payment_method: "",
              })
            }
            className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border border-line bg-white text-ink-muted hover:bg-stone hover:text-ink"
            title="Reset filters"
          >
            <RotateCcw size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}

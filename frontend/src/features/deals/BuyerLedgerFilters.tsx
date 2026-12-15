import { useState } from "react";
import { RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import { Combobox, type ComboboxOption } from "../../components/ui";
import { cn } from "../../lib/format";
import type { Property, UserSummary } from "../../types";

export interface LedgerFilterState {
  q: string;
  transaction_type: string;
  buyer_id: string;
  agent_id: string;
  landlord_id: string;
  property_id: string;
  payment_method: string;
  date_from: string;
  date_to: string;
}

interface BuyerLedgerFiltersProps {
  filters: LedgerFilterState;
  onChange: (next: LedgerFilterState) => void;
  users: UserSummary[];
  properties: Property[];
}

const EMPTY_FILTERS: LedgerFilterState = {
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

export function BuyerLedgerFilters({ filters, onChange, users, properties }: BuyerLedgerFiltersProps) {
  const [open, setOpen] = useState(false);

  const buyers = users.map((u) => ({
    value: u.id,
    label: u.name,
    subtitle: `${u.role}${u.email ? ` · ${u.email}` : ""}`,
  }));
  const agents = users
    .filter((u) => u.role === "agent")
    .map((u) => ({ value: u.id, label: u.name, subtitle: u.agency_name || u.email }));
  const landlords = users
    .filter((u) => u.role === "landlord")
    .map((u) => ({ value: u.id, label: u.name, subtitle: u.agency_name || u.email }));
  const propOpts = properties.map((p) => ({
    value: p.id,
    label: p.title,
    subtitle: `${p.area || p.city}, ${p.state}`,
  }));

  const activeCount = (Object.keys(EMPTY_FILTERS) as (keyof LedgerFilterState)[]).filter(
    (key) => key !== "q" && filters[key],
  ).length;

  return (
    <div className="dash-card min-w-0 p-3 sm:p-4">
      {/* Search + (mobile) filter toggle */}
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-faint" />
          <input
            type="search"
            value={filters.q}
            onChange={(e) => onChange({ ...filters, q: e.target.value })}
            placeholder="Search reference, buyer or property..."
            aria-label="Search ledger"
            className="input-field py-2 pl-9"
          />
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="inline-flex h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-line bg-white px-3 text-xs font-medium text-ink hover:bg-stone lg:hidden"
        >
          <SlidersHorizontal size={14} /> Filters
          {activeCount > 0 && (
            <span className="rounded-md bg-brand px-1.5 text-[10px] font-semibold text-white">{activeCount}</span>
          )}
        </button>
        <button
          type="button"
          onClick={() => onChange(EMPTY_FILTERS)}
          className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl border border-line bg-white text-ink-muted hover:bg-stone hover:text-ink"
          title="Reset filters"
          aria-label="Reset filters"
        >
          <RotateCcw size={14} />
        </button>
      </div>

      <div className={cn("mt-3 gap-3 sm:grid-cols-2 lg:grid-cols-4", open ? "grid" : "hidden lg:grid")}>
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
          label="Landlord"
          options={landlords}
          value={filters.landlord_id}
          onChange={(v) => onChange({ ...filters, landlord_id: v })}
          placeholder="All landlords"
        />
        <Combobox
          label="Deal Type"
          options={DEAL_OPTIONS}
          value={filters.transaction_type}
          onChange={(v) => onChange({ ...filters, transaction_type: v })}
          placeholder="All types"
        />
        <Combobox
          label="Payment"
          options={PAYMENT_OPTIONS}
          value={filters.payment_method}
          onChange={(v) => onChange({ ...filters, payment_method: v })}
          placeholder="All methods"
        />
        <label className="block space-y-1">
          <span className="text-[11px] font-medium text-ink-muted">Closed From</span>
          <input
            type="date"
            value={filters.date_from}
            onChange={(e) => onChange({ ...filters, date_from: e.target.value })}
            className="input-field py-2 text-xs"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-[11px] font-medium text-ink-muted">Closed To</span>
          <input
            type="date"
            value={filters.date_to}
            onChange={(e) => onChange({ ...filters, date_to: e.target.value })}
            className="input-field py-2 text-xs"
          />
        </label>
      </div>
    </div>
  );
}

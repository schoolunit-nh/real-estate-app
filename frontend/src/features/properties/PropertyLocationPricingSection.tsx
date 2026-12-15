import {
  Combobox,
  CurrencyInput,
  FeeBreakdownCard,
  GlassBentoCard,
  type ComboboxOption,
} from "../../components/ui";
import { cn, formatNaira } from "../../lib/format";
import type {
  FeeMode,
  InspectionPolicyMode,
  PropertyPayload,
  RentPeriod,
} from "../../types";
import { PropertyLocationPicker } from "./PropertyLocationPicker";

const PERIOD_OPTIONS: ComboboxOption[] = [
  { value: "one_time", label: "One-Time Purchase" },
  { value: "yearly", label: "Per Year (Annual)" },
  { value: "monthly", label: "Per Month" },
  { value: "nightly", label: "Per Night (Shortlet)" },
];

const INSPECTION_POLICY_OPTIONS: ComboboxOption[] = [
  { value: "optional", label: "Optional viewing (Recommended)" },
  { value: "required", label: "Viewing required before offer" },
  { value: "disabled", label: "No in-person viewing needed" },
];

interface PropertySectionProps {
  form: PropertyPayload;
  onUpdate: (patch: Partial<PropertyPayload>) => void;
  lockedCoreTerms?: boolean;
}

type FeeKey = "agency_fee" | "legal_fee" | "caution_fee" | "service_charge";

function computeEffectiveFee(
  basePrice: number,
  mode: FeeMode,
  pct: number | null | undefined,
  fixedNgn: number,
): number {
  if (mode === "percent") {
    const rate = pct ?? 0;
    return Math.round((Math.max(basePrice, 0) * Math.max(rate, 0)) / 100);
  }
  return Math.max(fixedNgn, 0);
}

function FeeModeField({
  label,
  basePrice,
  mode,
  pct,
  ngn,
  disabled,
  quickPcts,
  onChangeMode,
  onChangePct,
  onChangeNgn,
}: {
  label: string;
  basePrice: number;
  mode: FeeMode;
  pct: number | null | undefined;
  ngn: number;
  disabled?: boolean;
  quickPcts?: number[];
  onChangeMode: (next: FeeMode) => void;
  onChangePct: (nextPct: number) => void;
  onChangeNgn: (nextNgn: number) => void;
}) {
  const computedNgn = computeEffectiveFee(basePrice, mode, pct, ngn);

  return (
    <div className="space-y-1.5 rounded-2xl border border-line bg-stone/35 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-ink">{label}</span>
        <div
          className="inline-flex rounded-lg border border-line bg-white p-0.5 text-[11px]"
          role="group"
          aria-label={`${label} calculation mode`}
        >
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChangeMode("percent")}
            className={cn(
              "rounded-md px-2 py-0.5 font-semibold transition-colors",
              mode === "percent" ? "bg-brand text-white" : "text-ink-muted hover:text-ink",
            )}
          >
            %
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChangeMode("fixed")}
            className={cn(
              "rounded-md px-2 py-0.5 font-semibold transition-colors",
              mode === "fixed" ? "bg-brand text-white" : "text-ink-muted hover:text-ink",
            )}
          >
            ₦ Fixed
          </button>
        </div>
      </div>

      {mode === "percent" ? (
        <div className="space-y-1.5">
          <div className="relative flex items-center">
            <input
              type="number"
              min={0}
              max={100}
              step="0.5"
              disabled={disabled}
              value={pct === null || pct === undefined || pct === 0 ? "" : pct}
              placeholder="e.g. 10"
              onChange={(e) => {
                const raw = e.target.value;
                const val = raw === "" ? 0 : Math.min(100, Math.max(0, Number(raw) || 0));
                onChangePct(val);
              }}
              className="input-field pr-8 font-mono text-sm"
            />
            <span className="pointer-events-none absolute right-3 text-xs font-semibold text-ink-muted">
              %
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-medium text-ink-muted">
              = {formatNaira(computedNgn)}
            </span>
            {quickPcts && quickPcts.length > 0 && !disabled && (
              <div className="flex items-center gap-1">
                {quickPcts.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => onChangePct(q)}
                    className={cn(
                      "rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors",
                      pct === q
                        ? "border-brand bg-brand-soft text-brand"
                        : "border-line bg-white text-ink-muted hover:text-ink",
                    )}
                  >
                    {q}%
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <CurrencyInput
          allowEmpty
          disabled={disabled}
          value={ngn === 0 ? "" : ngn}
          placeholder="0 (Optional)"
          onChange={(val) => onChangeNgn(val === "" ? 0 : val)}
          ariaLabel={label}
        />
      )}
    </div>
  );
}

export function PropertyPricingSection({
  form,
  onUpdate,
  lockedCoreTerms = false,
}: PropertySectionProps) {
  const periodLabel = PERIOD_OPTIONS.find((p) => p.value === form.rent_period)?.label;
  const agencyMode: FeeMode = form.agency_fee_mode ?? "percent";
  const legalMode: FeeMode = form.legal_fee_mode ?? "percent";
  const cautionMode: FeeMode = form.caution_fee_mode ?? "fixed";
  const serviceMode: FeeMode = form.service_charge_mode ?? "fixed";

  function handleBasePriceChange(nextPrice: number) {
    const patch: Partial<PropertyPayload> = { price_ngn: nextPrice };
    if (agencyMode === "percent") {
      patch.agency_fee_ngn = computeEffectiveFee(
        nextPrice,
        "percent",
        form.agency_fee_pct,
        form.agency_fee_ngn,
      );
    }
    if (legalMode === "percent") {
      patch.legal_fee_ngn = computeEffectiveFee(
        nextPrice,
        "percent",
        form.legal_fee_pct,
        form.legal_fee_ngn,
      );
    }
    if (cautionMode === "percent") {
      patch.caution_fee_ngn = computeEffectiveFee(
        nextPrice,
        "percent",
        form.caution_fee_pct,
        form.caution_fee_ngn,
      );
    }
    if (serviceMode === "percent") {
      patch.service_charge_ngn = computeEffectiveFee(
        nextPrice,
        "percent",
        form.service_charge_pct,
        form.service_charge_ngn,
      );
    }
    onUpdate(patch);
  }

  function updateFee(
    key: FeeKey,
    patch: { mode?: FeeMode; pct?: number; ngn?: number },
  ) {
    const modeKey = `${key}_mode` as keyof PropertyPayload;
    const pctKey = `${key}_pct` as keyof PropertyPayload;
    const ngnKey = `${key}_ngn` as keyof PropertyPayload;

    const currentMode = (form[modeKey] as FeeMode | undefined) ?? (key === "agency_fee" || key === "legal_fee" ? "percent" : "fixed");
    const nextMode = patch.mode ?? currentMode;
    const currentPct = (form[pctKey] as number | null | undefined) ?? 0;
    const currentNgn = (form[ngnKey] as number | undefined) ?? 0;

    if (nextMode === "percent") {
      const nextPct =
        patch.pct !== undefined
          ? patch.pct
          : patch.mode === "percent" && form.price_ngn > 0 && currentNgn > 0 && !currentPct
            ? Number(((currentNgn / form.price_ngn) * 100).toFixed(2))
            : currentPct;
      onUpdate({
        [modeKey]: "percent",
        [pctKey]: nextPct,
        [ngnKey]: computeEffectiveFee(form.price_ngn, "percent", nextPct, currentNgn),
      } as Partial<PropertyPayload>);
    } else {
      const nextNgn = patch.ngn !== undefined ? patch.ngn : currentNgn;
      onUpdate({
        [modeKey]: "fixed",
        [pctKey]: null,
        [ngnKey]: nextNgn,
      } as Partial<PropertyPayload>);
    }
  }

  return (
    <GlassBentoCard title="3. Pricing, Fees & Inspection Policy">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-ink-muted">
                Base Price / Rent (₦)
              </span>
              <CurrencyInput
                allowEmpty
                disabled={lockedCoreTerms}
                value={form.price_ngn === 0 ? "" : form.price_ngn}
                placeholder="e.g. 45,000,000"
                onChange={(val) => handleBasePriceChange(val === "" ? 0 : val)}
                ariaLabel="Base Price or Rent"
              />
            </label>
            <Combobox
              label="Billing Period"
              options={PERIOD_OPTIONS}
              value={form.rent_period}
              onChange={(v) => {
                if (!lockedCoreTerms) {
                  onUpdate({ rent_period: (v as RentPeriod) || "one_time" });
                }
              }}
              clearable={false}
            />
          </div>

          <p className="text-xs text-ink-muted">
            Percentage fees automatically scale if a buyer negotiates a lower offer price.
          </p>

          <div className="grid gap-3 sm:grid-cols-2">
            <FeeModeField
              label="Agency Fee"
              basePrice={form.price_ngn}
              mode={agencyMode}
              pct={form.agency_fee_pct}
              ngn={form.agency_fee_ngn}
              disabled={lockedCoreTerms}
              quickPcts={[5, 10]}
              onChangeMode={(m) => updateFee("agency_fee", { mode: m })}
              onChangePct={(p) => updateFee("agency_fee", { pct: p })}
              onChangeNgn={(n) => updateFee("agency_fee", { ngn: n })}
            />
            <FeeModeField
              label="Legal Fee"
              basePrice={form.price_ngn}
              mode={legalMode}
              pct={form.legal_fee_pct}
              ngn={form.legal_fee_ngn}
              disabled={lockedCoreTerms}
              quickPcts={[5, 10]}
              onChangeMode={(m) => updateFee("legal_fee", { mode: m })}
              onChangePct={(p) => updateFee("legal_fee", { pct: p })}
              onChangeNgn={(n) => updateFee("legal_fee", { ngn: n })}
            />
            <FeeModeField
              label="Caution Deposit"
              basePrice={form.price_ngn}
              mode={cautionMode}
              pct={form.caution_fee_pct}
              ngn={form.caution_fee_ngn}
              disabled={lockedCoreTerms}
              quickPcts={[5, 10]}
              onChangeMode={(m) => updateFee("caution_fee", { mode: m })}
              onChangePct={(p) => updateFee("caution_fee", { pct: p })}
              onChangeNgn={(n) => updateFee("caution_fee", { ngn: n })}
            />
            <FeeModeField
              label="Service Charge"
              basePrice={form.price_ngn}
              mode={serviceMode}
              pct={form.service_charge_pct}
              ngn={form.service_charge_ngn}
              disabled={lockedCoreTerms}
              onChangeMode={(m) => updateFee("service_charge", { mode: m })}
              onChangePct={(p) => updateFee("service_charge", { pct: p })}
              onChangeNgn={(n) => updateFee("service_charge", { ngn: n })}
            />
          </div>

          <div className="grid gap-3 border-t border-line pt-4 sm:grid-cols-2">
            <Combobox
              label="Viewing / Inspection Policy"
              options={INSPECTION_POLICY_OPTIONS}
              value={form.inspection_mode ?? "optional"}
              onChange={(v) => {
                if (!lockedCoreTerms) {
                  onUpdate({
                    inspection_mode: (v as InspectionPolicyMode) || "optional",
                  });
                }
              }}
              clearable={false}
            />

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-ink-muted">
                Inspection / Viewing Fee (₦)
              </span>
              <CurrencyInput
                allowEmpty
                disabled={lockedCoreTerms || form.inspection_mode === "disabled"}
                value={(form.inspection_fee_ngn ?? 0) === 0 ? "" : form.inspection_fee_ngn}
                placeholder="0 (Free viewing)"
                onChange={(val) => onUpdate({ inspection_fee_ngn: val === "" ? 0 : val })}
                ariaLabel="Inspection fee"
              />
            </label>
          </div>
        </div>

        <div className="lg:sticky lg:top-24 lg:self-start">
          <FeeBreakdownCard
            baseAmount={form.price_ngn}
            agencyFee={form.agency_fee_ngn}
            legalFee={form.legal_fee_ngn}
            cautionFee={form.caution_fee_ngn}
            serviceCharge={form.service_charge_ngn}
            periodLabel={periodLabel}
          />
        </div>
      </div>
    </GlassBentoCard>
  );
}

export function PropertyLocationPricingSection({
  form,
  onUpdate,
  lockedCoreTerms = false,
}: PropertySectionProps) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <GlassBentoCard title="2. Nigerian Location">
        <PropertyLocationPicker form={form} onUpdate={onUpdate} />
      </GlassBentoCard>
      <PropertyPricingSection
        form={form}
        onUpdate={onUpdate}
        lockedCoreTerms={lockedCoreTerms}
      />
    </div>
  );
}

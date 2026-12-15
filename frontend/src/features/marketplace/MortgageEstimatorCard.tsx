import { useState } from "react";
import { Calculator } from "lucide-react";
import { cn, formatNaira } from "../../lib/format";

const TENOR_PRESETS = [5, 10, 15, 20, 25];

export function MortgageEstimatorCard({ priceNgn }: { priceNgn: number }) {
  const [downPercent, setDownPercent] = useState(30);
  const [years, setYears] = useState(10);
  const annualRate = 0.18; // Typical Nigerian mortgage benchmark

  const downAmount = priceNgn * (downPercent / 100);
  const principal = priceNgn - downAmount;
  const monthlyRate = annualRate / 12;
  const n = years * 12;
  const monthly =
    principal > 0
      ? (principal * monthlyRate * Math.pow(1 + monthlyRate, n)) /
        (Math.pow(1 + monthlyRate, n) - 1)
      : 0;

  return (
    <section className="border-t border-line pt-7">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Calculator size={18} className="text-brand" />
          <h2 className="font-display text-xl font-semibold text-ink">
            Mortgage &amp; Installment
          </h2>
        </div>
        <span className="rounded-full bg-stone px-3 py-1 font-mono text-[11px] font-medium tabular-nums text-ink-muted">
          18% p.a. benchmark
        </span>
      </div>

      <div className="mt-5 grid gap-6 sm:grid-cols-2 sm:items-center">
        <div className="rounded-2xl bg-stone/70 p-5">
          <p className="text-xs font-medium text-ink-muted">Estimated monthly repayment</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums tracking-tight text-ink">
            {formatNaira(Math.round(monthly))}
            <span className="ml-1 font-sans text-xs font-normal text-ink-muted">/month</span>
          </p>

          <div className="mt-4 flex h-2 overflow-hidden rounded-full bg-white">
            <div
              style={{ width: `${downPercent}%` }}
              className="bg-brand transition-all duration-200"
            />
            <div
              style={{ width: `${100 - downPercent}%` }}
              className="bg-emerald-500 transition-all duration-200"
            />
          </div>
          <div className="mt-2.5 flex items-center justify-between text-[11px] tabular-nums text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-brand" />
              Equity: <strong className="font-mono text-ink">{formatNaira(downAmount, true)}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Loan: <strong className="font-mono text-ink">{formatNaira(principal, true)}</strong>
            </span>
          </div>
        </div>

        <div className="space-y-4 text-xs">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="font-medium text-ink">Down payment ({downPercent}%)</span>
              <span className="font-mono tabular-nums text-ink-muted">{formatNaira(downAmount)}</span>
            </div>
            <input
              type="range"
              min={10}
              max={70}
              step={5}
              value={downPercent}
              onChange={(e) => setDownPercent(Number(e.target.value))}
              aria-label="Equity down payment percentage"
              className="w-full accent-brand"
            />
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="font-medium text-ink">Repayment tenor</span>
              <span className="font-mono tabular-nums text-ink-muted">{years} years</span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {TENOR_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setYears(preset)}
                  className={cn(
                    "min-h-10 rounded-xl border font-mono text-xs font-medium tabular-nums transition-colors",
                    years === preset
                      ? "border-brand bg-brand text-white"
                      : "border-line bg-white text-ink-muted hover:border-line-strong hover:text-ink",
                  )}
                >
                  {preset}y
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

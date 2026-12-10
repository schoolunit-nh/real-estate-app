import { cn } from "../../lib/format";
import { CHART_COLORS, HATCH_BACKGROUND, compactNumber, niceTicks } from "./scale";

export interface StackedBarDatum {
  label: string;
  /** Solid lower segment. */
  primary: number;
  /** Hatched upper segment, stacked on top of `primary`. */
  secondary?: number;
}

interface StackedBarChartProps {
  data: StackedBarDatum[];
  primaryLabel: string;
  secondaryLabel?: string;
  height?: number;
  formatValue?: (value: number) => string;
  /** Highlight a single bar (e.g. the current month). Defaults to the last bar. */
  highlightIndex?: number;
  integerOnly?: boolean;
  className?: string;
}

/**
 * Monthly stacked column chart: solid teal base with a hatched cap, light gridlines,
 * and a hover/focus tooltip. Built with plain DOM so labels stay crisp at any width.
 */
export function StackedBarChart({
  data,
  primaryLabel,
  secondaryLabel,
  height = 220,
  formatValue = compactNumber,
  highlightIndex,
  integerOnly = true,
  className,
}: StackedBarChartProps) {
  const totals = data.map((d) => d.primary + (d.secondary ?? 0));
  const ticks = niceTicks(Math.max(...totals, 0), 4, integerOnly);
  const top = ticks[ticks.length - 1] || 1;
  const activeIndex = highlightIndex ?? data.length - 1;

  return (
    <div className={cn("w-full", className)}>
      <div className="flex gap-2">
        {/* Y axis */}
        <div className="relative w-11 shrink-0" style={{ height }} aria-hidden="true">
          {ticks.map((tick) => (
            <span
              key={tick}
              className="absolute right-0 font-mono text-[10px] tabular-nums text-ink-faint"
              style={{ bottom: `${(tick / top) * 100}%`, transform: "translateY(50%)" }}
            >
              {formatValue(tick)}
            </span>
          ))}
        </div>

        <div className="relative min-w-0 flex-1" style={{ height }}>
          {/* Gridlines */}
          {ticks.map((tick) => (
            <div
              key={tick}
              aria-hidden="true"
              className={cn(
                "absolute inset-x-0 border-t",
                tick === 0 ? "border-line" : "border-dashed border-line/70",
              )}
              style={{ bottom: `${(tick / top) * 100}%` }}
            />
          ))}

          <div className="absolute inset-0 flex items-end justify-between gap-1 sm:gap-2.5">
            {data.map((d, idx) => {
              const secondary = d.secondary ?? 0;
              const total = d.primary + secondary;
              const totalPct = (total / top) * 100;
              const ghostPct = Math.min(100, totalPct + 9);
              const primaryShare = total > 0 ? (d.primary / total) * 100 : 0;
              const isActive = idx === activeIndex;

              return (
                <div
                  key={`${d.label}-${idx}`}
                  tabIndex={0}
                  aria-label={`${d.label}: ${primaryLabel} ${formatValue(d.primary)}${
                    secondaryLabel ? `, ${secondaryLabel} ${formatValue(secondary)}` : ""
                  }`}
                  className="group relative flex h-full min-w-0 flex-1 items-end justify-center outline-none"
                >
                  {/* Ghost cap */}
                  <div
                    aria-hidden="true"
                    className="absolute bottom-0 w-full max-w-[38px] rounded-t-lg bg-chart-track"
                    style={{ height: `${ghostPct}%` }}
                  />
                  <div
                    className={cn(
                      "relative flex w-full max-w-[38px] flex-col overflow-hidden rounded-t-lg transition-opacity",
                      !isActive && "opacity-90 group-hover:opacity-100",
                    )}
                    style={{ height: `${totalPct}%` }}
                  >
                    {secondary > 0 && (
                      <div className="w-full flex-1" style={{ background: HATCH_BACKGROUND }} />
                    )}
                    <div
                      className="w-full shrink-0"
                      style={{
                        height: `${primaryShare}%`,
                        background: isActive ? CHART_COLORS.primary : "color-mix(in srgb, var(--color-chart-1) 88%, white)",
                      }}
                    />
                  </div>

                  {/* Tooltip */}
                  <div
                    role="tooltip"
                    className="pointer-events-none absolute left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-lg bg-ink px-2.5 py-1.5 text-[11px] text-white shadow-lg group-hover:block group-focus-visible:block"
                    style={{ bottom: `calc(${Math.min(totalPct, 100)}% + 6px)` }}
                  >
                    <p className="font-semibold">{d.label}</p>
                    <p className="tabular-nums text-white/80">
                      {primaryLabel}: {formatValue(d.primary)}
                    </p>
                    {secondaryLabel && (
                      <p className="tabular-nums text-white/80">
                        {secondaryLabel}: {formatValue(secondary)}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* X axis */}
      <div className="mt-2 flex gap-2">
        <div className="w-11 shrink-0" />
        <div className="flex min-w-0 flex-1 justify-between gap-1 sm:gap-2.5">
          {data.map((d, idx) => (
            <span
              key={`${d.label}-x-${idx}`}
              className={cn(
                "min-w-0 flex-1 truncate text-center text-[10px] sm:text-[11px]",
                idx === activeIndex ? "font-semibold text-ink" : "text-ink-faint",
              )}
            >
              {d.label}
            </span>
          ))}
        </div>
      </div>

      {/* Legend */}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-[11px] text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full" style={{ background: CHART_COLORS.primary }} />
          {primaryLabel}
        </span>
        {secondaryLabel && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: HATCH_BACKGROUND }} />
            {secondaryLabel}
          </span>
        )}
      </div>
    </div>
  );
}

/** Shared helpers for the lightweight dashboard charts. */

export const CHART_COLORS = {
  primary: "var(--color-chart-1)",
  amber: "var(--color-chart-2)",
  soft: "var(--color-chart-3)",
  mint: "var(--color-chart-4)",
  orange: "var(--color-chart-5)",
  track: "var(--color-chart-track)",
} as const;

/** Diagonal hatch used for the "secondary" part of stacked bars (as in the reference design). */
export const HATCH_BACKGROUND =
  "repeating-linear-gradient(135deg, var(--color-chart-3) 0 4px, #ffffff 4px 7px)";

/**
 * Pick a "nice" tick step so that `tickCount` steps cover `max`.
 * Integer data never gets fractional steps (e.g. 0.25 listings).
 */
export function niceTicks(max: number, tickCount = 4, integerOnly = true): number[] {
  const safeMax = Number.isFinite(max) && max > 0 ? max : 1;
  const rawStep = safeMax / tickCount;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const fraction = rawStep / magnitude;
  const niceFraction = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;
  let step = niceFraction * magnitude;
  if (integerOnly) step = Math.max(1, Math.ceil(step));
  return Array.from({ length: tickCount + 1 }, (_, i) => i * step);
}

export function compactNumber(value: number): string {
  return new Intl.NumberFormat("en-NG", { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

import { Link } from "react-router-dom";
import { cn } from "../../lib/format";
import { CHART_COLORS } from "./scale";

export interface HBarRow {
  label: string;
  value: number;
  color?: string;
  to?: string;
  hint?: string;
}

interface HBarListProps {
  rows: HBarRow[];
  /** Show the share of the total next to each value. */
  showShare?: boolean;
  className?: string;
}

/** Labelled horizontal bars, one row per item, scaled to the largest value. */
export function HBarList({ rows, showShare = false, className }: HBarListProps) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  const total = rows.reduce((acc, r) => acc + r.value, 0);

  return (
    <ul className={cn("space-y-3", className)}>
      {rows.map((row) => {
        const pct = (row.value / max) * 100;
        const share = total > 0 ? Math.round((row.value / total) * 100) : 0;
        const content = (
          <>
            <div className="mb-1.5 flex items-baseline justify-between gap-3 text-xs">
              <span className="truncate font-medium text-ink">{row.label}</span>
              <span className="shrink-0 tabular-nums text-ink-muted">
                <strong className="font-semibold text-ink">{row.value}</strong>
                {showShare && <span className="ml-1.5 text-ink-faint">{share}%</span>}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-chart-track">
              <div
                className="h-full rounded-full transition-[width] duration-500"
                style={{ width: `${Math.max(pct, row.value > 0 ? 3 : 0)}%`, background: row.color ?? CHART_COLORS.primary }}
              />
            </div>
          </>
        );
        return (
          <li key={row.label} title={row.hint}>
            {row.to ? (
              <Link to={row.to} className="block rounded-lg outline-offset-4 hover:opacity-85">
                {content}
              </Link>
            ) : (
              content
            )}
          </li>
        );
      })}
    </ul>
  );
}

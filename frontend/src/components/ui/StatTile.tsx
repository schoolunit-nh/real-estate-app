import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { cn } from "../../lib/format";

interface StatTileProps {
  label: string;
  value: ReactNode;
  /** Secondary line, e.g. "+12 this month". */
  meta?: ReactNode;
  to?: string;
  /** Draw attention (e.g. listings needing changes). */
  highlight?: boolean;
  className?: string;
}

/** One headline number. Used in 2×2 (phone) / 4-up (desktop) KPI strips. */
export function StatTile({ label, value, meta, to, highlight = false, className }: StatTileProps) {
  const body = (
    <>
      <span className="block truncate text-xs text-ink-muted">{label}</span>
      <span className="mt-1 block truncate font-display text-xl font-semibold tabular-nums text-ink sm:text-2xl">
        {value}
      </span>
      {meta && <span className="mt-0.5 block truncate text-[11px] text-ink-faint">{meta}</span>}
    </>
  );
  const classes = cn(
    "dash-card block min-w-0 px-3.5 py-3 sm:px-4 sm:py-3.5",
    highlight && "border-chart-2/60 bg-chart-2/10",
    to && "transition-colors hover:border-line-strong",
    className,
  );
  return to ? (
    <Link to={to} className={classes}>
      {body}
    </Link>
  ) : (
    <div className={classes}>{body}</div>
  );
}

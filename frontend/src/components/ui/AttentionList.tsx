import type { ReactNode } from "react";
import { CheckCircle2, ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "../../lib/format";

export interface AttentionItem {
  key: string;
  label: string;
  /** Short context, e.g. "Oldest waiting 3 days". */
  hint?: string;
  count: number;
  to: string;
  icon: ReactNode;
  tone?: "amber" | "red" | "teal";
}

const TONES = {
  amber: "bg-chart-2/20 text-amber-900",
  red: "bg-red-50 text-red-700",
  teal: "bg-chart-4/60 text-chart-1",
} as const;

/**
 * Actionable to-do rows. Items with a zero count are dropped, so the list only ever
 * shows work that is actually waiting.
 */
export function AttentionList({ items, emptyLabel = "You're all caught up." }: { items: AttentionItem[]; emptyLabel?: string }) {
  const pending = items.filter((i) => i.count > 0);

  if (pending.length === 0) {
    return (
      <div className="flex items-center gap-2.5 rounded-xl bg-chart-4/40 px-3.5 py-3 text-sm text-chart-1">
        <CheckCircle2 size={16} className="shrink-0" />
        {emptyLabel}
      </div>
    );
  }

  return (
    <ul className="-mx-1 divide-y divide-line">
      {pending.map((item) => (
        <li key={item.key}>
          <Link
            to={item.to}
            className="flex items-center gap-3 rounded-lg px-1 py-2.5 transition-colors hover:bg-stone/60"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-stone text-ink-muted">
              {item.icon}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-ink">{item.label}</span>
              {item.hint && <span className="block truncate text-xs text-ink-faint">{item.hint}</span>}
            </span>
            <span
              className={cn(
                "shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums",
                TONES[item.tone ?? "amber"],
              )}
            >
              {item.count}
            </span>
            <ChevronRight size={15} className="shrink-0 text-ink-faint" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

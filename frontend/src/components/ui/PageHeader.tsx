import type { ReactNode } from "react";
import { cn } from "../../lib/format";

interface PageHeaderProps {
  title: ReactNode;
  /** One short sentence. Hidden on phones, where space is scarce. */
  description?: ReactNode;
  actions?: ReactNode;
  /** Keep the title visible on phones (the topbar already shows the page name by default). */
  showTitleOnMobile?: boolean;
  className?: string;
}

/**
 * Dashboard page header. On phones the topbar already names the page, so only the
 * actions are shown; on larger screens title + one-line description sit beside them.
 */
export function PageHeader({ title, description, actions, showTitleOnMobile = false, className }: PageHeaderProps) {
  const hasActions = Boolean(actions);
  return (
    <div
      className={cn(
        "flex-col gap-3 sm:flex sm:flex-row sm:items-end sm:justify-between",
        showTitleOnMobile || hasActions ? "flex" : "hidden",
        className,
      )}
    >
      <div className={cn("min-w-0", !showTitleOnMobile && "hidden sm:block")}>
        <h1 className="font-display text-2xl font-semibold text-ink">{title}</h1>
        {description && <p className="mt-0.5 hidden text-sm text-ink-muted sm:block">{description}</p>}
      </div>
      {hasActions && <div className="flex flex-wrap items-center gap-2 sm:shrink-0">{actions}</div>}
    </div>
  );
}

import type { ReactNode } from "react";
import { usePublishPageMeta } from "../layout/pageMeta";
import { cn } from "../../lib/format";

interface PageHeaderProps {
  title: ReactNode;
  /** One short sentence. */
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

/**
 * Dashboard page header. The title + description show here on phones and tablets; on
 * desktop (lg+) the topbar shows them instead, so only the actions stay in the page body.
 */
export function PageHeader({ title, description, actions, className }: PageHeaderProps) {
  usePublishPageMeta(title, description);
  const hasActions = Boolean(actions);
  return (
    <div
      className={cn(
        "flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-end",
        !hasActions && "lg:hidden",
        className,
      )}
    >
      <div className="min-w-0 lg:hidden">
        <h1 className="font-display text-xl font-semibold text-ink">{title}</h1>
        {description && <p className="mt-0.5 text-sm text-ink-muted">{description}</p>}
      </div>
      {hasActions && <div className="flex flex-wrap items-center gap-2 lg:shrink-0">{actions}</div>}
    </div>
  );
}

import type { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import { cn } from "../../lib/format";

interface GlassBentoCardProps {
  title?: string;
  icon?: ReactNode;
  action?: ReactNode;
  onExpand?: () => void;
  dark?: boolean;
  className?: string;
  children: ReactNode;
}

export function GlassBentoCard({
  title,
  icon,
  action,
  onExpand,
  dark = false,
  className,
  children,
}: GlassBentoCardProps) {
  // Edge-to-edge cards (tables) still need breathing room around the title row.
  const flush = /(^|\s)p-0(\s|$)/.test(className ?? "");

  return (
    <section
      className={cn(
        "min-w-0 rounded-[18px] p-5 transition-all",
        dark ? "glass-bento-dark" : "glass-bento",
        className,
      )}
    >
      {(title || action || onExpand) && (
        <header className={cn("flex items-center justify-between gap-3", flush ? "border-b border-line px-5 py-4" : "mb-4")}>
          <div className="flex min-w-0 items-center gap-2.5">
            {icon && (
              <span className={cn("flex shrink-0 items-center", dark ? "text-white/70" : "text-ink-faint")}>
                {icon}
              </span>
            )}
            {title && (
              <h3
                className={cn(
                  "font-sans text-sm font-semibold tracking-tight",
                  dark ? "text-white/90" : "text-ink",
                )}
              >
                {title}
              </h3>
            )}
          </div>
          <div className="flex items-center gap-2">
            {action}
            {onExpand && (
              <button
                type="button"
                onClick={onExpand}
                className={cn(
                  "flex h-7 w-7 items-center justify-center rounded-full transition-colors",
                  dark ? "hover:bg-white/10 text-white/70" : "hover:bg-black/5 text-ink-muted",
                )}
                aria-label="Open section"
              >
                <ArrowUpRight size={15} />
              </button>
            )}
          </div>
        </header>
      )}
      {children}
    </section>
  );
}

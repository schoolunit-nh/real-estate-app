import { MessageSquare } from "lucide-react";
import { cn, formatDateTime } from "../../lib/format";
import type { InquiryThread } from "../../types";

interface InquiryThreadListProps {
  threads: InquiryThread[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function InquiryThreadList({ threads, selectedId, onSelect }: InquiryThreadListProps) {
  if (threads.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-8 text-center text-xs text-ink-muted">
        <MessageSquare size={22} className="mb-2 text-ink-faint" />
        No property inquiries yet. Start one from any listing page.
      </div>
    );
  }

  return (
    <div className="divide-y divide-line">
      {threads.map((t) => {
        const active = t.id === selectedId;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => onSelect(t.id)}
            className={cn(
              "w-full px-4 py-3.5 text-left transition-colors",
              active ? "bg-ink text-white" : "hover:bg-stone/70",
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-xs font-semibold">
                {t.property?.title ?? t.subject}
              </p>
              <div className="flex shrink-0 items-center gap-1.5">
                {(t.unread_count ?? 0) > 0 && !active && (
                  <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                    {(t.unread_count ?? 0) > 9 ? "9+" : t.unread_count}
                  </span>
                )}
                <span
                  className={cn(
                    "font-mono text-[10px]",
                    active ? "text-white/60" : "text-ink-faint",
                  )}
                >
                  {formatDateTime(t.updated_at).split(",")[0]}
                </span>
              </div>
            </div>
            <p
              className={cn(
                "mt-0.5 truncate text-[11px]",
                active ? "text-white/75" : "text-ink-muted",
              )}
            >
              {t.customer?.name} ↔ {t.partner?.name}
            </p>
            {t.last_message && (
              <p
                className={cn(
                  "mt-1 truncate text-xs",
                  active ? "text-white/85" : "text-ink-faint",
                )}
              >
                {t.last_message}
              </p>
            )}
          </button>
        );
      })}
    </div>
  );
}

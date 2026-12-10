import { ChevronLeft, ChevronRight } from "lucide-react";

interface PaginationBarProps {
  page: number;
  hasNext: boolean;
  totalItems?: number;
  pageSize?: number;
  currentCount: number;
  onPageChange: (nextPage: number) => void;
  /** Keep the bar (with its "x–y of n" summary) visible even when everything fits on one page. */
  alwaysShow?: boolean;
  className?: string;
}

export function PaginationBar({
  page,
  hasNext,
  totalItems,
  pageSize,
  currentCount,
  onPageChange,
  alwaysShow = false,
  className = "",
}: PaginationBarProps) {
  const totalPages =
    totalItems !== undefined && pageSize ? Math.max(1, Math.ceil(totalItems / pageSize)) : undefined;
  const singlePage = page === 1 && !hasNext;

  if (singlePage && !alwaysShow) return null;

  const start = pageSize ? (page - 1) * pageSize + (currentCount > 0 ? 1 : 0) : undefined;
  const end = start !== undefined ? start + Math.max(currentCount - 1, 0) : undefined;

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-white/80 px-4 py-3 text-xs text-ink-muted ${className}`}
    >
      <span className="tabular-nums">
        {totalItems !== undefined && start !== undefined && end !== undefined ? (
          <>
            <strong className="font-semibold text-ink">
              {currentCount === 0 ? 0 : `${start}–${end}`}
            </strong>{" "}
            of {totalItems}
            {totalPages && totalPages > 1 ? ` · Page ${page} of ${totalPages}` : ""}
          </>
        ) : (
          `Page ${page} · ${currentCount} shown`
        )}
      </span>
      {!singlePage && (
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(Math.max(1, page - 1))}
            aria-label="Previous page"
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-stone disabled:opacity-40"
          >
            <ChevronLeft size={14} /> <span className="hidden sm:inline">Prev</span>
          </button>
          <button
            type="button"
            disabled={!hasNext}
            onClick={() => onPageChange(page + 1)}
            aria-label="Next page"
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-stone disabled:opacity-40"
          >
            <span className="hidden sm:inline">Next</span> <ChevronRight size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

import { ChevronLeft, ChevronRight } from "lucide-react";

interface PaginationBarProps {
  page: number;
  hasNext: boolean;
  totalItems?: number;
  pageSize?: number;
  currentCount: number;
  onPageChange: (nextPage: number) => void;
  className?: string;
}

export function PaginationBar({
  page,
  hasNext,
  totalItems,
  pageSize,
  currentCount,
  onPageChange,
  className = "",
}: PaginationBarProps) {
  const totalPages =
    totalItems !== undefined && pageSize ? Math.max(1, Math.ceil(totalItems / pageSize)) : undefined;

  if (page === 1 && !hasNext) return null;

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-white/80 px-4 py-3 text-xs text-ink-muted ${className}`}
    >
      <span>
        {totalItems !== undefined
          ? `Showing ${currentCount} of ${totalItems} · Page ${page}${totalPages ? ` of ${totalPages}` : ""}`
          : `Page ${page} · ${currentCount} shown`}
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-line bg-white px-3.5 py-1.5 text-xs font-medium text-ink transition-colors hover:border-ink disabled:opacity-40"
        >
          <ChevronLeft size={14} /> Prev
        </button>
        <button
          type="button"
          disabled={!hasNext}
          onClick={() => onPageChange(page + 1)}
          className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-line bg-white px-3.5 py-1.5 text-xs font-medium text-ink transition-colors hover:border-ink disabled:opacity-40"
        >
          Next <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}

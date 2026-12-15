import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search, X, type LucideIcon } from "lucide-react";
import { useFloatingPopover } from "../../hooks/useFloatingPopover";
import { cn } from "../../lib/format";

export interface ComboboxOption {
  value: string;
  label: string;
  subtitle?: string;
  badge?: string;
  group?: string;
  icon?: LucideIcon;
}

interface ComboboxProps {
  options: ComboboxOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  label?: string;
  clearable?: boolean;
  disabled?: boolean;
  variant?: "default" | "pill" | "minimal";
  className?: string;
}

export function Combobox({
  options,
  value,
  onChange,
  placeholder = "Select an option...",
  searchPlaceholder = "Search options...",
  emptyText = "No matching options",
  label,
  clearable = true,
  disabled = false,
  variant = "default",
  className,
}: ComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
  }, []);

  const { triggerRef, popoverRef, coords } = useFloatingPopover(open, close);

  const selected = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        opt.subtitle?.toLowerCase().includes(q) ||
        opt.badge?.toLowerCase().includes(q) ||
        opt.group?.toLowerCase().includes(q),
    );
  }, [options, query]);

  useEffect(() => {
    if (open) {
      setActiveIndex(0);
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [open]);

  function handleSelect(val: string) {
    onChange(val);
    close();
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (!open) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => Math.min(prev + 1, Math.max(filtered.length - 1, 0)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = filtered[activeIndex];
      if (target) handleSelect(target.value);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  }

  const triggerClasses =
    variant === "pill"
      ? "rounded-full bg-stone px-4 py-2.5 border border-line hover:border-ink/30"
      : variant === "minimal"
        ? "rounded-lg bg-transparent px-2.5 py-2 border border-transparent hover:bg-stone"
        : "rounded-xl bg-white px-3.5 py-2.5 border border-line hover:border-line-strong";

  return (
    <div className={cn("relative flex flex-col gap-1.5", className)}>
      {label && (
        <span className="text-xs font-medium text-ink">
          {label}
        </span>
      )}
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        className={cn(
          "flex w-full items-center justify-between gap-2 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50",
          triggerClasses,
        )}
      >
        <span className={cn("truncate", selected ? "text-ink font-medium" : "text-ink-faint")}>
          {selected ? selected.label : placeholder}
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {clearable && selected && !disabled && (
            <span
              role="button"
              tabIndex={0}
              aria-label="Clear selection"
              onClick={(e) => {
                e.stopPropagation();
                onChange("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.stopPropagation();
                  onChange("");
                }
              }}
              className="rounded-full p-0.5 text-ink-faint hover:bg-black/5 hover:text-ink"
            >
              <X size={13} />
            </span>
          )}
          <ChevronDown
            size={15}
            className={cn("text-ink-muted transition-transform", open && "rotate-180")}
          />
        </span>
      </button>

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            onKeyDown={handleKeyDown}
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              width: coords.width,
              zIndex: 9999,
            }}
            className="overflow-hidden rounded-2xl border border-black/10 bg-white/95 shadow-2xl backdrop-blur-xl"
          >
            <div className="flex items-center gap-2 border-b border-line px-3 py-2.5 focus-within:border-brand focus-within:bg-stone/40">
              <Search size={14} className="shrink-0 text-ink-faint" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                placeholder={searchPlaceholder}
                className="w-full bg-transparent text-sm text-ink placeholder:text-ink-faint focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="text-ink-faint hover:text-ink"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <div className="max-h-64 overflow-y-auto p-1.5">
              {filtered.length === 0 ? (
                <p className="px-3 py-6 text-center text-xs text-ink-faint">{emptyText}</p>
              ) : (
                filtered.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isHighlighted = idx === activeIndex;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => handleSelect(opt.value)}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors",
                        isHighlighted ? "bg-stone" : "hover:bg-stone/70",
                        isSelected && "font-medium text-ink",
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-ink">{opt.label}</span>
                          {opt.badge && (
                            <span className="shrink-0 rounded-full bg-black/5 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-ink-muted">
                              {opt.badge}
                            </span>
                          )}
                        </div>
                        {opt.subtitle && (
                          <p className="truncate text-xs text-ink-muted">{opt.subtitle}</p>
                        )}
                      </div>
                      {isSelected && <Check size={14} className="shrink-0 text-ink" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

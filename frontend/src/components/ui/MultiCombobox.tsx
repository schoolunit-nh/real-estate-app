import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { useFloatingPopover } from "../../hooks/useFloatingPopover";
import { cn } from "../../lib/format";
import type { ComboboxOption } from "./Combobox";

interface MultiComboboxProps {
  options: ComboboxOption[];
  values: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  label?: string;
  className?: string;
}

export function MultiCombobox({
  options,
  values,
  onChange,
  placeholder = "Select options...",
  searchPlaceholder = "Search to add...",
  label,
  className,
}: MultiComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
  }, []);

  const { triggerRef, popoverRef, coords } = useFloatingPopover(open, close);

  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) || opt.subtitle?.toLowerCase().includes(q),
    );
  }, [options, query]);

  function toggleValue(val: string) {
    if (values.includes(val)) {
      onChange(values.filter((v) => v !== val));
    } else {
      onChange([...values, val]);
    }
  }

  return (
    <div className={cn("relative flex flex-col gap-1.5", className)}>
      {label && (
        <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
          {label}
        </span>
      )}

      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex min-h-[42px] w-full items-center justify-between gap-2 rounded-xl border border-line bg-white px-3 py-2 text-left text-sm transition-colors hover:border-line-strong"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {values.length === 0 ? (
            <span className="text-ink-faint">{placeholder}</span>
          ) : (
            values.map((val) => {
              const opt = options.find((o) => o.value === val);
              const Icon = opt?.icon;
              return (
                <span
                  key={val}
                  className="inline-flex items-center gap-1.5 rounded-full bg-stone px-2.5 py-0.5 text-xs font-medium text-ink"
                >
                  {Icon && <Icon size={12} strokeWidth={1.75} className="shrink-0 text-ink-muted" />}
                  {opt?.label ?? val}
                  <span
                    role="button"
                    tabIndex={0}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleValue(val);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.stopPropagation();
                        toggleValue(val);
                      }
                    }}
                    className="rounded-full p-0.5 hover:bg-black/10"
                  >
                    <X size={11} />
                  </span>
                </span>
              );
            })
          )}
        </div>
        <ChevronDown
          size={15}
          className={cn("shrink-0 text-ink-muted transition-transform", open && "rotate-180")}
        />
      </button>

      {open &&
        createPortal(
          <div
            ref={popoverRef}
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
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full bg-transparent text-sm text-ink placeholder:text-ink-faint focus:outline-none"
              />
            </div>
            <div className="max-h-60 overflow-y-auto p-1.5">
              {filtered.map((opt) => {
                const checked = values.includes(opt.value);
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => toggleValue(opt.value)}
                    className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-stone"
                  >
                    <span className={cn("flex min-w-0 items-center gap-2.5", checked && "font-medium text-ink")}>
                      {Icon && <Icon size={16} strokeWidth={1.75} className="shrink-0 text-ink-muted" />}
                      <span className="truncate">{opt.label}</span>
                    </span>
                    <span
                      className={cn(
                        "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                        checked ? "border-ink bg-ink text-white" : "border-line-strong",
                      )}
                    >
                      {checked && <Check size={11} />}
                    </span>
                  </button>
                );
              })}
              {filtered.length === 0 && (
                <p className="px-3 py-5 text-center text-xs text-ink-faint">No matches found</p>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

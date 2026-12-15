import type { ChangeEvent, FocusEvent } from "react";
import { useState } from "react";
import { cn } from "../../lib/format";

interface CurrencyInputProps {
  id?: string;
  value: number | "" | null | undefined;
  onChange: (value: number | "") => void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  min?: number;
  max?: number;
  allowEmpty?: boolean;
  prefix?: string;
  className?: string;
  inputClassName?: string;
  ariaLabel?: string;
}

function formatWithCommas(num: number | "" | null | undefined): string {
  if (num === "" || num === null || num === undefined) return "";
  if (!Number.isFinite(num)) return "";
  return Math.trunc(num).toLocaleString("en-NG");
}

export function CurrencyInput({
  id,
  value,
  onChange,
  placeholder = "0",
  disabled = false,
  required = false,
  min = 0,
  max,
  allowEmpty = false,
  prefix = "₦",
  className,
  inputClassName,
  ariaLabel,
}: CurrencyInputProps) {
  const [focused, setFocused] = useState(false);

  const displayValue =
    value === "" || value === null || value === undefined
      ? ""
      : value === 0 && allowEmpty && !focused
        ? ""
        : formatWithCommas(value);

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    const rawDigits = e.target.value.replace(/[^\d]/g, "");
    if (!rawDigits) {
      onChange(allowEmpty ? "" : 0);
      return;
    }
    let parsed = Number.parseInt(rawDigits, 10);
    if (!Number.isFinite(parsed)) {
      onChange(allowEmpty ? "" : 0);
      return;
    }
    if (max !== undefined && parsed > max) parsed = max;
    onChange(parsed);
  }

  function handleBlur(e: FocusEvent<HTMLInputElement>) {
    setFocused(false);
    if (value !== "" && value !== null && value !== undefined && Number.isFinite(value) && value < min) {
      onChange(min);
    }
    void e;
  }

  return (
    <div className={cn("relative flex items-center", className)}>
      {prefix && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-3.5 text-sm font-medium text-ink-muted select-none"
        >
          {prefix}
        </span>
      )}
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        aria-label={ariaLabel}
        value={displayValue}
        onChange={handleChange}
        onFocus={() => setFocused(true)}
        onBlur={handleBlur}
        placeholder={placeholder}
        disabled={disabled}
        required={required}
        className={cn(
          "input-field font-mono tabular-nums",
          prefix && "pl-8",
          inputClassName,
        )}
      />
    </div>
  );
}

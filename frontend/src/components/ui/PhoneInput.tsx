import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import {
  AsYouType,
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  type CountryCode,
} from "libphonenumber-js";
import { cn } from "../../lib/format";

const DEFAULT_COUNTRY: CountryCode = "NG";
/** Shown first when the search box is empty. */
const SUGGESTED: CountryCode[] = ["NG", "GH", "KE", "ZA", "GB", "US", "CA", "AE"];

interface CountryOption {
  code: CountryCode;
  name: string;
  dial: string;
}

let countryCache: CountryOption[] | null = null;

function allCountries(): CountryOption[] {
  if (countryCache) return countryCache;
  const names =
    typeof Intl !== "undefined" && "DisplayNames" in Intl
      ? new Intl.DisplayNames(["en"], { type: "region" })
      : null;
  const list: CountryOption[] = getCountries()
    .map((code: CountryCode) => ({ code, name: names?.of(code) ?? code, dial: getCountryCallingCode(code) }))
    .sort((a: CountryOption, b: CountryOption) => a.name.localeCompare(b.name));
  countryCache = list;
  return list;
}

/** True when `value` (ideally E.164, e.g. "+2348031234567") is a valid number for its country. */
export function isValidPhone(value: string): boolean {
  return Boolean(value && parsePhoneNumberFromString(value)?.isValid());
}

/** "+2348031234567" -> "+234 803 123 4567" (falls back to the raw value). */
export function formatPhoneInternational(value: string): string {
  return (value && parsePhoneNumberFromString(value)?.formatInternational()) || value;
}

interface PhoneInputProps {
  /** E.164 value ("+2348031234567") or "" when empty. */
  value: string;
  onChange: (value: string) => void;
  defaultCountry?: CountryCode;
  required?: boolean;
  id?: string;
  placeholder?: string;
  className?: string;
}

/**
 * Country-code picker (searchable) + national number field. Emits E.164 so the backend
 * receives a single unambiguous string; it re-validates with Google's libphonenumber.
 */
export function PhoneInput({
  value,
  onChange,
  defaultCountry = DEFAULT_COUNTRY,
  required,
  id,
  placeholder,
  className,
}: PhoneInputProps) {
  // Seeded once from `value`; after that this component owns the national/country split.
  const [initial] = useState(() => parsePhoneNumberFromString(value || ""));
  const [country, setCountry] = useState<CountryCode>(initial?.country ?? defaultCountry);
  const [national, setNational] = useState(initial ? initial.formatNational() : "");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const numberRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const autoId = useId();
  const inputId = id ?? autoId;

  const countries = allCountries();
  const options = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^\+/, "");
    if (!q) {
      const pinned = SUGGESTED.map((c) => countries.find((o) => o.code === c)).filter(
        (o): o is CountryOption => Boolean(o),
      );
      return [...pinned, ...countries.filter((o) => !SUGGESTED.includes(o.code))];
    }
    return countries.filter(
      (o) => o.name.toLowerCase().includes(q) || o.code.toLowerCase() === q || o.dial.startsWith(q),
    );
  }, [countries, query]);

  // Close when clicking outside.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActive(0);
      requestAnimationFrame(() => searchRef.current?.focus());
    }
  }, [open]);

  // Keep the highlighted option in view while arrowing through the list.
  useEffect(() => {
    if (!open) return;
    document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, open, listId]);

  function emit(nextNational: string, nextCountry: CountryCode) {
    const digits = nextNational.replace(/\D/g, "");
    if (!digits) {
      onChange("");
      return;
    }
    const parsed = parsePhoneNumberFromString(nextNational, nextCountry);
    onChange(parsed ? parsed.number : `+${getCountryCallingCode(nextCountry)}${digits}`);
  }

  function handleNumberChange(raw: string) {
    // Pasted/typed international number: switch the country to match.
    if (raw.trim().startsWith("+")) {
      const parsed = parsePhoneNumberFromString(raw);
      if (parsed?.country) {
        const formatted = new AsYouType(parsed.country).input(parsed.nationalNumber);
        setCountry(parsed.country);
        setNational(formatted);
        emit(formatted, parsed.country);
        return;
      }
    }
    // Let deletions through untouched so backspacing over a space/paren isn't fought by the formatter.
    const formatted = raw.length < national.length ? raw : new AsYouType(country).input(raw);
    setNational(formatted);
    emit(formatted, country);
  }

  function pickCountry(code: CountryCode) {
    setCountry(code);
    setOpen(false);
    emit(national, code);
    requestAnimationFrame(() => numberRef.current?.focus());
  }

  function onSearchKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, options.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (options[active]) pickCountry(options[active].code);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    }
  }

  const exampleDial = getCountryCallingCode(country);

  return (
    <div ref={rootRef} className={cn("relative", className)}>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={`Country code: ${countries.find((c) => c.code === country)?.name ?? country} +${exampleDial}`}
          className="input-field inline-flex w-auto shrink-0 items-center gap-1.5 px-3 tabular-nums"
        >
          <span className="rounded bg-stone px-1 text-[10px] font-semibold text-ink-muted">{country}</span>
          <span className="text-ink">+{exampleDial}</span>
          <ChevronDown size={14} className={cn("text-ink-faint transition-transform", open && "rotate-180")} />
        </button>
        <input
          ref={numberRef}
          id={inputId}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          required={required}
          value={national}
          onChange={(e) => handleNumberChange(e.target.value)}
          placeholder={placeholder ?? (country === "NG" ? "803 123 4567" : "Phone number")}
          className="input-field min-w-0 flex-1 tabular-nums"
        />
      </div>

      {open && (
        <div className="absolute top-full left-0 z-50 mt-1.5 w-full max-w-sm overflow-hidden rounded-xl border border-line bg-white shadow-lg">
          <div className="relative border-b border-line">
            <Search size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-faint" />
            <input
              ref={searchRef}
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-activedescendant={options[active] ? `${listId}-${active}` : undefined}
              aria-label="Search countries"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={onSearchKey}
              placeholder="Search country or code"
              className="w-full bg-transparent py-2.5 pr-3 pl-8 text-sm text-ink outline-none placeholder:text-ink-faint"
            />
          </div>
          <ul id={listId} role="listbox" aria-label="Countries" className="max-h-64 overflow-y-auto py-1">
            {options.length === 0 && <li className="px-3 py-3 text-xs text-ink-muted">No country matches.</li>}
            {options.map((opt, idx) => {
              const selected = opt.code === country;
              const divider = !query && idx === SUGGESTED.length;
              return (
                <li
                  key={opt.code}
                  id={`${listId}-${idx}`}
                  role="option"
                  aria-selected={selected}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pickCountry(opt.code)}
                  onMouseEnter={() => setActive(idx)}
                  className={cn(
                    "flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm",
                    idx === active ? "bg-stone" : "bg-white",
                    divider && "border-t border-line",
                  )}
                >
                  <span className="w-7 shrink-0 text-[10px] font-semibold text-ink-faint">{opt.code}</span>
                  <span className="min-w-0 flex-1 truncate text-ink">{opt.name}</span>
                  <span className="shrink-0 text-xs tabular-nums text-ink-muted">+{opt.dial}</span>
                  {selected && <Check size={14} className="shrink-0 text-brand" />}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

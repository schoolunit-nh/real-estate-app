import type { ReactNode } from "react";
import { cn } from "../../lib/format";

export type EmptyStateVariant =
  | "unavailable"
  | "listings"
  | "search"
  | "deals"
  | "calendar"
  | "messages"
  | "notifications"
  | "queue";

interface EmptyStateProps {
  variant?: EmptyStateVariant;
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  secondaryAction?: ReactNode;
  compact?: boolean;
  className?: string;
}

function EmptyStateArtwork({
  variant,
  compact,
}: {
  variant: EmptyStateVariant;
  compact?: boolean;
}) {
  const sizeClass = compact ? "h-20 w-32" : "h-28 w-44";

  return (
    <div className={cn("mx-auto flex items-center justify-center select-none", compact ? "mb-3.5" : "mb-5")} aria-hidden="true">
      <svg
        viewBox="0 0 180 112"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={sizeClass}
      >
        {/* Ambient limestone halo */}
        <circle cx="90" cy="56" r="46" fill="#F6F7F5" />

        {/* Back ghost card */}
        <rect
          x="26"
          y="20"
          width="128"
          height="32"
          rx="10"
          fill="#FFFFFF"
          stroke="#DDE3DF"
          strokeWidth="1.2"
          opacity="0.72"
        />
        <rect x="38" y="30" width="22" height="12" rx="4" fill="#EEF1EE" />
        <rect x="68" y="31" width="54" height="5" rx="2.5" fill="#E6EAE7" />
        <rect x="68" y="40" width="34" height="4" rx="2" fill="#EEF1EE" />

        {/* Foreground highlighted preview card */}
        <rect
          x="18"
          y="40"
          width="144"
          height="42"
          rx="12"
          fill="#FFFFFF"
          stroke="#CBD5D0"
          strokeWidth="1.3"
        />

        {variant === "deals" && (
          <>
            <rect x="30" y="51" width="24" height="20" rx="6" fill="#E6F2EE" />
            <text
              x="42"
              y="65"
              textAnchor="middle"
              fill="#023A2F"
              fontSize="11"
              fontWeight="700"
              fontFamily="system-ui, sans-serif"
            >
              ₦
            </text>
            <rect x="62" y="53" width="66" height="6" rx="3" fill="#D5DDD8" />
            <rect x="62" y="64" width="44" height="5" rx="2.5" fill="#EBF0ED" />
            <circle cx="144" cy="61" r="7" fill="#023A2F" fillOpacity="0.12" />
            <path d="M141 61.2L143.2 63.4L147.2 59" stroke="#023A2F" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </>
        )}

        {variant === "calendar" && (
          <>
            <rect x="30" y="50" width="22" height="22" rx="6" fill="#E6F2EE" stroke="#B7D7CC" />
            <rect x="30" y="50" width="22" height="7" rx="3" fill="#023A2F" />
            <rect x="36" y="61" width="10" height="5" rx="2" fill="#023A2F" fillOpacity="0.45" />
            <rect x="60" y="53" width="68" height="6" rx="3" fill="#D5DDD8" />
            <rect x="60" y="64" width="46" height="5" rx="2.5" fill="#EBF0ED" />
            <circle cx="144" cy="61" r="8" fill="#F6F7F5" stroke="#CBD5D0" />
            <path d="M144 57.5V61.5L146.5 63" stroke="#023A2F" strokeWidth="1.5" strokeLinecap="round" />
          </>
        )}

        {variant === "messages" && (
          <>
            <rect x="30" y="51" width="22" height="20" rx="6" fill="#E6F2EE" />
            <path d="M36 59H46M36 63H42" stroke="#023A2F" strokeWidth="1.5" strokeLinecap="round" />
            <rect x="60" y="53" width="70" height="6" rx="3" fill="#D5DDD8" />
            <rect x="60" y="64" width="42" height="5" rx="2.5" fill="#EBF0ED" />
            <circle cx="145" cy="56" r="3.5" fill="#047857" />
          </>
        )}

        {variant === "notifications" && (
          <>
            <circle cx="41" cy="61" r="10" fill="#E6F2EE" />
            <path d="M41 55.5C38.8 55.5 37.5 57.1 37.5 59.3V62L36 63.8H46L44.5 62V59.3C44.5 57.1 43.2 55.5 41 55.5Z" stroke="#023A2F" strokeWidth="1.4" strokeLinejoin="round" />
            <rect x="59" y="53" width="72" height="6" rx="3" fill="#D5DDD8" />
            <rect x="59" y="64" width="48" height="5" rx="2.5" fill="#EBF0ED" />
            <circle cx="145" cy="61" r="3" fill="#047857" />
          </>
        )}

        {variant === "queue" && (
          <>
            <rect x="30" y="51" width="20" height="20" rx="6" fill="#E6F2EE" />
            <path d="M36.5 61L39.2 63.8L44.2 58.2" stroke="#023A2F" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            <rect x="58" y="53" width="66" height="6" rx="3" fill="#D5DDD8" />
            <rect x="58" y="64" width="44" height="5" rx="2.5" fill="#EBF0ED" />
            <rect x="132" y="55" width="18" height="12" rx="6" fill="#EEF1EE" />
          </>
        )}

        {variant === "search" && (
          <>
            <rect x="30" y="51" width="22" height="20" rx="6" fill="#EEF1EE" />
            <rect x="60" y="53" width="52" height="6" rx="3" fill="#D5DDD8" />
            <rect x="60" y="64" width="34" height="5" rx="2.5" fill="#EBF0ED" />
            {/* Magnifier loupe */}
            <circle cx="136" cy="58" r="14" fill="#FFFFFF" stroke="#023A2F" strokeWidth="2.2" />
            <circle cx="136" cy="58" r="8" fill="#E6F2EE" />
            <path d="M146.5 68.5L154 76" stroke="#023A2F" strokeWidth="2.6" strokeLinecap="round" />
          </>
        )}

        {variant === "listings" && (
          <>
            <rect x="30" y="50" width="26" height="22" rx="6" fill="#E6F2EE" />
            <path d="M36 62L43 56L50 62V67H36V62Z" stroke="#023A2F" strokeWidth="1.5" strokeLinejoin="round" />
            <rect x="64" y="53" width="64" height="6" rx="3" fill="#D5DDD8" />
            <rect x="64" y="64" width="42" height="5" rx="2.5" fill="#EBF0ED" />
            <circle cx="144" cy="61" r="6" fill="#023A2F" fillOpacity="0.14" />
            <path d="M144 58V64M141 61H147" stroke="#023A2F" strokeWidth="1.5" strokeLinecap="round" />
          </>
        )}

        {variant === "unavailable" && (
          <>
            <rect x="30" y="50" width="26" height="22" rx="6" fill="#F2F4F2" />
            <path d="M36.5 62L43 56.5L49.5 62V66.5H36.5V62Z" stroke="#5C6460" strokeWidth="1.4" strokeLinejoin="round" />
            <rect x="64" y="53" width="60" height="6" rx="3" fill="#D5DDD8" />
            <rect x="64" y="64" width="38" height="5" rx="2.5" fill="#EBF0ED" />
            <circle cx="144" cy="61" r="9" fill="#FFFFFF" stroke="#B45309" strokeWidth="1.5" />
            <path d="M140.5 64.5L147.5 57.5" stroke="#B45309" strokeWidth="1.5" strokeLinecap="round" />
          </>
        )}

        {/* Bottom peek card */}
        <rect
          x="36"
          y="76"
          width="108"
          height="18"
          rx="7"
          fill="#FFFFFF"
          stroke="#E3E8E5"
          strokeWidth="1.1"
          opacity="0.85"
        />
        <rect x="48" y="83" width="48" height="4" rx="2" fill="#EBF0ED" />
        <rect x="112" y="83" width="20" height="4" rx="2" fill="#D9E8E2" />
      </svg>
    </div>
  );
}

export function EmptyState({
  variant,
  icon,
  title,
  description,
  action,
  secondaryAction,
  compact = false,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-2xl border border-line bg-white text-center",
        compact ? "px-5 py-7" : "px-6 py-12",
        className,
      )}
    >
      {variant ? (
        <EmptyStateArtwork variant={variant} compact={compact} />
      ) : (
        icon && (
          <div className="mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-stone text-brand">
            {icon}
          </div>
        )
      )}
      <h3 className={cn("font-semibold text-ink", compact ? "text-sm" : "text-base")}>{title}</h3>
      <p className={cn("mt-1.5 max-w-md text-ink-muted", compact ? "text-xs" : "text-sm")}>
        {description}
      </p>
      {(action || secondaryAction) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {action}
          {secondaryAction}
        </div>
      )}
    </div>
  );
}

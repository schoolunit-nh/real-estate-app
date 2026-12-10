import { FileText, ShieldAlert, ShieldCheck, ShieldX } from "lucide-react";
import { cn, titleDocLabel } from "../../lib/format";
import type { TitleVerificationStatus } from "../../types";

interface TitleBadgeProps {
  docType: string;
  verified: boolean;
  verificationStatus?: TitleVerificationStatus;
  compact?: boolean;
}

export function TitleBadge({
  docType,
  verified,
  verificationStatus,
  compact = false,
}: TitleBadgeProps) {
  const shortMap: Record<string, string> = {
    c_of_o: "C of O",
    governors_consent: "Gov. Consent",
    deed_of_assignment: "Deed of Assignment",
    gazette: "Gazette",
    registered_survey: "Reg. Survey",
    excision: "Excision",
  };
  const label = compact ? shortMap[docType] ?? docType : titleDocLabel(docType);
  const status: TitleVerificationStatus =
    verificationStatus ?? (verified ? "verified" : "unverified");

  const styleMap: Record<TitleVerificationStatus, string> = {
    verified: "border-emerald-200 bg-emerald-50 text-emerald-800",
    pending: "border-amber-200 bg-amber-50 text-amber-800",
    unverified: "border-line bg-stone/70 text-ink-muted",
    rejected: "border-red-200 bg-red-50 text-red-700",
  };

  const textMap: Record<TitleVerificationStatus, string> = {
    verified: "Verified by JajaRent.com",
    pending: "Pending Verification",
    unverified: "Declared · Unverified",
    rejected: "Verification Rejected",
  };

  const icon =
    status === "verified" ? (
      <ShieldCheck size={13} />
    ) : status === "pending" ? (
      <ShieldAlert size={13} />
    ) : status === "rejected" ? (
      <ShieldX size={13} />
    ) : (
      <FileText size={13} />
    );

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
        styleMap[status],
      )}
    >
      {icon}
      <span>{label}</span>
      {!compact && (
        <span className="text-[10px] uppercase tracking-wider opacity-85">
          · {textMap[status]}
        </span>
      )}
    </span>
  );
}

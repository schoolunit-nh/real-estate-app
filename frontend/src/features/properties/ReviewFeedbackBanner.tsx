import { AlertTriangle, Lock, MessageSquareWarning } from "lucide-react";
import { StatusPill } from "../../components/ui";
import type { PropertyStatus } from "../../types";

interface ReviewFeedbackBannerProps {
  status?: PropertyStatus;
  reviewNotes?: string | null;
  hasPendingEdit?: boolean;
  isAdmin?: boolean;
}

export function ReviewFeedbackBanner({
  status,
  reviewNotes,
  hasPendingEdit = false,
  isAdmin = false,
}: ReviewFeedbackBannerProps) {
  if (!status || status === "draft") return null;

  if (status === "reserved" && !isAdmin) {
    return (
      <div className="flex items-start gap-3 rounded-2xl border border-indigo-200 bg-indigo-50/80 p-4 text-xs text-indigo-950">
        <Lock size={16} className="mt-0.5 shrink-0 text-indigo-700" />
        <div>
          <p className="font-semibold">Reserved for an Active Deal</p>
          <p className="mt-0.5 text-indigo-900">
            Pricing, fees, location, and title terms are locked while an accepted offer is active. You can still update descriptions or photos, which are staged for Admin review without interrupting the deal.
          </p>
        </div>
      </div>
    );
  }

  if (status === "published") {
    return (
      <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50/80 p-4 text-xs text-amber-900">
        <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-700" />
        <div>
          <p className="font-semibold">
            {hasPendingEdit ? "Live Listing (Edits Pending Admin Review)" : "Live Listing Edit Policy"}
          </p>
          <p className="mt-0.5 text-amber-800">
            This listing stays live for buyers and active deals while your updates wait for Admin approval.
          </p>
        </div>
      </div>
    );
  }

  if (status === "changes_requested" || status === "rejected") {
    return (
      <div className="flex items-start gap-3 rounded-2xl border border-orange-300 bg-orange-50/80 p-4 text-xs text-orange-950">
        <MessageSquareWarning size={16} className="mt-0.5 shrink-0 text-orange-700" />
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="font-semibold">
              {status === "rejected" ? "Listing Rejected (Locked)" : "Admin Review Feedback"}
            </span>
            <StatusPill status={status} />
          </div>
          <p className="text-orange-900">{reviewNotes || "Please review the notes from Admin."}</p>
          {status === "rejected" && (
            <p className="text-[11px] font-medium text-orange-950">
              Rejected listings cannot be resubmitted directly. Create a new listing or ask an Admin to reopen it.
            </p>
          )}
        </div>
      </div>
    );
  }

  return null;
}

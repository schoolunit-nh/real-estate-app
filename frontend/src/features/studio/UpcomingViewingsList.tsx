import { Video, MapPin } from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState } from "../../components/ui";
import { cn } from "../../lib/format";
import type { Inspection } from "../../types";

function dayParts(iso: string): { day: string; month: string; time: string } {
  const d = new Date(iso);
  return {
    day: d.toLocaleDateString("en-NG", { day: "numeric" }),
    month: d.toLocaleDateString("en-NG", { month: "short" }),
    time: d.toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit" }),
  };
}

const ACTIVE_VIEWING_STATUSES = new Set([
  "pending_advertiser",
  "requested",
  "awaiting_payment",
  "payment_failed",
  "paid",
  "confirmed",
]);

/** Next few upcoming viewings, soonest first. */
export function UpcomingViewingsList({ inspections, limit = 4 }: { inspections: Inspection[]; limit?: number }) {
  const now = Date.now();
  const upcoming = inspections
    .filter((i) => ACTIVE_VIEWING_STATUSES.has(i.status) && new Date(i.scheduled_at).getTime() >= now)
    .sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at))
    .slice(0, limit);

  if (upcoming.length === 0) {
    return (
      <EmptyState
        compact
        variant="calendar"
        title="No upcoming viewings"
        description="Booked in-person and video walkthroughs will appear here."
        className="border-0 py-4"
        action={
          <Link to="/studio/deals" className="btn-tertiary px-3.5 py-1.5 text-xs">
            Open Deals &amp; Viewings
          </Link>
        }
      />
    );
  }

  return (
    <ul className="-mx-1 divide-y divide-line">
      {upcoming.map((insp) => {
        const when = dayParts(insp.scheduled_at);
        const isRequest = insp.status === "pending_advertiser" || insp.status === "requested";
        const isAwaitingPay = insp.status === "awaiting_payment" || insp.status === "payment_failed";
        const badgeLabel = isRequest
          ? "Respond"
          : isAwaitingPay
            ? "Awaiting Pay"
            : insp.status === "paid"
              ? "Paid"
              : "Confirmed";
        return (
          <li key={insp.id}>
            <Link
              to="/studio/deals"
              className="flex items-center gap-3 rounded-lg px-1 py-2.5 transition-colors hover:bg-stone/60"
            >
              <span className="flex w-11 shrink-0 flex-col items-center rounded-lg border border-line bg-white py-1 leading-none">
                <span className="text-[10px] font-medium text-ink-faint uppercase">{when.month}</span>
                <span className="mt-0.5 font-display text-base font-semibold text-ink">{when.day}</span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-ink">
                  {insp.property?.title ?? "Viewing"}
                </span>
                <span className="flex items-center gap-1 truncate text-xs text-ink-faint">
                  {insp.mode === "video_call" ? <Video size={11} /> : <MapPin size={11} />}
                  {when.time} · {insp.customer?.name ?? "Visitor"}
                </span>
              </span>
              <span
                className={cn(
                  "shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold",
                  isRequest
                    ? "bg-chart-2/20 text-amber-900"
                    : isAwaitingPay
                      ? "bg-indigo-100 text-indigo-800"
                      : "bg-chart-4/60 text-chart-1",
                )}
              >
                {badgeLabel}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

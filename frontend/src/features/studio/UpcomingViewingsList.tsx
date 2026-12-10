import { Video, MapPin } from "lucide-react";
import { Link } from "react-router-dom";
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

/** Next few requested/confirmed viewings, soonest first. */
export function UpcomingViewingsList({ inspections, limit = 4 }: { inspections: Inspection[]; limit?: number }) {
  const now = Date.now();
  const upcoming = inspections
    .filter((i) => (i.status === "requested" || i.status === "confirmed") && new Date(i.scheduled_at).getTime() >= now)
    .sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at))
    .slice(0, limit);

  if (upcoming.length === 0) {
    return <p className="py-4 text-center text-xs text-ink-faint">No upcoming viewings.</p>;
  }

  return (
    <ul className="-mx-1 divide-y divide-line">
      {upcoming.map((insp) => {
        const when = dayParts(insp.scheduled_at);
        const isRequest = insp.status === "requested";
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
                  isRequest ? "bg-chart-2/20 text-amber-900" : "bg-chart-4/60 text-chart-1",
                )}
              >
                {isRequest ? "Confirm" : "Confirmed"}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

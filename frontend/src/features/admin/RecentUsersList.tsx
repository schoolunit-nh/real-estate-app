import { Link } from "react-router-dom";
import { resolveMediaUrl } from "../../lib/api";
import { cn, formatDate } from "../../lib/format";
import type { UserPublic } from "../../types";

const ROLE_LABEL: Record<string, string> = {
  admin: "Admin",
  landlord: "Landlord",
  agent: "Agent",
  customer: "Buyer / tenant",
};

const AVATAR_TONES = ["bg-chart-1 text-white", "bg-chart-2 text-ink", "bg-chart-3 text-white", "bg-brand-orange text-white"];

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "?"
  );
}

function toneFor(id: string): string {
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

function statusOf(u: UserPublic): { label: string; className: string } {
  if (u.is_suspended) return { label: "Suspended", className: "text-red-700" };
  if (!u.is_active) return { label: "Inactive", className: "text-red-700" };
  if (u.is_verified_partner) return { label: "Verified", className: "text-chart-1" };
  return { label: "Active", className: "text-ink-faint" };
}

/** Compact newest-accounts list for the admin overview. `null` = still loading. */
export function RecentUsersList({ users }: { users: UserPublic[] | null }) {
  if (users === null) {
    return (
      <div className="space-y-2" aria-busy="true">
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className="skeleton-shimmer h-11 rounded-xl" />
        ))}
      </div>
    );
  }

  if (users.length === 0) {
    return <p className="py-6 text-center text-xs text-ink-faint">No accounts yet.</p>;
  }

  return (
    <ul className="-mx-1 divide-y divide-line">
      {users.map((u) => {
        const status = statusOf(u);
        return (
          <li key={u.id}>
            <Link
              to="/admin/users"
              className="flex items-center gap-3 rounded-lg px-1 py-2.5 transition-colors hover:bg-stone/60"
            >
              {u.avatar_url ? (
                <img src={resolveMediaUrl(u.avatar_url)} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" />
              ) : (
                <span
                  className={cn(
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
                    toneFor(u.id),
                  )}
                >
                  {initials(u.name)}
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-ink">{u.name}</span>
                <span className="block truncate text-xs text-ink-faint">
                  {ROLE_LABEL[u.role] ?? u.role}
                  {u.agency_name ? ` · ${u.agency_name}` : ""}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className={cn("block text-xs font-medium", status.className)}>{status.label}</span>
                <span className="block text-[11px] text-ink-faint">{formatDate(u.created_at)}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

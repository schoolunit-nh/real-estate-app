import { Plus, Store } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../../lib/auth-context";
import { cn } from "../../lib/format";
import { NotificationBell } from "./NotificationBell";
import { usePageMeta } from "./pageMeta";

interface DashboardTopbarProps {
  onOpenMobileMenu?: () => void;
}

const PAGE_TITLES: [RegExp, string][] = [
  [/^\/admin\/?$/, "Dashboard"],
  [/^\/admin\/reviews/, "Review Pipeline"],
  [/^\/admin\/ops/, "Ops Review Queue"],
  [/^\/admin\/ledger/, "Buyer Ledger"],
  [/^\/admin\/funnel/, "Sales Funnel"],
  [/^\/admin\/properties/, "All Properties"],
  [/^\/admin\/amenities/, "Amenities"],
  [/^\/admin\/integrations/, "Third-Party Services"],
  [/^\/admin\/users/, "Users & Roles"],
  [/^\/admin\/kyc/, "Advertiser KYC"],
  [/^\/studio\/?$/, "Studio"],
  [/^\/studio\/properties\/new/, "New Draft"],
  [/^\/studio\/properties\/[^/]+\/edit/, "Edit Listing"],
  [/^\/studio\/properties/, "My Listings"],
  [/^\/studio\/deals/, "Offers & Viewings"],
  [/^\/studio\/funnel/, "Sales Funnel"],
  [/^\/studio\/kyc/, "Identity Verification"],
  [/^\/account/, "My Portal"],
  [/^\/messages/, "Messages"],
  [/^\/notifications/, "Notifications"],
  [/^\/settings/, "Profile & Settings"],
];

function pageTitleFor(pathname: string): string {
  return PAGE_TITLES.find(([pattern]) => pattern.test(pathname))?.[1] ?? "Workspace";
}

function initials(name?: string): string {
  if (!name) return "?";
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join("") || "?"
  );
}

export function DashboardTopbar({ onOpenMobileMenu }: DashboardTopbarProps) {
  const { user, hasPermission } = useAuth();
  const { pathname } = useLocation();
  const meta = usePageMeta();
  // Pages with a <PageHeader> show their own title in the body below lg; the topbar takes over on desktop.
  // Pages without one (the dashboard overview, the listing editor) keep the topbar title everywhere.
  const subtitle = meta?.description ?? user?.agency_name;
  const canCreateDraft = hasPermission("properties.create_draft") && !pathname.startsWith("/studio/properties/new");

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-line bg-white/90 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
      {/* Left: menu + page title. min-w-0 lets the title truncate instead of pushing actions off-screen. */}
      <div className="flex min-w-0 items-center gap-2.5">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-line bg-white px-3 text-xs font-medium text-ink transition-colors hover:bg-stone lg:hidden"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M2.5 4h11" />
            <path d="M2.5 8h11" />
            <path d="M2.5 12h11" />
          </svg>
          <span>Menu</span>
        </button>
        <div className={cn("min-w-0", meta && "hidden lg:block")}>
          <p className="truncate font-display text-base font-semibold text-ink sm:text-lg">
            {meta?.title ?? pageTitleFor(pathname)}
          </p>
          {subtitle && (
            <p className={cn("truncate text-xs text-ink-muted", meta ? "block" : "hidden sm:block")}>{subtitle}</p>
          )}
        </div>
      </div>

      {/* Right: actions. Labels collapse to icons on narrow screens; "Add Draft" becomes a FAB on phones. */}
      <div className="flex shrink-0 items-center gap-2">
        <Link
          to="/properties"
          aria-label="Marketplace"
          title="Marketplace"
          className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-white text-ink transition-colors hover:bg-stone md:h-9 md:w-auto md:gap-1.5 md:px-3.5 md:text-xs md:font-medium"
        >
          <Store size={14} />
          <span className="hidden md:inline">Marketplace</span>
        </Link>
        <NotificationBell />
        {canCreateDraft && (
          <Link
            to="/studio/properties/new"
            className="hidden h-9 items-center gap-1.5 rounded-full bg-brand px-3.5 text-xs font-medium text-white transition-colors hover:bg-brand-hover sm:inline-flex"
          >
            <Plus size={14} /> Add Draft
          </Link>
        )}
        {user && (
          <Link
            to="/settings"
            title="Profile & Settings"
            aria-label="Profile & Settings"
            className="hidden h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand text-[11px] font-semibold text-white transition-opacity hover:opacity-90 lg:inline-flex"
          >
            {user.avatar_url ? (
              <img src={user.avatar_url} alt={user.name} className="h-full w-full object-cover" />
            ) : (
              initials(user.name)
            )}
          </Link>
        )}
      </div>
    </header>
  );
}

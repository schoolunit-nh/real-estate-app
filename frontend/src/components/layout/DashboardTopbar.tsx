import { LogOut, Plus, Store } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "../../lib/auth-context";
import { NotificationBell } from "./NotificationBell";

interface DashboardTopbarProps {
  onOpenMobileMenu?: () => void;
}

export function DashboardTopbar({ onOpenMobileMenu }: DashboardTopbarProps) {
  const { user, hasPermission, logout } = useAuth();

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-black/[0.07] bg-white/65 px-4 backdrop-blur-xl sm:px-8">
      <div className="flex items-center gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-black/10 bg-white/80 text-ink transition-colors hover:bg-white lg:hidden"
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
        </button>
        <span className="inline-flex items-center rounded-full bg-black/5 px-3 py-1 text-xs font-medium capitalize text-ink">
          Workspace
        </span>
        {user?.agency_name && (
          <span className="hidden text-xs text-ink-muted sm:inline">· {user.agency_name}</span>
        )}
      </div>

      <div className="flex items-center gap-2 sm:gap-2.5">
        <Link
          to="/properties"
          aria-label="Marketplace"
          title="Marketplace"
          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-black/10 bg-white/80 text-ink transition-colors hover:bg-white sm:h-auto sm:w-auto sm:gap-1.5 sm:px-3.5 sm:py-1.5 sm:text-xs sm:font-medium"
        >
          <Store size={14} />
          <span className="hidden sm:inline">Marketplace</span>
        </Link>
        <NotificationBell />
        {hasPermission("properties.create_draft") && (
          <Link
            to="/studio/properties/new"
            className="inline-flex items-center gap-1.5 rounded-full bg-brand px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-brand-hover"
          >
            <Plus size={14} /> Add Draft
          </Link>
        )}
        <button
          type="button"
          onClick={logout}
          className="inline-flex items-center rounded-full border border-black/10 bg-white/80 p-2 text-ink-muted hover:text-danger lg:hidden"
          aria-label="Sign out"
        >
          <LogOut size={14} />
        </button>
      </div>
    </header>
  );
}

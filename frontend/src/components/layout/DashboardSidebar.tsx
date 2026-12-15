import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Bell,
  Building2,
  CalendarCheck,
  ChevronDown,
  ClipboardCheck,
  FilePlus2,
  Home,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Palette,
  Plug,
  ReceiptText,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { catalogApi } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";
import { cn } from "../../lib/format";
import { JajaRentBrand } from "../ui";

type BadgeKey = "reviews" | "kyc" | "ops" | "payments";

interface NavItem {
  label: string;
  to: string;
  icon: typeof LayoutDashboard;
  permission?: string;
  end?: boolean;
  /** Admins hold every permission; hide personal studio/customer pages from their main menu. */
  hideForAdmin?: boolean;
  badge?: BadgeKey;
}

interface NavSection {
  id: string;
  heading: string;
  items: NavItem[];
  /** Only rendered for admins, collapsed by default. */
  adminCollapsible?: boolean;
}

interface DashboardSidebarProps {
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

const COLLAPSED_STORAGE_KEY = "jajarent.sidebar.studioCollapsed";
const BADGE_REFRESH_MS = 30_000;

const NAV_SECTIONS: NavSection[] = [
  {
    id: "main",
    heading: "Menu",
    items: [
      { label: "Dashboard", to: "/admin", icon: LayoutDashboard, permission: "dashboard.admin", end: true },
      { label: "Dashboard", to: "/studio", icon: LayoutDashboard, permission: "dashboard.uploader", end: true, hideForAdmin: true },
      { label: "My Portal", to: "/account", icon: Home, permission: "dashboard.customer", end: true, hideForAdmin: true },
      { label: "Messages", to: "/messages", icon: MessageSquare, permission: "chat.access" },
    ],
  },
  {
    id: "listings",
    heading: "Listings",
    items: [
      { label: "My Listings", to: "/studio/properties", icon: Building2, permission: "dashboard.uploader", end: true, hideForAdmin: true },
      { label: "New Draft", to: "/studio/properties/new", icon: FilePlus2, permission: "properties.create_draft", hideForAdmin: true },
      { label: "Review Pipeline", to: "/admin/reviews", icon: ClipboardCheck, permission: "properties.review", badge: "reviews" },
      { label: "All Properties", to: "/admin/properties", icon: Building2, permission: "properties.manage_all" },
      { label: "Amenities", to: "/admin/amenities", icon: Sparkles, permission: "amenities.manage" },
    ],
  },
  {
    id: "deals",
    heading: "Deals",
    items: [
      { label: "Offers & Viewings", to: "/studio/deals", icon: CalendarCheck, permission: "dashboard.uploader", hideForAdmin: true },
      { label: "Sales Funnel", to: "/studio/funnel", icon: TrendingUp, permission: "dashboard.uploader", hideForAdmin: true },
      { label: "Buyer Ledger", to: "/admin/ledger", icon: ReceiptText, permission: "transactions.view_all", badge: "payments" },
      { label: "Sales Funnel", to: "/admin/funnel", icon: TrendingUp, permission: "dashboard.admin" },
    ],
  },
  {
    id: "trust",
    heading: "Trust & Safety",
    items: [
      { label: "Identity Verification", to: "/studio/kyc", icon: ShieldCheck, permission: "dashboard.uploader", hideForAdmin: true },
      { label: "Advertiser KYC", to: "/admin/kyc", icon: UserCheck, permission: "users.manage", badge: "kyc" },
      { label: "Ops Review Queue", to: "/admin/ops", icon: ShieldAlert, permission: "ops.review", badge: "ops" },
    ],
  },
  {
    id: "team",
    heading: "Team Management",
    items: [{ label: "Users & Roles", to: "/admin/users", icon: Users, permission: "users.manage" }],
  },
  {
    id: "studio",
    heading: "My Studio",
    adminCollapsible: true,
    items: [
      { label: "Studio Overview", to: "/studio", icon: Palette, permission: "dashboard.uploader", end: true },
      { label: "My Listings", to: "/studio/properties", icon: Building2, permission: "dashboard.uploader", end: true },
      { label: "New Draft", to: "/studio/properties/new", icon: FilePlus2, permission: "properties.create_draft" },
      { label: "Offers & Viewings", to: "/studio/deals", icon: CalendarCheck, permission: "dashboard.uploader" },
      { label: "Sales Funnel", to: "/studio/funnel", icon: TrendingUp, permission: "dashboard.uploader" },
    ],
  },
  {
    id: "system",
    heading: "System",
    items: [{ label: "Third-Party Services", to: "/admin/integrations", icon: Plug, permission: "dashboard.admin" }],
  },
  {
    id: "account_prefs",
    heading: "Account",
    items: [
      { label: "Notifications", to: "/notifications", icon: Bell },
      { label: "Profile & Settings", to: "/settings", icon: Settings },
    ],
  },
];

function isItemActiveForPath(item: NavItem, pathname: string): boolean {
  if (item.end) return pathname === item.to;
  return pathname === item.to || pathname.startsWith(`${item.to}/`);
}

function readStudioCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_STORAGE_KEY) !== "false";
  } catch {
    return true;
  }
}

/** Live queue counts for admin nav badges, refreshed at most every 30s on navigation. */
function useAdminBadgeCounts(enabled: boolean, pathname: string): Partial<Record<BadgeKey, number>> {
  const [counts, setCounts] = useState<Partial<Record<BadgeKey, number>>>({});
  const lastFetch = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!enabled) return;
    if (Date.now() - lastFetch.current < BADGE_REFRESH_MS) return;
    lastFetch.current = Date.now();
    catalogApi
      .getAdminAnalytics()
      .then((a) => {
        if (!mounted.current) return;
        setCounts({
          reviews: a.pending_review_count,
          kyc: a.kyc_pending_count ?? 0,
          ops: a.ops_open_count ?? 0,
          payments: a.pending_deal_verifications,
        });
      })
      .catch(() => {});
  }, [enabled, pathname]);

  return counts;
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

export function DashboardSidebar({ mobileOpen = false, onCloseMobile }: DashboardSidebarProps) {
  const { user, hasPermission, logout } = useAuth();
  const { pathname } = useLocation();
  const isAdmin = hasPermission("dashboard.admin");
  const [studioCollapsed, setStudioCollapsed] = useState<boolean>(readStudioCollapsed);
  const badgeCounts = useAdminBadgeCounts(isAdmin, pathname);

  const visibleSections = useMemo<NavSection[]>(() => {
    const filtered = NAV_SECTIONS.filter((section) => !section.adminCollapsible || isAdmin)
      .map((section) => ({
        ...section,
        items: section.items.filter(
          (item) =>
            (!item.permission || hasPermission(item.permission)) && !(isAdmin && item.hideForAdmin),
        ),
      }))
      .filter((section) => section.items.length > 0);

    const totalVisible = filtered.reduce((acc, s) => acc + s.items.length, 0);
    if (totalVisible <= 3 && filtered.length > 0) {
      return [{ id: "account", heading: "My Account", items: filtered.flatMap((s) => s.items) }];
    }
    return filtered;
  }, [hasPermission, isAdmin]);

  function toggleStudio() {
    setStudioCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(COLLAPSED_STORAGE_KEY, String(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseMobile?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileOpen, onCloseMobile]);

  function renderSidebarContent(isMobileDrawer: boolean) {
    return (
      <>
        <div className="flex shrink-0 items-center justify-between px-5 pt-5 pb-4">
          <Link to="/" onClick={() => isMobileDrawer && onCloseMobile?.()} className="flex items-center">
            <JajaRentBrand size={34} subtitle={user?.role ?? "Workspace"} />
          </Link>
          {isMobileDrawer && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-line text-ink-muted transition-colors hover:bg-stone hover:text-ink lg:hidden"
            >
              <X size={16} />
            </button>
          )}
        </div>

        <nav className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-3 py-2">
          {visibleSections.map((section) => {
            const collapsible = Boolean(section.adminCollapsible);
            const sectionActive = section.items.some((item) => isItemActiveForPath(item, pathname));
            const isCollapsed = collapsible && studioCollapsed && !sectionActive;

            return (
              <div key={section.id}>
                {collapsible ? (
                  <button
                    type="button"
                    onClick={toggleStudio}
                    aria-expanded={!isCollapsed}
                    className="mb-1 flex w-full items-center justify-between px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-faint transition-colors hover:text-ink"
                  >
                    <span>{section.heading}</span>
                    <ChevronDown
                      size={12}
                      className={cn("transition-transform duration-200", isCollapsed && "-rotate-90")}
                    />
                  </button>
                ) : (
                  <p className="mb-1 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
                    {section.heading}
                  </p>
                )}

                {!isCollapsed && (
                  <div className="space-y-0.5">
                    {section.items.map((item) => {
                      const Icon = item.icon;
                      const count = item.badge ? badgeCounts[item.badge] : undefined;
                      return (
                        <NavLink
                          key={`${section.id}-${item.to}`}
                          to={item.to}
                          end={item.end}
                          onClick={() => onCloseMobile?.()}
                          className={({ isActive }) =>
                            cn(
                              "flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] transition-colors",
                              isActive
                                ? "bg-chart-4/55 font-semibold text-chart-1"
                                : "text-ink-muted hover:bg-stone hover:text-ink",
                            )
                          }
                        >
                          <Icon size={16} className="shrink-0" />
                          <span className="min-w-0 flex-1 truncate">{item.label}</span>
                          {count !== undefined && count > 0 && (
                            <span className="rounded-full bg-chart-2/25 px-1.5 py-px text-[10px] font-semibold tabular-nums text-amber-900">
                              {count > 99 ? "99+" : count}
                            </span>
                          )}
                        </NavLink>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="shrink-0 space-y-1 border-t border-line px-3 pt-3 pb-4">
          {user && (
            <Link
              to="/settings"
              onClick={() => onCloseMobile?.()}
              className="flex items-center gap-2.5 rounded-xl px-3 py-2 transition-colors hover:bg-stone"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand text-[11px] font-semibold text-white">
                {user.avatar_url ? (
                  <img src={user.avatar_url} alt={user.name} className="h-full w-full object-cover" />
                ) : (
                  initials(user.name)
                )}
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-ink">{user.name}</p>
                <p className="truncate text-[11px] text-ink-faint">{user.email}</p>
              </div>
            </Link>
          )}
          <button
            type="button"
            onClick={() => {
              onCloseMobile?.();
              logout();
            }}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium text-danger hover:bg-red-50"
          >
            <LogOut size={16} /> Logout
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 self-start flex-col border-r border-line bg-white lg:flex">
        {renderSidebarContent(false)}
      </aside>

      {mobileOpen &&
        createPortal(
          <div role="dialog" aria-modal="true" aria-label="Dashboard navigation" className="fixed inset-0 z-50 flex lg:hidden">
            <div onClick={onCloseMobile} className="fixed inset-0 bg-black/40 backdrop-blur-xs" />
            <aside className="relative z-10 flex h-dvh w-72 max-w-[85vw] flex-col border-r border-line bg-white shadow-2xl">
              {renderSidebarContent(true)}
            </aside>
          </div>,
          document.body,
        )}
    </>
  );
}

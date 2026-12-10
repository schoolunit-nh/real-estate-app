import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Building2,
  ChevronDown,
  ClipboardCheck,
  FilePlus2,
  Home,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Plug,
  ReceiptText,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useAuth } from "../../lib/auth-context";
import { cn } from "../../lib/format";
import { JajaRentBrand } from "../ui";

interface NavItem {
  label: string;
  to: string;
  icon: typeof LayoutDashboard;
  permission?: string;
  end?: boolean;
}

interface NavSection {
  id: string;
  heading: string;
  items: NavItem[];
}

interface DashboardSidebarProps {
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

const COLLAPSED_STORAGE_KEY = "jajarent.sidebar.collapsed";

const NAV_SECTIONS: NavSection[] = [
  {
    id: "overview",
    heading: "Overview",
    items: [
      { label: "Admin Overview", to: "/admin", icon: LayoutDashboard, permission: "dashboard.admin", end: true },
      { label: "Studio Overview", to: "/studio", icon: LayoutDashboard, permission: "dashboard.uploader", end: true },
      { label: "My Portal", to: "/account", icon: Home, permission: "dashboard.customer", end: true },
    ],
  },
  {
    id: "listings",
    heading: "Listings",
    items: [
      { label: "My Listings", to: "/studio/properties", icon: Building2, permission: "dashboard.uploader", end: true },
      { label: "New Draft", to: "/studio/properties/new", icon: FilePlus2, permission: "properties.create_draft" },
      { label: "All Properties", to: "/admin/properties", icon: Building2, permission: "properties.manage_all" },
      { label: "Amenities", to: "/admin/amenities", icon: Sparkles, permission: "amenities.manage" },
    ],
  },
  {
    id: "deals",
    heading: "Deals & Inbox",
    items: [
      { label: "Offers & Viewings", to: "/studio/deals", icon: ShieldCheck, permission: "dashboard.uploader" },
      { label: "Identity KYC", to: "/studio/kyc", icon: ShieldCheck, permission: "dashboard.uploader" },
      { label: "Messages", to: "/messages", icon: MessageSquare, permission: "chat.access" },
      { label: "Buyer Ledger", to: "/admin/ledger", icon: ReceiptText, permission: "transactions.view_all" },
    ],
  },
  {
    id: "governance",
    heading: "Moderation & Access",
    items: [
      { label: "Review Pipeline", to: "/admin/reviews", icon: ClipboardCheck, permission: "properties.review" },
      { label: "Advertiser KYC", to: "/admin/kyc", icon: ShieldCheck, permission: "users.manage" },
      { label: "Ops Review Queue", to: "/admin/ops", icon: ShieldAlert, permission: "ops.review" },
      { label: "Users & RBAC", to: "/admin/users", icon: Users, permission: "users.manage" },
      { label: "Third-Party Services", to: "/admin/integrations", icon: Plug, permission: "dashboard.admin" },
    ],
  },
];

function isItemActiveForPath(item: NavItem, pathname: string): boolean {
  if (item.end) return pathname === item.to;
  return pathname === item.to || pathname.startsWith(`${item.to}/`);
}

function readCollapsedGroups(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(COLLAPSED_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, boolean>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function DashboardSidebar({
  mobileOpen = false,
  onCloseMobile,
}: DashboardSidebarProps) {
  const { user, hasPermission, logout } = useAuth();
  const { pathname } = useLocation();
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>(readCollapsedGroups);

  const visibleSections = useMemo(() => {
    const filtered = NAV_SECTIONS.map((section) => ({
      ...section,
      items: section.items.filter(
        (item) => !item.permission || hasPermission(item.permission),
      ),
    })).filter((section) => section.items.length > 0);

    const totalVisible = filtered.reduce((acc, s) => acc + s.items.length, 0);
    if (totalVisible <= 2 && filtered.length > 0) {
      return [
        {
          id: "account",
          heading: "My Account",
          items: filtered.flatMap((s) => s.items),
        },
      ];
    }
    return filtered;
  }, [hasPermission]);

  const canCollapseGroups = visibleSections.length >= 3;

  const activeSectionId = useMemo(() => {
    const active = visibleSections.find((section) =>
      section.items.some((item) => isItemActiveForPath(item, pathname)),
    );
    return active?.id ?? null;
  }, [visibleSections, pathname]);

  function toggleGroup(sectionId: string) {
    setCollapsedGroups((prev) => {
      const next = { ...prev, [sectionId]: !prev[sectionId] };
      try {
        localStorage.setItem(COLLAPSED_STORAGE_KEY, JSON.stringify(next));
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
          <Link
            to="/"
            onClick={() => isMobileDrawer && onCloseMobile?.()}
            className="flex items-center"
          >
            <JajaRentBrand size={36} subtitle={user?.role ?? "Workspace"} />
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

        <nav className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-5 py-2">
          {visibleSections.map((section, idx) => {
            const isCollapsed =
              canCollapseGroups &&
              activeSectionId !== section.id &&
              Boolean(collapsedGroups[section.id]);

            return (
              <div
                key={section.id}
                className={cn(idx > 0 && "border-t border-black/[0.06] pt-3")}
              >
                {canCollapseGroups ? (
                  <button
                    type="button"
                    onClick={() => toggleGroup(section.id)}
                    aria-expanded={!isCollapsed}
                    className="mb-1.5 flex w-full items-center justify-between px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-faint transition-colors hover:text-ink"
                  >
                    <span>{section.heading}</span>
                    <ChevronDown
                      size={12}
                      className={cn(
                        "transition-transform duration-200",
                        isCollapsed && "-rotate-90",
                      )}
                    />
                  </button>
                ) : (
                  <p className="mb-1.5 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
                    {section.heading}
                  </p>
                )}

                {!isCollapsed && (
                  <div className="space-y-1">
                    {section.items.map((item) => {
                      const Icon = item.icon;
                      return (
                        <NavLink
                          key={item.to}
                          to={item.to}
                          end={item.end}
                          onClick={() => onCloseMobile?.()}
                          className={({ isActive }) =>
                            cn(
                              "flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition-colors",
                              isActive
                                ? "bg-brand font-medium text-white shadow-sm"
                                : "text-ink-muted hover:bg-black/5 hover:text-ink",
                            )
                          }
                        >
                          <Icon size={16} />
                          <span>{item.label}</span>
                        </NavLink>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="shrink-0 space-y-2 border-t border-black/[0.08] px-5 pt-4 pb-5">
          {user && (
            <div className="rounded-2xl bg-stone px-3 py-2.5">
              <p className="truncate text-xs font-semibold text-ink">{user.name}</p>
              <p className="truncate text-[11px] text-ink-faint">{user.email}</p>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              onCloseMobile?.();
              logout();
            }}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-danger hover:bg-red-50"
          >
            <LogOut size={15} /> Sign Out
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 self-start flex-col border-r border-black/[0.08] bg-white/75 backdrop-blur-xl lg:flex">
        {renderSidebarContent(false)}
      </aside>

      {mobileOpen &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Dashboard navigation"
            className="fixed inset-0 z-50 flex lg:hidden"
          >
            <div
              onClick={onCloseMobile}
              className="fixed inset-0 bg-black/40 backdrop-blur-xs"
            />
            <aside className="relative z-10 flex h-dvh w-72 max-w-[85vw] flex-col border-r border-black/[0.08] bg-white/95 shadow-2xl backdrop-blur-xl">
              {renderSidebarContent(true)}
            </aside>
          </div>,
          document.body,
        )}
    </>
  );
}

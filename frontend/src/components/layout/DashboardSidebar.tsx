import {
  Building2,
  ClipboardCheck,
  FilePlus2,
  Home,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  ReceiptText,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { Link, NavLink } from "react-router-dom";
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

const NAV_SECTIONS: { heading: string; items: NavItem[] }[] = [
  {
    heading: "Admin Governance",
    items: [
      { label: "Overview", to: "/admin", icon: LayoutDashboard, permission: "dashboard.admin", end: true },
      { label: "Review Pipeline", to: "/admin/reviews", icon: ClipboardCheck, permission: "properties.review" },
      { label: "Ops Review Queue", to: "/admin/ops", icon: ShieldAlert, permission: "ops.review" },
      { label: "Buyer Ledger", to: "/admin/ledger", icon: ReceiptText, permission: "transactions.view_all" },
      { label: "All Properties", to: "/admin/properties", icon: Building2, permission: "properties.manage_all" },
      { label: "Amenities", to: "/admin/amenities", icon: Sparkles, permission: "amenities.manage" },
      { label: "Users & RBAC", to: "/admin/users", icon: Users, permission: "users.manage" },
    ],
  },
  {
    heading: "Uploader Studio",
    items: [
      { label: "Studio Overview", to: "/studio", icon: LayoutDashboard, permission: "dashboard.uploader", end: true },
      { label: "My Listings", to: "/studio/properties", icon: Building2, permission: "dashboard.uploader" },
      { label: "New Draft", to: "/studio/properties/new", icon: FilePlus2, permission: "properties.create_draft" },
      { label: "Offers & Viewings", to: "/studio/deals", icon: ShieldCheck, permission: "dashboard.uploader" },
    ],
  },
  {
    heading: "Account & Inbox",
    items: [
      { label: "My Portal", to: "/account", icon: Home, permission: "dashboard.customer", end: true },
      { label: "Messages", to: "/messages", icon: MessageSquare, permission: "chat.access" },
    ],
  },
];

export function DashboardSidebar() {
  const { user, hasPermission, logout } = useAuth();

  return (
    <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 self-start flex-col border-r border-black/[0.08] bg-white/75 backdrop-blur-xl lg:flex">
      <div className="flex shrink-0 items-center justify-between px-5 pt-5 pb-4">
        <Link to="/" className="flex items-center">
          <JajaRentBrand size={36} subtitle={user?.role ?? "Workspace"} />
        </Link>
      </div>

      <nav className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-2">
        {NAV_SECTIONS.map((section) => {
          const visible = section.items.filter(
            (item) => !item.permission || hasPermission(item.permission),
          );
          if (visible.length === 0) return null;
          return (
            <div key={section.heading}>
              <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
                {section.heading}
              </p>
              <div className="space-y-1">
                {visible.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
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
            </div>
          );
        })}
      </nav>

      <div className="shrink-0 space-y-2 border-t border-black/[0.08] px-5 pt-4 pb-5">
        {/* <Link
          to="/properties"
          className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-ink-muted hover:bg-black/5 hover:text-ink"
        >
          <Store size={15} /> Browse Marketplace
        </Link> */}
        {user && (
          <div className="rounded-2xl bg-stone px-3 py-2.5">
            <p className="truncate text-xs font-semibold text-ink">{user.name}</p>
            <p className="truncate text-[11px] text-ink-faint">{user.email}</p>
          </div>
        )}
        <button
          type="button"
          onClick={logout}
          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-danger hover:bg-red-50"
        >
          <LogOut size={15} /> Sign Out
        </button>
      </div>
    </aside>
  );
}

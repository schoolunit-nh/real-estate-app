import { Building2, ClipboardCheck, Home, LayoutDashboard, MessageSquare, Search, ShieldCheck, User, Users } from "lucide-react";
import { NavLink, useLocation } from "react-router-dom";
import { useAuth } from "../../lib/auth-context";
import { cn } from "../../lib/format";

interface TabItem {
  label: string;
  to: string;
  icon: typeof Home;
  end?: boolean;
}

export function MobileBottomNav({ mode = "public" }: { mode?: "public" | "dashboard" }) {
  const { user, hasPermission } = useAuth();
  const location = useLocation();

  // PropertyDetailPage has its own sticky decision bar on mobile
  if (mode === "public" && /^\/properties\/[^/]+/.test(location.pathname)) {
    return null;
  }

  let items: TabItem[] = [];
  if (mode === "dashboard" && user) {
    if (hasPermission("dashboard.admin")) {
      items = [
        { label: "Overview", to: "/admin", icon: LayoutDashboard, end: true },
        { label: "Reviews", to: "/admin/reviews", icon: ClipboardCheck },
        { label: "Listings", to: "/admin/properties", icon: Building2 },
        { label: "KYC", to: "/admin/kyc", icon: ShieldCheck },
        { label: "Users", to: "/admin/users", icon: Users },
      ];
    } else if (hasPermission("dashboard.uploader")) {
      items = [
        { label: "Overview", to: "/studio", icon: LayoutDashboard, end: true },
        { label: "Listings", to: "/studio/properties", icon: Building2 },
        { label: "Deals", to: "/studio/deals", icon: ClipboardCheck },
        { label: "KYC", to: "/studio/kyc", icon: ShieldCheck },
        { label: "Messages", to: "/messages", icon: MessageSquare },
      ];
    } else {
      items = [
        { label: "Explore", to: "/properties", icon: Search },
        { label: "Portal", to: "/account", icon: Home, end: true },
        { label: "Messages", to: "/messages", icon: MessageSquare },
      ];
    }
  } else {
    const accountRoute = user
      ? user.home_route || "/account"
      : "/login";
    items = [
      { label: "Home", to: "/", icon: Home, end: true },
      { label: "Explore", to: "/properties", icon: Search },
      { label: "Messages", to: user ? "/messages" : "/login", icon: MessageSquare },
      { label: user ? "Account" : "Sign In", to: accountRoute, icon: User },
    ];
  }

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
    >
      <div className="mx-auto flex h-14 max-w-lg items-center justify-around px-2">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.label}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  "flex min-h-11 min-w-[52px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-[10px] font-medium transition-colors",
                  isActive ? "text-brand" : "text-ink-muted hover:text-ink",
                )
              }
            >
              <Icon size={18} />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}


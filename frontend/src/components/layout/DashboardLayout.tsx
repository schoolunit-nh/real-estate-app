import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../../lib/auth-context";
import { DashboardSidebar } from "./DashboardSidebar";
import { DashboardTopbar } from "./DashboardTopbar";
import { MobileBottomNav } from "./MobileBottomNav";
import { PageMetaProvider } from "./pageMeta";
import { TestModeBanner } from "./TestModeBanner";

export function DashboardLayout() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const location = useLocation();
  const { hasPermission } = useAuth();

  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname]);

  // Smaller dashboard type scale (see `html.dash-scope` in index.css).
  useEffect(() => {
    document.documentElement.classList.add("dash-scope");
    return () => document.documentElement.classList.remove("dash-scope");
  }, []);

  // On phones the topbar hides "Add Draft"; uploaders get a floating action button instead.
  const showDraftFab =
    hasPermission("properties.create_draft") &&
    !hasPermission("dashboard.admin") &&
    location.pathname.startsWith("/studio") &&
    !location.pathname.startsWith("/studio/properties/new") &&
    !location.pathname.endsWith("/edit");

  return (
    <PageMetaProvider>
      <div className="flex min-h-screen bg-dashboard text-ink">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <DashboardSidebar mobileOpen={mobileNavOpen} onCloseMobile={() => setMobileNavOpen(false)} />
        <div className="flex min-w-0 flex-1 flex-col">
          <TestModeBanner />
          <DashboardTopbar onOpenMobileMenu={() => setMobileNavOpen(true)} />
          <main id="main-content" className="mx-auto w-full max-w-[1400px] min-w-0 flex-1 p-4 pb-24 sm:p-6 md:pb-8 lg:p-8">
            <Outlet />
          </main>
        </div>
        {showDraftFab && (
          <Link
            to="/studio/properties/new"
            aria-label="Add property draft"
            className="fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 flex h-12 w-12 items-center justify-center rounded-full bg-brand text-white shadow-lg transition-colors hover:bg-brand-hover sm:hidden"
          >
            <Plus size={20} />
          </Link>
        )}
        <MobileBottomNav mode="dashboard" />
      </div>
    </PageMetaProvider>
  );
}

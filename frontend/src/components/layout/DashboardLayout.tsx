import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { DashboardSidebar } from "./DashboardSidebar";
import { DashboardTopbar } from "./DashboardTopbar";
import { MobileBottomNav } from "./MobileBottomNav";

export function DashboardLayout() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname]);

  return (
    <div className="flex min-h-screen bg-dashboard text-ink">
      <DashboardSidebar
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <DashboardTopbar onOpenMobileMenu={() => setMobileNavOpen(true)} />
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 pb-20 sm:p-8 md:pb-8">
          <Outlet />
        </main>
      </div>
      <MobileBottomNav mode="dashboard" />
    </div>
  );
}

import { Outlet } from "react-router-dom";
import { MobileBottomNav } from "./MobileBottomNav";
import { PublicFooter } from "./PublicFooter";
import { PublicNavbar } from "./PublicNavbar";

export function PublicLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-canvas pb-[calc(3.5rem+env(safe-area-inset-bottom))] text-ink md:pb-0">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <PublicNavbar />
      <main id="main-content" className="flex-1">
        <Outlet />
      </main>
      <PublicFooter />
      <MobileBottomNav mode="public" />
    </div>
  );
}

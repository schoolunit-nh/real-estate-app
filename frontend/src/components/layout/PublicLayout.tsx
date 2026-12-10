import { Outlet } from "react-router-dom";
import { MobileBottomNav } from "./MobileBottomNav";
import { PublicFooter } from "./PublicFooter";
import { PublicNavbar } from "./PublicNavbar";

export function PublicLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      <PublicNavbar />
      <main className="flex-1 pb-16 md:pb-0">
        <Outlet />
      </main>
      <PublicFooter />
      <MobileBottomNav mode="public" />
    </div>
  );
}

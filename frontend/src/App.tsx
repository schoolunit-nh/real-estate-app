import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { DashboardLayout } from "./components/layout/DashboardLayout";
import { PublicLayout } from "./components/layout/PublicLayout";
import { RequireAuth } from "./components/layout/RequireAuth";
import { useRouteMemory } from "./hooks/useRouteMemory";
import { AuthProvider } from "./lib/auth-context";
import { CustomerPortalPage } from "./pages/account/CustomerPortalPage";
import { NotificationsPage } from "./pages/account/NotificationsPage";
import { ProfileSettingsPage } from "./pages/account/ProfileSettingsPage";
import { AdminAmenitiesPage } from "./pages/admin/AdminAmenitiesPage";
import { AdminBuyerLedgerPage } from "./pages/admin/AdminBuyerLedgerPage";
import { AdminIntegrationsPage } from "./pages/admin/AdminIntegrationsPage";
import { AdminKycQueuePage } from "./pages/admin/AdminKycQueuePage";
import { AdminOpsQueuePage } from "./pages/admin/AdminOpsQueuePage";
import { AdminOverviewPage } from "./pages/admin/AdminOverviewPage";
import { AdminPropertiesPage } from "./pages/admin/AdminPropertiesPage";
import { AdminReviewQueuePage } from "./pages/admin/AdminReviewQueuePage";
import { AdminUsersRbacPage } from "./pages/admin/AdminUsersRbacPage";
import { MessagesPage } from "./pages/messages/MessagesPage";
import { AboutPage } from "./pages/public/AboutPage";
import { HomePage } from "./pages/public/HomePage";
import { ListingsPage } from "./pages/public/ListingsPage";
import { LoginPage } from "./pages/public/LoginPage";
import { PropertyDetailPage } from "./pages/public/PropertyDetailPage";
import { RegisterPage } from "./pages/public/RegisterPage";
import { StudioDealsPage } from "./pages/studio/StudioDealsPage";
import { StudioKycPage } from "./pages/studio/StudioKycPage";
import { StudioOverviewPage } from "./pages/studio/StudioOverviewPage";
import { SalesFunnelPage } from "./pages/analytics/SalesFunnelPage";
import { StudioPropertiesPage } from "./pages/studio/StudioPropertiesPage";
import { StudioPropertyEditorPage } from "./pages/studio/StudioPropertyEditorPage";

function RouteMemoryWatcher() {
  useRouteMemory();
  return null;
}

export default function App() {
  return (
    <BrowserRouter>
      <RouteMemoryWatcher />
      <AuthProvider>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route index element={<HomePage />} />
            <Route path="about" element={<AboutPage />} />
            <Route path="properties" element={<ListingsPage />} />
            <Route path="properties/:slug" element={<PropertyDetailPage />} />
            <Route path="login" element={<LoginPage />} />
            <Route path="register" element={<RegisterPage />} />
          </Route>

          <Route element={<RequireAuth permission="dashboard.admin" />}>
            <Route path="admin" element={<DashboardLayout />}>
              <Route index element={<AdminOverviewPage />} />
              <Route element={<RequireAuth permission="properties.review" />}>
                <Route path="reviews" element={<AdminReviewQueuePage />} />
              </Route>
              <Route element={<RequireAuth permission="ops.review" />}>
                <Route path="ops" element={<AdminOpsQueuePage />} />
              </Route>
              <Route element={<RequireAuth permission="transactions.view_all" />}>
                <Route path="ledger" element={<AdminBuyerLedgerPage />} />
              </Route>
              <Route path="funnel" element={<SalesFunnelPage scope="admin" />} />
              <Route element={<RequireAuth permission="properties.manage_all" />}>
                <Route path="properties" element={<AdminPropertiesPage />} />
              </Route>
              <Route element={<RequireAuth permission="amenities.manage" />}>
                <Route path="amenities" element={<AdminAmenitiesPage />} />
              </Route>
              <Route path="integrations" element={<AdminIntegrationsPage />} />
              <Route element={<RequireAuth permission="users.manage" />}>
                <Route path="users" element={<AdminUsersRbacPage />} />
                <Route path="kyc" element={<AdminKycQueuePage />} />
              </Route>
            </Route>
          </Route>

          <Route element={<RequireAuth permission="dashboard.uploader" />}>
            <Route path="studio" element={<DashboardLayout />}>
              <Route index element={<StudioOverviewPage />} />
              <Route path="properties" element={<StudioPropertiesPage />} />
              <Route path="properties/new" element={<StudioPropertyEditorPage />} />
              <Route path="properties/:id/edit" element={<StudioPropertyEditorPage />} />
              <Route path="deals" element={<StudioDealsPage />} />
              <Route path="funnel" element={<SalesFunnelPage scope="studio" />} />
              <Route path="kyc" element={<StudioKycPage />} />
            </Route>
          </Route>

          <Route element={<RequireAuth permission="dashboard.customer" />}>
            <Route path="account" element={<DashboardLayout />}>
              <Route index element={<CustomerPortalPage />} />
            </Route>
          </Route>

          <Route element={<RequireAuth permission="chat.access" />}>
            <Route path="messages" element={<DashboardLayout />}>
              <Route index element={<MessagesPage />} />
            </Route>
          </Route>

          <Route element={<RequireAuth />}>
            <Route element={<DashboardLayout />}>
              <Route path="settings" element={<ProfileSettingsPage />} />
              <Route path="notifications" element={<NotificationsPage />} />
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

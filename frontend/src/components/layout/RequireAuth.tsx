import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../../lib/auth-context";

interface RequireAuthProps {
  permission?: string;
}

export function RequireAuth({ permission }: RequireAuthProps) {
  const { user, loading, hasPermission, homeRoute } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stone text-sm text-ink-muted">
        Loading workspace...
      </div>
    );
  }

  if (!user) {
    return (
      <Navigate
        to="/login"
        state={{ from: `${location.pathname}${location.search}` }}
        replace
      />
    );
  }

  if (permission && !hasPermission(permission)) {
    return <Navigate to={homeRoute} replace />;
  }

  return <Outlet />;
}

import { useEffect, useState } from "react";
import { RbacMatrixInspector, UserManagementTable } from "../../features/admin";
import { usersApi } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";
import type { UserPublic } from "../../types";

export function AdminUsersRbacPage() {
  const { user, rbac } = useAuth();
  const [users, setUsers] = useState<UserPublic[]>([]);
  const [error, setError] = useState("");

  function load() {
    setError("");
    usersApi
      .listAll()
      .then(setUsers)
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load users"));
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-ink">
          Users, Partner Badges & RBAC
        </h1>
        <p className="text-sm text-ink-muted">
          Assign roles (`admin`, `landlord`, `agent`, `customer`), verify partner badges, and
          inspect permissions served live from the backend.
        </p>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-danger">
          {error}
        </div>
      )}

      <UserManagementTable users={users} currentUserId={user?.id} onUpdated={load} />
      <RbacMatrixInspector rbac={rbac} />
    </div>
  );
}

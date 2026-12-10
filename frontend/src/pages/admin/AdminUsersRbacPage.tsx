import { useCallback, useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { Combobox, PageHeader, type ComboboxOption } from "../../components/ui";
import { RbacMatrixInspector, UserManagementTable } from "../../features/admin";
import { usersApi } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";
import type { Role, UserPublic, UserStatusFilter } from "../../types";

const PAGE_SIZE = 20;

const ROLE_FILTERS: ComboboxOption[] = [
  { value: "admin", label: "Admins" },
  { value: "landlord", label: "Landlords" },
  { value: "agent", label: "Agents" },
  { value: "customer", label: "Buyers / tenants" },
];

const STATUS_FILTERS: ComboboxOption[] = [
  { value: "active", label: "Active" },
  { value: "verified", label: "Verified partners" },
  { value: "unverified", label: "Unverified" },
  { value: "suspended", label: "Suspended" },
  { value: "inactive", label: "Deactivated" },
];

export function AdminUsersRbacPage() {
  const { user, rbac } = useAuth();
  const [users, setUsers] = useState<UserPublic[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [role, setRole] = useState<Role | "">("");
  const [status, setStatus] = useState<UserStatusFilter | "">("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const requestId = useRef(0);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQ(q.trim()), 250);
    return () => window.clearTimeout(t);
  }, [q]);

  // New filters always start from the first page.
  useEffect(() => {
    setPage(1);
  }, [debouncedQ, role, status]);

  const load = useCallback(() => {
    const id = ++requestId.current;
    setError("");
    setLoading(true);
    usersApi
      .listPage({ q: debouncedQ, role, status, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE })
      .then((res) => {
        if (id !== requestId.current) return; // a newer request superseded this one
        // If an update emptied the last page (e.g. filtered by status), step back one page.
        if (res.items.length === 0 && res.total > 0 && page > 1) {
          setPage((p) => Math.max(1, p - 1));
          return;
        }
        setUsers(res.items);
        setTotal(res.total);
      })
      .catch((err) => {
        if (id === requestId.current) setError(err instanceof Error ? err.message : "Could not load users");
      })
      .finally(() => {
        if (id === requestId.current) setLoading(false);
      });
  }, [debouncedQ, role, status, page]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeader
        title="Users & Roles"
        description="Roles, verified-partner badges and account access."
        actions={
          <>
            <div className="relative w-full sm:w-60">
              <Search size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-faint" />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Name, email, phone, agency..."
                aria-label="Search users"
                className="input-field min-h-[40px] py-2 pl-9"
              />
            </div>
            <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
              <div className="min-w-0 sm:w-40">
                <Combobox
                  options={ROLE_FILTERS}
                  value={role}
                  onChange={(v) => setRole((v as Role) || "")}
                  placeholder="All roles"
                />
              </div>
              <div className="min-w-0 sm:w-40">
                <Combobox
                  options={STATUS_FILTERS}
                  value={status}
                  onChange={(v) => setStatus((v as UserStatusFilter) || "")}
                  placeholder="All statuses"
                />
              </div>
            </div>
          </>
        }
      />

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-danger">{error}</div>
      )}

      <UserManagementTable
        users={users}
        total={total}
        page={page}
        pageSize={PAGE_SIZE}
        loading={loading}
        onPageChange={setPage}
        currentUserId={user?.id}
        onUpdated={load}
      />

      <div className="hidden md:block">
        <RbacMatrixInspector rbac={rbac} />
      </div>
    </div>
  );
}

import { useState } from "react";
import { BadgeCheck, ShieldCheck, Users } from "lucide-react";
import { Combobox, GlassBentoCard, PaginationBar, type ComboboxOption } from "../../components/ui";
import { usersApi } from "../../lib/api";
import { cn } from "../../lib/format";
import type { Role, UserPublic } from "../../types";

const ROLE_OPTIONS: ComboboxOption[] = [
  { value: "admin", label: "Admin" },
  { value: "landlord", label: "Landlord" },
  { value: "agent", label: "Agent" },
  { value: "customer", label: "Customer" },
];

interface UserManagementTableProps {
  /** The current page of users (already paginated by the server). */
  users: UserPublic[];
  total: number;
  page: number;
  pageSize: number;
  loading?: boolean;
  onPageChange: (page: number) => void;
  currentUserId?: string;
  onUpdated: () => void;
}

export function UserManagementTable({
  users,
  total,
  page,
  pageSize,
  loading = false,
  onPageChange,
  currentUserId,
  onUpdated,
}: UserManagementTableProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const pageUsers = users;

  async function handleRoleChange(user: UserPublic, role: Role) {
    if (role === "admin" && !window.confirm(`Grant full Admin governance privileges to ${user.name}?`)) {
      return;
    }
    setError("");
    setBusyId(user.id);
    try {
      await usersApi.updateAdmin(user.id, { role });
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update user role");
    } finally {
      setBusyId(null);
    }
  }

  async function toggleVerified(user: UserPublic) {
    setError("");
    setBusyId(user.id);
    try {
      await usersApi.updateAdmin(user.id, {
        is_verified_partner: !user.is_verified_partner,
      });
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update badge");
    } finally {
      setBusyId(null);
    }
  }

  async function toggleActive(user: UserPublic) {
    if (
      user.is_active &&
      !window.confirm(`Deactivate ${user.name}'s account and revoke all active sessions?`)
    ) {
      return;
    }
    setError("");
    setBusyId(user.id);
    try {
      await usersApi.updateAdmin(user.id, { is_active: !user.is_active });
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update account status");
    } finally {
      setBusyId(null);
    }
  }

  async function handleUnsuspend(user: UserPublic) {
    setError("");
    setBusyId(user.id);
    try {
      await usersApi.updateAdmin(user.id, { is_suspended: false });
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not unsuspend user");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <GlassBentoCard
      title={`Accounts (${total})`}
      className={cn("overflow-hidden p-0 transition-opacity", loading && "opacity-60")}
    >
      {error && (
        <div className="border-b border-red-200 bg-red-50 px-5 py-2.5 text-xs text-danger">
          {error}
        </div>
      )}
      {!loading && pageUsers.length === 0 && (
        <div className="flex flex-col items-center gap-2 px-5 py-10 text-center text-sm text-ink-muted">
          <Users size={20} className="text-ink-faint" />
          No accounts match these filters.
        </div>
      )}

      {/* Mobile Card View */}
      <div className="divide-y divide-line xl:hidden">
        {pageUsers.map((u) => (
          <div key={u.id} className="space-y-3 p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-semibold text-ink">{u.name}</p>
                <p className="truncate text-xs text-ink-faint">
                  {u.email} · {u.phone}
                </p>
                {u.agency_name && (
                  <p className="mt-0.5 text-xs text-ink-muted">{u.agency_name}</p>
                )}
              </div>
              <button
                type="button"
                disabled={u.id === currentUserId || busyId === u.id}
                onClick={() => void toggleActive(u)}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium disabled:opacity-40 ${
                  u.is_active ? "bg-stone text-ink" : "bg-red-50 text-danger"
                }`}
              >
                {u.is_active ? "Active" : "Deactivated"}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-[140px] flex-1">
                <Combobox
                  options={ROLE_OPTIONS}
                  value={u.role}
                  onChange={(v) => v && void handleRoleChange(u, v as Role)}
                  clearable={false}
                  disabled={u.id === currentUserId || busyId === u.id}
                />
              </div>
              <button
                type="button"
                disabled={busyId === u.id}
                onClick={() => void toggleVerified(u)}
                className={`inline-flex min-h-[38px] items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium disabled:opacity-40 ${
                  u.is_verified_partner
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                    : "border-line bg-white text-ink-muted"
                }`}
              >
                <BadgeCheck size={13} />
                {u.is_verified_partner ? "Verified" : "Unverified"}
              </button>
              {u.is_suspended && (
                <button
                  type="button"
                  disabled={busyId === u.id}
                  onClick={() => void handleUnsuspend(u)}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900"
                >
                  <ShieldCheck size={12} /> Unsuspend
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Desktop Table */}
      <div className="hidden overflow-x-auto xl:block">
        <table className="w-full min-w-[760px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-line bg-stone/50 text-xs text-ink-faint">
              <th className="px-5 py-2.5 font-medium">User</th>
              <th className="px-5 py-2.5 font-medium">Agency</th>
              <th className="px-5 py-2.5 font-medium">Role</th>
              <th className="px-5 py-2.5 font-medium">Badge</th>
              <th className="px-5 py-2.5 text-right font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {pageUsers.map((u) => (
              <tr key={u.id} className="hover:bg-white/60">
                <td className="px-5 py-3.5">
                  <p className="font-medium text-ink">{u.name}</p>
                  <p className="text-xs text-ink-faint">
                    {u.email} · {u.phone}
                  </p>
                </td>
                <td className="px-5 py-3.5 text-xs text-ink-muted">{u.agency_name || "-"}</td>
                <td className="w-44 px-5 py-3.5">
                  <Combobox
                    options={ROLE_OPTIONS}
                    value={u.role}
                    onChange={(v) => v && void handleRoleChange(u, v as Role)}
                    clearable={false}
                    disabled={u.id === currentUserId || busyId === u.id}
                  />
                </td>
                <td className="px-5 py-3.5">
                  <button
                    type="button"
                    disabled={busyId === u.id}
                    onClick={() => void toggleVerified(u)}
                    className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium disabled:opacity-40 ${u.is_verified_partner
                        ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                        : "border-line bg-white text-ink-muted"
                      }`}
                  >
                    <BadgeCheck size={13} />
                    {u.is_verified_partner ? "Verified Partner" : "Unverified"}
                  </button>
                </td>
                <td className="px-5 py-3.5 text-right">
                  <div className="inline-flex items-center justify-end gap-1.5">
                    {u.is_suspended && (
                      <button
                        type="button"
                        disabled={busyId === u.id}
                        onClick={() => void handleUnsuspend(u)}
                        className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-40"
                        title="Clear Ops suspension"
                      >
                        <ShieldCheck size={12} /> Ops Suspended · Unsuspend
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={u.id === currentUserId || busyId === u.id}
                      onClick={() => void toggleActive(u)}
                      className={`rounded-full px-3 py-1 text-xs font-medium disabled:opacity-40 ${u.is_active
                          ? "bg-stone text-ink hover:bg-red-50 hover:text-danger"
                          : "bg-red-50 text-danger"
                        }`}
                    >
                      {u.is_active ? "Active" : "Deactivated"}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <PaginationBar
        page={page}
        hasNext={page * pageSize < total}
        totalItems={total}
        pageSize={pageSize}
        currentCount={pageUsers.length}
        onPageChange={onPageChange}
        alwaysShow={total > 0}
        className="rounded-none border-x-0 border-b-0"
      />
    </GlassBentoCard>
  );
}

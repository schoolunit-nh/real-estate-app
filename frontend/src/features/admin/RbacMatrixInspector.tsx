import { Check, Minus, Shield } from "lucide-react";
import { GlassBentoCard } from "../../components/ui";
import type { RbacConfig } from "../../types";

export function RbacMatrixInspector({ rbac }: { rbac: RbacConfig }) {
  return (
    <GlassBentoCard
      title="Role permissions"
      icon={<Shield size={15} />}
      className="overflow-hidden p-0"
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[700px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-line bg-stone/70 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              <th className="px-5 py-3">Permission</th>
              <th className="px-5 py-3">Category</th>
              {rbac.roles.map((r) => (
                <th key={r.key} className="px-4 py-3 text-center">
                  {r.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rbac.permissions_catalog.map((perm) => (
              <tr key={perm.key} className="hover:bg-white/60">
                <td className="px-5 py-2.5">
                  <p className="font-medium text-ink">{perm.label}</p>
                  <p className="font-mono text-[10px] text-ink-faint">{perm.key}</p>
                </td>
                <td className="px-5 py-2.5 text-ink-muted">{perm.category}</td>
                {rbac.roles.map((r) => {
                  const granted = rbac.role_permissions[r.key]?.includes(perm.key);
                  return (
                    <td key={r.key} className="px-4 py-2.5 text-center">
                      {granted ? (
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                          <Check size={13} />
                        </span>
                      ) : (
                        <span className="inline-flex h-6 w-6 items-center justify-center text-ink-faint">
                          <Minus size={12} />
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </GlassBentoCard>
  );
}

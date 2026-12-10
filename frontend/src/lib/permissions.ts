import type { RbacConfig, Role, UserPublic } from "../types";

export const FALLBACK_RBAC: RbacConfig = {
  roles: [
    { key: "admin", label: "Admin", description: "Platform governance & Buyer Ledger" },
    { key: "landlord", label: "Landlord", description: "Property owner & uploader" },
    { key: "agent", label: "Agent", description: "Licensed property broker" },
    { key: "customer", label: "Customer", description: "Buyer or tenant" },
  ],
  permissions_catalog: [],
  role_permissions: {
    admin: [
      "marketplace.browse",
      "dashboard.admin",
      "dashboard.uploader",
      "dashboard.customer",
      "properties.create_draft",
      "properties.edit_own",
      "properties.submit_review",
      "properties.delete_own_draft",
      "properties.review",
      "properties.publish",
      "properties.manage_all",
      "offers.create",
      "offers.manage_own",
      "offers.mark_payment_pending",
      "transactions.finalize",
      "transactions.create_offline",
      "transactions.view_all",
      "transactions.view_own",
      "inspections.book",
      "inspections.manage",
      "chat.access",
      "users.manage",
      "rbac.view",
      "ops.review",
      "amenities.manage",
    ],
    landlord: [
      "marketplace.browse",
      "dashboard.uploader",
      "properties.create_draft",
      "properties.edit_own",
      "properties.submit_review",
      "properties.delete_own_draft",
      "offers.manage_own",
      "offers.mark_payment_pending",
      "transactions.view_own",
      "inspections.manage",
      "chat.access",
    ],
    agent: [
      "marketplace.browse",
      "dashboard.uploader",
      "properties.create_draft",
      "properties.edit_own",
      "properties.submit_review",
      "properties.delete_own_draft",
      "offers.manage_own",
      "offers.mark_payment_pending",
      "transactions.view_own",
      "inspections.manage",
      "chat.access",
    ],
    customer: [
      "marketplace.browse",
      "dashboard.customer",
      "offers.create",
      "transactions.view_own",
      "inspections.book",
      "chat.access",
    ],
  },
  role_home_routes: {
    admin: "/admin",
    landlord: "/studio",
    agent: "/studio",
    customer: "/account",
  },
};

export function hasUserPermission(
  user: UserPublic | null,
  rbac: RbacConfig,
  permission: string,
): boolean {
  if (!user) return false;
  if (user.permissions && user.permissions.length > 0) {
    return user.permissions.includes(permission);
  }
  return rbac.role_permissions[user.role]?.includes(permission) ?? false;
}

export function getHomeRouteForRole(role: Role | string, rbac: RbacConfig): string {
  return rbac.role_home_routes[role] ?? "/";
}

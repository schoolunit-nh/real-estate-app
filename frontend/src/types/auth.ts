export type Role = "admin" | "landlord" | "agent" | "customer";

export interface UserSummary {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  role: Role;
  agency_name?: string | null;
  is_verified_partner: boolean;
  avatar_url?: string | null;
}

export interface UserPublic extends UserSummary {
  bio: string;
  is_active: boolean;
  is_suspended?: boolean;
  notify_email?: boolean;
  notify_push?: boolean;
  notify_deals?: boolean;
  notify_inspections?: boolean;
  notify_marketing?: boolean;
  created_at: string;
  permissions: string[];
  home_route: string;
}

export interface NotificationPreferences {
  notify_email: boolean;
  notify_push: boolean;
  notify_deals: boolean;
  notify_inspections: boolean;
  notify_marketing: boolean;
}

export type UserStatusFilter = "active" | "inactive" | "suspended" | "verified" | "unverified";

export interface UserPage {
  items: UserPublic[];
  total: number;
  limit: number;
  offset: number;
}

export interface RbacRoleMeta {
  key: Role;
  label: string;
  description: string;
}

export interface RbacPermissionMeta {
  key: string;
  label: string;
  category: string;
}

export interface RbacConfig {
  roles: RbacRoleMeta[];
  permissions_catalog: RbacPermissionMeta[];
  role_permissions: Record<string, string[]>;
  role_home_routes: Record<string, string>;
}

export interface AuthResponse {
  token: string;
  user: UserPublic;
}

export interface RegisterPayload {
  name: string;
  email: string;
  phone: string;
  password: string;
  role: "landlord" | "agent" | "customer";
  agency_name?: string;
}

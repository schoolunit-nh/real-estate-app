import type { AuthResponse, RbacConfig, RegisterPayload, UserPublic } from "../../types";
import { apiRequest } from "./client";

export const authApi = {
  getRbac: () => apiRequest<RbacConfig>("/api/auth/rbac"),
  login: (email: string, password: string) =>
    apiRequest<AuthResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  register: (payload: RegisterPayload) =>
    apiRequest<AuthResponse>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  me: () => apiRequest<UserPublic>("/api/auth/me"),
  updateMe: (payload: {
    name?: string;
    phone?: string;
    bio?: string;
    agency_name?: string;
    avatar_url?: string;
  }) =>
    apiRequest<UserPublic>("/api/auth/me", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  changePassword: (payload: { current_password: string; new_password: string }) =>
    apiRequest<void>("/api/auth/change-password", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  logout: () => apiRequest<void>("/api/auth/logout", { method: "POST" }),
};

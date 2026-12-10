import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { ApiError, authApi, getToken, notificationsApi, setToken } from "./api";
import { clearSavedFcmToken, getSavedFcmToken } from "./firebase-push";
import { clearPendingAction } from "./pending-action";
import { FALLBACK_RBAC, getHomeRouteForRole, hasUserPermission } from "./permissions";
import type { RbacConfig, RegisterPayload, UserPublic } from "../types";

interface AuthContextValue {
  user: UserPublic | null;
  rbac: RbacConfig;
  loading: boolean;
  hasPermission: (permission: string) => boolean;
  homeRoute: string;
  login: (email: string, password: string) => Promise<UserPublic>;
  register: (payload: RegisterPayload) => Promise<UserPublic>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserPublic | null>(null);
  const [rbac, setRbac] = useState<RbacConfig>(FALLBACK_RBAC);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    const token = getToken();
    if (!token) {
      setUser(null);
      return;
    }
    try {
      const me = await authApi.me();
      setUser(me);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setToken(null);
        setUser(null);
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      authApi.getRbac().then((cfg) => {
        if (active) setRbac(cfg);
      }),
      refreshUser(),
    ]).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [refreshUser]);

  const login = useCallback(async (email: string, password: string) => {
    const { token, user: loggedIn } = await authApi.login(email, password);
    setToken(token);
    setUser(loggedIn);
    return loggedIn;
  }, []);

  const register = useCallback(async (payload: RegisterPayload) => {
    const { token, user: created } = await authApi.register(payload);
    setToken(token);
    setUser(created);
    return created;
  }, []);

  const logout = useCallback(() => {
    const fcmToken = getSavedFcmToken();
    if (getToken()) {
      if (fcmToken) {
        notificationsApi.unregisterPushToken(fcmToken).catch(() => {});
        clearSavedFcmToken();
      }
      authApi.logout().catch(() => {});
    }
    clearPendingAction();
    setToken(null);
    setUser(null);
  }, []);

  const hasPermission = useCallback(
    (permission: string) => hasUserPermission(user, rbac, permission),
    [user, rbac],
  );

  const homeRoute = user ? user.home_route || getHomeRouteForRole(user.role, rbac) : "/";

  return (
    <AuthContext.Provider
      value={{
        user,
        rbac,
        loading,
        hasPermission,
        homeRoute,
        login,
        register,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}

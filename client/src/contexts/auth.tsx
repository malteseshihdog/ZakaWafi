import { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import type { PublicUser } from "@shared/schema";

interface AuthContextValue {
  user: PublicUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  requestMagicLink: (email: string) => Promise<{ magicUrl: string; message: string }>;
  refetchUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [loading, setLoading] = useState(true);
  const isLoggedOut = useRef(false);

  const refetchUser = useCallback(async () => {
    if (isLoggedOut.current) return;
    try {
      const r = await fetch("/api/auth/me", { credentials: "include" });
      if (!r.ok) return;
      const d = await r.json();
      setUser(d.user || null);
    } catch {
      // Network error — keep current user state, don't log out
    }
  }, []);

  useEffect(() => {
    refetchUser().finally(() => setLoading(false));
    const interval = setInterval(refetchUser, 60000);
    return () => clearInterval(interval);
  }, [refetchUser]);

  const login = async (email: string, password: string) => {
    const r = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
      credentials: "include",
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || "Login failed");
    isLoggedOut.current = false;
    setUser(d.user);
  };

  const register = async (email: string, username: string, password: string) => {
    const r = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, username, password }),
      credentials: "include",
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || "Registration failed");
    isLoggedOut.current = false;
    setUser(d.user);
  };

  const logout = async () => {
    isLoggedOut.current = true;
    await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
    setUser(null);
  };

  const requestMagicLink = async (email: string) => {
    const r = await fetch("/api/auth/magic-link", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
      credentials: "include",
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || "Failed to generate magic link");
    return { magicUrl: d.magicUrl, message: d.message };
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, requestMagicLink, refetchUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

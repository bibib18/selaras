import React, { createContext, useContext, useState } from "react";
import { apiFetch, setAuthToken } from "../lib/api";

export type UserRole = "admin" | "petugas" | "rumah_sakit" | "pendonor";

export interface AuthUser {
  id: number;
  role: UserRole;
  nama: string;
  email: string | null;
  telepon: string;
  pmi_unit_id: number | null;
  jabatan: string | null;
  hospital_id: number | null;
  default_pmi_unit_id: number | null;
  pmi_unit_name?: string | null;
  hospital_name?: string | null;
  permissions: string[];
}

interface AuthContextValue {
  user: AuthUser | null;
  login: (identifier: string, password: string) => Promise<AuthUser>;
  registerPendonor: (payload: {
    nama: string;
    telepon: string;
    email?: string;
    password: string;
    golongan_darah?: string;
    jenis_kelamin?: "L" | "P";
  }) => Promise<AuthUser>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);

  async function login(identifier: string, password: string) {
    const res = await apiFetch<{ token: string; user: AuthUser }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ identifier, password }),
    });
    setAuthToken(res.token);
    setUser(res.user);
    return res.user;
  }

  async function registerPendonor(payload: {
    nama: string;
    telepon: string;
    email?: string;
    password: string;
    golongan_darah?: string;
    jenis_kelamin?: "L" | "P";
  }) {
    const res = await apiFetch<{ token: string; user: AuthUser }>("/auth/register-pendonor", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    setAuthToken(res.token);
    setUser(res.user);
    return res.user;
  }

  function logout() {
    setAuthToken(null);
    setUser(null);
  }

  async function refreshUser() {
    const res = await apiFetch<{ user: AuthUser }>("/auth/me");
    setUser(res.user);
  }

  return (
    <AuthContext.Provider value={{ user, login, registerPendonor, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth harus digunakan di dalam AuthProvider");
  return ctx;
}

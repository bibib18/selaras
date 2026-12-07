import React, { useEffect, useState } from "react";
import { useAuth, type UserRole } from "../../context/AuthContext";
import { apiFetch, formatDateID } from "../../lib/api";
import selarasLogo from "../../assets/images/selaras_logo.jpg";
import {
  LayoutDashboard,
  Users,
  Building2,
  Hospital,
  HeartHandshake,
  QrCode,
  ThermometerSnowflake,
  Droplets,
  ClipboardList,
  Truck,
  ReceiptText,
  FileBarChart2,
  BrainCircuit,
  ShieldAlert,
  Settings,
  Bell,
  CalendarHeart,
  Stethoscope,
  Syringe,
  FlaskConical,
  Newspaper,
  History,
  BookOpen,
  ClipboardCheck,
  UserRound,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
  Menu,
  X,
  CheckCheck,
} from "lucide-react";

export type NavItem = {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
};

export const ROLE_NAV: Record<UserRole, NavItem[]> = {
  admin: [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "users", label: "Manajemen Pengguna", icon: Users },
    { id: "pmi-units", label: "Data PMI / UTD", icon: Building2 },
    { id: "hospitals", label: "Data Rumah Sakit", icon: Hospital },
    { id: "donors", label: "Data Pendonor", icon: HeartHandshake },
    { id: "traceability", label: "Blood Traceability", icon: QrCode },
    { id: "cold-chain", label: "Cold Chain", icon: ThermometerSnowflake },
    { id: "inventory", label: "Inventaris Darah", icon: Droplets },
    { id: "requests", label: "Permintaan Darah", icon: ClipboardList },
    { id: "distributions", label: "Distribusi", icon: Truck },
    { id: "bppd", label: "BPPD", icon: ReceiptText },
    { id: "reports", label: "Laporan & Analitik", icon: FileBarChart2 },
    { id: "ai", label: "AI Assistant", icon: BrainCircuit },
    { id: "audit", label: "Audit Log", icon: ShieldAlert },
    { id: "settings", label: "Pengaturan", icon: Settings },
  ],
  petugas: [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "donors", label: "Data Pendonor", icon: Users },
    { id: "pmi-events", label: "Kegiatan Donor", icon: CalendarHeart },
    { id: "pmi-checkin", label: "Wawancara Dokter", icon: Stethoscope },
    { id: "pmi-aftap", label: "Petugas Aftap", icon: Syringe },
    { id: "pmi-lab", label: "Pemeriksaan & Olah", icon: FlaskConical },
    { id: "inventory", label: "Inventaris Darah", icon: Droplets },
    { id: "traceability", label: "Blood Traceability", icon: QrCode },
    { id: "cold-chain", label: "Cold Chain", icon: ThermometerSnowflake },
    { id: "requests", label: "Permintaan Darah", icon: ClipboardList },
    { id: "distributions", label: "Distribusi", icon: Truck },
    { id: "bppd", label: "BPPD & Pembayaran", icon: ReceiptText },
    { id: "pmi-news", label: "Berita PMI", icon: Newspaper },
    { id: "reports", label: "Laporan", icon: FileBarChart2 },
    { id: "ai", label: "AI Assistant", icon: BrainCircuit },
    { id: "notifications", label: "Notifikasi", icon: Bell },
  ],
  rumah_sakit: [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "inventory", label: "Ketersediaan Darah", icon: Droplets },
    { id: "requests", label: "Permintaan Darah", icon: ClipboardList },
    { id: "traceability", label: "Blood Traceability", icon: QrCode },
    { id: "distributions", label: "Distribusi Masuk", icon: Truck },
    { id: "bppd", label: "BPPD & Pembayaran", icon: ReceiptText },
    { id: "reports", label: "Laporan", icon: FileBarChart2 },
    { id: "ai", label: "AI Assistant", icon: BrainCircuit },
    { id: "notifications", label: "Notifikasi", icon: Bell },
    { id: "profile", label: "Profil", icon: UserRound },
  ],
  pendonor: [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "donor-profile", label: "Profil Saya", icon: UserRound },
    { id: "donor-history", label: "Riwayat Donor", icon: History },
    { id: "donor-events", label: "Jadwal & Kegiatan", icon: CalendarHeart },
    { id: "donor-syarat", label: "Persyaratan Donor", icon: ClipboardCheck },
    { id: "donor-edukasi", label: "Edukasi", icon: BookOpen },
    { id: "donor-komunitas", label: "Komunitas", icon: HeartHandshake },
    { id: "ai", label: "AI Assistant", icon: BrainCircuit },
    { id: "notifications", label: "Notifikasi", icon: Bell },
  ],
};

const ROLE_TITLES: Record<UserRole, string> = {
  admin: "Super Admin",
  petugas: "PMI / UTD",
  rumah_sakit: "Rumah Sakit",
  pendonor: "Pendonor",
};

export function AppShell({
  activeTab,
  onSelectTab,
  children,
}: {
  activeTab: string;
  onSelectTab: (tab: string) => void;
  children: React.ReactNode;
}) {
  const { user, logout } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  async function loadNotifications() {
    try {
      const res = await apiFetch<{ notifications: any[]; unreadCount: number }>("/notifications");
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
    } catch {
      // silent polling failure
    }
  }

  useEffect(() => {
    loadNotifications();
    const timer = setInterval(loadNotifications, 20000);
    return () => clearInterval(timer);
  }, []);

  if (!user) return null;
  const navItems = ROLE_NAV[user.role];
  const currentItem = navItems.find((n) => n.id === activeTab) || navItems[0];

  async function handleReadAll() {
    await apiFetch("/notifications/read-all", { method: "POST" });
    loadNotifications();
  }

  async function handleReadOne(id: number) {
    await apiFetch(`/notifications/${id}/read`, { method: "PATCH" });
    loadNotifications();
  }

  return (
    <div className="flex min-h-screen bg-[#F5F5F3] text-[#343A40]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden shrink-0 flex-col border-r border-[#E5E5E2] bg-white transition-all duration-150 lg:flex ${
          collapsed ? "w-[72px]" : "w-[260px]"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-[#E5E5E2] px-4">
          {!collapsed && (
            <div className="flex items-center gap-2.5">
              <img
                src={selarasLogo}
                alt="SELARAS+"
                className="h-8 w-8 rounded-lg object-contain"
              />
              <span className="font-display text-lg font-bold tracking-tight text-[#B8202D]">SELARAS+</span>
            </div>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? "Buka sidebar" : "Ciutkan sidebar"}
            className="rounded-md p-1.5 text-[#73777D] hover:bg-[#F5F5F3] hover:text-[#343A40]"
          >
            {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
          </button>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-2.5 py-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                title={collapsed ? item.label : undefined}
                className={`flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm font-medium transition-colors ${
                  active
                    ? "bg-[#FBEAEC] text-[#8F1725]"
                    : "text-[#73777D] hover:bg-[#F5F5F3] hover:text-[#343A40]"
                }`}
              >
                <Icon className="size-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#E5E5E2] p-3">
          {!collapsed && (
            <div className="mb-2 px-2">
              <p className="truncate text-xs font-semibold text-[#343A40]">{user.nama}</p>
              <p className="truncate text-[11px] text-[#73777D]">
                {ROLE_TITLES[user.role]}
                {user.pmi_unit_name ? ` · ${user.pmi_unit_name}` : ""}
                {user.hospital_name ? ` · ${user.hospital_name}` : ""}
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={logout}
            className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium text-[#73777D] hover:bg-[#FBEAEC] hover:text-[#8F1725]"
          >
            <LogOut className="size-4 shrink-0" />
            {!collapsed && <span>Keluar</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/30" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 flex w-64 flex-col bg-white">
            <div className="flex h-14 items-center justify-between border-b border-[#E5E5E2] px-4">
              <div className="flex items-center gap-2.5">
                <img
                  src={selarasLogo}
                  alt="SELARAS+"
                  className="h-7 w-7 rounded-lg object-contain"
                />
                <span className="font-display text-lg font-bold text-[#B8202D]">SELARAS+</span>
              </div>
              <button type="button" onClick={() => setMobileOpen(false)} className="p-1 text-[#73777D]">
                <X className="size-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-0.5 overflow-y-auto p-3">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectTab(item.id);
                      setMobileOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium ${
                      active ? "bg-[#FBEAEC] text-[#8F1725]" : "text-[#73777D] hover:bg-[#F5F5F3]"
                    }`}
                  >
                    <Icon className="size-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-[#E5E5E2] p-3">
              <button
                type="button"
                onClick={logout}
                className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-xs font-medium text-[#8F1725] hover:bg-[#FBEAEC]"
              >
                <LogOut className="size-4" /> Keluar
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-[#E5E5E2] bg-white px-4 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-md p-1.5 text-[#73777D] hover:bg-[#F5F5F3] lg:hidden"
              aria-label="Buka menu navigasi"
            >
              <Menu className="size-5" />
            </button>
            <div className="flex items-center gap-2 text-sm">
              <span className="text-[#73777D]">{ROLE_TITLES[user.role]}</span>
              <span className="text-[#E5E5E2]">/</span>
              <h1 className="font-semibold text-[#343A40]">{currentItem?.label}</h1>
            </div>
          </div>

          <div className="relative flex items-center gap-4">
            <button
              type="button"
              onClick={() => {
                setNotifOpen((v) => !v);
                loadNotifications();
              }}
              aria-label="Notifikasi"
              className="relative rounded-md border border-[#E5E5E2] bg-white p-2 text-[#343A40] hover:bg-[#F5F5F3]"
            >
              <Bell className="size-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#B8202D] px-1 font-mono-tabular text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </button>

            <div className="hidden text-right sm:block">
              <p className="text-xs font-semibold text-[#343A40]">{user.nama}</p>
              <p className="text-[11px] text-[#73777D]">{user.email || user.telepon}</p>
            </div>

            {notifOpen && (
              <div className="absolute top-12 right-0 z-50 w-80 rounded-lg border border-[#E5E5E2] bg-white shadow-lg sm:w-96">
                <div className="flex items-center justify-between border-b border-[#E5E5E2] px-4 py-3">
                  <span className="text-xs font-semibold text-[#343A40]">Pusat Notifikasi ({unreadCount} belum dibaca)</span>
                  <button
                    type="button"
                    onClick={handleReadAll}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#B8202D] hover:underline"
                  >
                    <CheckCheck className="size-3.5" /> Tandai semua dibaca
                  </button>
                </div>
                <div className="max-h-80 divide-y divide-[#E5E5E2] overflow-y-auto">
                  {notifications.length === 0 ? (
                    <p className="p-4 text-center text-xs text-[#73777D]">Belum ada notifikasi.</p>
                  ) : (
                    notifications.slice(0, 8).map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => handleReadOne(n.id)}
                        className={`block w-full px-4 py-3 text-left transition-colors hover:bg-[#F5F5F3] ${
                          n.is_read ? "bg-white" : "bg-[#FBEAEC]/40"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-semibold text-[#343A40]">{n.title}</p>
                          {!n.is_read && <span className="text-[10px] font-semibold text-[#B8202D]">Baru</span>}
                        </div>
                        <p className="mt-1 text-xs text-[#73777D]">{n.message}</p>
                        <p className="mt-1 font-mono-tabular text-[10px] text-[#73777D]">{formatDateID(n.created_at, true)}</p>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 p-4 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
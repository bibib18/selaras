import { useEffect, useState } from "react";
import { apiFetch, exportTableReportPdf, exportToExcel, formatDateID, formatRupiah } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { StatusBadge } from "../components/ui/StatusBadge";
import { GOLONGAN_DARAH, KOMPONEN_DARAH } from "../shared/blood";
import { Download, FileSpreadsheet, Printer } from "lucide-react";

// ================= REPORTS & ANALYTICS =================
export function ReportsPage() {
  const [repTab, setRepTab] = useState<"operational" | "financial">("operational");
  const [gol, setGol] = useState("ALL");
  const [komp, setKomp] = useState("ALL");
  const [opData, setOpData] = useState<any>(null);
  const [finData, setFinData] = useState<any>(null);

  async function loadReports() {
    const params = new URLSearchParams();
    if (gol !== "ALL") params.set("golongan", gol);
    if (komp !== "ALL") params.set("komponen", komp);
    const [op, fin] = await Promise.all([
      apiFetch(`/reports/operational?${params.toString()}`),
      apiFetch("/reports/financial"),
    ]);
    setOpData(op);
    setFinData(fin);
  }

  useEffect(() => {
    loadReports().catch(() => {});
  }, [gol, komp]);

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-lg border border-[#E5E5E2] bg-white p-1">
          <button
            type="button"
            onClick={() => setRepTab("operational")}
            className={`rounded-md px-3 py-1.5 text-xs font-medium ${repTab === "operational" ? "bg-[#B8202D] text-white" : "text-[#73777D]"}`}
          >
            Laporan Operasional
          </button>
          <button
            type="button"
            onClick={() => setRepTab("financial")}
            className={`rounded-md px-3 py-1.5 text-xs font-medium ${repTab === "financial" ? "bg-[#B8202D] text-white" : "text-[#73777D]"}`}
          >
            Laporan Keuangan BPPD
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {repTab === "operational" && (
            <>
              <select value={gol} onChange={(e) => setGol(e.target.value)} className="h-9 rounded-md border border-[#E5E5E2] bg-white px-2.5 text-xs">
                <option value="ALL">Semua Golongan</option>
                {GOLONGAN_DARAH.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
              <select value={komp} onChange={(e) => setKomp(e.target.value)} className="h-9 rounded-md border border-[#E5E5E2] bg-white px-2.5 text-xs">
                <option value="ALL">Semua Komponen</option>
                {KOMPONEN_DARAH.map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              if (repTab === "operational") {
                exportToExcel("laporan-operasional-selaras", [
                  { name: "Stok Darah", rows: opData?.stockReport || [] },
                  { name: "Permintaan RS", rows: opData?.requestsReport || [] },
                  { name: "Kegiatan Donor", rows: opData?.eventsReport || [] },
                ]);
              } else {
                exportToExcel("laporan-keuangan-bppd-selaras", [
                  { name: "Ledger BPPD", rows: finData?.ledger || [] },
                  { name: "Per Metode", rows: finData?.byMethod || [] },
                ]);
              }
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#E5E5E2] bg-white px-3 text-xs font-medium text-[#343A40] hover:bg-[#F5F5F3]"
          >
            <FileSpreadsheet className="size-3.5 text-[#527A63]" /> Ekspor Excel
          </button>
          <button
            type="button"
            onClick={() => {
              if (repTab === "operational") {
                exportTableReportPdf(
                  "Laporan Operasional Stok & Permintaan",
                  "Data Aktual SQLite SELARAS+",
                  ["Unit PMI", "Gol", "Komponen", "Status", "Jumlah"],
                  (opData?.stockReport || []).map((r: any) => [r.pmi_unit_name, r.golongan_darah, r.komponen_darah, r.status, r.jumlah]),
                  "laporan-operasional-selaras"
                );
              } else {
                exportTableReportPdf(
                  "Laporan Keuangan BPPD",
                  "Rekap Tagihan Pengganti Pengolahan Darah",
                  ["No. Invoice", "Permintaan", "Rumah Sakit", "Total", "Status"],
                  (finData?.ledger || []).map((l: any) => [l.invoice_number, l.request_number, l.hospital_name, formatRupiah(l.total_amount), l.status]),
                  "laporan-keuangan-bppd"
                );
              }
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#E5E5E2] bg-white px-3 text-xs font-medium text-[#343A40] hover:bg-[#F5F5F3]"
          >
            <Download className="size-3.5 text-[#B8202D]" /> Ekspor PDF
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#343A40] px-3 text-xs font-medium text-white"
          >
            <Printer className="size-3.5" /> Cetak
          </button>
        </div>
      </div>

      {repTab === "operational" ? (
        <div className="space-y-6">
          <div className="rounded-lg border border-[#E5E5E2] bg-white p-5">
            <h2 className="text-sm font-semibold text-[#343A40]">Laporan Stok & Status Kantong Darah</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E5E5E2] text-[#73777D]">
                  <tr>
                    <th className="py-2 pr-3">Unit PMI</th>
                    <th className="py-2 pr-3">Golongan</th>
                    <th className="py-2 pr-3">Komponen</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 text-right">Jumlah Kantong</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E2]">
                  {(opData?.stockReport || []).map((r: any, idx: number) => (
                    <tr key={idx}>
                      <td className="py-2 pr-3 font-medium">{r.pmi_unit_name}</td>
                      <td className="py-2 pr-3 font-mono-tabular font-semibold">{r.golongan_darah}</td>
                      <td className="py-2 pr-3 font-mono-tabular">{r.komponen_darah}</td>
                      <td className="py-2 pr-3"><StatusBadge status={r.status} /></td>
                      <td className="py-2 text-right font-mono-tabular font-semibold">{r.jumlah}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-lg border border-[#E5E5E2] bg-white p-5">
            <h2 className="text-sm font-semibold text-[#343A40]">Laporan Permintaan Darah Rumah Sakit</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E5E5E2] text-[#73777D]">
                  <tr>
                    <th className="py-2 pr-3">Nomor</th>
                    <th className="py-2 pr-3">Rumah Sakit</th>
                    <th className="py-2 pr-3">Unit PMI</th>
                    <th className="py-2 pr-3">Urgensi</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 text-right">Tanggal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E2]">
                  {(opData?.requestsReport || []).map((r: any, idx: number) => (
                    <tr key={idx}>
                      <td className="py-2 pr-3 font-mono-tabular font-semibold">{r.request_number}</td>
                      <td className="py-2 pr-3">{r.hospital_name}</td>
                      <td className="py-2 pr-3">{r.pmi_unit_name}</td>
                      <td className="py-2 pr-3"><StatusBadge status={r.urgensi} /></td>
                      <td className="py-2 pr-3"><StatusBadge status={r.status} /></td>
                      <td className="py-2 text-right font-mono-tabular">{formatDateID(r.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <div className="rounded-lg border border-[#E5E5E2] bg-white p-4">
              <p className="text-xs text-[#73777D]">Total Tagihan BPPD</p>
              <p className="mt-1 font-mono-tabular text-xl font-bold">{formatRupiah(finData?.summary?.total_billed)}</p>
            </div>
            <div className="rounded-lg border border-[#E5E5E2] bg-white p-4">
              <p className="text-xs text-[#73777D]">Pembayaran Berhasil</p>
              <p className="mt-1 font-mono-tabular text-xl font-bold text-[#527A63]">{formatRupiah(finData?.summary?.total_settled)}</p>
            </div>
            <div className="rounded-lg border border-[#E5E5E2] bg-white p-4">
              <p className="text-xs text-[#73777D]">Tagihan Pending</p>
              <p className="mt-1 font-mono-tabular text-xl font-bold text-[#9A6E1C]">{formatRupiah(finData?.summary?.total_pending)}</p>
            </div>
            <div className="rounded-lg border border-[#E5E5E2] bg-white p-4">
              <p className="text-xs text-[#73777D]">Tagihan Gagal / Expire</p>
              <p className="mt-1 font-mono-tabular text-xl font-bold text-[#8F1725]">{formatRupiah(finData?.summary?.total_failed)}</p>
            </div>
          </div>

          <div className="rounded-lg border border-[#E5E5E2] bg-white p-5">
            <h2 className="text-sm font-semibold text-[#343A40]">Buku Besar Transaksi BPPD</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E5E5E2] text-[#73777D]">
                  <tr>
                    <th className="py-2 pr-3">No. Invoice</th>
                    <th className="py-2 pr-3">Rumah Sakit</th>
                    <th className="py-2 pr-3">Unit PMI</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 text-right">Nominal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E2]">
                  {(finData?.ledger || []).map((l: any, idx: number) => (
                    <tr key={idx}>
                      <td className="py-2.5 pr-3 font-mono-tabular font-semibold">{l.invoice_number}</td>
                      <td className="py-2.5 pr-3">{l.hospital_name}</td>
                      <td className="py-2.5 pr-3">{l.pmi_unit_name}</td>
                      <td className="py-2.5 pr-3"><StatusBadge status={l.status} /></td>
                      <td className="py-2.5 text-right font-mono-tabular font-semibold">{formatRupiah(l.total_amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ================= SUPER ADMIN MANAGEMENT PAGES =================
export function AdminManagementPage({ tab }: { tab: string }) {
  const [users, setUsers] = useState<any[]>([]);
  const [orgs, setOrgs] = useState<{ pmiUnits: any[]; hospitals: any[] }>({ pmiUnits: [], hospitals: [] });
  const [auditData, setAuditData] = useState<any>(null);
  const [settings, setSettings] = useState<any[]>([]);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // New user form
  const [uRole, setURole] = useState("petugas");
  const [uNama, setUNama] = useState("");
  const [uEmail, setUEmail] = useState("");
  const [uTelp, setUTelp] = useState("");
  const [uPass, setUPass] = useState("password123");
  const [uUnitId, setUUnitId] = useState("1");
  const [uHospId, setUHospId] = useState("1");

  // New org form
  const [orgKode, setOrgKode] = useState("");
  const [orgNama, setOrgNama] = useState("");
  const [orgKota, setOrgKota] = useState("");

  async function load() {
    setErr("");
    if (tab === "users") {
      const [uRes, oRes] = await Promise.all([apiFetch<{ users: any[] }>("/admin/users"), apiFetch<any>("/admin/organizations")]);
      setUsers(uRes.users);
      setOrgs(oRes);
    } else if (tab === "pmi-units" || tab === "hospitals") {
      const oRes = await apiFetch<any>("/admin/organizations");
      setOrgs(oRes);
    } else if (tab === "audit") {
      const aRes = await apiFetch("/admin/audit-logs");
      setAuditData(aRes);
    } else if (tab === "settings") {
      const sRes = await apiFetch<{ settings: any[] }>("/admin/settings");
      setSettings(sRes.settings);
    }
  }

  useEffect(() => {
    load().catch((e) => setErr(e.message));
  }, [tab]);

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    setErr("");
    try {
      await apiFetch("/admin/users", {
        method: "POST",
        body: JSON.stringify({
          role: uRole,
          nama: uNama,
          email: uEmail,
          telepon: uTelp,
          password: uPass,
          pmi_unit_id: uRole === "petugas" ? Number(uUnitId) : null,
          hospital_id: uRole === "rumah_sakit" ? Number(uHospId) : null,
        }),
      });
      setUNama("");
      setUEmail("");
      setUTelp("");
      setMsg("Pengguna baru berhasil ditambahkan.");
      load();
    } catch (e2) {
      setErr((e2 as Error).message);
    }
  }

  async function handleCreateOrg(e: React.FormEvent, type: "pmi-units" | "hospitals") {
    e.preventDefault();
    setMsg("");
    setErr("");
    try {
      await apiFetch(`/admin/${type}`, {
        method: "POST",
        body: JSON.stringify({ kode: orgKode, nama: orgNama, kota: orgKota }),
      });
      setOrgKode("");
      setOrgNama("");
      setOrgKota("");
      setMsg("Data organisasi berhasil disimpan.");
      load();
    } catch (e2) {
      setErr((e2 as Error).message);
    }
  }

  return (
    <div className="space-y-6">
      {msg && <div className="rounded-md border border-[#D3E3D8] bg-[#EEF4F0] px-4 py-2.5 text-xs text-[#527A63]">{msg}</div>}
      {err && <div className="rounded-md border border-[#F2C7CE] bg-[#FBEAEC] px-4 py-2.5 text-xs text-[#8F1725]">{err}</div>}

      {tab === "users" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form onSubmit={handleCreateUser} className="rounded-lg border border-[#E5E5E2] bg-white p-5 lg:col-span-4">
            <h2 className="text-sm font-semibold text-[#343A40]">Tambah Pengguna Baru</h2>
            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-medium">Role</label>
                <select value={uRole} onChange={(e) => setURole(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] bg-white px-2">
                  <option value="petugas">PMI / UTD</option>
                  <option value="rumah_sakit">Rumah Sakit</option>
                  <option value="admin">Super Admin</option>
                  <option value="pendonor">Pendonor</option>
                </select>
              </div>
              {uRole === "petugas" && (
                <div>
                  <label className="block font-medium">Unit PMI / UTD</label>
                  <select value={uUnitId} onChange={(e) => setUUnitId(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] bg-white px-2">
                    {orgs.pmiUnits.map((u) => <option key={u.id} value={u.id}>{u.nama}</option>)}
                  </select>
                </div>
              )}
              {uRole === "rumah_sakit" && (
                <div>
                  <label className="block font-medium">Rumah Sakit</label>
                  <select value={uHospId} onChange={(e) => setUHospId(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] bg-white px-2">
                    {orgs.hospitals.map((h) => <option key={h.id} value={h.id}>{h.nama}</option>)}
                  </select>
                </div>
              )}
              <div>
                <label className="block font-medium">Nama</label>
                <input required value={uNama} onChange={(e) => setUNama(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-3" />
              </div>
              <div>
                <label className="block font-medium">Email</label>
                <input type="email" required value={uEmail} onChange={(e) => setUEmail(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-3" />
              </div>
              <div>
                <label className="block font-medium">Telepon</label>
                <input required value={uTelp} onChange={(e) => setUTelp(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-3" />
              </div>
              <div>
                <label className="block font-medium">Password Awal</label>
                <input type="password" required value={uPass} onChange={(e) => setUPass(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-3" />
              </div>
              <button type="submit" className="h-9 w-full rounded-md bg-[#B8202D] font-medium text-white hover:bg-[#8F1725]">
                Buat Akun
              </button>
            </div>
          </form>

          <div className="rounded-lg border border-[#E5E5E2] bg-white p-5 lg:col-span-8">
            <h2 className="text-sm font-semibold text-[#343A40]">Daftar Pengguna Terdaftar ({users.length})</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E5E5E2] text-[#73777D]">
                  <tr>
                    <th className="py-2 pr-2">Nama</th>
                    <th className="py-2 pr-2">Role & Organisasi</th>
                    <th className="py-2 pr-2">Status</th>
                    <th className="py-2 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E2]">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="py-2.5 pr-2">
                        <p className="font-semibold text-[#343A40]">{u.nama}</p>
                        <p className="font-mono-tabular text-[11px] text-[#73777D]">{u.email || u.telepon}</p>
                      </td>
                      <td className="py-2.5 pr-2">
                        <p className="font-medium uppercase">{u.role}</p>
                        <p className="text-[11px] text-[#73777D]">{u.pmi_unit_name || u.hospital_name || "—"}</p>
                      </td>
                      <td className="py-2.5 pr-2">
                        <StatusBadge status={u.is_active ? "aktif" : "failed"} label={u.is_active ? "Aktif" : "Nonaktif"} />
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => apiFetch(`/admin/users/${u.id}/toggle`, { method: "PATCH" }).then(load)}
                          className="text-xs font-medium text-[#B8202D] hover:underline"
                        >
                          {u.is_active ? "Nonaktifkan" : "Aktifkan"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {(tab === "pmi-units" || tab === "hospitals") && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form onSubmit={(e) => handleCreateOrg(e, tab === "pmi-units" ? "pmi-units" : "hospitals")} className="rounded-lg border border-[#E5E5E2] bg-white p-5 lg:col-span-4">
            <h2 className="text-sm font-semibold text-[#343A40]">
              Tambah {tab === "pmi-units" ? "Unit PMI / UTD" : "Rumah Sakit Mitra"}
            </h2>
            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-medium">Kode Unit</label>
                <input required value={orgKode} onChange={(e) => setOrgKode(e.target.value)} placeholder={tab === "pmi-units" ? "UTD-SMD-04" : "RS-MITRA-04"} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-3 font-mono-tabular" />
              </div>
              <div>
                <label className="block font-medium">Nama Resmi</label>
                <input required value={orgNama} onChange={(e) => setOrgNama(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-3" />
              </div>
              <div>
                <label className="block font-medium">Kota</label>
                <input required value={orgKota} onChange={(e) => setOrgKota(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-3" />
              </div>
              <button type="submit" className="h-9 w-full rounded-md bg-[#B8202D] font-medium text-white hover:bg-[#8F1725]">
                Simpan Unit
              </button>
            </div>
          </form>

          <div className="rounded-lg border border-[#E5E5E2] bg-white p-5 lg:col-span-8">
            <h2 className="text-sm font-semibold text-[#343A40]">
              Daftar {tab === "pmi-units" ? "Unit PMI / UTD" : "Rumah Sakit Mitra"}
            </h2>
            <div className="mt-3 divide-y divide-[#E5E5E2]">
              {(tab === "pmi-units" ? orgs.pmiUnits : orgs.hospitals).map((o: any) => (
                <div key={o.id} className="flex items-center justify-between py-3 text-xs">
                  <div>
                    <p className="font-semibold text-[#343A40]">{o.nama}</p>
                    <p className="text-[#73777D]">{o.kota} · {o.alamat || "Alamat belum dilengkapi"}</p>
                  </div>
                  <span className="font-mono-tabular font-semibold text-[#B8202D]">{o.kode}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "audit" && (
        <div className="space-y-6">
          <div className="rounded-lg border border-[#E5E5E2] bg-white p-5">
            <h2 className="text-sm font-semibold text-[#343A40]">Audit Trail Sistem (Tidak Dapat Diubah)</h2>
            <div className="mt-3 max-h-96 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E5E5E2] text-[#73777D]">
                  <tr>
                    <th className="py-2 pr-3">Waktu</th>
                    <th className="py-2 pr-3">Aktor</th>
                    <th className="py-2 pr-3">Aksi</th>
                    <th className="py-2 pr-3">Entitas</th>
                    <th className="py-2">Catatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E2]">
                  {(auditData?.auditLogs || []).map((a: any) => (
                    <tr key={a.id}>
                      <td className="py-2 pr-3 font-mono-tabular text-[#73777D]">{formatDateID(a.created_at, true)}</td>
                      <td className="py-2 pr-3">{a.actor_name} ({a.actor_role})</td>
                      <td className="py-2 pr-3 font-mono-tabular font-semibold">{a.action}</td>
                      <td className="py-2 pr-3 font-mono-tabular">{a.entity_type} #{a.entity_id}</td>
                      <td className="py-2 text-[#73777D]">{a.notes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === "settings" && (
        <div className="rounded-lg border border-[#E5E5E2] bg-white p-5">
          <h2 className="text-sm font-semibold text-[#343A40]">Konfigurasi Sistem & Standar Operasional</h2>
          <div className="mt-4 divide-y divide-[#E5E5E2]">
            {settings.map((st) => (
              <div key={st.key} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                <div>
                  <p className="font-semibold text-[#343A40]">{st.label}</p>
                  <p className="font-mono-tabular text-[11px] text-[#73777D]">{st.category} · {st.key}</p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    defaultValue={st.value}
                    onBlur={(e) => {
                      if (e.target.value !== st.value) {
                        apiFetch("/admin/settings", { method: "PUT", body: JSON.stringify({ key: st.key, value: e.target.value }) })
                          .then(() => setMsg(`Pengaturan '${st.label}' disimpan.`))
                          .catch((err2) => setErr(err2.message));
                      }
                    }}
                    className="h-8 w-36 rounded border border-[#E5E5E2] px-2 font-mono-tabular text-xs"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function NotificationsAndProfilePage({ tab }: { tab: string }) {
  const { user, refreshUser } = useAuth();
  const [notifs, setNotifs] = useState<any[]>([]);
  const [nama, setNama] = useState(user?.nama || "");
  const [email, setEmail] = useState(user?.email || "");
  const [telepon, setTelepon] = useState(user?.telepon || "");
  const [curPass, setCurPass] = useState("");
  const [newPass, setNewPass] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  async function loadNotifs() {
    const res = await apiFetch<{ notifications: any[] }>("/notifications");
    setNotifs(res.notifications);
  }

  useEffect(() => {
    if (tab === "notifications") loadNotifs().catch(() => {});
  }, [tab]);

  if (tab === "notifications") {
    return (
      <div className="rounded-lg border border-[#E5E5E2] bg-white p-5">
        <div className="flex items-center justify-between border-b border-[#E5E5E2] pb-3">
          <h2 className="text-sm font-semibold text-[#343A40]">Pusat Notifikasi</h2>
          <button
            type="button"
            onClick={() => apiFetch("/notifications/read-all", { method: "POST" }).then(loadNotifs)}
            className="text-xs font-medium text-[#B8202D] hover:underline"
          >
            Tandai semua sudah dibaca
          </button>
        </div>
        <div className="divide-y divide-[#E5E5E2]">
          {notifs.map((n) => (
            <div key={n.id} className="flex items-start justify-between gap-4 py-3 text-xs">
              <div>
                <p className="font-semibold text-[#343A40]">{n.title}</p>
                <p className="mt-0.5 text-[#73777D]">{n.message}</p>
                <p className="mt-1 font-mono-tabular text-[11px] text-[#73777D]">{formatDateID(n.created_at, true)}</p>
              </div>
              {!n.is_read && (
                <button
                  type="button"
                  onClick={() => apiFetch(`/notifications/${n.id}/read`, { method: "PATCH" }).then(loadNotifs)}
                  className="shrink-0 text-xs font-medium text-[#B8202D] hover:underline"
                >
                  Tandai dibaca
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {msg && <div className="rounded-md border border-[#D3E3D8] bg-[#EEF4F0] px-4 py-2.5 text-xs text-[#527A63] lg:col-span-2">{msg}</div>}
      {err && <div className="rounded-md border border-[#F2C7CE] bg-[#FBEAEC] px-4 py-2.5 text-xs text-[#8F1725] lg:col-span-2">{err}</div>}

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setMsg("");
          setErr("");
          try {
            await apiFetch("/auth/profile", { method: "PUT", body: JSON.stringify({ nama, email, telepon }) });
            await refreshUser();
            setMsg("Profil akun diperbarui.");
          } catch (e2) {
            setErr((e2 as Error).message);
          }
        }}
        className="rounded-lg border border-[#E5E5E2] bg-white p-5 space-y-3 text-xs"
      >
        <h2 className="text-sm font-semibold text-[#343A40]">Profil Akun</h2>
        <div>
          <label className="block font-medium">Nama</label>
          <input required value={nama} onChange={(e) => setNama(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-3" />
        </div>
        <div>
          <label className="block font-medium">Email</label>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-3" />
        </div>
        <div>
          <label className="block font-medium">Telepon</label>
          <input required value={telepon} onChange={(e) => setTelepon(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-3" />
        </div>
        <button type="submit" className="h-9 rounded-md bg-[#B8202D] px-4 font-medium text-white">Simpan Profil</button>
      </form>

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setMsg("");
          setErr("");
          try {
            await apiFetch("/auth/password", { method: "PUT", body: JSON.stringify({ currentPassword: curPass, newPassword: newPass }) });
            setCurPass("");
            setNewPass("");
            setMsg("Password berhasil diubah.");
          } catch (e2) {
            setErr((e2 as Error).message);
          }
        }}
        className="rounded-lg border border-[#E5E5E2] bg-white p-5 space-y-3 text-xs"
      >
        <h2 className="text-sm font-semibold text-[#343A40]">Ubah Password</h2>
        <div>
          <label className="block font-medium">Password Saat Ini</label>
          <input type="password" required value={curPass} onChange={(e) => setCurPass(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-3" />
        </div>
        <div>
          <label className="block font-medium">Password Baru</label>
          <input type="password" required minLength={6} value={newPass} onChange={(e) => setNewPass(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-3" />
        </div>
        <button type="submit" className="h-9 rounded-md bg-[#343A40] px-4 font-medium text-white">Perbarui Password</button>
      </form>
    </div>
  );
}

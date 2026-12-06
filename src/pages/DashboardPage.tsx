import { useEffect, useState } from "react";
import { apiFetch, formatDateID, formatRupiah } from "../lib/api";
import { ChartCard } from "../components/ui/ChartCard";
import { StatusBadge } from "../components/ui/StatusBadge";
import { AlertTriangle, ArrowRight, CalendarCheck2, Droplets } from "lucide-react";

function KpiCard({ label, value, hint, accent }: { label: string; value: string | number; hint?: string; accent?: "red" | "green" | "amber" }) {
  const color =
    accent === "red"
      ? "text-[#B8202D]"
      : accent === "green"
        ? "text-[#527A63]"
        : accent === "amber"
          ? "text-[#9A6E1C]"
          : "text-[#343A40]";
  return (
    <div className="rounded-lg border border-[#E5E5E2] bg-white p-4">
      <p className="text-xs text-[#73777D]">{label}</p>
      <p className={`mt-1.5 font-mono-tabular text-2xl font-bold ${color}`}>{value}</p>
      {hint && <p className="mt-1 text-[11px] text-[#73777D]">{hint}</p>}
    </div>
  );
}

export function DashboardPage({ onNavigateTab }: { onNavigateTab: (tab: string) => void }) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    setLoading(true);
    apiFetch("/dashboard")
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="grid gap-4 md:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-lg border border-[#E5E5E2] bg-white" />
        ))}
      </div>
    );
  }

  if (error || !data) {
    return <div className="rounded-lg border border-[#F2C7CE] bg-[#FBEAEC] p-4 text-sm text-[#8F1725]">{error || "Gagal memuat dashboard."}</div>;
  }

  // SUPER ADMIN DASHBOARD
  if (data.role === "admin") {
    const t = data.totals;
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
          <KpiCard label="Total PMI / UTD" value={t.pmiUnits} />
          <KpiCard label="Total Rumah Sakit" value={t.hospitals} />
          <KpiCard label="Total Pendonor" value={t.donors} />
          <KpiCard label="Kantong Darah Tersedia" value={t.availableBags} hint={`Dari ${t.totalBags} total kantong`} accent="red" />
          <KpiCard label="Pendapatan BPPD Lunas" value={formatRupiah(t.totalRevenue)} hint={`${t.totalBppdTransactions} transaksi`} accent="green" />
        </div>

        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <KpiCard label="Permintaan Darah" value={t.totalRequests} />
          <KpiCard label="Distribusi Berjalan" value={t.activeDistributions} accent="amber" />
          <KpiCard label="Peringatan Stok Kritis" value={data.criticalAlerts.length} accent="red" />
          <div className="flex items-center justify-between rounded-lg border border-[#E5E5E2] bg-white p-4">
            <div>
              <p className="text-xs text-[#73777D]">Analisis SELARAS AI</p>
              <p className="mt-1 text-sm font-semibold text-[#343A40]">Tinjau Ringkasan</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab("ai")}
              className="rounded-md bg-[#B8202D] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#8F1725]"
            >
              Buka AI
            </button>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <ChartCard
            title="Stok Darah Tersedia per Golongan (Semua UTD)"
            subtitle="Dihitung langsung dari kantong darah berstatus darah_tersedia"
            type="bar"
            labels={(data.stockByBlood || []).map((s: any) => s.golongan_darah)}
            datasets={[{ label: "Kantong Tersedia", data: (data.stockByBlood || []).map((s: any) => s.jumlah), color: "#B8202D" }]}
          />
          <ChartCard
            title="Tren Permintaan & Transaksi BPPD Bulanan"
            subtitle="Jumlah permintaan darah tercatat per bulan"
            type="line"
            labels={(data.distributionChart || []).map((d: any) => d.bulan)}
            datasets={[{ label: "Permintaan Darah", data: (data.distributionChart || []).map((d: any) => d.jumlah), color: "#343A40" }]}
          />
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-lg border border-[#E5E5E2] bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#343A40]">Peringatan Stok Kritis</h2>
              <button type="button" onClick={() => onNavigateTab("inventory")} className="text-xs font-medium text-[#B8202D] hover:underline">
                Lihat Inventaris
              </button>
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E5E5E2] text-[#73777D]">
                  <tr>
                    <th className="py-2 pr-3">Unit PMI</th>
                    <th className="py-2 pr-3">Gol / Komponen</th>
                    <th className="py-2 text-right">Aktual / Min</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E2]">
                  {data.criticalAlerts.map((a: any, idx: number) => (
                    <tr key={idx}>
                      <td className="py-2.5 pr-3 font-medium text-[#343A40]">{a.pmi_unit_name}</td>
                      <td className="py-2.5 pr-3 font-mono-tabular">{a.golongan_darah} · {a.komponen_darah}</td>
                      <td className="py-2.5 text-right font-mono-tabular font-semibold text-[#8F1725]">
                        {a.stok_aktual} / {a.min_qty}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-lg border border-[#E5E5E2] bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#343A40]">Aktivitas Audit Terbaru</h2>
              <button type="button" onClick={() => onNavigateTab("audit")} className="text-xs font-medium text-[#B8202D] hover:underline">
                Semua Audit Log
              </button>
            </div>
            <div className="mt-4 space-y-3">
              {(data.recentActivities || []).slice(0, 6).map((act: any) => (
                <div key={act.id} className="flex items-start justify-between gap-3 border-b border-[#F5F5F3] pb-2.5 text-xs last:border-0">
                  <div>
                    <p className="font-medium text-[#343A40]">{act.action}</p>
                    <p className="text-[#73777D]">
                      {act.actor_name} · {act.entity_type} ({act.entity_id})
                    </p>
                  </div>
                  <span className="shrink-0 font-mono-tabular text-[11px] text-[#73777D]">{formatDateID(act.created_at, true)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // PMI / UTD DASHBOARD
  if (data.role === "petugas") {
    const t = data.totals;
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <KpiCard label="Total Pendonor" value={t.donors} hint={`Donor hari ini: ${t.donorsToday}`} />
          <KpiCard label="Darah Masuk / Keluar" value={`${t.bloodIn} / ${t.bloodOut}`} hint="Total pergerakan kantong" />
          <KpiCard label="Mendekati Kedaluwarsa" value={t.nearExpiry} hint="<= 7 hari ke depan" accent="amber" />
          <KpiCard label="Permintaan Terbuka" value={t.openRequests} hint={`Distribusi aktif: ${t.activeDistributions}`} accent="red" />
        </div>

        <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
          <KpiCard label="BPPD Terbayar (Settlement)" value={formatRupiah(t.bppdSettled)} accent="green" />
          <KpiCard label="BPPD Menunggu Bayar" value={formatRupiah(t.bppdPending)} accent="amber" />
          <KpiCard label="Peringatan Suhu Cold Chain" value={data.warnings.length} accent={data.warnings.length > 0 ? "red" : "green"} />
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <ChartCard
            title="Stok Darah Tersedia per Golongan"
            subtitle="Unit PMI aktif saat ini"
            type="bar"
            labels={(data.stockByBlood || []).map((s: any) => s.golongan_darah)}
            datasets={[{ label: "Kantong Tersedia", data: (data.stockByBlood || []).map((s: any) => s.jumlah), color: "#B8202D" }]}
          />
          <ChartCard
            title="Permintaan Rumah Sakit per Bulan"
            type="line"
            labels={(data.distributionChart || []).map((d: any) => d.bulan)}
            datasets={[{ label: "Permintaan", data: (data.distributionChart || []).map((d: any) => d.jumlah), color: "#527A63" }]}
          />
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-lg border border-[#E5E5E2] bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#343A40]">Kantong Mendekati Kedaluwarsa (FEFO)</h2>
              <button type="button" onClick={() => onNavigateTab("inventory")} className="text-xs font-medium text-[#B8202D] hover:underline">
                Kelola Stok
              </button>
            </div>
            <div className="mt-3 divide-y divide-[#E5E5E2]">
              {(data.nearExpiryList || []).length === 0 ? (
                <p className="py-4 text-xs text-[#73777D]">Tidak ada kantong mendekati kedaluwarsa dalam 7 hari.</p>
              ) : (
                data.nearExpiryList.map((b: any) => (
                  <div key={b.bag_code} className="flex items-center justify-between py-2.5 text-xs">
                    <div>
                      <span className="font-mono-tabular font-semibold text-[#343A40]">{b.bag_code}</span>
                      <span className="ml-2 text-[#73777D]">{b.golongan_darah} · {b.komponen_darah}</span>
                    </div>
                    <span className="font-mono-tabular text-[#8F1725]">Exp: {formatDateID(b.tanggal_kedaluwarsa)}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-lg border border-[#E5E5E2] bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#343A40]">Peringatan Suhu Cold Chain</h2>
              <button type="button" onClick={() => onNavigateTab("cold-chain")} className="text-xs font-medium text-[#B8202D] hover:underline">
                Pantau Suhu
              </button>
            </div>
            <div className="mt-3 divide-y divide-[#E5E5E2]">
              {(data.warnings || []).length === 0 ? (
                <p className="py-4 text-xs text-[#527A63]">Seluruh unit penyimpanan berada pada rentang suhu normal.</p>
              ) : (
                data.warnings.map((w: any, idx: number) => (
                  <div key={idx} className="flex items-center justify-between py-2.5 text-xs">
                    <div>
                      <p className="font-medium text-[#343A40]">{w.location_label}</p>
                      <p className="font-mono-tabular text-[#73777D]">{formatDateID(w.measured_at, true)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular font-semibold text-[#343A40]">{w.temperature_c}°C</span>
                      <StatusBadge status={w.status} />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // RUMAH SAKIT DASHBOARD
  if (data.role === "rumah_sakit") {
    const t = data.totals;
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <KpiCard label="Total Permintaan" value={t.totalRequests} hint={`Diproses: ${t.processingRequests}`} />
          <KpiCard label="Disetujui / Selesai" value={t.approvedRequests} hint={`Ditolak: ${t.rejectedRequests}`} accent="green" />
          <KpiCard label="Distribusi Berjalan" value={t.activeDistributions} hint={`Kantong diterima: ${t.receivedBags}`} accent="amber" />
          <KpiCard label="Tagihan BPPD Belum Dibayar" value={formatRupiah(t.unpaidAmount)} hint={`Total dibayar: ${formatRupiah(t.paidAmount)}`} accent="red" />
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-lg border border-[#E5E5E2] bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#343A40]">Status Permintaan Terbaru</h2>
              <button type="button" onClick={() => onNavigateTab("requests")} className="text-xs font-medium text-[#B8202D] hover:underline">
                Ajukan / Kelola
              </button>
            </div>
            <div className="mt-4 divide-y divide-[#E5E5E2]">
              {(data.recentRequests || []).map((r: any) => (
                <div key={r.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <p className="font-mono-tabular font-semibold text-[#343A40]">{r.request_number}</p>
                    <p className="text-[#73777D]">{r.pmi_unit_name} · {formatDateID(r.created_at)}</p>
                  </div>
                  <StatusBadge status={r.status} />
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-[#E5E5E2] bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#343A40]">Riwayat Transaksi BPPD</h2>
              <button type="button" onClick={() => onNavigateTab("bppd")} className="text-xs font-medium text-[#B8202D] hover:underline">
                Lihat Tagihan
              </button>
            </div>
            <div className="mt-4 divide-y divide-[#E5E5E2]">
              {(data.recentPayments || []).length === 0 ? (
                <p className="py-4 text-xs text-[#73777D]">Belum ada riwayat transaksi pembayaran.</p>
              ) : (
                data.recentPayments.map((p: any) => (
                  <div key={p.id} className="flex items-center justify-between py-2.5 text-xs">
                    <div>
                      <p className="font-mono-tabular font-semibold text-[#343A40]">{p.invoice_number}</p>
                      <p className="text-[#73777D]">{p.payment_method} ({p.payment_channel})</p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono-tabular font-semibold text-[#343A40]">{formatRupiah(p.amount)}</p>
                      <StatusBadge status={p.status} />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // PENDONOR DASHBOARD
  const prof = data.profile;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <KpiCard label="Golongan Darah" value={prof?.golongan_darah || "Belum diisi"} accent="red" />
        <KpiCard label="Total Donasi" value={`${prof?.total_donations ?? 0}x`} accent="green" />
        <KpiCard
          label="Donor Terakhir"
          value={prof?.last_donation_date ? formatDateID(prof.last_donation_date) : "Belum pernah"}
        />
        <KpiCard
          label="Jadwal Donor Berikutnya"
          value={data.isEligibleNow ? "Sudah Siap" : formatDateID(data.nextEligibleDate)}
          hint={`Aturan jeda minimal ${data.intervalDays} hari`}
          accent={data.isEligibleNow ? "green" : "amber"}
        />
      </div>

      {!data.isEligibleNow && (
        <div className="flex items-center gap-3 rounded-lg border border-[#EFE0BF] bg-[#FBF5EA] p-4 text-xs text-[#9A6E1C]">
          <AlertTriangle className="size-4 shrink-0" />
          <span>
            Jarak minimal antar donor adalah {data.intervalDays} hari (12 minggu). Anda dapat mendaftar kegiatan kembali mulai{" "}
            <strong className="font-mono-tabular">{formatDateID(data.nextEligibleDate)}</strong>.
          </span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-lg border border-[#E5E5E2] bg-white p-5 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#343A40]">Kegiatan Donor Darah Terdekat</h2>
            <button type="button" onClick={() => onNavigateTab("donor-events")} className="inline-flex items-center gap-1 text-xs font-medium text-[#B8202D] hover:underline">
              Daftar Kegiatan <ArrowRight className="size-3.5" />
            </button>
          </div>
          <div className="mt-4 space-y-3">
            {(data.upcomingEvents || []).map((ev: any) => (
              <div key={ev.id} className="flex items-center justify-between rounded-md border border-[#E5E5E2] p-3 text-xs">
                <div>
                  <p className="font-semibold text-[#343A40]">{ev.judul}</p>
                  <p className="mt-0.5 text-[#73777D]">{ev.pmi_unit_name} · {ev.lokasi}</p>
                </div>
                <div className="text-right">
                  <p className="font-mono-tabular font-medium text-[#343A40]">{formatDateID(ev.tanggal_mulai)}</p>
                  <span className="text-[11px] text-[#527A63]">Aktif</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-lg border border-[#E5E5E2] bg-white p-5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#B8202D]">
              <CalendarCheck2 className="size-4" /> Pendaftaran Saya
            </div>
            <div className="mt-3 space-y-2.5">
              {(data.myRegistrations || []).length === 0 ? (
                <p className="text-xs text-[#73777D]">Belum ada pendaftaran kegiatan donor.</p>
              ) : (
                data.myRegistrations.map((r: any) => (
                  <div key={r.id} className="flex items-center justify-between border-b border-[#F5F5F3] pb-2 text-xs last:border-0">
                    <div>
                      <p className="font-medium text-[#343A40]">{r.judul}</p>
                      <p className="font-mono-tabular text-[11px] text-[#73777D]">{r.registration_code}</p>
                    </div>
                    <StatusBadge status={r.status} />
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-lg border border-[#E5E5E2] bg-white p-5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#343A40]">
              <Droplets className="size-4 text-[#B8202D]" /> Edukasi Donor Pilihan
            </div>
            <div className="mt-3 space-y-2">
              {(data.educations || []).map((ed: any) => (
                <button
                  key={ed.id}
                  type="button"
                  onClick={() => onNavigateTab("donor-edukasi")}
                  className="block w-full rounded border border-[#E5E5E2] p-2.5 text-left hover:bg-[#F5F5F3]"
                >
                  <p className="text-xs font-semibold text-[#343A40]">{ed.judul}</p>
                  <p className="mt-0.5 text-[11px] text-[#73777D]">{ed.kategori} · {ed.waktu_baca}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

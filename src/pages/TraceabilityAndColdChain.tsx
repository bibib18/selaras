import { useEffect, useState } from "react";
import { apiFetch, formatDateID } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { GOLONGAN_DARAH, KOMPONEN_DARAH, TRACEABILITY_STAGES } from "../shared/blood";
import { QrCodeDisplay, QrScannerBox } from "../components/ui/QrCodeBox";
import { StatusBadge } from "../components/ui/StatusBadge";
import { ChartCard } from "../components/ui/ChartCard";
import { CheckCircle2, Circle, ThermometerSnowflake } from "lucide-react";

export function TraceabilityPage() {
  const [bags, setBags] = useState<any[]>([]);
  const [q, setQ] = useState("");
  const [golongan, setGolongan] = useState("ALL");
  const [komponen, setKomponen] = useState("ALL");
  const [status, setStatus] = useState("ALL");
  const [detail, setDetail] = useState<any>(null);
  const [error, setError] = useState("");

  async function loadBags() {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (golongan !== "ALL") params.set("golongan", golongan);
    if (komponen !== "ALL") params.set("komponen", komponen);
    if (status !== "ALL") params.set("status", status);
    try {
      const res = await apiFetch<{ bags: any[] }>(`/traceability/bags?${params.toString()}`);
      setBags(res.bags);
      if (!detail && res.bags.length > 0) {
        lookupCode(res.bags[0].bag_code);
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function lookupCode(code: string) {
    setError("");
    try {
      const res = await apiFetch<any>(`/traceability/lookup/${encodeURIComponent(code)}`);
      if (res.kind === "blood_bag") {
        setDetail(res);
      } else {
        setError("Kode yang dipindai adalah kode registrasi pendonor. Gunakan menu Check-in untuk proses donor.");
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    loadBags();
  }, [golongan, komponen, status]);

  return (
    <div className="space-y-6">
      <QrScannerBox onScan={lookupCode} />

      {error && (
        <div className="rounded-md border border-[#F2C7CE] bg-[#FBEAEC] px-4 py-3 text-xs font-medium text-[#8F1725]">
          {error}
        </div>
      )}

      {/* Search Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#E5E5E2] bg-white p-4">
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Cari ID kantong / nomor donasi..."
          className="h-9 min-w-[200px] flex-1 rounded-md border border-[#E5E5E2] px-3 text-xs"
        />
        <select value={golongan} onChange={(e) => setGolongan(e.target.value)} className="h-9 rounded-md border border-[#E5E5E2] bg-white px-3 text-xs">
          <option value="ALL">Semua Golongan</option>
          {GOLONGAN_DARAH.map((g) => (
            <option key={g} value={g}>{g}</option>
          ))}
        </select>
        <select value={komponen} onChange={(e) => setKomponen(e.target.value)} className="h-9 rounded-md border border-[#E5E5E2] bg-white px-3 text-xs">
          <option value="ALL">Semua Komponen</option>
          {KOMPONEN_DARAH.map((k) => (
            <option key={k} value={k}>{k}</option>
          ))}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="h-9 rounded-md border border-[#E5E5E2] bg-white px-3 text-xs">
          <option value="ALL">Semua Status</option>
          <option value="darah_tersedia">Darah Tersedia</option>
          <option value="pemeriksaan_lab">Pemeriksaan Lab</option>
          <option value="pengolahan_komponen">Pengolahan Komponen</option>
          <option value="persiapan_distribusi">Persiapan Distribusi</option>
          <option value="pengiriman">Dalam Pengiriman</option>
          <option value="penerimaan_rs">Diterima RS</option>
          <option value="karantina">Karantina</option>
        </select>
        <button
          type="button"
          onClick={loadBags}
          className="h-9 rounded-md bg-[#343A40] px-4 text-xs font-medium text-white hover:bg-black"
        >
          Terapkan Filter
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Bags Table */}
        <div className="rounded-lg border border-[#E5E5E2] bg-white p-4 lg:col-span-6">
          <h2 className="text-sm font-semibold text-[#343A40]">Daftar Kantong Darah ({bags.length})</h2>
          <div className="mt-3 max-h-[540px] overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-[#E5E5E2] bg-white text-[#73777D]">
                <tr>
                  <th className="py-2 pr-2">ID Kantong</th>
                  <th className="py-2 pr-2">Gol · Komp</th>
                  <th className="py-2 pr-2">Status</th>
                  <th className="py-2 text-right">Kedaluwarsa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E2]">
                {bags.map((b) => (
                  <tr
                    key={b.id}
                    onClick={() => lookupCode(b.bag_code)}
                    className={`cursor-pointer transition-colors hover:bg-[#F5F5F3] ${
                      detail?.bag?.bag_code === b.bag_code ? "bg-[#FBEAEC]/50" : ""
                    }`}
                  >
                    <td className="py-2.5 pr-2 font-mono-tabular font-semibold text-[#B8202D]">{b.bag_code}</td>
                    <td className="py-2.5 pr-2 font-mono-tabular">{b.golongan_darah} · {b.komponen_darah}</td>
                    <td className="py-2.5 pr-2"><StatusBadge status={b.status} /></td>
                    <td className="py-2.5 text-right font-mono-tabular text-[#73777D]">{formatDateID(b.tanggal_kedaluwarsa)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* 11-Stage Timeline & QR Detail */}
        <div className="rounded-lg border border-[#E5E5E2] bg-white p-5 lg:col-span-6">
          {!detail ? (
            <p className="py-12 text-center text-xs text-[#73777D]">Pilih kantong darah atau pindai QR Code untuk melihat perjalanan lengkap.</p>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5E5E2] pb-4">
                <div>
                  <p className="text-xs text-[#73777D]">Identitas Kantong Darah</p>
                  <h3 className="mt-0.5 font-mono-tabular text-xl font-bold text-[#B8202D]">{detail.bag.bag_code}</h3>
                  <p className="mt-1 text-xs text-[#343A40]">
                    Golongan <strong className="font-mono-tabular">{detail.bag.golongan_darah}</strong> ({detail.bag.komponen_darah}) ·{" "}
                    {detail.bag.pmi_unit_name}
                  </p>
                  <p className="mt-1 text-xs text-[#73777D]">
                    Donasi: <span className="font-mono-tabular">{detail.bag.donation_number}</span> · Kedaluwarsa:{" "}
                    <span className="font-mono-tabular">{formatDateID(detail.bag.tanggal_kedaluwarsa)}</span>
                  </p>
                  <div className="mt-2">
                    <StatusBadge status={detail.bag.status} />
                  </div>
                </div>
                <QrCodeDisplay value={detail.bag.qr_payload || detail.bag.bag_code} size={108} caption={detail.bag.bag_code} />
              </div>

              {detail.labTest && (
                <div className="rounded-md border border-[#E5E5E2] bg-[#F5F5F3] p-3 text-xs">
                  <p className="font-semibold text-[#343A40]">Hasil Uji Saring IMLTD</p>
                  <p className="mt-1 text-[#73777D]">
                    HIV: <strong>{detail.labTest.hiv}</strong> · HBV: <strong>{detail.labTest.hbv}</strong> · HCV:{" "}
                    <strong>{detail.labTest.hcv}</strong> · Sifilis: <strong>{detail.labTest.sifilis}</strong>
                  </p>
                </div>
              )}

              <div>
                <h4 className="text-xs font-semibold text-[#343A40]">Timeline 11 Tahap Perjalanan Darah (Audit Trail Permanen)</h4>
                <div className="mt-3 space-y-2.5">
                  {TRACEABILITY_STAGES.map((st) => {
                    const log = (detail.timeline || []).find((t: any) => t.stage_key === st.key);
                    const done = Boolean(log);
                    return (
                      <div key={st.key} className="flex items-start gap-3 text-xs">
                        {done ? (
                          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#527A63]" />
                        ) : (
                          <Circle className="mt-0.5 size-4 shrink-0 text-[#E5E5E2]" />
                        )}
                        <div className="flex-1 border-b border-[#F5F5F3] pb-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className={done ? "font-semibold text-[#343A40]" : "text-[#73777D]"}>
                              {st.step}. {st.label}
                            </span>
                            {log && (
                              <span className="font-mono-tabular text-[11px] text-[#73777D]">{formatDateID(log.occurred_at, true)}</span>
                            )}
                          </div>
                          {log && (
                            <p className="mt-0.5 text-[11px] text-[#73777D]">
                              {log.location} · Oleh: {log.actor_name} — {log.notes}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function ColdChainPage() {
  const { user } = useAuth();
  const [locations, setLocations] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [selectedLoc, setSelectedLoc] = useState<number | "">("");
  const [tempInput, setTempInput] = useState("4.0");
  const [sourceInput, setSourceInput] = useState<"manual" | "simulasi">("manual");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  async function loadData() {
    const [locRes, logRes] = await Promise.all([
      apiFetch<{ locations: any[] }>("/cold-chain/locations"),
      apiFetch<{ logs: any[] }>(`/cold-chain${selectedLoc ? `?location_id=${selectedLoc}` : ""}`),
    ]);
    setLocations(locRes.locations);
    setLogs(logRes.logs);
    if (!selectedLoc && locRes.locations.length > 0) {
      setSelectedLoc(locRes.locations[0].id);
    }
  }

  useEffect(() => {
    loadData().catch(() => {});
  }, [selectedLoc]);

  async function handleRecord(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    setErr("");
    try {
      const res = await apiFetch<any>("/cold-chain/readings", {
        method: "POST",
        body: JSON.stringify({
          storage_location_id: selectedLoc ? Number(selectedLoc) : undefined,
          temperature_c: Number(tempInput),
          source: sourceInput,
        }),
      });
      setMsg(`Pembacaan suhu ${tempInput}°C dicatat (${res.locationLabel}) — Status: ${res.status.toUpperCase()}.`);
      loadData();
    } catch (e2) {
      setErr((e2 as Error).message);
    }
  }

  const chartLogs = [...logs].slice(0, 12).reverse();

  return (
    <div className="space-y-6">
      {msg && <div className="rounded-md border border-[#D3E3D8] bg-[#EEF4F0] px-4 py-2.5 text-xs text-[#527A63]">{msg}</div>}
      {err && <div className="rounded-md border border-[#F2C7CE] bg-[#FBEAEC] px-4 py-2.5 text-xs text-[#8F1725]">{err}</div>}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {locations.map((loc) => (
          <div key={loc.id} className="rounded-lg border border-[#E5E5E2] bg-white p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono-tabular text-[11px] text-[#73777D]">{loc.kode}</p>
                <h3 className="mt-0.5 text-sm font-semibold text-[#343A40]">{loc.nama}</h3>
              </div>
              {loc.latest_status && <StatusBadge status={loc.latest_status} />}
            </div>
            <div className="mt-3 flex items-baseline justify-between border-t border-[#F5F5F3] pt-3">
              <span className="font-mono-tabular text-xl font-bold text-[#343A40]">
                {loc.latest_temp !== null && loc.latest_temp !== undefined ? `${loc.latest_temp}°C` : "—"}
              </span>
              <span className="font-mono-tabular text-[11px] text-[#73777D]">
                Standar: {loc.min_temp}°C s.d. {loc.max_temp}°C
              </span>
            </div>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <ChartCard
            title="Grafik Pemantauan Suhu Cold Chain (°C)"
            subtitle="Menampilkan riwayat pengukuran aktual, manual, dan simulasi berlabel"
            type="line"
            labels={chartLogs.map((l) => formatDateID(l.measured_at, true))}
            datasets={[{ label: "Suhu (°C)", data: chartLogs.map((l) => l.temperature_c), color: "#B8202D" }]}
            height={250}
          />
        </div>

        <div className="space-y-4 lg:col-span-4">
          {(user?.role === "petugas" || user?.role === "admin") && (
            <form onSubmit={handleRecord} className="rounded-lg border border-[#E5E5E2] bg-white p-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#343A40]">
                <ThermometerSnowflake className="size-4 text-[#B8202D]" /> Catat Pengukuran Suhu
              </div>
              <div className="mt-4 space-y-3">
                <div>
                  <label className="block text-xs font-medium text-[#343A40]">Lokasi Penyimpanan</label>
                  <select
                    value={selectedLoc}
                    onChange={(e) => setSelectedLoc(e.target.value ? Number(e.target.value) : "")}
                    className="mt-1 h-9 w-full rounded-md border border-[#E5E5E2] bg-white px-2.5 text-xs"
                  >
                    {locations.map((l) => (
                      <option key={l.id} value={l.id}>{l.nama}</option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#343A40]">Suhu (°C)</label>
                    <input
                      type="number"
                      step="0.1"
                      required
                      value={tempInput}
                      onChange={(e) => setTempInput(e.target.value)}
                      className="mt-1 h-9 w-full rounded-md border border-[#E5E5E2] px-2.5 font-mono-tabular text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#343A40]">Sumber Data</label>
                    <select
                      value={sourceInput}
                      onChange={(e) => setSourceInput(e.target.value as "manual" | "simulasi")}
                      className="mt-1 h-9 w-full rounded-md border border-[#E5E5E2] bg-white px-2.5 text-xs"
                    >
                      <option value="manual">Manual Petugas</option>
                      <option value="simulasi">Simulasi Uji</option>
                    </select>
                  </div>
                </div>
                <button type="submit" className="h-9 w-full rounded-md bg-[#B8202D] text-xs font-medium text-white hover:bg-[#8F1725]">
                  Simpan Log Suhu
                </button>
              </div>
            </form>
          )}

          <div className="rounded-lg border border-[#E5E5E2] bg-[#F5F5F3] p-4 text-xs text-[#73777D]">
            <p className="font-semibold text-[#343A40]">Kesiapan Integrasi Sensor IoT</p>
            <p className="mt-1">
              Endpoint <span className="font-mono-tabular text-[#343A40]">POST /api/cold-chain/readings</span> siap menerima telemetri sensor IoT melalui header <span className="font-mono-tabular">x-iot-api-key</span>. Data berlabel <em>simulasi</em> dipisahkan secara eksplisit dari sensor fisik.
            </p>
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-[#E5E5E2] bg-white p-5">
        <h3 className="text-sm font-semibold text-[#343A40]">Riwayat Pengukuran Suhu</h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E5E5E2] text-[#73777D]">
              <tr>
                <th className="py-2 pr-3">Waktu</th>
                <th className="py-2 pr-3">Lokasi</th>
                <th className="py-2 pr-3">Suhu</th>
                <th className="py-2 pr-3">Ambang Standar</th>
                <th className="py-2 pr-3">Sumber</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E5E2]">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="py-2.5 pr-3 font-mono-tabular text-[#73777D]">{formatDateID(l.measured_at, true)}</td>
                  <td className="py-2.5 pr-3 font-medium text-[#343A40]">{l.location_label}</td>
                  <td className="py-2.5 pr-3 font-mono-tabular font-semibold">{l.temperature_c.toFixed(1)}°C</td>
                  <td className="py-2.5 pr-3 font-mono-tabular text-[#73777D]">{l.min_threshold}°C s.d. {l.max_threshold}°C</td>
                  <td className="py-2.5 pr-3 text-[#73777D]">{l.source}</td>
                  <td className="py-2.5"><StatusBadge status={l.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

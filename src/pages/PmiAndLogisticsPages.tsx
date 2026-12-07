import React, { useEffect, useState } from "react";
import { apiFetch, formatDateID, formatRupiah } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import {
  ABO_TYPES,
  GOLONGAN_DARAH,
  INFORMED_CONSENT_TEXT,
  KOMPONEN_DARAH,
  KUESIONER_QUESTIONS,
  KUESIONER_SECTIONS,
  splitBloodType,
} from "../shared/blood";
import { QrScannerBox } from "../components/ui/QrCodeBox";
import { StatusBadge } from "../components/ui/StatusBadge";
import { Plus } from "lucide-react";

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function nowHHMM() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

const DOKUMEN_OPTIONS = ["Kartu Donor", "KTP", "SIM", "Paspor"];
const DITOLAK_ALASAN_OPTIONS = ["Kadar HB", "Confirmed", "Tekanan Darah", "Lain-lain"];
const REAKSI_PENDONOR_OPTIONS = ["Hematoma", "Pusing", "Muntah", "Lain-lain"];

// ================= PMI EVENTS, CHECKIN & WAWANCARA DOKTER, PETUGAS AFTAP, LAB & PROCESSING, DONORS, NEWS =================
export function PmiOperationsPage({ tab }: { tab: string }) {
  const { user } = useAuth();
  const [events, setEvents] = useState<any[]>([]);
  const [regs, setRegs] = useState<any[]>([]);
  const [bags, setBags] = useState<any[]>([]);
  const [locations, setLocations] = useState<any[]>([]);
  const [donors, setDonors] = useState<any[]>([]);
  const [news, setNews] = useState<any[]>([]);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // Event form
  const [judul, setJudul] = useState("");
  const [lokasi, setLokasi] = useState("");
  const [kuota, setKuota] = useState(50);
  const [tglMulai, setTglMulai] = useState("2026-12-15T09:00");

  // Wawancara Dokter + Administrasi + Petugas HB + Kuesioner 41 Pertanyaan state
  const [selectedReg, setSelectedReg] = useState<any>(null);
  const [wawancaraSubTab, setWawancaraSubTab] = useState<"admin" | "kuesioner" | "dokter_hb">("dokter_hb");

  // Diisi Administrasi
  const [jenisDonor, setJenisDonor] = useState<"Donor Sukarela" | "Donor Pengganti">("Donor Sukarela");
  const [validasiDokumen, setValidasiDokumen] = useState<string[]>(["KTP"]);
  const [riwayatDonorSblm, setRiwayatDonorSblm] = useState("");
  const [namaPetugasAdmin, setNamaPetugasAdmin] = useState("");

  // Halaman 2: Kuesioner 41 pertanyaan + kolom "Diisi Petugas"
  const [kuesionerJawaban, setKuesionerJawaban] = useState<Record<string, boolean>>({});
  const [kuesionerDetail, setKuesionerDetail] = useState<Record<string, string>>({});
  const [kuesionerPetugas, setKuesionerPetugas] = useState<Record<string, string>>({});

  // Diisi Dokter
  const [namaDokter, setNamaDokter] = useState("");
  const [td, setTd] = useState("120/80");
  const [denyutNadi, setDenyutNadi] = useState("78");
  const [beratBadan, setBeratBadan] = useState("60");
  const [tinggiBadan, setTinggiBadan] = useState("165");
  const [keadaanUmum, setKeadaanUmum] = useState("Baik");
  const [suhu, setSuhu] = useState("36.5");
  const [riwayatMedis, setRiwayatMedis] = useState("-");
  const [diambilSebanyak, setDiambilSebanyak] = useState<"350" | "450">("350");
  const [jenisKantong, setJenisKantong] = useState<"S" | "D" | "T" | "Q">("S");
  const [hasilWawancara, setHasilWawancara] = useState<"lolos" | "tidak_lolos">("lolos");
  const [ditolakAlasan, setDitolakAlasan] = useState<string[]>([]);
  const [catatanWawancara, setCatatanWawancara] = useState("");

  // Diisi Petugas HB
  const [namaPetugasHb, setNamaPetugasHb] = useState("");
  const [metodePengambilan, setMetodePengambilan] = useState<"Biasa" | "Aferesis" | "Autologus">("Biasa");
  const [hb, setHb] = useState("14.0");
  const [aboDonor, setAboDonor] = useState("O");
  const [rhesusDonor, setRhesusDonor] = useState<"+" | "-">("+");

  // Menu Petugas Aftap state
  const [selectedAftapReg, setSelectedAftapReg] = useState<any>(null);
  const [statusPengambilan, setStatusPengambilan] = useState<"Lancar" | "Tak Lancar" | "Stop">("Lancar");
  const [stopCc, setStopCc] = useState("150");
  const [aftapVolumeMl, setAftapVolumeMl] = useState("350");
  const [reaksiPendonor, setReaksiPendonor] = useState<string[]>([]);
  const [reaksiLainnya, setReaksiLainnya] = useState("");
  const [namaPetugasAftap, setNamaPetugasAftap] = useState("");
  const [jamPenusukan, setJamPenusukan] = useState(nowHHMM());
  const [noKantongFisik, setNoKantongFisik] = useState("");
  const [catatanAftap, setCatatanAftap] = useState("");

  // Lab & Processing states
  const [selectedBag, setSelectedBag] = useState<any>(null);
  const [hiv, setHiv] = useState<"non_reaktif" | "reaktif">("non_reaktif");
  const [hbv, setHbv] = useState<"non_reaktif" | "reaktif">("non_reaktif");
  const [hcv, setHcv] = useState<"non_reaktif" | "reaktif">("non_reaktif");
  const [sifilis, setSifilis] = useState<"non_reaktif" | "reaktif">("non_reaktif");
  const [compTarget, setCompTarget] = useState("PRC");
  const [volMl, setVolMl] = useState("250");
  const [storageId, setStorageId] = useState("");

  // News form
  const [newsTitle, setNewsTitle] = useState("");
  const [newsCat, setNewsCat] = useState("Kegiatan Donor");
  const [newsContent, setNewsContent] = useState("");

  async function loadData() {
    setErr("");
    try {
      if (tab === "pmi-events") {
        const res = await apiFetch<{ events: any[] }>("/pmi/events");
        setEvents(res.events);
      } else if (tab === "pmi-checkin" || tab === "pmi-aftap") {
        const res = await apiFetch<{ registrations: any[] }>("/pmi/registrations");
        setRegs(res.registrations);
      } else if (tab === "pmi-lab") {
        const [bagRes, locRes] = await Promise.all([
          apiFetch<{ bags: any[] }>("/traceability/bags"),
          apiFetch<{ locations: any[] }>("/cold-chain/locations"),
        ]);
        setBags(bagRes.bags);
        setLocations(locRes.locations);
        if (!storageId && locRes.locations.length > 0) setStorageId(String(locRes.locations[0].id));
      } else if (tab === "donors") {
        const res = await apiFetch<{ donors: any[] }>("/pmi/donors");
        setDonors(res.donors);
      } else if (tab === "pmi-news") {
        const res = await apiFetch<{ articles: any[] }>("/pmi/news");
        setNews(res.articles);
      }
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  useEffect(() => {
    loadData();
  }, [tab]);

  function openWawancaraForm(r: any) {
    setSelectedReg(r);
    setWawancaraSubTab("dokter_hb");
    const adminData = safeJsonParse<any>(r.administrasi_json, {});
    const wawData = safeJsonParse<any>(r.wawancara_json, {});
    const hbData = safeJsonParse<any>(r.petugas_hb_json, {});
    const qAns = safeJsonParse<Record<string, boolean>>(r.kuesioner_json, {});
    const qDet = safeJsonParse<Record<string, string>>(r.kuesioner_detail_json, {});
    const qPet = safeJsonParse<Record<string, string>>(r.kuesioner_petugas_json, {});

    setJenisDonor(adminData.jenisDonor === "Donor Pengganti" ? "Donor Pengganti" : "Donor Sukarela");
    setValidasiDokumen(Array.isArray(adminData.validasiDokumen) && adminData.validasiDokumen.length > 0 ? adminData.validasiDokumen : ["KTP"]);
    setRiwayatDonorSblm(adminData.riwayatDonorSebelumnya || (r.total_donations ? `Donor ke-${Number(r.total_donations) + 1}` : "Baru pertama kali"));
    setNamaPetugasAdmin(adminData.namaPetugasAdmin || user?.nama || "");

    setKuesionerJawaban(qAns);
    setKuesionerDetail(qDet);
    setKuesionerPetugas(qPet);

    setNamaDokter(wawData.namaDokter || user?.nama || "dr. Hendra Wijaya");
    setTd(wawData.tekananDarah || "120/80");
    setDenyutNadi(String(wawData.denyutNadi ?? 78));
    setBeratBadan(String(wawData.beratBadan ?? r.berat_badan ?? 60));
    setTinggiBadan(String(wawData.tinggiBadan ?? 165));
    setKeadaanUmum(wawData.keadaanUmum || "Baik");
    setSuhu(String(wawData.suhu ?? 36.5));
    setRiwayatMedis(wawData.riwayatMedis || "-");
    setDiambilSebanyak(String(wawData.diambilSebanyak) === "450" ? "450" : "350");
    setJenisKantong((["S", "D", "T", "Q"].includes(wawData.jenisKantong) ? wawData.jenisKantong : "S") as "S" | "D" | "T" | "Q");
    setHasilWawancara(wawData.hasil === "tidak_lolos" ? "tidak_lolos" : "lolos");
    setDitolakAlasan(Array.isArray(wawData.ditolakAlasan) ? wawData.ditolakAlasan : []);
    setCatatanWawancara(wawData.catatan || "");

    setNamaPetugasHb(hbData.namaPetugasHb || user?.nama || "");
    setMetodePengambilan(
      (["Biasa", "Aferesis", "Autologus"].includes(hbData.metodePengambilan) ? hbData.metodePengambilan : "Biasa") as
        | "Biasa"
        | "Aferesis"
        | "Autologus"
    );
    setHb(String(hbData.kadarHb ?? wawData.hemoglobin ?? "14.0"));
    const gol = hbData.golonganDarah || r.golongan_darah_saat_donor || r.golongan_darah || "O+";
    const parsedGol = splitBloodType(gol);
    setAboDonor(ABO_TYPES.includes(parsedGol.abo as any) ? parsedGol.abo : "O");
    setRhesusDonor(parsedGol.rhesus === "-" ? "-" : "+");
  }

  function openAftapForm(r: any) {
    setSelectedAftapReg(r);
    const wawData = safeJsonParse<any>(r.wawancara_json, {});
    const targetVol = String(wawData.diambilSebanyak || 350);
    setStatusPengambilan("Lancar");
    setStopCc("150");
    setAftapVolumeMl(targetVol);
    setReaksiPendonor([]);
    setReaksiLainnya("");
    setNamaPetugasAftap(user?.nama || "");
    setJamPenusukan(nowHHMM());
    setNoKantongFisik("");
    setCatatanAftap("");
  }

  function toggleArrayItem(list: string[], value: string, setter: (v: string[]) => void) {
    setter(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  }

  function handleMarkAllKuesionerSesuai() {
    const next: Record<string, string> = { ...kuesionerPetugas };
    for (const q of KUESIONER_QUESTIONS) {
      if (!next[q.id]) {
        next[q.id] = "Sesuai";
      }
    }
    setKuesionerPetugas(next);
  }

  async function handleCreateEvent(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    setErr("");
    try {
      await apiFetch("/pmi/events", {
        method: "POST",
        body: JSON.stringify({
          judul,
          lokasi,
          kuota: Number(kuota),
          tanggal_mulai: new Date(tglMulai).toISOString(),
          tanggal_selesai: new Date(tglMulai).toISOString(),
          status: "aktif",
          tipe: "umum",
        }),
      });
      setJudul("");
      setLokasi("");
      setMsg("Kegiatan donor baru berhasil dibuat.");
      loadData();
    } catch (e2) {
      setErr((e2 as Error).message);
    }
  }

  async function handleCheckin(code: string) {
    setMsg("");
    setErr("");
    try {
      const res = await apiFetch<{ message: string }>("/pmi/checkin", {
        method: "POST",
        body: JSON.stringify({ registration_code: code.trim() }),
      });
      setMsg(res.message);
      loadData();
    } catch (e2) {
      setErr((e2 as Error).message);
    }
  }

  async function handleSubmitWawancara(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedReg) return;
    setMsg("");
    setErr("");
    try {
      const fullGol = `${aboDonor}${rhesusDonor}`;
      const res = await apiFetch<{ message: string }>(`/pmi/wawancara/${selectedReg.id}`, {
        method: "POST",
        body: JSON.stringify({
          nama_dokter: namaDokter,
          tekanan_darah: td,
          denyut_nadi: Number(denyutNadi),
          berat_badan: Number(beratBadan),
          tinggi_badan: Number(tinggiBadan),
          keadaan_umum: keadaanUmum,
          suhu: Number(suhu),
          riwayat_medis: riwayatMedis,
          diambil_sebanyak: diambilSebanyak,
          jenis_kantong: jenisKantong,
          hasil: hasilWawancara,
          ditolak_alasan: hasilWawancara === "tidak_lolos" ? ditolakAlasan : [],
          catatan: catatanWawancara,
          nama_petugas_hb: namaPetugasHb,
          metode_pengambilan: metodePengambilan,
          hemoglobin: Number(hb),
          golongan_darah: fullGol,
          jenis_donor: jenisDonor,
          validasi_dokumen: validasiDokumen,
          riwayat_donor_sebelumnya: riwayatDonorSblm,
          nama_petugas_admin: namaPetugasAdmin,
          kuesioner_petugas: kuesionerPetugas,
          kuesioner_jawaban: kuesionerJawaban,
          kuesioner_detail: kuesionerDetail,
        }),
      });
      setSelectedReg(null);
      setMsg(res.message);
      loadData();
    } catch (e2) {
      setErr((e2 as Error).message);
    }
  }

  async function handleSubmitAftap(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedAftapReg) return;
    setMsg("");
    setErr("");
    try {
      const res = await apiFetch<{ message: string; bagCode: string }>(`/pmi/aftap/${selectedAftapReg.id}`, {
        method: "POST",
        body: JSON.stringify({
          status_pengambilan: statusPengambilan,
          stop_cc: statusPengambilan === "Stop" ? Number(stopCc) : null,
          volume_ml: statusPengambilan === "Stop" ? Number(stopCc) : Number(aftapVolumeMl),
          reaksi_pendonor: reaksiPendonor,
          reaksi_lainnya: reaksiLainnya,
          nama_petugas_aftap: namaPetugasAftap,
          jam_penusukan: jamPenusukan,
          no_kantong_fisik: noKantongFisik,
          catatan: catatanAftap,
        }),
      });
      setSelectedAftapReg(null);
      setMsg(res.message);
      loadData();
    } catch (e2) {
      setErr((e2 as Error).message);
    }
  }

  async function handleLabSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedBag) return;
    setMsg("");
    setErr("");
    try {
      const res = await apiFetch<{ message: string }>(`/blood-bags/${selectedBag.id}/lab-test`, {
        method: "POST",
        body: JSON.stringify({
          hiv,
          hbv,
          hcv,
          sifilis,
          golongan_konfirmasi: selectedBag.golongan_darah,
        }),
      });
      setMsg(res.message);
      loadData();
    } catch (e2) {
      setErr((e2 as Error).message);
    }
  }

  async function handleProcessSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedBag) return;
    setMsg("");
    setErr("");
    try {
      const res = await apiFetch<{ message: string }>(`/blood-bags/${selectedBag.id}/process`, {
        method: "POST",
        body: JSON.stringify({
          komponen_hasil: compTarget,
          volume_ml: Number(volMl),
          storage_location_id: Number(storageId),
        }),
      });
      setMsg(res.message);
      setSelectedBag(null);
      loadData();
    } catch (e2) {
      setErr((e2 as Error).message);
    }
  }

  async function handleCreateNews(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    setErr("");
    try {
      await apiFetch("/pmi/news", {
        method: "POST",
        body: JSON.stringify({ judul: newsTitle, kategori: newsCat, konten: newsContent, status: "published" }),
      });
      setNewsTitle("");
      setNewsContent("");
      setMsg("Berita berhasil diterbitkan.");
      loadData();
    } catch (e2) {
      setErr((e2 as Error).message);
    }
  }

  const aftapQueue = regs.filter((r) => r.status === "lolos_donor");
  const aftapCompleted = regs.filter((r) => r.status === "selesai");

  return (
    <div className="space-y-6">
      {msg && <div className="rounded-md border border-[#D3E3D8] bg-[#EEF4F0] px-4 py-2.5 text-xs text-[#527A63]">{msg}</div>}
      {err && <div className="rounded-md border border-[#F2C7CE] bg-[#FBEAEC] px-4 py-2.5 text-xs text-[#8F1725]">{err}</div>}

      {tab === "pmi-events" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form onSubmit={handleCreateEvent} className="rounded-lg border border-[#E5E5E2] bg-white p-5 lg:col-span-4">
            <h2 className="text-sm font-semibold text-[#343A40]">Buat Kegiatan Donor Baru</h2>
            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium">Judul Kegiatan</label>
                <input required value={judul} onChange={(e) => setJudul(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-[#E5E5E2] px-3 text-xs" />
              </div>
              <div>
                <label className="block text-xs font-medium">Lokasi</label>
                <input required value={lokasi} onChange={(e) => setLokasi(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-[#E5E5E2] px-3 text-xs" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium">Kuota</label>
                  <input type="number" min={1} value={kuota} onChange={(e) => setKuota(Number(e.target.value))} className="mt-1 h-9 w-full rounded-md border border-[#E5E5E2] px-3 text-xs" />
                </div>
                <div>
                  <label className="block text-xs font-medium">Tanggal</label>
                  <input type="datetime-local" value={tglMulai} onChange={(e) => setTglMulai(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-[#E5E5E2] px-2 text-xs" />
                </div>
              </div>
              <button type="submit" className="h-9 w-full rounded-md bg-[#B8202D] text-xs font-medium text-white hover:bg-[#8F1725]">
                Terbitkan Kegiatan
              </button>
            </div>
          </form>

          <div className="rounded-lg border border-[#E5E5E2] bg-white p-5 lg:col-span-8">
            <h2 className="text-sm font-semibold text-[#343A40]">Daftar Kegiatan Donor</h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E5E5E2] text-[#73777D]">
                  <tr>
                    <th className="py-2 pr-3">Kegiatan</th>
                    <th className="py-2 pr-3">Tanggal</th>
                    <th className="py-2 pr-3">Peserta</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E2]">
                  {events.map((ev) => (
                    <tr key={ev.id}>
                      <td className="py-2.5 pr-3">
                        <p className="font-semibold text-[#343A40]">{ev.judul}</p>
                        <p className="text-[11px] text-[#73777D]">{ev.lokasi}</p>
                      </td>
                      <td className="py-2.5 pr-3 font-mono-tabular">{formatDateID(ev.tanggal_mulai)}</td>
                      <td className="py-2.5 pr-3 font-mono-tabular">{ev.pendaftar_count}/{ev.kuota}</td>
                      <td className="py-2.5 pr-3"><StatusBadge status={ev.status} /></td>
                      <td className="py-2.5 text-right">
                        {ev.status === "aktif" && (
                          <button
                            type="button"
                            onClick={() => apiFetch(`/pmi/events/${ev.id}/status`, { method: "PATCH", body: JSON.stringify({ status: "selesai" }) }).then(loadData)}
                            className="text-xs font-medium text-[#527A63] hover:underline"
                          >
                            Tandai Selesai
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === "pmi-checkin" && (
        <div className="space-y-6">
          <QrScannerBox onScan={handleCheckin} placeholder="Masukkan atau pindai QR registrasi pendonor (contoh: REG-2026-0001)" />

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="rounded-lg border border-[#E5E5E2] bg-white p-5 lg:col-span-5">
              <h2 className="text-sm font-semibold text-[#343A40]">Antrean Check-in & Wawancara Dokter</h2>
              <p className="mt-0.5 text-[11px] text-[#73777D]">
                Peserta yang dinyatakan Lolos oleh Dokter akan otomatis masuk ke menu <strong>Petugas Aftap</strong>.
              </p>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E5E5E2] text-[#73777D]">
                    <tr>
                      <th className="py-2 pr-2">Kode</th>
                      <th className="py-2 pr-2">Pendonor</th>
                      <th className="py-2 pr-2">Status</th>
                      <th className="py-2 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E5E2]">
                    {regs.map((r) => (
                      <tr key={r.id} className={selectedReg?.id === r.id ? "bg-[#FBEAEC]/40" : ""}>
                        <td className="py-2.5 pr-2 font-mono-tabular font-semibold">{r.registration_code}</td>
                        <td className="py-2.5 pr-2">
                          <p className="font-medium text-[#343A40]">{r.donor_nama}</p>
                          <p className="text-[11px] text-[#73777D]">{r.event_judul} · Gol {r.golongan_darah_saat_donor || r.golongan_darah || "—"}</p>
                        </td>
                        <td className="py-2.5 pr-2"><StatusBadge status={r.status} /></td>
                        <td className="py-2.5 text-right space-x-2">
                          {r.status === "menunggu_checkin" && (
                            <button type="button" onClick={() => handleCheckin(r.registration_code)} className="text-xs font-medium text-[#B8202D] hover:underline">
                              Check-in
                            </button>
                          )}
                          {["checked_in", "lolos_donor"].includes(r.status) && (
                            <button
                              type="button"
                              onClick={() => openWawancaraForm(r)}
                              className="rounded bg-[#B8202D] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#8F1725]"
                            >
                              {r.status === "lolos_donor" ? "Edit / Lihat" : "Wawancara Dokter"}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-lg border border-[#E5E5E2] bg-white p-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E5E2] pb-3">
                <div>
                  <h2 className="text-sm font-semibold text-[#343A40]">Formulir Seleksi Donor & Wawancara Dokter</h2>
                  <p className="text-[11px] text-[#73777D]">Mencakup Administrasi, Kuesioner 41 Pertanyaan (Diisi Petugas), Dokter, dan Petugas HB.</p>
                </div>
                {selectedReg && (
                  <span className="rounded bg-[#F5F5F3] px-2.5 py-1 font-mono-tabular text-xs font-semibold text-[#343A40]">
                    {selectedReg.registration_code}
                  </span>
                )}
              </div>

              {!selectedReg ? (
                <p className="py-10 text-xs text-[#73777D]">
                  Pilih peserta berstatus <em>Sudah Check-in</em> pada tabel di kiri untuk mengisi Administrasi, memeriksa Kuesioner 41 Pertanyaan, serta mencatat pemeriksaan Dokter & Petugas HB.
                </p>
              ) : (
                <form onSubmit={handleSubmitWawancara} className="mt-4 space-y-4 text-xs">
                  {/* Ringkasan Identitas Pendonor */}
                  <div className="rounded-md border border-[#E5E5E2] bg-[#F5F5F3] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-[#343A40]">
                        {selectedReg.donor_nama} ({selectedReg.donor_code || "Baru"}) · {selectedReg.jenis_kelamin === "P" ? "Perempuan" : "Laki-laki"}
                      </p>
                      <span className="font-mono-tabular text-[11px] text-[#73777D]">
                        NIK/ID: {selectedReg.nik || "—"} · Telp: {selectedReg.donor_telepon}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#73777D]">
                      TTL: {selectedReg.tempat_lahir || "—"}, {selectedReg.tanggal_lahir || "—"} · Alamat: {selectedReg.alamat || "—"}
                      {selectedReg.kelurahan ? `, Kel. ${selectedReg.kelurahan}` : ""}
                      {selectedReg.kecamatan ? `, Kec. ${selectedReg.kecamatan}` : ""}
                      {selectedReg.kota ? `, ${selectedReg.kota}` : ""}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#73777D]">
                      Pekerjaan: {selectedReg.pekerjaan || "—"} · Kantor: {selectedReg.alamat_kantor || "—"} ({selectedReg.telepon_kantor || "—"}) · Donor sebelumnya: {selectedReg.total_donations ?? 0}x
                    </p>
                  </div>

                  {/* Sub-tab navigation inside form */}
                  <div className="flex flex-wrap gap-1.5 border-b border-[#E5E5E2] pb-2">
                    <button
                      type="button"
                      onClick={() => setWawancaraSubTab("admin")}
                      className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                        wawancaraSubTab === "admin" ? "bg-[#343A40] text-white" : "bg-[#F5F5F3] text-[#343A40] hover:bg-[#E5E5E2]"
                      }`}
                    >
                      1. Diisi Administrasi & Identitas
                    </button>
                    <button
                      type="button"
                      onClick={() => setWawancaraSubTab("kuesioner")}
                      className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                        wawancaraSubTab === "kuesioner" ? "bg-[#343A40] text-white" : "bg-[#F5F5F3] text-[#343A40] hover:bg-[#E5E5E2]"
                      }`}
                    >
                      2. Kuesioner 41 Pertanyaan (Diisi Petugas)
                    </button>
                    <button
                      type="button"
                      onClick={() => setWawancaraSubTab("dokter_hb")}
                      className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                        wawancaraSubTab === "dokter_hb" ? "bg-[#B8202D] text-white" : "bg-[#F5F5F3] text-[#343A40] hover:bg-[#E5E5E2]"
                      }`}
                    >
                      3. Diisi Dokter & Petugas HB
                    </button>
                  </div>

                  {/* TAB 1: ADMINISTRASI */}
                  {wawancaraSubTab === "admin" && (
                    <div className="space-y-4 rounded-md border border-[#E5E5E2] p-4">
                      <h3 className="font-semibold text-[#343A40]">DIISI OLEH ADMINISTRASI (Halaman 1)</h3>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block font-medium">Jenis Donor</label>
                          <div className="mt-1.5 flex gap-3">
                            {(["Donor Sukarela", "Donor Pengganti"] as const).map((jd) => (
                              <label key={jd} className="inline-flex items-center gap-1.5">
                                <input
                                  type="radio"
                                  name="jenisDonor"
                                  checked={jenisDonor === jd}
                                  onChange={() => setJenisDonor(jd)}
                                  className="accent-[#B8202D]"
                                />
                                {jd}
                              </label>
                            ))}
                          </div>
                        </div>
                        <div>
                          <label className="block font-medium">Nama Petugas Administrasi</label>
                          <input
                            value={namaPetugasAdmin}
                            onChange={(e) => setNamaPetugasAdmin(e.target.value)}
                            className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-2.5"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block font-medium">Validasi Dokumen (Centang sesuai bukti fisik)</label>
                        <div className="mt-1.5 flex flex-wrap gap-4">
                          {DOKUMEN_OPTIONS.map((dok) => (
                            <label key={dok} className="inline-flex items-center gap-1.5">
                              <input
                                type="checkbox"
                                checked={validasiDokumen.includes(dok)}
                                onChange={() => toggleArrayItem(validasiDokumen, dok, setValidasiDokumen)}
                                className="accent-[#B8202D]"
                              />
                              {dok}
                            </label>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="block font-medium">Catatan Riwayat Donor Sebelumnya</label>
                        <input
                          value={riwayatDonorSblm}
                          onChange={(e) => setRiwayatDonorSblm(e.target.value)}
                          placeholder="Contoh: Donor ke-4, terakhir 4 bulan lalu di UTD Samarinda"
                          className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-2.5"
                        />
                      </div>

                      <div className="rounded border border-[#E5E5E2] bg-[#F5F5F3] p-3 text-[11px] text-[#73777D]">
                        <p className="font-semibold text-[#343A40]">Preferensi Pendonor (Dari Profil Halaman 1):</p>
                        <p className="mt-1">
                          Bersedia donor saat puasa: <strong>{selectedReg.bersedia_puasa ? "Ya" : "Tidak"}</strong> ·
                          Bersedia dihubungi keperluan tertentu: <strong>{selectedReg.bersedia_keperluan_tertentu ? "Ya" : "Tidak"}</strong>
                        </p>
                      </div>
                    </div>
                  )}

                  {/* TAB 2: KUESIONER 41 PERTANYAAN + KOLOM DIISI PETUGAS */}
                  {wawancaraSubTab === "kuesioner" && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold text-[#343A40]">Halaman 2: Kuesioner 41 Pertanyaan & Kolom Diisi Petugas</p>
                        <button
                          type="button"
                          onClick={handleMarkAllKuesionerSesuai}
                          className="rounded border border-[#E5E5E2] bg-[#F5F5F3] px-2.5 py-1 text-[11px] font-medium text-[#343A40] hover:bg-[#E5E5E2]"
                        >
                          Tandai Semua Kosong "Sesuai"
                        </button>
                      </div>

                      <div className="max-h-[420px] overflow-y-auto rounded-md border border-[#E5E5E2]">
                        <table className="w-full text-left text-[11px]">
                          <thead className="sticky top-0 z-10 border-b border-[#E5E5E2] bg-[#F5F5F3] text-[#343A40]">
                            <tr>
                              <th className="w-8 px-2 py-2">No</th>
                              <th className="px-2 py-2">Pertanyaan Kuesioner</th>
                              <th className="w-28 px-2 py-2 text-center">Jawaban Donor</th>
                              <th className="w-40 px-2 py-2">Diisi Petugas</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E5E5E2]">
                            {KUESIONER_SECTIONS.map((sec) => (
                              <React.Fragment key={`sec-${sec.label}`}>
                                <tr className="bg-[#FBEAEC]/30">
                                  <td colSpan={4} className="px-2 py-1.5 font-semibold text-[#8F1725]">
                                    {sec.label}
                                  </td>
                                </tr>
                                {sec.questions.map((q) => {
                                  const ansYa = Boolean(kuesionerJawaban[q.id]);
                                  const expectedYa = q.safeAnswer === "ya";
                                  const flagPerhatian = ansYa !== expectedYa;
                                  return (
                                    <tr key={q.id} className={flagPerhatian ? "bg-[#FBF5EA]/60" : "bg-white"}>
                                      <td className="px-2 py-2 align-top font-mono-tabular font-semibold">{q.num}</td>
                                      <td className="px-2 py-2 align-top text-[#343A40]">
                                        <p>{q.text}</p>
                                        {q.hasDetail && ansYa && (
                                          <input
                                            value={kuesionerDetail[q.id] || ""}
                                            onChange={(e) => setKuesionerDetail((p) => ({ ...p, [q.id]: e.target.value }))}
                                            placeholder="Kehamilan keberapa / keterangan..."
                                            className="mt-1 h-7 w-full rounded border border-[#E5E5E2] px-2 text-[11px]"
                                          />
                                        )}
                                      </td>
                                      <td className="px-2 py-2 align-top text-center">
                                        <div className="inline-flex rounded border border-[#E5E5E2] bg-white p-0.5">
                                          <button
                                            type="button"
                                            onClick={() => setKuesionerJawaban((p) => ({ ...p, [q.id]: true }))}
                                            className={`rounded px-1.5 py-0.5 font-medium ${
                                              ansYa ? "bg-[#343A40] text-white" : "text-[#73777D]"
                                            }`}
                                          >
                                            Ya
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setKuesionerJawaban((p) => ({ ...p, [q.id]: false }))}
                                            className={`rounded px-1.5 py-0.5 font-medium ${
                                              !ansYa ? "bg-[#343A40] text-white" : "text-[#73777D]"
                                            }`}
                                          >
                                            Tdk
                                          </button>
                                        </div>
                                      </td>
                                      <td className="px-2 py-2 align-top">
                                        <select
                                          value={kuesionerPetugas[q.id] || ""}
                                          onChange={(e) => setKuesionerPetugas((p) => ({ ...p, [q.id]: e.target.value }))}
                                          className="h-7 w-full rounded border border-[#E5E5E2] bg-white px-1.5 text-[11px]"
                                        >
                                          <option value="">-- Verifikasi --</option>
                                          <option value="Sesuai">Sesuai</option>
                                          <option value="Lolos Evaluasi">Lolos Evaluasi</option>
                                          <option value="Perlu Observasi">Perlu Observasi</option>
                                          <option value="Tunda / Tolak">Tunda / Tolak</option>
                                        </select>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </React.Fragment>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* Informed Consent Donor Summary */}
                      <div className="rounded-md border border-[#E5E5E2] bg-[#F5F5F3] p-3 text-[11px]">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#343A40]">Informed Consent Donor</span>
                          <span className="font-semibold text-[#527A63]">
                            {selectedReg.informed_consent_agreed === 0 ? "Belum Disetujui" : "Sudah Disetujui Pendonor"}
                          </span>
                        </div>
                        <p className="mt-1 leading-relaxed text-[#73777D]">{INFORMED_CONSENT_TEXT}</p>
                        <div className="mt-2 grid grid-cols-2 gap-2 border-t border-[#E5E5E2] pt-2 text-[#343A40]">
                          <p>Tanda Tangan / Persetujuan Donor: <strong>{selectedReg.donor_nama}</strong></p>
                          <p>Tanda Tangan Dokter Pemeriksa: <strong>{namaDokter || "—"}</strong></p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 3: DIISI OLEH DOKTER & PETUGAS HB */}
                  {wawancaraSubTab === "dokter_hb" && (
                    <div className="space-y-4">
                      {/* DIISI OLEH DOKTER */}
                      <div className="rounded-md border border-[#E5E5E2] p-4 space-y-3">
                        <h3 className="font-semibold text-[#343A40]">DIISI OLEH DOKTER</h3>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <label className="block font-medium">Nama Dokter Pemeriksa</label>
                            <input
                              required
                              value={namaDokter}
                              onChange={(e) => setNamaDokter(e.target.value)}
                              className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-2.5"
                            />
                          </div>
                          <div>
                            <label className="block font-medium">Keadaan Umum</label>
                            <input
                              value={keadaanUmum}
                              onChange={(e) => setKeadaanUmum(e.target.value)}
                              className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-2.5"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                          <div>
                            <label className="block font-medium">Tensi (mmHg)</label>
                            <input required value={td} onChange={(e) => setTd(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-2 font-mono-tabular" />
                          </div>
                          <div>
                            <label className="block font-medium">Nadi (/mnt)</label>
                            <input type="number" value={denyutNadi} onChange={(e) => setDenyutNadi(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-2 font-mono-tabular" />
                          </div>
                          <div>
                            <label className="block font-medium">Berat (kg)</label>
                            <input type="number" step="0.5" value={beratBadan} onChange={(e) => setBeratBadan(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-2 font-mono-tabular" />
                          </div>
                          <div>
                            <label className="block font-medium">Tinggi (cm)</label>
                            <input type="number" value={tinggiBadan} onChange={(e) => setTinggiBadan(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-2 font-mono-tabular" />
                          </div>
                          <div>
                            <label className="block font-medium">Suhu (°C)</label>
                            <input type="number" step="0.1" value={suhu} onChange={(e) => setSuhu(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-2 font-mono-tabular" />
                          </div>
                        </div>

                        <div>
                          <label className="block font-medium">Riwayat Medis / Anamnesa Singkat</label>
                          <input value={riwayatMedis} onChange={(e) => setRiwayatMedis(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-2.5" />
                        </div>

                        <div className="grid gap-3 sm:grid-cols-3">
                          <div>
                            <label className="block font-medium">Diambil Sebanyak</label>
                            <div className="mt-1.5 flex gap-3">
                              {(["350", "450"] as const).map((vol) => (
                                <label key={vol} className="inline-flex items-center gap-1.5">
                                  <input
                                    type="radio"
                                    name="diambilSebanyak"
                                    checked={diambilSebanyak === vol}
                                    onChange={() => setDiambilSebanyak(vol)}
                                    className="accent-[#B8202D]"
                                  />
                                  {vol} cc
                                </label>
                              ))}
                            </div>
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block font-medium">Jenis Kantong</label>
                            <div className="mt-1.5 flex flex-wrap gap-3">
                              {(
                                [
                                  ["S", "S (Single)"],
                                  ["D", "D (Double)"],
                                  ["T", "T (Triple)"],
                                  ["Q", "Q (Quadruple)"],
                                ] as const
                              ).map(([code, label]) => (
                                <label key={code} className="inline-flex items-center gap-1.5">
                                  <input
                                    type="radio"
                                    name="jenisKantong"
                                    checked={jenisKantong === code}
                                    onChange={() => setJenisKantong(code)}
                                    className="accent-[#B8202D]"
                                  />
                                  {label}
                                </label>
                              ))}
                            </div>
                          </div>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <label className="block font-medium">Keputusan Dokter</label>
                            <select value={hasilWawancara} onChange={(e) => setHasilWawancara(e.target.value as any)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] bg-white px-2">
                              <option value="lolos">Lolos (Kirim ke Menu Petugas Aftap)</option>
                              <option value="tidak_lolos">Ditolak / Tidak Lolos Seleksi Medis</option>
                            </select>
                          </div>
                          <div>
                            <label className="block font-medium">Catatan Klinis Dokter</label>
                            <input value={catatanWawancara} onChange={(e) => setCatatanWawancara(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-2.5" />
                          </div>
                        </div>

                        {hasilWawancara === "tidak_lolos" && (
                          <div className="rounded border border-[#F2C7CE] bg-[#FBEAEC]/60 p-3">
                            <p className="font-medium text-[#8F1725]">Alasan Penolakan (Centang sesuai temuan):</p>
                            <div className="mt-1.5 flex flex-wrap gap-4">
                              {DITOLAK_ALASAN_OPTIONS.map((al) => (
                                <label key={al} className="inline-flex items-center gap-1.5">
                                  <input
                                    type="checkbox"
                                    checked={ditolakAlasan.includes(al)}
                                    onChange={() => toggleArrayItem(ditolakAlasan, al, setDitolakAlasan)}
                                    className="accent-[#B8202D]"
                                  />
                                  {al}
                                </label>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* DIISI OLEH PETUGAS HB */}
                      <div className="rounded-md border border-[#E5E5E2] p-4 space-y-3">
                        <h3 className="font-semibold text-[#343A40]">DIISI OLEH PETUGAS HB</h3>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <label className="block font-medium">Nama Petugas HB</label>
                            <input value={namaPetugasHb} onChange={(e) => setNamaPetugasHb(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-2.5" />
                          </div>
                          <div>
                            <label className="block font-medium">Metode Pengambilan</label>
                            <div className="mt-1.5 flex gap-3">
                              {(["Biasa", "Aferesis", "Autologus"] as const).map((met) => (
                                <label key={met} className="inline-flex items-center gap-1.5">
                                  <input
                                    type="radio"
                                    name="metodePengambilan"
                                    checked={metodePengambilan === met}
                                    onChange={() => setMetodePengambilan(met)}
                                    className="accent-[#B8202D]"
                                  />
                                  {met}
                                </label>
                              ))}
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-3">
                          <div>
                            <label className="block font-medium">Kadar Hb (g/dL)</label>
                            <input type="number" step="0.1" required value={hb} onChange={(e) => setHb(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-2 font-mono-tabular" />
                          </div>
                          <div>
                            <label className="block font-medium">Golongan Darah</label>
                            <select value={aboDonor} onChange={(e) => setAboDonor(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] bg-white px-2">
                              {ABO_TYPES.map((a) => <option key={a} value={a}>{a}</option>)}
                            </select>
                          </div>
                          <div>
                            <label className="block font-medium">Rhesus</label>
                            <select value={rhesusDonor} onChange={(e) => setRhesusDonor(e.target.value as "+" | "-")} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] bg-white px-2">
                              <option value="+">Positif (+)</option>
                              <option value="-">Negatif (-)</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-3 border-t border-[#E5E5E2] pt-3">
                    <button type="button" onClick={() => setSelectedReg(null)} className="rounded border border-[#E5E5E2] px-4 py-2 font-medium text-[#343A40]">
                      Batal
                    </button>
                    <button type="submit" className="h-9 rounded-md bg-[#B8202D] px-5 font-medium text-white hover:bg-[#8F1725]">
                      {hasilWawancara === "lolos" ? "Simpan Lolos Dokter & Kirim ke Petugas Aftap" : "Simpan Keputusan Penolakan Dokter"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === "pmi-aftap" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-5">
            <div className="rounded-lg border border-[#E5E5E2] bg-white p-5">
              <h2 className="text-sm font-semibold text-[#343A40]">Antrean Pengambilan Darah (Petugas Aftap)</h2>
              <p className="mt-0.5 text-[11px] text-[#73777D]">
                Pendonor yang telah dinyatakan lolos oleh Dokter Pemeriksa & Petugas HB.
              </p>
              <div className="mt-3 overflow-x-auto">
                {aftapQueue.length === 0 ? (
                  <p className="py-6 text-xs text-[#73777D]">Belum ada pendonor menunggu pengambilan darah di ruang Aftap.</p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#E5E5E2] text-[#73777D]">
                      <tr>
                        <th className="py-2 pr-2">Kode</th>
                        <th className="py-2 pr-2">Pendonor & Instruksi</th>
                        <th className="py-2 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E5E2]">
                      {aftapQueue.map((r) => {
                        const waw = safeJsonParse<any>(r.wawancara_json, {});
                        return (
                          <tr key={r.id} className={selectedAftapReg?.id === r.id ? "bg-[#FBEAEC]/40" : ""}>
                            <td className="py-2.5 pr-2 font-mono-tabular font-semibold">{r.registration_code}</td>
                            <td className="py-2.5 pr-2">
                              <p className="font-medium text-[#343A40]">{r.donor_nama}</p>
                              <p className="text-[11px] text-[#73777D]">
                                Gol {r.golongan_darah_saat_donor || r.golongan_darah || "—"} · {waw.diambilSebanyak || 350} cc · Kantong {waw.jenisKantong || "S"}
                              </p>
                            </td>
                            <td className="py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => openAftapForm(r)}
                                className="rounded bg-[#B8202D] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#8F1725]"
                              >
                                Ambil Darah
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>

            <div className="rounded-lg border border-[#E5E5E2] bg-white p-5">
              <h3 className="text-sm font-semibold text-[#343A40]">Riwayat Pengambilan Aftap Selesai ({aftapCompleted.length})</h3>
              <div className="mt-3 max-h-72 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E5E5E2] text-[#73777D]">
                    <tr>
                      <th className="py-2 pr-2">Kode</th>
                      <th className="py-2 pr-2">Pendonor</th>
                      <th className="py-2 pr-2">Hasil Aftap</th>
                      <th className="py-2 text-right">Jam</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E5E2]">
                    {aftapCompleted.map((r) => {
                      const af = safeJsonParse<any>(r.aftap_json, {});
                      return (
                        <tr key={r.id}>
                          <td className="py-2 pr-2 font-mono-tabular font-semibold">{r.registration_code}</td>
                          <td className="py-2 pr-2">
                            <p className="font-medium text-[#343A40]">{r.donor_nama}</p>
                            <p className="text-[11px] text-[#73777D]">Petugas: {af.namaPetugasAftap || "—"}</p>
                          </td>
                          <td className="py-2 pr-2">
                            <span className="font-medium text-[#527A63]">{af.statusPengambilan || "Selesai"}</span>
                            <p className="font-mono-tabular text-[11px] text-[#73777D]">{af.volumeMl ? `${af.volumeMl} cc` : ""}</p>
                          </td>
                          <td className="py-2 text-right font-mono-tabular text-[#73777D]">{af.jamPenusukan || "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-[#E5E5E2] bg-white p-5 lg:col-span-7">
            <h2 className="text-sm font-semibold text-[#343A40]">Formulir Pengambilan Darah — DIISI OLEH PETUGAS AFTAP</h2>
            {!selectedAftapReg ? (
              <p className="py-12 text-xs text-[#73777D]">
                Pilih pendonor dari antrean sebelah kiri untuk mencatat proses pengambilan darah (aftap), jam penusukan, reaksi pendonor, dan menerbitkan ID kantong darah resmi <span className="font-mono-tabular">SLR-YYYY-XXXXXX</span>.
              </p>
            ) : (
              (() => {
                const waw = safeJsonParse<any>(selectedAftapReg.wawancara_json, {});
                const hbInfo = safeJsonParse<any>(selectedAftapReg.petugas_hb_json, {});
                return (
                  <form onSubmit={handleSubmitAftap} className="mt-4 space-y-4 text-xs">
                    <div className="rounded-md border border-[#E5E5E2] bg-[#F5F5F3] p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold text-[#343A40]">
                          {selectedAftapReg.donor_nama} ({selectedAftapReg.registration_code})
                        </p>
                        <StatusBadge status="lolos_donor" />
                      </div>
                      <div className="mt-2 grid gap-2 text-[11px] text-[#73777D] sm:grid-cols-2">
                        <p>Dokter Pemeriksa: <strong className="text-[#343A40]">{waw.namaDokter || "—"}</strong> · TD {waw.tekananDarah || "—"}</p>
                        <p>Petugas HB: <strong className="text-[#343A40]">{hbInfo.namaPetugasHb || "—"}</strong> · Hb {hbInfo.kadarHb || waw.hemoglobin || "—"} g/dL</p>
                        <p>Instruksi Volume & Kantong: <strong className="text-[#B8202D]">{waw.diambilSebanyak || 350} cc · Kantong {waw.jenisKantong || "S"}</strong></p>
                        <p>Metode & Golongan: <strong className="text-[#343A40]">{hbInfo.metodePengambilan || "Biasa"} · {selectedAftapReg.golongan_darah_saat_donor || "O+"}</strong></p>
                      </div>
                    </div>

                    <div>
                      <label className="block font-semibold text-[#343A40]">Pengambilan Darah</label>
                      <div className="mt-2 grid grid-cols-3 gap-2">
                        {(["Lancar", "Tak Lancar", "Stop"] as const).map((st) => (
                          <label
                            key={st}
                            className={`flex cursor-pointer items-center justify-center gap-2 rounded-md border px-3 py-2.5 font-medium ${
                              statusPengambilan === st
                                ? "border-[#B8202D] bg-[#FBEAEC] text-[#8F1725]"
                                : "border-[#E5E5E2] bg-white text-[#343A40]"
                            }`}
                          >
                            <input
                              type="radio"
                              name="statusPengambilan"
                              checked={statusPengambilan === st}
                              onChange={() => setStatusPengambilan(st)}
                              className="accent-[#B8202D]"
                            />
                            {st}
                          </label>
                        ))}
                      </div>
                    </div>

                    {statusPengambilan === "Stop" ? (
                      <div className="rounded border border-[#F2C7CE] bg-[#FBEAEC]/50 p-3">
                        <label className="block font-medium text-[#8F1725]">Stop pada (cc / misluk)</label>
                        <input
                          type="number"
                          min={10}
                          max={500}
                          required
                          value={stopCc}
                          onChange={(e) => setStopCc(e.target.value)}
                          className="mt-1 h-9 w-44 rounded border border-[#E5E5E2] bg-white px-2.5 font-mono-tabular"
                        />
                        <p className="mt-1 text-[11px] text-[#73777D]">
                          Jika volume kurang dari 250 cc, sistem otomatis menandai kantong tidak layak olah.
                        </p>
                      </div>
                    ) : (
                      <div>
                        <label className="block font-medium">Volume Darah Terambil Aktual (mL / cc)</label>
                        <input
                          type="number"
                          min={100}
                          max={600}
                          required
                          value={aftapVolumeMl}
                          onChange={(e) => setAftapVolumeMl(e.target.value)}
                          className="mt-1 h-9 w-44 rounded border border-[#E5E5E2] px-2.5 font-mono-tabular"
                        />
                      </div>
                    )}

                    <div>
                      <label className="block font-semibold text-[#343A40]">Reaksi Pendonor (Boleh lebih dari satu / kosongkan jika tidak ada)</label>
                      <div className="mt-1.5 flex flex-wrap gap-4">
                        {REAKSI_PENDONOR_OPTIONS.map((rx) => (
                          <label key={rx} className="inline-flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={reaksiPendonor.includes(rx)}
                              onChange={() => toggleArrayItem(reaksiPendonor, rx, setReaksiPendonor)}
                              className="accent-[#B8202D]"
                            />
                            {rx}
                          </label>
                        ))}
                      </div>
                      {reaksiPendonor.includes("Lain-lain") && (
                        <input
                          value={reaksiLainnya}
                          onChange={(e) => setReaksiLainnya(e.target.value)}
                          placeholder="Sebutkan reaksi pendonor lainnya..."
                          className="mt-2 h-9 w-full rounded border border-[#E5E5E2] px-2.5"
                        />
                      )}
                    </div>

                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <label className="block font-medium">Nama Petugas Aftap</label>
                        <input
                          required
                          value={namaPetugasAftap}
                          onChange={(e) => setNamaPetugasAftap(e.target.value)}
                          className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-2.5"
                        />
                      </div>
                      <div>
                        <label className="block font-medium">Jam Penusukan</label>
                        <input
                          type="time"
                          required
                          value={jamPenusukan}
                          onChange={(e) => setJamPenusukan(e.target.value)}
                          className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-2.5 font-mono-tabular"
                        />
                      </div>
                      <div>
                        <label className="block font-medium">No. Kantong Fisik (Barcode)</label>
                        <input
                          value={noKantongFisik}
                          onChange={(e) => setNoKantongFisik(e.target.value)}
                          placeholder="Opsional (cth: KTG-2026-881)"
                          className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-2.5 font-mono-tabular"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block font-medium">Catatan Petugas Aftap</label>
                      <textarea
                        rows={2}
                        value={catatanAftap}
                        onChange={(e) => setCatatanAftap(e.target.value)}
                        placeholder="Catatan selama penyadapan darah..."
                        className="mt-1 w-full rounded border border-[#E5E5E2] p-2.5"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-3 border-t border-[#E5E5E2] pt-3">
                      <button type="button" onClick={() => setSelectedAftapReg(null)} className="rounded border border-[#E5E5E2] px-4 py-2 font-medium text-[#343A40]">
                        Batal
                      </button>
                      <button type="submit" className="h-9 rounded-md bg-[#B8202D] px-5 font-medium text-white hover:bg-[#8F1725]">
                        Selesaikan Pengambilan & Terbitkan Kantong Darah
                      </button>
                    </div>
                  </form>
                );
              })()
            )}
          </div>
        </div>
      )}

      {tab === "pmi-lab" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="rounded-lg border border-[#E5E5E2] bg-white p-5 lg:col-span-6">
            <h2 className="text-sm font-semibold text-[#343A40]">Kantong Menunggu Uji Lab / Pengolahan Komponen</h2>
            <div className="mt-3 max-h-[480px] overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E5E5E2] text-[#73777D]">
                  <tr>
                    <th className="py-2 pr-2">ID Kantong</th>
                    <th className="py-2 pr-2">Gol · Komp</th>
                    <th className="py-2 pr-2">Status</th>
                    <th className="py-2 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E2]">
                  {bags.map((b) => (
                    <tr key={b.id}>
                      <td className="py-2.5 pr-2 font-mono-tabular font-semibold text-[#B8202D]">{b.bag_code}</td>
                      <td className="py-2.5 pr-2 font-mono-tabular">{b.golongan_darah} · {b.komponen_darah}</td>
                      <td className="py-2.5 pr-2"><StatusBadge status={b.status} /></td>
                      <td className="py-2.5 text-right">
                        <button type="button" onClick={() => setSelectedBag(b)} className="text-xs font-medium text-[#B8202D] hover:underline">
                          Proses Lab / Olah
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-4 lg:col-span-6">
            {!selectedBag ? (
              <div className="rounded-lg border border-[#E5E5E2] bg-white p-6 text-xs text-[#73777D]">
                Pilih kantong darah di sebelah kiri untuk menginput uji saring IMLTD (Tahap 3) atau pengolahan komponen darah (Tahap 4–6).
              </div>
            ) : (
              <>
                <form onSubmit={handleLabSubmit} className="rounded-lg border border-[#E5E5E2] bg-white p-5">
                  <h3 className="text-sm font-semibold text-[#343A40]">Tahap 3: Uji Saring Laboratorium IMLTD ({selectedBag.bag_code})</h3>
                  <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                    {[
                      ["HIV", hiv, setHiv],
                      ["HBV", hbv, setHbv],
                      ["HCV", hcv, setHcv],
                      ["Sifilis", sifilis, setSifilis],
                    ].map(([label, val, setter]: any) => (
                      <div key={label}>
                        <label className="block font-medium">{label}</label>
                        <select value={val} onChange={(e) => setter(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] bg-white px-2">
                          <option value="non_reaktif">Non-Reaktif</option>
                          <option value="reaktif">Reaktif</option>
                        </select>
                      </div>
                    ))}
                  </div>
                  <button type="submit" className="mt-4 h-9 rounded-md bg-[#343A40] px-4 text-xs font-medium text-white hover:bg-black">
                    Simpan Hasil Uji Lab
                  </button>
                </form>

                <form onSubmit={handleProcessSubmit} className="rounded-lg border border-[#E5E5E2] bg-white p-5">
                  <h3 className="text-sm font-semibold text-[#343A40]">Tahap 4–6: Pengolahan Komponen & Penyimpanan Cold Chain</h3>
                  <div className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
                    <div>
                      <label className="block font-medium">Komponen Hasil</label>
                      <select value={compTarget} onChange={(e) => setCompTarget(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] bg-white px-2">
                        {KOMPONEN_DARAH.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium">Volume (mL)</label>
                      <input type="number" value={volMl} onChange={(e) => setVolMl(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-2 font-mono-tabular" />
                    </div>
                    <div>
                      <label className="block font-medium">Lokasi Penyimpanan</label>
                      <select value={storageId} onChange={(e) => setStorageId(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] bg-white px-2">
                        {locations.map((l) => <option key={l.id} value={l.id}>{l.nama}</option>)}
                      </select>
                    </div>
                  </div>
                  <button type="submit" className="mt-4 h-9 rounded-md bg-[#B8202D] px-4 text-xs font-medium text-white hover:bg-[#8F1725]">
                    Selesaikan Pengolahan & Masukkan Stok Tersedia
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {tab === "donors" && (
        <div className="rounded-lg border border-[#E5E5E2] bg-white p-5">
          <h2 className="text-sm font-semibold text-[#343A40]">Direktori Pendonor Terdaftar ({donors.length})</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E5E5E2] text-[#73777D]">
                <tr>
                  <th className="py-2 pr-3">Kode</th>
                  <th className="py-2 pr-3">Nama</th>
                  <th className="py-2 pr-3">Telepon</th>
                  <th className="py-2 pr-3">Golongan</th>
                  <th className="py-2 pr-3">Total Donor</th>
                  <th className="py-2">Donor Terakhir</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E2]">
                {donors.map((d) => (
                  <tr key={d.id}>
                    <td className="py-2.5 pr-3 font-mono-tabular font-medium text-[#B8202D]">{d.donor_code || "—"}</td>
                    <td className="py-2.5 pr-3 font-medium text-[#343A40]">{d.nama}</td>
                    <td className="py-2.5 pr-3 font-mono-tabular">{d.telepon}</td>
                    <td className="py-2.5 pr-3 font-mono-tabular font-semibold">{d.golongan_darah || "—"}</td>
                    <td className="py-2.5 pr-3 font-mono-tabular">{d.total_donations ?? 0}x</td>
                    <td className="py-2.5 font-mono-tabular text-[#73777D]">{formatDateID(d.last_donation_date)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "pmi-news" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form onSubmit={handleCreateNews} className="rounded-lg border border-[#E5E5E2] bg-white p-5 lg:col-span-5">
            <h2 className="text-sm font-semibold text-[#343A40]">Terbitkan Berita / Pengumuman PMI</h2>
            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-medium">Judul Artikel</label>
                <input required value={newsTitle} onChange={(e) => setNewsTitle(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-3" />
              </div>
              <div>
                <label className="block font-medium">Kategori</label>
                <input required value={newsCat} onChange={(e) => setNewsCat(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-3" />
              </div>
              <div>
                <label className="block font-medium">Konten Berita</label>
                <textarea required rows={4} value={newsContent} onChange={(e) => setNewsContent(e.target.value)} className="mt-1 w-full rounded border border-[#E5E5E2] p-3" />
              </div>
              <button type="submit" className="h-9 w-full rounded-md bg-[#B8202D] font-medium text-white hover:bg-[#8F1725]">
                Terbitkan Berita
              </button>
            </div>
          </form>
          <div className="rounded-lg border border-[#E5E5E2] bg-white p-5 lg:col-span-7">
            <h2 className="text-sm font-semibold text-[#343A40]">Daftar Artikel Terbit ({news.length})</h2>
            <div className="mt-3 divide-y divide-[#E5E5E2]">
              {news.map((n) => (
                <div key={n.id} className="py-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#343A40]">{n.judul}</span>
                    <StatusBadge status={n.status} />
                  </div>
                  <p className="mt-1 text-[#73777D]">{n.kategori} · {formatDateID(n.published_at)}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ================= INVENTORY PAGE (STATUS-COMPUTED) =================
export function InventoryPage() {
  const { user } = useAuth();
  const [data, setData] = useState<any>(null);
  const [bags, setBags] = useState<any[]>([]);
  const [adjBagId, setAdjBagId] = useState("");
  const [adjStatus, setAdjStatus] = useState("karantina");
  const [adjReason, setAdjReason] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  async function loadInv() {
    const [invRes, bagRes] = await Promise.all([apiFetch("/inventory"), apiFetch<{ bags: any[] }>("/traceability/bags")]);
    setData(invRes);
    setBags(bagRes.bags);
    if (!adjBagId && bagRes.bags.length > 0) setAdjBagId(String(bagRes.bags[0].id));
  }

  useEffect(() => {
    loadInv().catch(() => {});
  }, []);

  async function handleAdjust(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    setErr("");
    try {
      const res = await apiFetch<{ message: string }>("/inventory/adjust", {
        method: "POST",
        body: JSON.stringify({ bag_id: Number(adjBagId), new_status: adjStatus, alasan: adjReason }),
      });
      setMsg(res.message);
      setAdjReason("");
      loadInv();
    } catch (e2) {
      setErr((e2 as Error).message);
    }
  }

  return (
    <div className="space-y-6">
      {msg && <div className="rounded-md border border-[#D3E3D8] bg-[#EEF4F0] px-4 py-2.5 text-xs text-[#527A63]">{msg}</div>}
      {err && <div className="rounded-md border border-[#F2C7CE] bg-[#FBEAEC] px-4 py-2.5 text-xs text-[#8F1725]">{err}</div>}

      <div className="rounded-lg border border-[#E5E5E2] bg-white p-5">
        <h2 className="text-sm font-semibold text-[#343A40]">Matriks Stok Darah Terhitung dari Kantong Valid</h2>
        <p className="mt-0.5 text-xs text-[#73777D]">Angka stok dihitung otomatis berdasarkan status aktual setiap kantong darah di database.</p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E5E5E2] text-[#73777D]">
              <tr>
                <th className="py-2 pr-3">Unit PMI</th>
                <th className="py-2 pr-3">Gol</th>
                <th className="py-2 pr-3">Komponen</th>
                <th className="py-2 pr-3 text-right">Tersedia</th>
                <th className="py-2 pr-3 text-right">Proses</th>
                <th className="py-2 pr-3 text-right">Terdistribusi</th>
                <th className="py-2 pr-3 text-right">Karantina/Rusak</th>
                <th className="py-2 text-right">Dekat Exp (&le;7h)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E5E2]">
              {(data?.matrix || []).map((row: any, i: number) => (
                <tr key={i}>
                  <td className="py-2 pr-3 font-medium text-[#343A40]">{row.pmi_unit_name}</td>
                  <td className="py-2 pr-3 font-mono-tabular font-bold text-[#B8202D]">{row.golongan_darah}</td>
                  <td className="py-2 pr-3 font-mono-tabular">{row.komponen_darah}</td>
                  <td className="py-2 pr-3 text-right font-mono-tabular font-semibold text-[#527A63]">{row.tersedia}</td>
                  <td className="py-2 pr-3 text-right font-mono-tabular">{row.dalam_proses}</td>
                  <td className="py-2 pr-3 text-right font-mono-tabular">{row.terdistribusi}</td>
                  <td className="py-2 pr-3 text-right font-mono-tabular text-[#8F1725]">{row.karantina + row.rusak + row.kedaluwarsa}</td>
                  <td className="py-2 text-right font-mono-tabular text-[#9A6E1C]">{row.mendekati_kedaluwarsa}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {(user?.role === "petugas" || user?.role === "admin") && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form onSubmit={handleAdjust} className="rounded-lg border border-[#E5E5E2] bg-white p-5 lg:col-span-5">
            <h3 className="text-sm font-semibold text-[#343A40]">Penyesuaian Status Kantong (Tercatat Audit Log)</h3>
            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-medium">Pilih Kantong Darah</label>
                <select value={adjBagId} onChange={(e) => setAdjBagId(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] bg-white px-2 font-mono-tabular">
                  {bags.map((b) => (
                    <option key={b.id} value={b.id}>{b.bag_code} ({b.golongan_darah} {b.komponen_darah} — {b.status})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium">Status Baru</label>
                <select value={adjStatus} onChange={(e) => setAdjStatus(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] bg-white px-2">
                  <option value="karantina">Karantina</option>
                  <option value="rusak">Rusak / Tidak Layak</option>
                  <option value="kedaluwarsa">Kedaluwarsa</option>
                  <option value="darah_tersedia">Kembalikan ke Tersedia</option>
                </select>
              </div>
              <div>
                <label className="block font-medium">Alasan Penyesuaian (Wajib)</label>
                <textarea required minLength={5} rows={2} value={adjReason} onChange={(e) => setAdjReason(e.target.value)} className="mt-1 w-full rounded border border-[#E5E5E2] p-2" />
              </div>
              <button type="submit" className="h-9 w-full rounded-md bg-[#B8202D] font-medium text-white hover:bg-[#8F1725]">
                Simpan Penyesuaian Stok
              </button>
            </div>
          </form>

          <div className="rounded-lg border border-[#E5E5E2] bg-white p-5 lg:col-span-7">
            <h3 className="text-sm font-semibold text-[#343A40]">Riwayat Pergerakan Stok</h3>
            <div className="mt-3 max-h-72 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E5E5E2] text-[#73777D]">
                  <tr>
                    <th className="py-2 pr-2">Waktu</th>
                    <th className="py-2 pr-2">Kantong</th>
                    <th className="py-2 pr-2">Delta</th>
                    <th className="py-2">Alasan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E2]">
                  {(data?.movements || []).map((m: any) => (
                    <tr key={m.id}>
                      <td className="py-2 pr-2 font-mono-tabular text-[#73777D]">{formatDateID(m.created_at, true)}</td>
                      <td className="py-2 pr-2 font-mono-tabular">{m.bag_code || `${m.golongan_darah} ${m.komponen_darah}`}</td>
                      <td className={`py-2 pr-2 font-mono-tabular font-semibold ${m.delta >= 0 ? "text-[#527A63]" : "text-[#8F1725]"}`}>
                        {m.delta > 0 ? `+${m.delta}` : m.delta}
                      </td>
                      <td className="py-2 text-[#343A40]">{m.alasan}</td>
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

// ================= BLOOD REQUESTS & DISTRIBUTIONS =================
export function RequestsPage() {
  const { user } = useAuth();
  const [requests, setRequests] = useState<any[]>([]);
  const [pmiUnits, setPmiUnits] = useState<any[]>([]);
  const [pmiId, setPmiId] = useState("1");
  const [urgensi, setUrgensi] = useState<"biasa" | "mendesak" | "darurat">("biasa");
  const [penjamin, setPenjamin] = useState<"umum" | "bpjs">("umum");
  const [noSepBpjs, setNoSepBpjs] = useState("");
  const [catatan, setCatatan] = useState("");
  const [items, setItems] = useState([{ golongan_darah: "O+", komponen_darah: "PRC", jumlah_diminta: 1 }]);
  const [reviewTarget, setReviewTarget] = useState<any>(null);
  const [reviewDecision, setReviewDecision] = useState<"Approved" | "Rejected" | "Under Review">("Approved");
  const [reviewNotes, setReviewNotes] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  async function load() {
    const [rRes, pRes] = await Promise.all([
      apiFetch<{ requests: any[] }>("/requests"),
      apiFetch<{ pmiUnits: any[] }>("/public/pmi-units"),
    ]);
    setRequests(rRes.requests);
    setPmiUnits(pRes.pmiUnits);
  }

  useEffect(() => {
    load().catch(() => {});
  }, []);

  async function handleCreateRequest(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    setErr("");
    try {
      const res = await apiFetch<{ request_number: string }>("/requests", {
        method: "POST",
        body: JSON.stringify({
          pmi_unit_id: Number(pmiId),
          urgensi,
          penjamin,
          no_sep_bpjs: penjamin === "bpjs" ? noSepBpjs.trim() : null,
          status: "Submitted",
          catatan,
          items,
        }),
      });
      setMsg(`Permintaan darah ${res.request_number} berhasil diajukan ke PMI/UTD.`);
      setCatatan("");
      setNoSepBpjs("");
      load();
    } catch (e2) {
      setErr((e2 as Error).message);
    }
  }

  async function handleReview(e: React.FormEvent) {
    e.preventDefault();
    if (!reviewTarget) return;
    setMsg("");
    setErr("");
    try {
      const res = await apiFetch<{ message: string }>(`/requests/${reviewTarget.id}/review`, {
        method: "POST",
        body: JSON.stringify({ decision: reviewDecision, catatan_petugas: reviewNotes }),
      });
      setMsg(res.message);
      setReviewTarget(null);
      setReviewNotes("");
      load();
    } catch (e2) {
      setErr((e2 as Error).message);
    }
  }

  return (
    <div className="space-y-6">
      {msg && <div className="rounded-md border border-[#D3E3D8] bg-[#EEF4F0] px-4 py-2.5 text-xs text-[#527A63]">{msg}</div>}
      {err && <div className="rounded-md border border-[#F2C7CE] bg-[#FBEAEC] px-4 py-2.5 text-xs text-[#8F1725]">{err}</div>}

      {(user?.role === "rumah_sakit" || user?.role === "admin") && (
        <form onSubmit={handleCreateRequest} className="rounded-lg border border-[#E5E5E2] bg-white p-5">
          <h2 className="text-sm font-semibold text-[#343A40]">Ajukan Permintaan Darah Baru</h2>
          <div className="mt-4 grid gap-4 md:grid-cols-4">
            <div>
              <label className="block text-xs font-medium">PMI / UTD Tujuan</label>
              <select value={pmiId} onChange={(e) => setPmiId(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] bg-white px-2 text-xs">
                {pmiUnits.map((u) => <option key={u.id} value={u.id}>{u.nama}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium">Tingkat Urgensi</label>
              <select value={urgensi} onChange={(e) => setUrgensi(e.target.value as any)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] bg-white px-2 text-xs">
                <option value="biasa">Biasa (Rutin)</option>
                <option value="mendesak">Mendesak</option>
                <option value="darurat">Darurat / Cito</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium">Penjamin Pasien</label>
              <select value={penjamin} onChange={(e) => setPenjamin(e.target.value as "umum" | "bpjs")} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] bg-white px-2 text-xs">
                <option value="umum">Umum / Mandiri</option>
                <option value="bpjs">BPJS Kesehatan (Pasien Rp 0)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium">Catatan Klinis / Ruangan</label>
              <input value={catatan} onChange={(e) => setCatatan(e.target.value)} placeholder="Contoh: Ruang Bedah / IGD" className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-3 text-xs" />
            </div>
          </div>

          {penjamin === "bpjs" && (
            <div className="mt-3 rounded-md border border-[#D3E3D8] bg-[#EEF4F0] p-3 text-xs">
              <div className="grid gap-3 md:grid-cols-2 md:items-center">
                <div>
                  <label className="block font-semibold text-[#527A63]">No. SEP BPJS Kesehatan</label>
                  <input
                    required
                    value={noSepBpjs}
                    onChange={(e) => setNoSepBpjs(e.target.value)}
                    placeholder="Contoh: 0123R0011226V000001"
                    className="mt-1 h-9 w-full rounded border border-[#D3E3D8] bg-white px-3 font-mono-tabular text-xs"
                  />
                </div>
                <p className="text-[11px] leading-relaxed text-[#343A40]">
                  Pasien BPJS tidak dikenakan biaya darah (Rp 0). Invoice BPPD tetap diterbitkan B2B antara Rumah Sakit dan PMI sebagai bukti audit & klaim INA-CBGs.
                </p>
              </div>
            </div>
          )}

          <div className="mt-4 space-y-2">
            {items.map((it, idx) => (
              <div key={idx} className="flex flex-wrap items-center gap-2">
                <select
                  value={it.golongan_darah}
                  onChange={(e) => setItems((prev) => prev.map((x, i) => (i === idx ? { ...x, golongan_darah: e.target.value } : x)))}
                  className="h-9 rounded border border-[#E5E5E2] bg-white px-2 text-xs"
                >
                  {GOLONGAN_DARAH.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
                <select
                  value={it.komponen_darah}
                  onChange={(e) => setItems((prev) => prev.map((x, i) => (i === idx ? { ...x, komponen_darah: e.target.value } : x)))}
                  className="h-9 rounded border border-[#E5E5E2] bg-white px-2 text-xs"
                >
                  {KOMPONEN_DARAH.map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={it.jumlah_diminta}
                  onChange={(e) => setItems((prev) => prev.map((x, i) => (i === idx ? { ...x, jumlah_diminta: Number(e.target.value) } : x)))}
                  className="h-9 w-24 rounded border border-[#E5E5E2] px-2 font-mono-tabular text-xs"
                />
                <span className="text-xs text-[#73777D]">kantong</span>
              </div>
            ))}
            <button
              type="button"
              onClick={() => setItems((prev) => [...prev, { golongan_darah: "A+", komponen_darah: "PRC", jumlah_diminta: 1 }])}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#B8202D] hover:underline"
            >
              <Plus className="size-3.5" /> Tambah Item Komponen
            </button>
          </div>

          <div className="mt-4">
            <button type="submit" className="h-9 rounded-md bg-[#B8202D] px-5 text-xs font-medium text-white hover:bg-[#8F1725]">
              Kirim Permintaan Darah
            </button>
          </div>
        </form>
      )}

      <div className="rounded-lg border border-[#E5E5E2] bg-white p-5">
        <h2 className="text-sm font-semibold text-[#343A40]">Daftar Permintaan Darah</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E5E5E2] text-[#73777D]">
              <tr>
                <th className="py-2 pr-3">No. Permintaan</th>
                <th className="py-2 pr-3">Rumah Sakit · UTD</th>
                <th className="py-2 pr-3">Kebutuhan</th>
                <th className="py-2 pr-3">Urgensi</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">BPPD</th>
                <th className="py-2 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E5E2]">
              {requests.map((r) => (
                <tr key={r.id}>
                  <td className="py-2.5 pr-3">
                    <p className="font-mono-tabular font-semibold text-[#343A40]">{r.request_number}</p>
                    {r.penjamin === "bpjs" && (
                      <span className="mt-1 inline-flex items-center rounded bg-[#EEF4F0] px-1.5 py-0.5 text-[10px] font-semibold text-[#527A63]">
                        BPJS {r.no_sep_bpjs ? `· ${r.no_sep_bpjs}` : ""}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 pr-3">
                    <p className="font-medium">{r.hospital_name}</p>
                    <p className="text-[11px] text-[#73777D]">{r.pmi_unit_name}</p>
                  </td>
                  <td className="py-2.5 pr-3 font-mono-tabular">
                    {(r.items || []).map((it: any) => `${it.golongan_darah} ${it.komponen_darah} (${it.jumlah_diminta})`).join(", ")}
                  </td>
                  <td className="py-2.5 pr-3"><StatusBadge status={r.urgensi} /></td>
                  <td className="py-2.5 pr-3"><StatusBadge status={r.status} /></td>
                  <td className="py-2.5 pr-3">
                    {r.invoice_number ? (
                      <div>
                        <p className="font-mono-tabular text-[11px]">{r.invoice_number}</p>
                        <p className="font-mono-tabular font-semibold">{formatRupiah(r.total_amount)}</p>
                      </div>
                    ) : (
                      <span className="text-[#73777D]">—</span>
                    )}
                  </td>
                  <td className="py-2.5 text-right space-x-2">
                    {(user?.role === "petugas" || user?.role === "admin") &&
                      ["Submitted", "Under Review"].includes(r.status) && (
                        <button
                          type="button"
                          onClick={() => {
                            setReviewTarget(r);
                            setReviewNotes("Stok terverifikasi dan dialokasikan sesuai FEFO");
                          }}
                          className="rounded bg-[#B8202D] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#8F1725]"
                        >
                          Proses
                        </button>
                      )}
                    {user?.role === "rumah_sakit" && ["Submitted", "Under Review"].includes(r.status) && (
                      <button
                        type="button"
                        onClick={() => apiFetch(`/requests/${r.id}/cancel`, { method: "POST" }).then(load)}
                        className="text-xs font-medium text-[#8F1725] hover:underline"
                      >
                        Batalkan
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {reviewTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={handleReview} className="w-full max-w-md rounded-lg border border-[#E5E5E2] bg-white p-6 space-y-4">
            <h3 className="text-base font-semibold text-[#343A40]">Keputusan Permintaan {reviewTarget.request_number}</h3>
            <p className="text-xs text-[#73777D]">
              Penyetujuan otomatis mengalokasikan kantong darah FEFO (mendekati kedaluwarsa lebih dulu) dan menerbitkan invoice BPPD snapshot.
            </p>
            <div>
              <label className="block text-xs font-medium">Keputusan</label>
              <select value={reviewDecision} onChange={(e) => setReviewDecision(e.target.value as any)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] bg-white px-2 text-xs">
                <option value="Approved">Setujui & Siapkan Distribusi</option>
                <option value="Under Review">Tandai Dalam Tinjauan</option>
                <option value="Rejected">Tolak Permintaan</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium">Catatan Keputusan</label>
              <textarea required rows={3} value={reviewNotes} onChange={(e) => setReviewNotes(e.target.value)} className="mt-1 w-full rounded border border-[#E5E5E2] p-2 text-xs" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReviewTarget(null)} className="rounded border border-[#E5E5E2] px-4 py-1.5 text-xs">Batal</button>
              <button type="submit" className="rounded bg-[#B8202D] px-4 py-1.5 text-xs font-medium text-white">Simpan Keputusan</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function DistributionsPage() {
  const { user } = useAuth();
  const [list, setList] = useState<any[]>([]);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  async function load() {
    const res = await apiFetch<{ distributions: any[] }>("/distributions");
    setList(res.distributions);
  }

  useEffect(() => {
    load().catch(() => {});
  }, []);

  async function handleDispatch(id: number) {
    setMsg("");
    setErr("");
    try {
      const res = await apiFetch<{ message: string }>(`/distributions/${id}/dispatch`, {
        method: "POST",
        body: JSON.stringify({ kurir_nama: "Armada Cold Chain PMI", suhu_berangkat: 3.8, catatan_pengiriman: "Pengiriman rantai dingin terpantau" }),
      });
      setMsg(res.message);
      load();
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  async function handleReceive(id: number) {
    setMsg("");
    setErr("");
    try {
      const res = await apiFetch<{ message: string }>(`/distributions/${id}/receive`, {
        method: "POST",
        body: JSON.stringify({ suhu_terima: 4.1, condition_status: "baik", catatan_penerimaan: "Kantong dan segel QR diverifikasi lengkap" }),
      });
      setMsg(res.message);
      load();
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  async function handleMarkUsed(bagId: number) {
    setMsg("");
    setErr("");
    try {
      const res = await apiFetch<{ message: string }>(`/blood-bags/${bagId}/use`, { method: "POST" });
      setMsg(res.message);
      load();
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  return (
    <div className="space-y-4">
      {msg && <div className="rounded-md border border-[#D3E3D8] bg-[#EEF4F0] px-4 py-2.5 text-xs text-[#527A63]">{msg}</div>}
      {err && <div className="rounded-md border border-[#F2C7CE] bg-[#FBEAEC] px-4 py-2.5 text-xs text-[#8F1725]">{err}</div>}

      {list.map((d) => (
        <div key={d.id} className="rounded-lg border border-[#E5E5E2] bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5E5E2] pb-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono-tabular text-base font-bold text-[#343A40]">{d.resi_number}</span>
                <StatusBadge status={d.status} />
              </div>
              <p className="mt-1 text-xs text-[#73777D]">
                Permintaan <span className="font-mono-tabular">{d.request_number}</span> · {d.pmi_unit_name} → {d.hospital_name}
              </p>
              <p className="mt-1 text-xs text-[#73777D]">
                Suhu Berangkat: <span className="font-mono-tabular font-semibold">{d.suhu_berangkat ?? "—"}°C</span> · Suhu Tiba:{" "}
                <span className="font-mono-tabular font-semibold">{d.suhu_tiba ?? "—"}°C</span>
              </p>
            </div>
            <div className="flex gap-2">
              {(user?.role === "petugas" || user?.role === "admin") && d.status === "Preparing" && (
                <button type="button" onClick={() => handleDispatch(d.id)} className="rounded-md bg-[#B8202D] px-4 py-2 text-xs font-medium text-white hover:bg-[#8F1725]">
                  Kirim Sekarang (In Transit)
                </button>
              )}
              {(user?.role === "rumah_sakit" || user?.role === "admin") && d.status === "In Transit" && (
                <button type="button" onClick={() => handleReceive(d.id)} className="rounded-md bg-[#527A63] px-4 py-2 text-xs font-medium text-white hover:opacity-90">
                  Verifikasi & Konfirmasi Penerimaan RS
                </button>
              )}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {(d.bags || []).map((b: any) => (
              <div key={b.id} className="flex items-center gap-2 rounded border border-[#E5E5E2] bg-[#F5F5F3] px-3 py-1.5 text-xs">
                <span className="font-mono-tabular font-semibold text-[#343A40]">{b.bag_code}</span>
                <span className="text-[#73777D]">{b.golongan_darah} {b.komponen_darah}</span>
                <StatusBadge status={b.status} />
                {(user?.role === "rumah_sakit" || user?.role === "admin") && b.status === "penerimaan_rs" && (
                  <button type="button" onClick={() => handleMarkUsed(b.id)} className="font-medium text-[#B8202D] hover:underline">
                    Tandai Digunakan
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

import { useEffect, useState } from "react";
import { apiFetch, formatDateID } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { INFORMED_CONSENT_TEXT, KUESIONER_SECTIONS } from "../shared/blood";
import { QrCodeDisplay } from "../components/ui/QrCodeBox";
import { StatusBadge } from "../components/ui/StatusBadge";
import {
  CheckCircle2,
  MapPin,
  Calendar,
  X,
  ShieldCheck,
  AlertTriangle,
  Activity,
  Scale,
  Droplets,
  FileText,
} from "lucide-react";

function parseJsonSafe(raw: unknown, fallback: any = {}) {
  if (!raw) return fallback;
  if (typeof raw === "object") return raw;
  try {
    return JSON.parse(String(raw));
  } catch {
    return fallback;
  }
}

function formatAntrian(no?: number | null) {
  if (!no) return "—";
  return `A-${String(no).padStart(3, "0")}`;
}

export function DonorWorkspace({ tab }: { tab: string }) {
  const { user, refreshUser } = useAuth();
  const [profile, setProfile] = useState<any>(null);
  const [events, setEvents] = useState<any[]>([]);
  const [histories, setHistories] = useState<any[]>([]);
  const [registrations, setRegistrations] = useState<any[]>([]);
  const [educations, setEducations] = useState<any[]>([]);
  const [communities, setCommunities] = useState<any[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Form states for profile (Halaman 1: DIISI OLEH DONOR)
  const [nama, setNama] = useState(user?.nama || "");
  const [nik, setNik] = useState("");
  const [tempatLahir, setTempatLahir] = useState("");
  const [tglLahir, setTglLahir] = useState("");
  const [gender, setGender] = useState<"L" | "P">("L");
  const [golongan, setGolongan] = useState("O+");
  const [alamat, setAlamat] = useState("");
  const [kelurahan, setKelurahan] = useState("");
  const [kecamatan, setKecamatan] = useState("");
  const [kota, setKota] = useState("");
  const [pekerjaan, setPekerjaan] = useState("");
  const [alamatKantor, setAlamatKantor] = useState("");
  const [teleponKantor, setTeleponKantor] = useState("");
  const [penghargaan, setPenghargaan] = useState<string[]>([]);
  const [bersediaPuasa, setBersediaPuasa] = useState(true);
  const [bersediaKhusus, setBersediaKhusus] = useState(true);

  // Kuesioner Modal state (Halaman 2: 41 Pertanyaan + Informed Consent)
  const [selectedEvent, setSelectedEvent] = useState<any>(null);
  const [jawaban, setJawaban] = useState<Record<string, boolean>>({ sehatHariIni: true });
  const [kuesionerDetail, setKuesionerDetail] = useState<Record<string, string>>({});
  const [consentAgreed, setConsentAgreed] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Detail Modal state untuk Kuesioner & Hasil Wawancara
  const [detailReg, setDetailReg] = useState<any>(null);

  async function loadAll() {
    setError("");
    try {
      if (tab === "donor-profile") {
        const res = await apiFetch<{ profile: any }>("/donor/profile");
        setProfile(res.profile);
        if (res.profile) {
          setNik(res.profile.nik || "");
          setTempatLahir(res.profile.tempat_lahir || "");
          setTglLahir(res.profile.tanggal_lahir || "");
          setGender(res.profile.jenis_kelamin || "L");
          setGolongan(res.profile.golongan_darah || "O+");
          setAlamat(res.profile.alamat || "");
          setKelurahan(res.profile.kelurahan || "");
          setKecamatan(res.profile.kecamatan || "");
          setKota(res.profile.kota || "");
          setPekerjaan(res.profile.pekerjaan || "");
          setAlamatKantor(res.profile.alamat_kantor || "");
          setTeleponKantor(res.profile.telepon_kantor || "");
          try {
            setPenghargaan(JSON.parse(res.profile.penghargaan_json || "[]"));
          } catch {
            setPenghargaan([]);
          }
          setBersediaPuasa(res.profile.bersedia_puasa !== 0);
          setBersediaKhusus(res.profile.bersedia_keperluan_tertentu !== 0);
        }
      } else if (tab === "donor-events") {
        const res = await apiFetch<{ events: any[] }>("/donor/events");
        setEvents(res.events);
      } else if (tab === "donor-history") {
        const res = await apiFetch<{ histories: any[]; registrations: any[] }>("/donor/histories");
        setHistories(res.histories);
        setRegistrations(res.registrations);
      } else if (tab === "donor-edukasi") {
        const res = await apiFetch<{ items: any[] }>("/public/edukasi");
        setEducations(res.items);
      } else if (tab === "donor-komunitas") {
        const res = await apiFetch<{ items: any[] }>("/public/komunitas");
        setCommunities(res.items);
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    loadAll();
  }, [tab]);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setMessage("");
    setError("");
    try {
      await apiFetch("/donor/profile", {
        method: "PUT",
        body: JSON.stringify({
          nama,
          nik,
          tempat_lahir: tempatLahir,
          tanggal_lahir: tglLahir,
          jenis_kelamin: gender,
          golongan_darah: golongan,
          alamat,
          kelurahan,
          kecamatan,
          kota,
          pekerjaan,
          alamat_kantor: alamatKantor,
          telepon_kantor: teleponKantor,
          penghargaan_json: penghargaan,
          bersedia_puasa: bersediaPuasa,
          bersedia_keperluan_tertentu: bersediaKhusus,
        }),
      });
      await refreshUser();
      await loadAll();
      setMessage("Profil pendonor berhasil diperbarui.");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleRegisterEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedEvent) return;
    if (!consentAgreed) {
      setError("Harap centang persetujuan Informed Consent Donor terlebih dahulu.");
      return;
    }
    setSubmitting(true);
    setError("");
    setMessage("");
    try {
      const res = await apiFetch<{
        registration_code: string;
        nomor_antrian?: number;
        kuesioner_lolos: boolean;
        keputusan: string;
        tunda_sampai: string | null;
      }>(`/donor/events/${selectedEvent.id}/register`, {
        method: "POST",
        body: JSON.stringify({
          jawaban,
          detail: kuesionerDetail,
          informed_consent_agreed: consentAgreed,
        }),
      });
      setSelectedEvent(null);
      const LABEL_KEPUTUSAN: Record<string, string> = {
        lolos: "Lolos skrining awal",
        perlu_perhatian: "Perlu perhatian petugas",
        tunda: "Ditunda sementara",
        tidak_boleh: "Belum dapat mendonor",
      };
      setMessage(
        `Terdaftar dengan No. Antrian ${formatAntrian(res.nomor_antrian)} (Kode QR: ${res.registration_code}). Hasil skrining: ${
          LABEL_KEPUTUSAN[res.keputusan] ?? "Perlu evaluasi wawancara dokter"
        }${res.tunda_sampai ? ` (boleh donor lagi mulai ${res.tunda_sampai})` : ""}.`
      );
      loadAll();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelReg(regId: number) {
    try {
      await apiFetch(`/donor/registrations/${regId}/cancel`, { method: "POST" });
      setMessage("Pendaftaran kegiatan dibatalkan.");
      loadAll();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const parsedKuesioner = detailReg ? parseJsonSafe(detailReg.kuesioner_json, {}) : {};
  const parsedWawancara = detailReg ? parseJsonSafe(detailReg.wawancara_json, null) : null;

  return (
    <div className="space-y-6">
      {message && (
        <div className="rounded-md border border-[#D3E3D8] bg-[#EEF4F0] px-4 py-3 text-xs font-medium text-[#527A63]">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-md border border-[#F2C7CE] bg-[#FBEAEC] px-4 py-3 text-xs font-medium text-[#8F1725]">
          {error}
        </div>
      )}

      {tab === "donor-profile" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="rounded-lg border border-[#E5E5E2] bg-white p-6 lg:col-span-4">
            <h2 className="text-sm font-semibold text-[#343A40]">Kartu Pendonor Digital</h2>
            <p className="mt-1 text-xs text-[#73777D]">Tunjukkan QR ini atau kode registrasi saat check-in kegiatan.</p>
            <div className="mt-4 flex flex-col items-center">
              <QrCodeDisplay value={profile?.donor_code || `USER-${user?.id}`} caption={profile?.donor_code} />
              <div className="mt-4 w-full space-y-1.5 border-t border-[#E5E5E2] pt-3 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#73777D]">Nama</span>
                  <span className="font-semibold text-[#343A40]">{user?.nama}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#73777D]">Golongan Darah</span>
                  <span className="font-mono-tabular font-bold text-[#B8202D]">{profile?.golongan_darah || "—"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#73777D]">Total Donasi</span>
                  <span className="font-mono-tabular font-semibold">{profile?.total_donations ?? 0} kali</span>
                </div>
              </div>
            </div>
          </div>

          <form onSubmit={handleSaveProfile} className="rounded-lg border border-[#E5E5E2] bg-white p-6 lg:col-span-8">
            <h2 className="text-sm font-semibold text-[#343A40]">Formulir Identitas Pendonor (Diisi Oleh Donor)</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[#343A40]">Nama Lengkap (Huruf Kapital)</label>
                <input
                  type="text"
                  required
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                  className="mt-1 h-10 w-full rounded-md border border-[#E5E5E2] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#343A40]">No. KTP / SIM / Paspor</label>
                <input
                  type="text"
                  value={nik}
                  onChange={(e) => setNik(e.target.value)}
                  className="mt-1 h-10 w-full rounded-md border border-[#E5E5E2] px-3 font-mono-tabular text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#343A40]">Tempat Lahir</label>
                <input
                  type="text"
                  value={tempatLahir}
                  onChange={(e) => setTempatLahir(e.target.value)}
                  className="mt-1 h-10 w-full rounded-md border border-[#E5E5E2] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#343A40]">Tanggal Lahir</label>
                <input
                  type="date"
                  value={tglLahir}
                  onChange={(e) => setTglLahir(e.target.value)}
                  className="mt-1 h-10 w-full rounded-md border border-[#E5E5E2] px-3 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#343A40]">Jenis Kelamin</label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value as "L" | "P")}
                    className="mt-1 h-10 w-full rounded-md border border-[#E5E5E2] bg-white px-3 text-sm"
                  >
                    <option value="L">Laki-laki</option>
                    <option value="P">Perempuan</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#343A40]">Golongan Darah</label>
                  <select
                    value={golongan}
                    onChange={(e) => setGolongan(e.target.value)}
                    className="mt-1 h-10 w-full rounded-md border border-[#E5E5E2] bg-white px-3 text-sm"
                  >
                    {["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"].map((g) => (
                      <option key={g} value={g}>{g}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#343A40]">Pekerjaan</label>
                <input
                  type="text"
                  value={pekerjaan}
                  onChange={(e) => setPekerjaan(e.target.value)}
                  className="mt-1 h-10 w-full rounded-md border border-[#E5E5E2] px-3 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#343A40]">Alamat Rumah</label>
                <textarea
                  rows={2}
                  required
                  value={alamat}
                  onChange={(e) => setAlamat(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#E5E5E2] p-3 text-sm"
                />
              </div>
              <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                <div>
                  <label className="block text-xs font-medium text-[#343A40]">Kelurahan</label>
                  <input value={kelurahan} onChange={(e) => setKelurahan(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-[#E5E5E2] px-2.5 text-xs" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#343A40]">Kecamatan</label>
                  <input value={kecamatan} onChange={(e) => setKecamatan(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-[#E5E5E2] px-2.5 text-xs" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#343A40]">Kota</label>
                  <input value={kota} onChange={(e) => setKota(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-[#E5E5E2] px-2.5 text-xs" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#343A40]">Alamat Kantor</label>
                <input value={alamatKantor} onChange={(e) => setAlamatKantor(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-[#E5E5E2] px-3 text-xs" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#343A40]">No. Telp Kantor</label>
                <input value={teleponKantor} onChange={(e) => setTeleponKantor(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-[#E5E5E2] px-3 font-mono-tabular text-xs" />
              </div>
              <div className="sm:col-span-2 space-y-2 border-t border-[#E5E5E2] pt-3 text-xs">
                <p className="font-medium text-[#343A40]">Penghargaan yang telah diterima:</p>
                <div className="flex flex-wrap gap-3">
                  {["10X", "25X", "50X", "75X", "100X"].map((p) => (
                    <label key={p} className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={penghargaan.includes(p)}
                        onChange={(e) =>
                          setPenghargaan((prev) => (e.target.checked ? [...prev, p] : prev.filter((x) => x !== p)))
                        }
                      />
                      {p}
                    </label>
                  ))}
                </div>
                <div className="flex flex-wrap gap-6 pt-2">
                  <label className="inline-flex items-center gap-2">
                    <input type="checkbox" checked={bersediaPuasa} onChange={(e) => setBersediaPuasa(e.target.checked)} />
                    Bersediakah saudara donor pada waktu bulan puasa?
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input type="checkbox" checked={bersediaKhusus} onChange={(e) => setBersediaKhusus(e.target.checked)} />
                    Bersediakah donor di luar donor rutin untuk keperluan tertentu?
                  </label>
                </div>
              </div>
            </div>
            <div className="mt-5">
              <button type="submit" className="rounded-md bg-[#B8202D] px-5 py-2 text-sm font-medium text-white hover:bg-[#8F1725]">
                Simpan Profil
              </button>
            </div>
          </form>
        </div>
      )}

      {tab === "donor-events" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[#343A40]">Jadwal & Kegiatan Donor Darah</h2>
              <p className="text-xs text-[#73777D]">Pilih kegiatan untuk mengisi kuesioner skrining awal dan menerima QR check-in.</p>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {events.map((ev) => (
              <div key={ev.id} className="flex flex-col justify-between rounded-lg border border-[#E5E5E2] bg-white p-5">
                <div>
                  <p className="text-xs text-[#73777D]">
                    {ev.pmi_unit_name} · <span className="font-mono-tabular">{ev.pendaftar_count}/{ev.kuota} peserta</span>
                  </p>
                  <h3 className="mt-1.5 text-base font-semibold text-[#343A40]">{ev.judul}</h3>
                  <p className="mt-1 text-xs text-[#73777D]">{ev.deskripsi}</p>
                  <div className="mt-3 space-y-1 text-xs text-[#343A40]">
                    <p className="flex items-center gap-1.5"><MapPin className="size-3.5 text-[#73777D]" /> {ev.lokasi}</p>
                    <p className="flex items-center gap-1.5 font-mono-tabular"><Calendar className="size-3.5 text-[#73777D]" /> {formatDateID(ev.tanggal_mulai, true)}</p>
                  </div>
                </div>

                <div className="mt-4 border-t border-[#E5E5E2] pt-4">
                  {ev.my_registration_id && ev.my_registration_status !== "dibatalkan" ? (
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={ev.my_registration_status} />
                        {ev.my_nomor_antrian && (
                          <span className="rounded bg-[#FBEAEC] px-2 py-0.5 font-mono-tabular text-xs font-bold text-[#B8202D]">
                            Antrian {formatAntrian(ev.my_nomor_antrian)}
                          </span>
                        )}
                        <span className="font-mono-tabular text-xs font-semibold text-[#343A40]">{ev.my_registration_code}</span>
                      </div>
                      {ev.my_registration_status === "menunggu_checkin" && (
                        <button
                          type="button"
                          onClick={() => handleCancelReg(ev.my_registration_id)}
                          className="text-xs font-medium text-[#8F1725] hover:underline"
                        >
                          Batalkan
                        </button>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedEvent(ev);
                        setJawaban({ sehatHariIni: true });
                      }}
                      className="rounded-md bg-[#B8202D] px-4 py-2 text-xs font-medium text-white hover:bg-[#8F1725]"
                    >
                      Daftar & Isi Kuesioner
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Kuesioner Modal (Halaman 2: 41 Pertanyaan & Informed Consent) */}
          {selectedEvent && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
              <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-lg border border-[#E5E5E2] bg-white p-6">
                <div className="flex items-start justify-between gap-4 border-b border-[#E5E5E2] pb-3">
                  <div>
                    <h3 className="text-base font-semibold text-[#343A40]">
                      Formulir Kuesioner (41 Pertanyaan) & Informed Consent Donor
                    </h3>
                    <p className="text-xs text-[#73777D]">
                      {selectedEvent.judul} — Mohon diisi dengan sejujurnya untuk keselamatan Anda & calon penerima darah
                    </p>
                  </div>
                  <button type="button" onClick={() => setSelectedEvent(null)} className="text-[#73777D] hover:text-[#343A40]">
                    <X className="size-5" />
                  </button>
                </div>

                <form onSubmit={handleRegisterEvent} className="mt-4 space-y-5">
                  {KUESIONER_SECTIONS.map((sec) => (
                    <div key={sec.label} className="space-y-2">
                      <h4 className="text-xs font-semibold text-[#B8202D]">{sec.label}</h4>
                      <div className="space-y-2 rounded-md border border-[#E5E5E2] p-3">
                        {sec.questions.map((q) => (
                          <div key={q.id} className="border-b border-[#F5F5F3] pb-2 text-xs last:border-0 last:pb-0">
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-[#343A40]">
                                <strong className="font-mono-tabular mr-1">{q.num}.</strong>
                                {q.text}
                              </span>
                              <div className="flex shrink-0 items-center gap-3">
                                <label className="inline-flex items-center gap-1">
                                  <input
                                    type="radio"
                                    name={q.id}
                                    checked={Boolean(jawaban[q.id]) === true}
                                    onChange={() => setJawaban((prev) => ({ ...prev, [q.id]: true }))}
                                  />
                                  Ya
                                </label>
                                <label className="inline-flex items-center gap-1">
                                  <input
                                    type="radio"
                                    name={q.id}
                                    checked={Boolean(jawaban[q.id]) === false}
                                    onChange={() => setJawaban((prev) => ({ ...prev, [q.id]: false }))}
                                  />
                                  Tidak
                                </label>
                              </div>
                            </div>
                            {q.hasDetail && Boolean(jawaban[q.id]) && (
                              <input
                                type="text"
                                placeholder="Jika Ya, kehamilan keberapa?"
                                value={kuesionerDetail[q.id] || ""}
                                onChange={(e) => setKuesionerDetail((prev) => ({ ...prev, [q.id]: e.target.value }))}
                                className="mt-1.5 h-8 w-full rounded border border-[#E5E5E2] px-2.5 text-xs"
                              />
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}

                  <div className="rounded-md border border-[#E5E5E2] bg-[#FAF9F7] p-4 text-xs">
                    <p className="font-semibold text-[#343A40]">Informed Consent Donor</p>
                    <p className="mt-1.5 leading-relaxed text-[#73777D]">{INFORMED_CONSENT_TEXT}</p>
                    <label className="mt-3 flex items-start gap-2 font-medium text-[#343A40]">
                      <input
                        type="checkbox"
                        checked={consentAgreed}
                        onChange={(e) => setConsentAgreed(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span>Saya menyatakan seluruh jawaban di atas jujur dan menyetujui Informed Consent Donor PMI.</span>
                    </label>
                  </div>

                  <div className="flex justify-end gap-2 border-t border-[#E5E5E2] pt-4">
                    <button
                      type="button"
                      onClick={() => setSelectedEvent(null)}
                      className="rounded-md border border-[#E5E5E2] px-4 py-2 text-xs font-medium text-[#343A40]"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="rounded-md bg-[#B8202D] px-5 py-2 text-xs font-medium text-white hover:bg-[#8F1725]"
                    >
                      {submitting ? "Menyimpan..." : "Kirim & Terbitkan QR Check-in"}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "donor-history" && (
        <div className="space-y-6">
          <div className="rounded-lg border border-[#E5E5E2] bg-white p-5">
            <h2 className="text-sm font-semibold text-[#343A40]">Riwayat Donasi Terverifikasi</h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E5E5E2] text-[#73777D]">
                  <tr>
                    <th className="py-2 pr-4">Tanggal Donor</th>
                    <th className="py-2 pr-4">Kode Kantong</th>
                    <th className="py-2 pr-4">Unit PMI</th>
                    <th className="py-2 pr-4">Golongan</th>
                    <th className="py-2 pr-4">Volume</th>
                    <th className="py-2">Catatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E2]">
                  {histories.length === 0 ? (
                    <tr><td colSpan={6} className="py-6 text-center text-[#73777D]">Belum ada riwayat donasi selesai.</td></tr>
                  ) : (
                    histories.map((h) => (
                      <tr key={h.id}>
                        <td className="py-2.5 pr-4 font-mono-tabular">{formatDateID(h.tanggal_donor)}</td>
                        <td className="py-2.5 pr-4 font-mono-tabular font-semibold text-[#B8202D]">{h.bag_id_code}</td>
                        <td className="py-2.5 pr-4">{h.pmi_unit_name}</td>
                        <td className="py-2.5 pr-4 font-mono-tabular font-semibold">{h.golongan_darah}</td>
                        <td className="py-2.5 pr-4 font-mono-tabular">{h.volume_ml} mL</td>
                        <td className="py-2.5 text-[#73777D]">{h.catatan}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-lg border border-[#E5E5E2] bg-white p-5">
            <h2 className="text-sm font-semibold text-[#343A40]">Tiket & Status Pendaftaran Kegiatan</h2>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {registrations.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-4 rounded-md border border-[#E5E5E2] p-4">
                  <div className="space-y-1 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={r.status} />
                      {r.nomor_antrian && (
                        <span className="rounded bg-[#FBEAEC] px-2 py-0.5 font-mono-tabular font-bold text-[#B8202D]">
                          Antrian {formatAntrian(r.nomor_antrian)}
                        </span>
                      )}
                    </div>
                    <p className="pt-1 font-semibold text-[#343A40]">{r.judul}</p>
                    <p className="text-[#73777D]">{r.pmi_unit_name} · {formatDateID(r.tanggal_mulai)}</p>
                    <p className="font-mono-tabular text-[#343A40]">Kode: {r.registration_code}</p>
                    <button
                      type="button"
                      onClick={() => setDetailReg(r)}
                      className="mt-1 inline-flex items-center gap-1 font-medium text-[#B8202D] hover:underline"
                    >
                      Lihat Kuesioner &amp; Hasil Wawancara
                    </button>
                  </div>
                  <QrCodeDisplay value={r.registration_code} size={86} />
                </div>
              ))}
            </div>
          </div>

          {/* Modal Detail Kuesioner & Hasil Wawancara */}
          {detailReg && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
              <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-[#E5E5E2] bg-white p-6">
                <div className="flex items-start justify-between gap-4 border-b border-[#E5E5E2] pb-3">
                  <div>
                    <h3 className="text-base font-semibold text-[#343A40]">
                      Detail Pendaftaran — {detailReg.judul}
                    </h3>
                    <p className="font-mono-tabular text-xs text-[#73777D]">
                      No. Antrian: <strong className="text-[#B8202D]">{formatAntrian(detailReg.nomor_antrian)}</strong> · Kode: {detailReg.registration_code} · {detailReg.pmi_unit_name}
                    </p>
                  </div>
                  <button type="button" onClick={() => setDetailReg(null)} className="text-[#73777D] hover:text-[#343A40]">
                    <X className="size-5" />
                  </button>
                </div>

                <div className="mt-4 space-y-5">
                  {/* Banner Skrining Awal */}
                  {Number(detailReg.kuesioner_lolos) === 1 ? (
                    <div className="flex flex-col items-center rounded-lg border border-[#D3E3D8] bg-[#EEF4F0] p-5 text-center">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#527A63] shadow-xs">
                        <ShieldCheck className="size-5" />
                      </div>
                      <h4 className="mt-2.5 text-sm font-semibold text-[#343A40]">Lolos Skrining Awal</h4>
                      <p className="mt-1 max-w-md text-xs text-[#527A63]">
                        Jawaban kuesioner Anda tidak menunjukkan faktor risiko. Kelayakan akhir tetap ditentukan petugas saat wawancara medis.
                      </p>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center rounded-lg border border-[#F5E0A3] bg-[#FEF9E7] p-5 text-center">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#B7791F] shadow-xs">
                        <AlertTriangle className="size-5" />
                      </div>
                      <h4 className="mt-2.5 text-sm font-semibold text-[#343A40]">Perlu Perhatian Petugas</h4>
                      <p className="mt-1 max-w-md text-xs text-[#975A16]">
                        Beberapa jawaban Anda menunjukkan kemungkinan faktor risiko. Petugas akan meninjau lebih lanjut saat wawancara medis.
                      </p>
                    </div>
                  )}

                  {/* Hasil Wawancara */}
                  <div className="rounded-lg border border-[#E5E5E2] bg-white p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-semibold text-[#343A40]">Hasil Wawancara — {detailReg.judul}</h4>
                      <StatusBadge status={detailReg.status} />
                    </div>
                    {parsedWawancara ? (
                      <div className="mt-3 divide-y divide-[#F5F5F3] text-xs">
                        <div className="flex items-center justify-between py-2.5">
                          <span className="inline-flex items-center gap-2 text-[#73777D]">
                            <Activity className="size-4" /> Tensi
                          </span>
                          <span className="font-mono-tabular font-semibold text-[#343A40]">
                            {parsedWawancara.tekananDarah || "—"}
                          </span>
                        </div>
                        <div className="flex items-center justify-between py-2.5">
                          <span className="inline-flex items-center gap-2 text-[#73777D]">
                            <Scale className="size-4" /> Berat Badan
                          </span>
                          <span className="font-mono-tabular font-semibold text-[#343A40]">
                            {parsedWawancara.beratBadan ? `${parsedWawancara.beratBadan} kg` : "—"}
                          </span>
                        </div>
                        <div className="flex items-center justify-between py-2.5">
                          <span className="inline-flex items-center gap-2 text-[#73777D]">
                            <Droplets className="size-4" /> Hemoglobin
                          </span>
                          <span className="font-mono-tabular font-semibold text-[#343A40]">
                            {parsedWawancara.hemoglobin ? `${parsedWawancara.hemoglobin} g/dL` : "—"}
                          </span>
                        </div>
                        <div className="flex items-start justify-between gap-4 py-2.5">
                          <span className="inline-flex shrink-0 items-center gap-2 text-[#73777D]">
                            <FileText className="size-4" /> Catatan
                          </span>
                          <span className="text-right font-medium text-[#343A40]">
                            {parsedWawancara.catatan || "—"}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-3 text-xs text-[#73777D]">
                        Belum ada hasil wawancara medis dari petugas UTD.
                      </p>
                    )}
                  </div>

                  {/* Ringkasan Jawaban Kuesioner */}
                  <div className="rounded-lg border border-[#E5E5E2] bg-white p-4">
                    <h4 className="text-sm font-semibold text-[#343A40]">Kuesioner — {detailReg.judul}</h4>
                    <div className="mt-3 space-y-4">
                      {KUESIONER_SECTIONS.map((sec) => (
                        <div key={sec.label}>
                          <p className="text-[11px] font-bold uppercase tracking-wide text-[#B8202D]">{sec.label}</p>
                          <div className="mt-1.5 divide-y divide-[#F5F5F3]">
                            {sec.questions.map((q) => {
                              const ans = Boolean(parsedKuesioner[q.id]);
                              return (
                                <div key={q.id} className="flex items-center justify-between gap-3 py-1.5 text-xs">
                                  <span className="text-[#343A40]">{q.text}</span>
                                  <span
                                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                                      ans
                                        ? "bg-[#FBEAEC] text-[#B8202D]"
                                        : "bg-[#F5F5F3] text-[#73777D]"
                                    }`}
                                  >
                                    {ans ? "Ya" : "Tidak"}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "donor-syarat" && (
        <div className="rounded-lg border border-[#E5E5E2] bg-white p-6">
          <h2 className="text-base font-semibold text-[#343A40]">Persyaratan Umum Donor Darah</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {[
              "Berusia 17–65 tahun dan sehat jasmani maupun rohani.",
              "Berat badan minimal 45 kg.",
              "Tekanan darah sistolik 100–170 mmHg, diastolik 70–100 mmHg.",
              "Kadar hemoglobin 12,5–17,0 g/dL (diperiksa saat wawancara medis).",
              "Tidur cukup minimal 6 jam dan makan 2–3 jam sebelum donor.",
              "Jarak minimal 12 minggu (84 hari) sejak donor terakhir.",
            ].map((item) => (
              <div key={item} className="flex items-start gap-2.5 rounded-md border border-[#E5E5E2] p-3 text-xs text-[#343A40]">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#527A63]" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "donor-edukasi" && (
        <div className="space-y-4">
          {educations.map((ed) => (
            <div key={ed.id} className="rounded-lg border border-[#E5E5E2] bg-white p-5">
              <p className="text-xs text-[#B8202D]">{ed.kategori} · {ed.waktu_baca}</p>
              <h3 className="mt-1 text-base font-semibold text-[#343A40]">{ed.judul}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#73777D]">{ed.konten}</p>
            </div>
          ))}
        </div>
      )}

      {tab === "donor-komunitas" && (
        <div className="grid gap-4 md:grid-cols-3">
          {communities.map((cm) => (
            <div key={cm.id} className="rounded-lg border border-[#E5E5E2] bg-white p-5">
              <p className="text-xs text-[#73777D]">{cm.kota} · {cm.anggota_count} anggota</p>
              <h3 className="mt-1 text-sm font-semibold text-[#343A40]">{cm.nama}</h3>
              <p className="mt-1 text-xs font-medium text-[#B8202D]">{cm.fokus}</p>
              <p className="mt-2 text-xs text-[#73777D]">{cm.deskripsi}</p>
              <p className="mt-3 border-t border-[#E5E5E2] pt-2 text-[11px] text-[#73777D]">Kontak: {cm.kontak}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
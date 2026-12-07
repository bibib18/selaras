import { useEffect, useState } from "react";
import { apiFetch, formatDateID } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import selarasLogo from "../assets/images/selaras_logo.jpg";
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  QrCode,
  ReceiptText,
  BrainCircuit,
  Calendar,
  MapPin,
  LogIn,
} from "lucide-react";

type PublicView = "home" | "syarat" | "edukasi" | "berita" | "komunitas" | "login" | "register";

const FAQ_ITEMS = [
  {
    q: "Apakah biaya BPPD berarti darah diperjualbelikan?",
    a: "Tidak. Sesuai peraturan kesehatan di Indonesia, darah donor bersifat sukarela dan dilarang diperjualbelikan. BPPD (Biaya Pengganti Pengolahan Darah) hanya mengganti biaya operasional kantong steril, uji saring IMLTD, pemrosesan komponen, dan penyimpanan rantai dingin.",
  },
  {
    q: "Bagaimana cara kerja pelacakan QR Code pada SELARAS+?",
    a: "Setiap kantong darah memperoleh nomor identitas unik (contoh: SLR-2026-000001) dan QR Code otomatis yang mencatat 11 tahapan perjalanan darah mulai dari pengambilan hingga diterima rumah sakit, lengkap dengan jejak suhu dan audit trail.",
  },
  {
    q: "Apakah AI Assistant dapat menyetujui permintaan atau menentukan kelayakan medis?",
    a: "Tidak. SELARAS AI Assistant bekerja dengan prinsip 'AI assists, humans decide'. AI hanya membantu merangkum data operasional, memprediksi tren permintaan, dan memberi peringatan dini, sedangkan keputusan klinis dan persetujuan tetap dilakukan oleh petugas medis/UTD berwenang.",
  },
  {
    q: "Berapa jarak minimal untuk melakukan donor darah berikutnya?",
    a: "Jarak minimal antar donor darah utuh (Whole Blood) adalah 12 minggu atau 84 hari. Dashboard Pendonor di SELARAS+ menghitung otomatis jadwal donor berikutnya berdasarkan riwayat terakhir Anda.",
  },
];

const SYARAT_UTAMA = [
  { title: "Usia 17 – 65 Tahun", desc: "Usia 17 tahun memerlukan izin tertulis dari orang tua/wali." },
  { title: "Berat Badan Minimal 45 kg", desc: "Memastikan volume pengambilan aman bagi kondisi tubuh pendonor." },
  { title: "Tekanan Darah Normal", desc: "Sistolik 100–170 mmHg dan diastolik 70–100 mmHg." },
  { title: "Hemoglobin 12,5 – 17,0 g/dL", desc: "Diperiksa oleh petugas medis PMI/UTD sebelum pengambilan darah." },
  { title: "Tidur Cukup Minimal 6 Jam", desc: "Istirahat cukup pada malam sebelum hari pelaksanaan donor." },
  { title: "Jarak Minimal 12 Minggu", desc: "Sekitar 3 bulan (84 hari) sejak donasi darah utuh sebelumnya." },
];

const KONDISI_TUNDA = [
  "Sedang hamil, menyusui, atau mengalami keluhan pusing/demam.",
  "Mengonsumsi antibiotik atau obat infeksi dalam 48 jam–7 hari terakhir.",
  "Memiliki riwayat penyakit menular (HIV/AIDS, Hepatitis B/C, Sifilis, Malaria).",
  "Baru menjalani tindakan tato, tindik, atau operasi dalam 12 bulan terakhir.",
];

export function PublicSite({
  view,
  onNavigate,
  onAuthSuccess,
}: {
  view: PublicView;
  onNavigate: (v: PublicView) => void;
  onAuthSuccess: () => void;
}) {
  const [landingData, setLandingData] = useState<any>(null);
  const [educations, setEducations] = useState<any[]>([]);
  const [communities, setCommunities] = useState<any[]>([]);
  const [newsList, setNewsList] = useState<any[]>([]);
  const [selectedNews, setSelectedNews] = useState<any>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    apiFetch("/public/landing").then(setLandingData).catch(() => {});
    if (view === "edukasi") apiFetch<{ items: any[] }>("/public/edukasi").then((r) => setEducations(r.items)).catch(() => {});
    if (view === "komunitas") apiFetch<{ items: any[] }>("/public/komunitas").then((r) => setCommunities(r.items)).catch(() => {});
    if (view === "berita") apiFetch<{ articles: any[] }>("/public/news").then((r) => setNewsList(r.articles)).catch(() => {});
  }, [view]);

  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#343A40]">
      <header className="sticky top-0 z-40 border-b border-[#E5E5E2] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-6 px-6 py-4">
          <button
            type="button"
            onClick={() => onNavigate("home")}
            className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0 text-[#B8202D]"
          >
            <img
              src={selarasLogo}
              alt="SELARAS+"
              className="h-8 w-8 rounded-lg object-contain"
            />
            <span>SELARAS+</span>
          </button>

          <nav className="hidden items-center gap-6 text-sm font-medium text-[#73777D] md:flex">
            <button
              type="button"
              onClick={() => onNavigate("home")}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#343A40] ${view === "home" ? "text-[#343A40]" : ""}`}
            >
              Beranda
            </button>
            <button
              type="button"
              onClick={() => onNavigate("syarat")}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#343A40] ${view === "syarat" ? "text-[#343A40]" : ""}`}
            >
              Syarat Donor
            </button>
            <button
              type="button"
              onClick={() => onNavigate("edukasi")}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#343A40] ${view === "edukasi" ? "text-[#343A40]" : ""}`}
            >
              Edukasi
            </button>
            <button
              type="button"
              onClick={() => onNavigate("komunitas")}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#343A40] ${view === "komunitas" ? "text-[#343A40]" : ""}`}
            >
              Komunitas
            </button>
            <button
              type="button"
              onClick={() => onNavigate("berita")}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#343A40] ${view === "berita" ? "text-[#343A40]" : ""}`}
            >
              Berita
            </button>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate("register")}
              className="hidden rounded-md border border-[#E5E5E2] bg-white px-3.5 py-2 text-sm font-medium whitespace-nowrap text-[#343A40] transition-colors hover:bg-[#F5F5F3] sm:inline-flex"
            >
              Daftar
            </button>
            <button
              type="button"
              onClick={() => onNavigate("login")}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#B8202D] px-4 py-2 text-sm font-medium whitespace-nowrap text-white transition-colors hover:bg-[#8F1725]"
            >
              <LogIn className="size-4" />
              Masuk / Login
            </button>
          </div>
        </div>
      </header>

      {view === "login" && <LoginView onNavigate={onNavigate} onAuthSuccess={onAuthSuccess} />}
      {view === "register" && <RegisterView onNavigate={onNavigate} onAuthSuccess={onAuthSuccess} />}

      {view === "syarat" && (
        <main className="mx-auto max-w-5xl px-6 py-12">
          <p className="text-xs font-medium text-[#B8202D]">Panduan Calon Pendonor</p>
          <h1 className="mt-2 text-3xl font-bold text-[#343A40]" style={{ textWrap: "balance" }}>
            Syarat & Kriteria Kesehatan Donor Darah
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#73777D]">
            Pemeriksaan awal menjaga keselamatan pendonor dan kualitas darah bagi pasien penerima. Verifikasi akhir dilakukan langsung oleh petugas medis UTD saat wawancara.
          </p>

          <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {SYARAT_UTAMA.map((s) => (
              <div key={s.title} className="rounded-lg border border-[#E5E5E2] bg-white p-5">
                <CheckCircle2 className="size-5 text-[#527A63]" />
                <h2 className="mt-3 text-base font-semibold text-[#343A40]">{s.title}</h2>
                <p className="mt-1 text-sm text-[#73777D]">{s.desc}</p>
              </div>
            ))}
          </div>

          <div className="mt-10 rounded-lg border border-[#E5E5E2] bg-[#F5F5F3] p-6">
            <h2 className="text-base font-semibold text-[#343A40]">Kondisi yang Perlu Ditunda / Tidak Diperbolehkan</h2>
            <ul className="mt-4 space-y-2.5 text-sm text-[#343A40]">
              {KONDISI_TUNDA.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <XCircle className="mt-0.5 size-4 shrink-0 text-[#8F1725]" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => onNavigate("register")}
                className="rounded-md bg-[#B8202D] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#8F1725]"
              >
                Daftar Sebagai Pendonor
              </button>
              <button
                type="button"
                onClick={() => onNavigate("login")}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#B8202D] bg-white px-5 py-2.5 text-sm font-medium text-[#B8202D] hover:bg-[#FBEAEC]"
              >
                <LogIn className="size-4" /> Masuk / Login
              </button>
            </div>
          </div>
        </main>
      )}

      {view === "edukasi" && (
        <main className="mx-auto max-w-5xl px-6 py-12">
          <p className="text-xs font-medium text-[#B8202D]">Literasi Kesehatan Darah</p>
          <h1 className="mt-2 text-3xl font-bold text-[#343A40]">Edukasi & Informasi Transfusi</h1>
          <div className="mt-8 space-y-6">
            {educations.map((ed) => (
              <article key={ed.id} className="rounded-lg border border-[#E5E5E2] bg-white p-6">
                <div className="flex items-center gap-2 text-xs text-[#73777D]">
                  <span className="font-medium text-[#B8202D]">{ed.kategori}</span>
                  <span>·</span>
                  <span>{ed.waktu_baca} baca</span>
                </div>
                <h2 className="mt-2 text-xl font-semibold text-[#343A40]">{ed.judul}</h2>
                <p className="mt-2 text-sm font-medium text-[#343A40]">{ed.ringkasan}</p>
                <p className="mt-3 text-sm leading-relaxed text-[#73777D]">{ed.konten}</p>
              </article>
            ))}
          </div>
        </main>
      )}

      {view === "komunitas" && (
        <main className="mx-auto max-w-5xl px-6 py-12">
          <p className="text-xs font-medium text-[#B8202D]">Jejaring Relawan</p>
          <h1 className="mt-2 text-3xl font-bold text-[#343A40]">Komunitas Pendonor Darah</h1>
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {communities.map((cm) => (
              <div key={cm.id} className="rounded-lg border border-[#E5E5E2] bg-white p-5">
                <p className="text-xs text-[#73777D]">
                  {cm.kota} · <span className="font-mono-tabular font-medium text-[#343A40]">{cm.anggota_count} anggota</span>
                </p>
                <h2 className="mt-2 text-base font-semibold text-[#343A40]">{cm.nama}</h2>
                <p className="mt-1 text-xs font-medium text-[#B8202D]">{cm.fokus}</p>
                <p className="mt-3 text-sm text-[#73777D]">{cm.deskripsi}</p>
                <div className="mt-4 border-t border-[#E5E5E2] pt-3 text-xs text-[#73777D]">
                  <p>Jadwal: {cm.jadwal_rutin}</p>
                  <p className="mt-0.5 font-mono-tabular">Kontak: {cm.kontak}</p>
                </div>
              </div>
            ))}
          </div>
        </main>
      )}

      {view === "berita" && (
        <main className="mx-auto max-w-5xl px-6 py-12">
          {selectedNews ? (
            <div>
              <button
                type="button"
                onClick={() => setSelectedNews(null)}
                className="text-sm font-medium text-[#B8202D] hover:underline"
              >
                ← Kembali ke Daftar Berita
              </button>
              <article className="mt-6 rounded-lg border border-[#E5E5E2] bg-white p-6">
                <p className="text-xs text-[#73777D]">
                  {selectedNews.kategori} · {formatDateID(selectedNews.published_at)}
                </p>
                <h1 className="mt-2 text-2xl font-bold text-[#343A40]">{selectedNews.judul}</h1>
                {selectedNews.cover_image && (
                  <img
                    src={selectedNews.cover_image}
                    alt={selectedNews.judul}
                    referrerPolicy="no-referrer"
                    className="mt-5 h-64 w-full rounded-md object-cover"
                  />
                )}
                <p className="mt-5 text-sm leading-relaxed text-[#343A40]">{selectedNews.konten}</p>
              </article>
            </div>
          ) : (
            <div>
              <p className="text-xs font-medium text-[#B8202D]">Kabar Layanan Darah</p>
              <h1 className="mt-2 text-3xl font-bold text-[#343A40]">Berita & Pengumuman PMI</h1>
              <div className="mt-8 grid gap-6 md:grid-cols-2">
                {newsList.map((n) => (
                  <article key={n.id} className="overflow-hidden rounded-lg border border-[#E5E5E2] bg-white">
                    {n.cover_image && (
                      <img src={n.cover_image} alt={n.judul} referrerPolicy="no-referrer" className="h-48 w-full object-cover" />
                    )}
                    <div className="p-5">
                      <p className="text-xs text-[#73777D]">
                        {n.kategori} · {formatDateID(n.published_at)}
                      </p>
                      <h2 className="mt-2 text-lg font-semibold text-[#343A40]">{n.judul}</h2>
                      <p className="mt-2 line-clamp-3 text-sm text-[#73777D]">{n.konten}</p>
                      <button
                        type="button"
                        onClick={() => setSelectedNews(n)}
                        className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-[#B8202D] hover:underline"
                      >
                        Baca selengkapnya <ArrowRight className="size-3.5" />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}
        </main>
      )}

      {view === "home" && (
        <main>
          <section className="border-b border-[#E5E5E2] bg-[#FFFFFF]">
            <div className="mx-auto grid max-w-6xl items-stretch gap-10 px-6 py-14 lg:grid-cols-12">
              <div className="flex flex-col justify-center lg:col-span-6">
                <p className="text-xs font-semibold tracking-wide text-[#B8202D]">
                  SELARAS+ · Sistem Layanan Donor Darah & Manajemen Darah
                </p>
                <h1
                  className="mt-3 text-4xl leading-tight font-bold tracking-tight text-[#343A40] lg:text-[44px]"
                  style={{ textWrap: "balance" }}
                >
                  Terintegrasi, Transparan, dan Cerdas dalam Pelayanan Darah.
                </h1>
                <p className="mt-4 max-w-xl text-base leading-relaxed text-[#73777D]">
                  Menghubungkan pendonor sukarela, PMI/UTD, dan rumah sakit dalam satu rantai logistik darah teraudit—mulai dari registrasi donor, pelacakan QR Code 11 tahap, pemantauan suhu cold chain, penagihan BPPD, hingga asisten analitik berbasis AI.
                </p>
                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigate("login")}
                    className="inline-flex items-center gap-2 rounded-md bg-[#B8202D] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#8F1725]"
                  >
                    <LogIn className="size-4" /> Masuk / Login
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate("register")}
                    className="inline-flex items-center gap-2 rounded-md border border-[#B8202D] bg-white px-5 py-2.5 text-sm font-medium text-[#B8202D] transition-colors hover:bg-[#FBEAEC]"
                  >
                    Daftar Sebagai Pendonor <ArrowRight className="size-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate("syarat")}
                    className="inline-flex items-center gap-2 rounded-md border border-[#E5E5E2] bg-white px-4 py-2.5 text-sm font-medium text-[#343A40] transition-colors hover:bg-[#F5F5F3]"
                  >
                    Syarat Donor
                  </button>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="h-full overflow-hidden rounded-lg border border-[#E5E5E2] bg-[#F5F5F3]">
                  <img
                    src="/src/assets/images/hero_blood_logistics_1796543312525.jpg"
                    alt="Fasilitas penyimpanan rantai dingin dan manajemen darah SELARAS+"
                    referrerPolicy="no-referrer"
                    className="h-72 w-full object-cover lg:h-full"
                  />
                </div>
              </div>
            </div>
          </section>

          <section className="border-b border-[#E5E5E2] bg-[#F5F5F3]">
            <div className="mx-auto max-w-6xl px-6 py-8">
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4">
                <h2 className="text-sm font-semibold text-[#343A40]">Ringkasan Jaringan Terdaftar di Basis Data</h2>
                <span className="text-xs text-[#73777D]">Data aktual unit operasional yang terhubung saat ini</span>
              </div>
              <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                <div className="rounded-lg border border-[#E5E5E2] bg-white p-4">
                  <p className="text-xs text-[#73777D]">Unit PMI / UTD Aktif</p>
                  <p className="mt-1 font-mono-tabular text-2xl font-bold text-[#343A40]">{landingData?.stats?.pmiUnits ?? "—"}</p>
                </div>
                <div className="rounded-lg border border-[#E5E5E2] bg-white p-4">
                  <p className="text-xs text-[#73777D]">Rumah Sakit Mitra</p>
                  <p className="mt-1 font-mono-tabular text-2xl font-bold text-[#343A40]">{landingData?.stats?.hospitals ?? "—"}</p>
                </div>
                <div className="rounded-lg border border-[#E5E5E2] bg-white p-4">
                  <p className="text-xs text-[#73777D]">Pendonor Terdaftar</p>
                  <p className="mt-1 font-mono-tabular text-2xl font-bold text-[#343A40]">{landingData?.stats?.donors ?? "—"}</p>
                </div>
                <div className="rounded-lg border border-[#E5E5E2] bg-white p-4">
                  <p className="text-xs text-[#73777D]">Kantong Darah Tersedia</p>
                  <p className="mt-1 font-mono-tabular text-2xl font-bold text-[#B8202D]">{landingData?.stats?.availableBags ?? "—"}</p>
                </div>
              </div>
            </div>
          </section>

          <section className="mx-auto max-w-6xl px-6 py-16">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-[#B8202D]">Arsitektur Terpadu Empat Peran</p>
              <h2 className="mt-2 text-2xl font-bold text-[#343A40]" style={{ textWrap: "balance" }}>
                Satu Alur Terhubung dari Pendonor hingga Transfusi Rumah Sakit
              </h2>
            </div>

            <div className="mt-10 grid gap-6 md:grid-cols-2">
              <div className="rounded-lg border border-[#E5E5E2] bg-white p-6">
                <p className="font-mono-tabular text-xs font-semibold text-[#B8202D]">01. Blood Traceability System</p>
                <h3 className="mt-2 text-lg font-semibold text-[#343A40]">Pelacakan QR Code 11 Tahap & Cold Chain</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#73777D]">
                  Setiap kantong darah memiliki ID unik (<span className="font-mono-tabular">SLR-2026-XXXXXX</span>), kode QR otomatis, rekam uji saring IMLTD, riwayat suhu penyimpanan, serta audit trail perubahan status yang tidak dapat dimodifikasi sepihak.
                </p>
              </div>
              <div className="rounded-lg border border-[#E5E5E2] bg-white p-6">
                <p className="font-mono-tabular text-xs font-semibold text-[#B8202D]">02. Modul BPPD Transparan</p>
                <h3 className="mt-2 text-lg font-semibold text-[#343A40]">Biaya Pengganti Pengolahan Darah & Invoice PDF</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#73777D]">
                  Tarif komponen biaya dikelola dinamis per jenis komponen darah, dibekukan sebagai snapshot pada invoice saat terbit, mendukung pembayaran statis QRIS, Virtual Account, E-Wallet, dan Transfer Bank beserta unduh invoice PDF resmi.
                </p>
              </div>
              <div className="rounded-lg border border-[#E5E5E2] bg-white p-6">
                <p className="font-mono-tabular text-xs font-semibold text-[#B8202D]">03. SELARAS AI Assistant</p>
                <h3 className="mt-2 text-lg font-semibold text-[#343A40]">Analisis Stok, Prediksi Permintaan & Deteksi Anomali</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#73777D]">
                  Mendampingi Super Admin, Petugas UTD, Rumah Sakit, dan Pendonor sesuai kewenangan masing-masing dengan prinsip tegas: AI membantu membaca pola dan memberi rekomendasi, keputusan medis dan persetujuan tetap dilakukan manusia.
                </p>
              </div>
              <div className="rounded-lg border border-[#E5E5E2] bg-white p-6">
                <p className="font-mono-tabular text-xs font-semibold text-[#B8202D]">04. Layanan Pendonor Sukarela</p>
                <h3 className="mt-2 text-lg font-semibold text-[#343A40]">Kuesioner Digital, QR Check-In & Pengingat 12 Minggu</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#73777D]">
                  Pendonor dapat melihat kegiatan donor terdekat, mengisi kuesioner skrining awal, membawa QR pendaftaran untuk check-in cepat di lokasi, memantau riwayat donor, serta menerima pengingat jadwal donor berikutnya.
                </p>
              </div>
            </div>
          </section>

          <section className="border-y border-[#E5E5E2] bg-[#F5F5F3]">
            <div className="mx-auto grid max-w-6xl items-center gap-10 px-6 py-16 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <img
                  src="/src/assets/images/traceability_lab_scan_1796543314092.jpg"
                  alt="Petugas laboratorium memindai kode QR kantong darah"
                  referrerPolicy="no-referrer"
                  className="w-full rounded-lg border border-[#E5E5E2] object-cover"
                />
              </div>
              <div className="space-y-5 lg:col-span-7">
                <div className="flex items-start gap-3">
                  <QrCode className="mt-1 size-5 shrink-0 text-[#B8202D]" />
                  <div>
                    <h3 className="text-base font-semibold text-[#343A40]">11 Tahap Perjalanan Darah</h3>
                    <p className="mt-1 text-sm text-[#73777D]">
                      Donor terdaftar → Pengambilan → Uji lab IMLTD → Pengolahan komponen → Penyimpanan Cold Chain → Darah tersedia → Permintaan RS → Persetujuan → Persiapan distribusi → Pengiriman → Penerimaan RS.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <ReceiptText className="mt-1 size-5 shrink-0 text-[#B8202D]" />
                  <div>
                    <h3 className="text-base font-semibold text-[#343A40]">Akuntabilitas BPPD & Privasi Terjaga</h3>
                    <p className="mt-1 text-sm text-[#73777D]">
                      Identitas pribadi pendonor dilindungi di server; rumah sakit hanya melihat identitas kantong darah, hasil uji saring, suhu rantai dingin, serta rincian BPPD resmi.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <BrainCircuit className="mt-1 size-5 shrink-0 text-[#B8202D]" />
                  <div>
                    <h3 className="text-base font-semibold text-[#343A40]">Peringatan Dini Kedaluwarsa & Suhu</h3>
                    <p className="mt-1 text-sm text-[#73777D]">
                      Membantu petugas memprioritaskan kantong mendekati masa kedaluwarsa (FEFO) dan mendeteksi penyimpangan suhu rantai dingin secara dini.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="mx-auto max-w-6xl px-6 py-16">
            <div className="grid gap-10 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <h2 className="text-xl font-bold text-[#343A40]">Kegiatan Donor Darah Aktif</h2>
                <p className="mt-1 text-sm text-[#73777D]">Daftar melalui akun pendonor untuk mendapatkan QR check-in.</p>
                <div className="mt-5 space-y-3">
                  {(landingData?.events || []).map((ev: any) => (
                    <div key={ev.id} className="flex flex-col justify-between gap-3 rounded-lg border border-[#E5E5E2] bg-white p-4 sm:flex-row sm:items-center">
                      <div>
                        <p className="text-xs text-[#73777D]">
                          {ev.pmi_unit_name} · <span className="font-mono-tabular">{ev.pendaftar_count}/{ev.kuota} peserta</span>
                        </p>
                        <h3 className="mt-1 text-sm font-semibold text-[#343A40]">{ev.judul}</h3>
                        <p className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[#73777D]">
                          <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" /> {ev.lokasi}</span>
                          <span className="inline-flex items-center gap-1 font-mono-tabular"><Calendar className="size-3.5" /> {formatDateID(ev.tanggal_mulai)}</span>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate("login")}
                        className="shrink-0 rounded-md border border-[#E5E5E2] px-3 py-1.5 text-xs font-medium whitespace-nowrap text-[#B8202D] hover:bg-[#FBEAEC]"
                      >
                        Ikut Kegiatan
                      </button>
                    </div>
                  ))}
                </div>
              </div>
              <div className="lg:col-span-5">
                <div className="overflow-hidden rounded-lg border border-[#E5E5E2] bg-white">
                  <img
                    src="/src/assets/images/donor_community_drive_1796543314134.jpg"
                    alt="Suasana ruang donor darah yang nyaman dan bersih"
                    referrerPolicy="no-referrer"
                    className="h-52 w-full object-cover"
                  />
                  <div className="p-5">
                    <h3 className="text-base font-semibold text-[#343A40]">Siap Mendonor Minggu Ini?</h3>
                    <p className="mt-1.5 text-sm text-[#73777D]">
                      Pelajari syarat kesehatan, edukasi komponen darah, dan komunitas relawan sebelum berkunjung ke UTD terdekat.
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => onNavigate("syarat")}
                        className="rounded-md bg-[#F5F5F3] px-3 py-1.5 text-xs font-medium text-[#343A40] hover:bg-[#E5E5E2]"
                      >
                        Cek Syarat Donor
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate("edukasi")}
                        className="rounded-md bg-[#F5F5F3] px-3 py-1.5 text-xs font-medium text-[#343A40] hover:bg-[#E5E5E2]"
                      >
                        Baca Edukasi
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="border-t border-[#E5E5E2] bg-[#F5F5F3]">
            <div className="mx-auto max-w-4xl px-6 py-16">
              <h2 className="text-center text-2xl font-bold text-[#343A40]">Pertanyaan yang Sering Diajukan</h2>
              <div className="mt-8 space-y-3">
                {FAQ_ITEMS.map((item, i) => (
                  <div key={item.q} className="rounded-lg border border-[#E5E5E2] bg-white">
                    <button
                      type="button"
                      onClick={() => setOpenFaq(openFaq === i ? null : i)}
                      className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-[#343A40]"
                    >
                      <span>{item.q}</span>
                      {openFaq === i ? <ChevronUp className="size-4 shrink-0 text-[#73777D]" /> : <ChevronDown className="size-4 shrink-0 text-[#73777D]" />}
                    </button>
                    {openFaq === i && (
                      <div className="border-t border-[#E5E5E2] px-5 py-4 text-sm leading-relaxed text-[#73777D]">
                        {item.a}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </section>
        </main>
      )}

      <footer className="border-t border-[#E5E5E2] bg-white">
        <div className="mx-auto flex max-w-6xl flex-col justify-between gap-6 px-6 py-8 md:flex-row md:items-center">
          <div>
            <div className="flex items-center gap-2.5">
              <img
                src={selarasLogo}
                alt="SELARAS+"
                className="h-7 w-7 rounded-lg object-contain"
              />
              <p className="font-display text-base font-bold text-[#B8202D]">SELARAS+</p>
            </div>
            <p className="mt-1 text-xs text-[#73777D]">Terintegrasi, Transparan, dan Cerdas dalam Pelayanan Darah.</p>
          </div>
          <div className="flex flex-wrap gap-5 text-xs text-[#73777D]">
            <button type="button" onClick={() => onNavigate("syarat")} className="hover:text-[#343A40]">Syarat Donor</button>
            <button type="button" onClick={() => onNavigate("edukasi")} className="hover:text-[#343A40]">Edukasi</button>
            <button type="button" onClick={() => onNavigate("komunitas")} className="hover:text-[#343A40]">Komunitas</button>
            <button type="button" onClick={() => onNavigate("berita")} className="hover:text-[#343A40]">Berita</button>
            <button type="button" onClick={() => onNavigate("login")} className="font-medium text-[#B8202D] hover:underline">Masuk / Login</button>
          </div>
        </div>
      </footer>
    </div>
  );
}

const DEMO_ACCOUNTS = [
  { label: "Super Admin", id: "admin@selaras.test", pass: "password123", note: "Kelola seluruh unit & audit" },
  { label: "PMI / UTD Samarinda", id: "staff.samarinda@pmi.test", pass: "password123", note: "Operasional UTD, Lab, BPPD" },
  { label: "Rumah Sakit (RSUD AWS)", id: "rs.aws@selaras.test", pass: "password123", note: "Permintaan darah & bayar BPPD" },
  { label: "Pendonor (Budi Santoso)", id: "081234567890", pass: "password123", note: "Riwayat, QR & jadwal donor" },
];

function LoginView({ onNavigate, onAuthSuccess }: { onNavigate: (v: PublicView) => void; onAuthSuccess: () => void }) {
  const { login } = useAuth();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await login(identifier, password);
      onAuthSuccess();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto grid max-w-4xl gap-8 px-6 py-12 md:grid-cols-12">
      <div className="rounded-lg border border-[#E5E5E2] bg-white p-6 md:col-span-7">
        <div className="flex items-center gap-2 text-xs font-medium text-[#B8202D]">
          <ShieldCheck className="size-4" /> Autentikasi Berbasis Role (RBAC)
        </div>
        <h1 className="mt-2 text-2xl font-bold text-[#343A40]">Masuk ke SELARAS+</h1>
        <p className="mt-1 text-sm text-[#73777D]">Gunakan email institusi atau nomor telepon pendonor.</p>

        {error && (
          <div className="mt-4 rounded-md border border-[#F2C7CE] bg-[#FBEAEC] px-3 py-2 text-xs text-[#8F1725]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#343A40]">Email atau Nomor Telepon</label>
            <input
              type="text"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="Contoh: staff.samarinda@pmi.test atau 081234567890"
              className="mt-1 h-10 w-full rounded-md border border-[#E5E5E2] px-3 text-sm focus:border-[#B8202D] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#343A40]">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Masukkan password"
              className="mt-1 h-10 w-full rounded-md border border-[#E5E5E2] px-3 text-sm focus:border-[#B8202D] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="h-10 w-full rounded-md bg-[#B8202D] text-sm font-medium text-white hover:bg-[#8F1725] disabled:opacity-60"
          >
            {loading ? "Memverifikasi..." : "Masuk"}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-[#73777D]">
          Pendonor baru?{" "}
          <button type="button" onClick={() => onNavigate("register")} className="font-medium text-[#B8202D] hover:underline">
            Daftar akun pendonor di sini
          </button>
        </p>
      </div>

      <div className="rounded-lg border border-[#E5E5E2] bg-[#F5F5F3] p-5 md:col-span-5">
        <h2 className="text-sm font-semibold text-[#343A40]">Akun Demo Pengujian (4 Role)</h2>
        <p className="mt-1 text-xs text-[#73777D]">Klik salah satu akun di bawah untuk mengisi formulir login secara otomatis.</p>
        <div className="mt-4 space-y-2.5">
          {DEMO_ACCOUNTS.map((acc) => (
            <button
              key={acc.id}
              type="button"
              onClick={() => {
                setIdentifier(acc.id);
                setPassword(acc.pass);
              }}
              className="w-full rounded-md border border-[#E5E5E2] bg-white p-3 text-left transition-colors hover:border-[#B8202D]"
            >
              <p className="text-xs font-semibold text-[#343A40]">{acc.label}</p>
              <p className="mt-0.5 font-mono-tabular text-xs text-[#B8202D]">{acc.id}</p>
              <p className="mt-0.5 text-[11px] text-[#73777D]">{acc.note}</p>
            </button>
          ))}
        </div>
      </div>
    </main>
  );
}

function RegisterView({ onNavigate, onAuthSuccess }: { onNavigate: (v: PublicView) => void; onAuthSuccess: () => void }) {
  const { registerPendonor } = useAuth();
  const [nama, setNama] = useState("");
  const [telepon, setTelepon] = useState("");
  const [email, setEmail] = useState("");
  const [golongan, setGolongan] = useState("O+");
  const [gender, setGender] = useState<"L" | "P">("L");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await registerPendonor({ nama, telepon, email, password, golongan_darah: golongan, jenis_kelamin: gender });
      onAuthSuccess();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <div className="rounded-lg border border-[#E5E5E2] bg-white p-6">
        <h1 className="text-2xl font-bold text-[#343A40]">Registrasi Pendonor SELARAS+</h1>
        <p className="mt-1 text-sm text-[#73777D]">Buat akun untuk mendaftar kegiatan donor dan memantau jadwal Anda.</p>

        {error && (
          <div className="mt-4 rounded-md border border-[#F2C7CE] bg-[#FBEAEC] px-3 py-2 text-xs text-[#8F1725]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#343A40]">Nama Lengkap</label>
            <input
              type="text"
              required
              value={nama}
              onChange={(e) => setNama(e.target.value)}
              className="mt-1 h-10 w-full rounded-md border border-[#E5E5E2] px-3 text-sm focus:border-[#B8202D] focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#343A40]">Nomor Telepon</label>
              <input
                type="tel"
                required
                value={telepon}
                onChange={(e) => setTelepon(e.target.value)}
                placeholder="08xxxxxxxxxx"
                className="mt-1 h-10 w-full rounded-md border border-[#E5E5E2] px-3 text-sm focus:border-[#B8202D] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#343A40]">Email (Opsional)</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 h-10 w-full rounded-md border border-[#E5E5E2] px-3 text-sm focus:border-[#B8202D] focus:outline-none"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#343A40]">Golongan Darah</label>
              <select
                value={golongan}
                onChange={(e) => setGolongan(e.target.value)}
                className="mt-1 h-10 w-full rounded-md border border-[#E5E5E2] bg-white px-3 text-sm focus:border-[#B8202D] focus:outline-none"
              >
                {["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"].map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#343A40]">Jenis Kelamin</label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as "L" | "P")}
                className="mt-1 h-10 w-full rounded-md border border-[#E5E5E2] bg-white px-3 text-sm focus:border-[#B8202D] focus:outline-none"
              >
                <option value="L">Laki-laki</option>
                <option value="P">Perempuan</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#343A40]">Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 h-10 w-full rounded-md border border-[#E5E5E2] px-3 text-sm focus:border-[#B8202D] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="h-10 w-full rounded-md bg-[#B8202D] text-sm font-medium text-white hover:bg-[#8F1725] disabled:opacity-60"
          >
            {loading ? "Mendaftarkan..." : "Daftar Pendonor"}
          </button>
        </form>

        <p className="mt-4 text-center text-xs text-[#73777D]">
          Sudah punya akun?{" "}
          <button type="button" onClick={() => onNavigate("login")} className="font-medium text-[#B8202D] hover:underline">
            Masuk di sini
          </button>
        </p>
      </div>
    </main>
  );
}
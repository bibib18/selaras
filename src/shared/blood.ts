export const GOLONGAN_DARAH = ["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"] as const;
export type GolonganDarah = (typeof GOLONGAN_DARAH)[number];

export const ABO_TYPES = ["A", "B", "O", "AB"] as const;
export const RHESUS_TYPES = ["+", "-"] as const;

export const KOMPONEN_DARAH = [
  "WB",
  "PRC",
  "TC",
  "FFP",
  "AHF",
  "PRC_LD_TC",
  "AFERESIS",
] as const;
export type KomponenDarah = (typeof KOMPONEN_DARAH)[number];

export const KOMPONEN_DARAH_LABELS: Record<KomponenDarah, string> = {
  WB: "Darah Lengkap (WB)",
  PRC: "Packed Red Cell (PRC)",
  TC: "Trombosit Concentrate (TC)",
  FFP: "Fresh Frozen Plasma (FFP)",
  AHF: "Anti Hemolitik Faktor (AHF)",
  PRC_LD_TC: "PRC-LD TC",
  AFERESIS: "Aferesis",
};

export const KOMPONEN_DARAH_SHORT: Record<KomponenDarah, string> = {
  WB: "WB",
  PRC: "PRC",
  TC: "TC",
  FFP: "FFP",
  AHF: "AHF",
  PRC_LD_TC: "PRC-LD TC",
  AFERESIS: "Aferesis",
};

export const EXPIRY_DAYS: Record<KomponenDarah, number> = {
  WB: 35,
  PRC: 35,
  TC: 5,
  FFP: 365,
  AHF: 365,
  PRC_LD_TC: 35,
  AFERESIS: 5,
};

export const TRACEABILITY_STAGES = [
  { key: "donor_terdaftar", step: 1, label: "Donor Terdaftar" },
  { key: "pengambilan_darah", step: 2, label: "Pengambilan Darah" },
  { key: "pemeriksaan_lab", step: 3, label: "Pemeriksaan Laboratorium" },
  { key: "pengolahan_komponen", step: 4, label: "Pengolahan Komponen Darah" },
  { key: "penyimpanan", step: 5, label: "Penyimpanan Cold Chain" },
  { key: "darah_tersedia", step: 6, label: "Darah Tersedia" },
  { key: "permintaan_rs", step: 7, label: "Permintaan Rumah Sakit" },
  { key: "persetujuan_permintaan", step: 8, label: "Persetujuan Permintaan" },
  { key: "persiapan_distribusi", step: 9, label: "Persiapan Distribusi" },
  { key: "pengiriman", step: 10, label: "Pengiriman" },
  { key: "penerimaan_rs", step: 11, label: "Penerimaan Rumah Sakit" },
] as const;

export type TraceabilityStageKey = (typeof TRACEABILITY_STAGES)[number]["key"];

export const BAG_STATUS_LABELS: Record<string, string> = {
  donor_terdaftar: "Donor Terdaftar",
  pengambilan_darah: "Pengambilan Darah",
  pemeriksaan_lab: "Pemeriksaan Lab",
  pengolahan_komponen: "Pengolahan Komponen",
  penyimpanan: "Penyimpanan",
  darah_tersedia: "Darah Tersedia",
  persiapan_distribusi: "Persiapan Distribusi",
  pengiriman: "Dalam Pengiriman",
  penerimaan_rs: "Diterima RS",
  digunakan: "Telah Digunakan",
  karantina: "Karantina",
  rusak: "Rusak / Tidak Layak",
  kedaluwarsa: "Kedaluwarsa",
};

export const REQUEST_STATUSES = [
  "Draft",
  "Submitted",
  "Under Review",
  "Approved",
  "Rejected",
  "Preparing",
  "In Transit",
  "Received",
  "Completed",
  "Cancelled",
] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export interface KuesionerQuestion {
  num: number;
  id: string;
  text: string;
  safeAnswer?: "ya" | "tidak";
  genderOnly?: "L" | "P";
  hasDetail?: boolean;
}

export const INFORMED_CONSENT_TEXT =
  "Saya telah mendapatkan dan membaca semua informasi yang diberikan serta menjawab pertanyaan dengan jujur. Saya mengerti dan bersedia menyumbangkan darah dengan volume sesuai standar yang diberlakukan dan setuju diambil contoh darahnya untuk keperluan pemeriksaan laboratorium berupa uji golongan darah, HIV, Hepatitis B, Hepatitis C, Sifilis dan infeksi lainnya yang diperlukan saya serta untuk kepentingan penelitian. Bila ternyata hasil pemeriksaan laboratorium perlu ditindaklanjuti, maka saya setuju untuk diberi kabar tertulis. Jika komponen plasma tidak terpakai untuk transfusi, saya setuju dapat dijadikan produk plasma untuk pengobatan.";

// Formulir Kuesioner Lengkap 41 Pertanyaan PMI (sesuai UDD PMI)
export const KUESIONER_SECTIONS: { label: string; questions: KuesionerQuestion[] }[] = [
  {
    label: "Apakah Anda :",
    questions: [
      { num: 1, id: "sehatHariIni", text: "Merasa sehat pada hari ini ?", safeAnswer: "ya" },
      { num: 2, id: "minumAntibiotik", text: "Sedang minum antibiotik ?" },
      { num: 3, id: "minumObatInfeksi", text: "Sedang minum obat lain untuk infeksi ?" },
    ],
  },
  {
    label: "Dalam waktu 3 hari terakhir",
    questions: [
      { num: 4, id: "minumAspirin", text: "Apakah anda sedang minum aspirin atau obat yang mengandung aspirin ?" },
    ],
  },
  {
    label: "Dalam waktu 1 minggu terakhir",
    questions: [
      { num: 5, id: "sakitKepalaDemam", text: "Apakah anda mengalami sakit kepala dan demam berdarah ?" },
    ],
  },
  {
    label: "Dalam waktu 6 minggu terakhir",
    questions: [
      {
        num: 6,
        id: "sedangHamil",
        text: "Untuk donor darah wanita : apakah anda saat ini sedang hamil/menstruasi/menyusui, Jika Ya, kehamilan keberapa ?",
        genderOnly: "P",
        hasDetail: true,
      },
    ],
  },
  {
    label: "Dalam waktu 8 minggu terakhir",
    questions: [
      { num: 7, id: "donorDarahTrombositPlasma", text: "Apakah anda mendonorkan darah, trombosit atau plasma ?" },
      { num: 8, id: "vaksinasiSuntikan", text: "Apakah anda menerima vaksinasi atau suntikan lainnya ?" },
      { num: 9, id: "kontakVaksinSmallpox", text: "Apakah anda pernah kontak dengan orang yang menerima vaksinasi smallpox (cacar air) ?" },
    ],
  },
  {
    label: "Dalam waktu 16 minggu terakhir",
    questions: [
      { num: 10, id: "donor2KantongAferesis", text: "Apakah anda mendonorkan 2 kantong sel darah merah melalui proses aferesis ?" },
    ],
  },
  {
    label: "Dalam waktu 12 bulan terakhir",
    questions: [
      { num: 11, id: "transfusiDarah", text: "Apakah anda pernah menerima transfusi darah ?" },
      { num: 12, id: "transplantasiOrganJaringanSumsum", text: "Apakah anda pernah mendapat transplantasi organ, jaringan atau sumsum tulang ?" },
      { num: 13, id: "cangkokTulangKulit", text: "Apakah anda pernah cangkok tulang untuk kulit ?" },
      { num: 14, id: "tertusukJarumMedis", text: "Apakah anda pernah tertusuk jarum medis ?" },
      { num: 15, id: "seksHivAids", text: "Apakah anda pernah berhubungan seksual dengan HIV/AIDS ?" },
      { num: 16, id: "seksPekerjaSeks", text: "Apakah anda pernah berhubungan seksual dengan pekerja seks komersial ?" },
      { num: 17, id: "seksPenggunaNarkobaSuntik", text: "Apakah anda pernah berhubungan seksual dengan pengguna narkoba jarum suntik ?" },
      { num: 18, id: "seksKonsentratPembekuan", text: "Apakah anda pernah berhubungan seksual dengan pengguna konsentrat faktor pembekuan ?" },
      { num: 19, id: "seksLakiBiseksual", text: "Apakah anda pernah berhubungan seksual dengan laki-laki yang biseksual ?" },
      { num: 20, id: "seksPenderitaHepatitis", text: "Apakah anda pernah berhubungan seksual dengan penderita hepatitis ?" },
      { num: 21, id: "tinggalDenganPenderitaHepatitis", text: "Apakah anda tinggal bersama penderita hepatitis ?" },
      { num: 22, id: "memilikiTato", text: "Apakah anda memiliki tatto ?" },
      { num: 23, id: "memilikiTindik", text: "Apakah anda memiliki tindik telinga atau bagian tubuh lainnya ?" },
      { num: 24, id: "pengobatanSifilisGO", text: "Apakah anda sedang atau pernah mendapat pengobatan sifilis ?" },
      { num: 25, id: "ditahanPenjara", text: "Apakah anda pernah ditahan dipenjara untuk waktu lebih dari 72 jam ?" },
    ],
  },
  {
    label: "Dalam waktu 3 tahun",
    questions: [
      { num: 26, id: "keluarIndonesia", text: "Apakah anda pernah berada di luar wilayah Indonesia ?" },
    ],
  },
  {
    label: "Tahun 1977 hingga sekarang",
    questions: [
      { num: 27, id: "bayaranSeks", text: "Apakah anda menerima uang, obat atau pembayaran lainnya untuk seks ?" },
      { num: 28, id: "seksLakiDenganLaki", text: "Laki-laki : Apakah anda pernah berhubungan seksual dengan laki-laki ?", genderOnly: "L" },
    ],
  },
  {
    label: "Tahun 1980 hingga sekarang",
    questions: [
      { num: 29, id: "tinggalEropa5Tahun", text: "Apakah anda tinggal selama 5 tahun atau lebih di Eropa ?" },
      { num: 30, id: "transfusiInggris1980", text: "Apakah anda menerima transfusi darah di Inggris ?" },
    ],
  },
  {
    label: "Tahun 1980 hingga 1996",
    questions: [
      { num: 31, id: "tinggalInggris3Bulan", text: "Apakah anda tinggal selama 3 bulan atau lebih di Inggris ?" },
    ],
  },
  {
    label: "Apakah anda pernah",
    questions: [
      { num: 32, id: "tesHivPositif", text: "Mendapat hasil positif untuk tes HIV/AIDS ?" },
      { num: 33, id: "jarumSuntikObatTanpaResep", text: "Menggunakan jarum suntik untuk obat-obatan, steroid yang tidak diresepkan dokter ?" },
      { num: 34, id: "konsentratPembekuan", text: "Menggunakan konsentrat pembekuan ?" },
      { num: 35, id: "menderitaHepatitis", text: "Menderita hepatitis ?" },
      { num: 36, id: "menderitaMalaria", text: "Menderita malaria ?" },
      { num: 37, id: "menderitaKankerLeukemia", text: "Menderita kanker termasuk leukimia ?" },
      { num: 38, id: "masalahJantungParu", text: "Bermasalah dengan jantung dan paru-paru ?" },
      { num: 39, id: "pendarahanPenyakitDarah", text: "Menderita pendarahan atau penyakit berhubungan darah ?" },
      { num: 40, id: "seksTinggalAfrika", text: "Berhubungan seksual dengan orang yang tinggal di Afrika ?" },
      { num: 41, id: "tinggalAfrika", text: "Tinggal di Afrika ?" },
    ],
  },
];

export const KUESIONER_QUESTIONS = KUESIONER_SECTIONS.flatMap((s) => s.questions);

export type KeputusanKuesioner = "lolos" | "perlu_perhatian" | "tunda" | "tidak_boleh";

// Jawaban bermasalah pada pertanyaan ini = tidak boleh donor
const TIDAK_BOLEH_IDS = new Set([
  "tesHivPositif",
  "jarumSuntikObatTanpaResep",
  "konsentratPembekuan",
  "menderitaHepatitis",
  "menderitaKankerLeukemia",
  "pendarahanPenyakitDarah",
]);

// Lama tunda (hari). null = tunda sampai kondisi pulih, tanpa tanggal tetap.
// Pertanyaan lain yang bermasalah = perlu_perhatian (dokter menilai).
const TUNDA_HARI: Record<string, number | null> = {
  sehatHariIni: null,
  minumAntibiotik: null,
  minumObatInfeksi: null,
  minumAspirin: 3,
  sakitKepalaDemam: 7,
  sedangHamil: 42,
  donorDarahTrombositPlasma: 56,
  vaksinasiSuntikan: 56,
  kontakVaksinSmallpox: 56,
  donor2KantongAferesis: 112,
  ...Object.fromEntries(
    KUESIONER_QUESTIONS.filter((q) => q.num >= 11 && q.num <= 25).map((q) => [q.id, 365])
  ),
};

export function evaluateKuesioner(
  jawaban: Record<string, boolean>,
  jenisKelamin?: string | null,
  hariIni: Date = new Date()
) {
  const applicable = KUESIONER_QUESTIONS.filter(
    (q) => !q.genderOnly || !jenisKelamin || q.genderOnly === jenisKelamin
  );
  const bermasalah = applicable.filter((q) => {
    const jawabYa = Boolean(jawaban[q.id]);
    const safeAnswerIsYa = q.safeAnswer === "ya";
    return jawabYa !== safeAnswerIsYa;
  });

  const tunda = bermasalah.filter((q) => q.id in TUNDA_HARI);
  let keputusan: KeputusanKuesioner = "lolos";
  let tundaSampai: string | null = null;

  if (bermasalah.some((q) => TIDAK_BOLEH_IDS.has(q.id))) {
    keputusan = "tidak_boleh";
  } else if (tunda.length) {
    keputusan = "tunda";
    const maxHari = Math.max(...tunda.map((q) => TUNDA_HARI[q.id] ?? 0));
    if (maxHari > 0) {
      const d = new Date(hariIni);
      d.setDate(d.getDate() + maxHari);
      tundaSampai = d.toISOString().slice(0, 10);
    }
  } else if (bermasalah.length) {
    keputusan = "perlu_perhatian";
  }

  return {
    lolos: keputusan === "lolos",
    keputusan,
    tunda_sampai: tundaSampai,
    bermasalah: bermasalah.map((q) => `${q.num}. ${q.text}`),
  };
}

export function splitBloodType(gol: string): { abo: string; rhesus: string } {
  const rhesus = gol.endsWith("-") ? "-" : "+";
  const abo = gol.replace(/[+-]$/, "");
  return { abo, rhesus };
}
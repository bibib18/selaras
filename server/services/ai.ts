import { GoogleGenAI } from "@google/genai";
import { db } from "../db";
import type { AuthUser } from "../auth";

const MODEL_NAME = "gemini-4-hydrogen";

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY" || apiKey.trim() === "") {
    throw new Error(
      "GEMINI_API_KEY belum dikonfigurasi pada server. Silakan atur GEMINI_API_KEY di panel Secrets agar SELARAS AI Assistant dapat terhubung ke model Gemini."
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

export function buildRoleScopedContext(user: AuthUser) {
  if (user.role === "admin") {
    const units = db
      .prepare(
        `SELECT p.id, p.nama, p.kota,
                SUM(CASE WHEN b.status = 'darah_tersedia' AND datetime(b.tanggal_kedaluwarsa) > datetime('now') THEN 1 ELSE 0 END) AS stok_tersedia,
                SUM(CASE WHEN b.status = 'darah_tersedia' AND datetime(b.tanggal_kedaluwarsa) <= datetime('now', '+7 days') AND datetime(b.tanggal_kedaluwarsa) > datetime('now') THEN 1 ELSE 0 END) AS mendekati_kedaluwarsa
         FROM pmi_units p
         LEFT JOIN blood_bags b ON b.pmi_unit_id = p.id
         GROUP BY p.id`
      )
      .all();

    const stockByBlood = db
      .prepare(
        `SELECT golongan_darah, komponen_darah, COUNT(*) AS jumlah
         FROM blood_bags
         WHERE status = 'darah_tersedia' AND datetime(tanggal_kedaluwarsa) > datetime('now')
         GROUP BY golongan_darah, komponen_darah`
      )
      .all();

    const reqSummary = db
      .prepare(`SELECT status, COUNT(*) AS total FROM blood_requests GROUP BY status`)
      .all();

    const bppdSummary = db
      .prepare(`SELECT status, COUNT(*) AS jumlah, COALESCE(SUM(total_amount),0) AS nominal FROM bppd_invoices GROUP BY status`)
      .all();

    const tempAlerts = db
      .prepare(
        `SELECT location_label, temperature_c, status, measured_at
         FROM blood_temperature_logs
         WHERE status != 'normal'
         ORDER BY measured_at DESC LIMIT 5`
      )
      .all();

    return {
      roleScope: "SUPER_ADMIN_GLOBAL_AGGREGATE",
      units,
      stockByBlood,
      requestSummary: reqSummary,
      bppdSummary,
      recentTemperatureAlerts: tempAlerts,
    };
  }

  if (user.role === "petugas") {
    const unitId = user.pmi_unit_id;
    const stockByBlood = db
      .prepare(
        `SELECT golongan_darah, komponen_darah, COUNT(*) AS jumlah
         FROM blood_bags
         WHERE pmi_unit_id = ? AND status = 'darah_tersedia' AND datetime(tanggal_kedaluwarsa) > datetime('now')
         GROUP BY golongan_darah, komponen_darah`
      )
      .all(unitId);

    const nearExpiry = db
      .prepare(
        `SELECT bag_code, golongan_darah, komponen_darah, tanggal_kedaluwarsa
         FROM blood_bags
         WHERE pmi_unit_id = ? AND status = 'darah_tersedia'
           AND datetime(tanggal_kedaluwarsa) > datetime('now')
           AND datetime(tanggal_kedaluwarsa) <= datetime('now', '+7 days')
         ORDER BY tanggal_kedaluwarsa ASC LIMIT 10`
      )
      .all(unitId);

    const openRequests = db
      .prepare(
        `SELECT r.request_number, h.nama AS rumah_sakit, r.urgensi, r.status, r.created_at
         FROM blood_requests r
         JOIN hospitals h ON h.id = r.hospital_id
         WHERE r.pmi_unit_id = ? AND r.status IN ('Submitted', 'Under Review', 'Approved', 'Preparing')
         ORDER BY r.created_at DESC LIMIT 10`
      )
      .all(unitId);

    const bppdSummary = db
      .prepare(
        `SELECT status, COUNT(*) AS jumlah, COALESCE(SUM(total_amount),0) AS nominal
         FROM bppd_invoices WHERE pmi_unit_id = ? GROUP BY status`
      )
      .all(unitId);

    const tempAlerts = db
      .prepare(
        `SELECT location_label, temperature_c, status, measured_at
         FROM blood_temperature_logs
         WHERE pmi_unit_id = ? AND status != 'normal'
         ORDER BY measured_at DESC LIMIT 5`
      )
      .all(unitId);

    return {
      roleScope: `PMI_UTD_${user.pmi_unit_name || unitId}`,
      stockByBlood,
      nearExpiryBags: nearExpiry,
      openRequests,
      bppdSummary,
      recentTemperatureAlerts: tempAlerts,
    };
  }

  if (user.role === "rumah_sakit") {
    const hospitalId = user.hospital_id;
    const myRequests = db
      .prepare(
        `SELECT r.request_number, p.nama AS pmi_unit, r.urgensi, r.status, r.created_at
         FROM blood_requests r
         JOIN pmi_units p ON p.id = r.pmi_unit_id
         WHERE r.hospital_id = ?
         ORDER BY r.created_at DESC LIMIT 10`
      )
      .all(hospitalId);

    const myDistributions = db
      .prepare(
        `SELECT resi_number, status, suhu_berangkat, dispatched_at, estimated_arrival
         FROM blood_distributions
         WHERE hospital_id = ?
         ORDER BY created_at DESC LIMIT 8`
      )
      .all(hospitalId);

    const myInvoices = db
      .prepare(
        `SELECT invoice_number, total_amount, status, due_date
         FROM bppd_invoices
         WHERE hospital_id = ?
         ORDER BY created_at DESC LIMIT 10`
      )
      .all(hospitalId);

    const availableStock = db
      .prepare(
        `SELECT p.nama AS pmi_unit, b.golongan_darah, b.komponen_darah, COUNT(*) AS tersedia
         FROM blood_bags b
         JOIN pmi_units p ON p.id = b.pmi_unit_id
         WHERE b.status = 'darah_tersedia' AND datetime(b.tanggal_kedaluwarsa) > datetime('now')
         GROUP BY p.id, b.golongan_darah, b.komponen_darah`
      )
      .all();

    return {
      roleScope: `RUMAH_SAKIT_${user.hospital_name || hospitalId}`,
      myRequests,
      myDistributions,
      myInvoices,
      availableStockAcrossPmi: availableStock,
    };
  }

  // Pendonor: strictly NO PII (no NIK, telepon, alamat) sent to Gemini!
  const profile = db
    .prepare(
      `SELECT golongan_darah, last_donation_date, total_donations
       FROM donor_profiles WHERE user_id = ?`
    )
    .get(user.id) as { golongan_darah: string | null; last_donation_date: string | null; total_donations: number } | undefined;

  const upcomingEvents = db
    .prepare(
      `SELECT e.judul, e.lokasi, e.tanggal_mulai, p.nama AS penyelenggara
       FROM donor_events e
       JOIN pmi_units p ON p.id = e.pmi_unit_id
       WHERE e.status = 'aktif' AND e.tipe = 'umum'
       ORDER BY e.tanggal_mulai ASC LIMIT 5`
    )
    .all();

  return {
    roleScope: "PENDONOR_EDUKASI_DAN_JADWAL",
    golonganDarah: profile?.golongan_darah ?? "Belum diisi",
    totalDonasi: profile?.total_donations ?? 0,
    donorTerakhir: profile?.last_donation_date ?? null,
    kegiatanAktifTerdekat: upcomingEvents,
  };
}

const SYSTEM_INSTRUCTION = `Anda adalah SELARAS AI Assistant untuk sistem manajemen donor darah dan bank darah Indonesia (SELARAS+).
Aturan WAJIB:
1. Selalu jawab dalam Bahasa Indonesia yang jelas, terstruktur, profesional, dan ringkas.
2. Prinsip utama: "AI assists, humans decide." Anda HANYA asisten analisis operasional dan edukasi umum.
3. Anda DILARANG keras membuat keputusan medis/diagnosis, menentukan kelayakan medis pendonor secara final, menyetujui permintaan darah, mengubah status pembayaran, atau mengubah stok.
4. Jawab hanya berdasarkan data operasional teragregasi sesuai hak akses pengguna yang diberikan pada konteks. Jangan mengarang angka yang tidak ada di konteks.
5. Selalu sertakan pengingat singkat bahwa hasil analisis AI bersifat pendukung keputusan dan perlu diverifikasi petugas berwenang.`;

export async function runAiChat(params: {
  user: AuthUser;
  message: string;
  history: { sender: string; content: string }[];
}): Promise<{ reply: string; model: string }> {
  const ai = getGeminiClient();
  const context = buildRoleScopedContext(params.user);

  const historyText = params.history
    .slice(-8)
    .map((m) => `${m.sender === "user" ? "Pengguna" : "SELARAS AI"}: ${m.content}`)
    .join("\n");

  const prompt = `KONTEKS OPERASIONAL TERBATAS ROLE (${params.user.role}):
${JSON.stringify(context, null, 2)}

RIWAYAT PERCAKAPAN TERAKHIR:
${historyText || "(Percakapan baru)"}

PERTANYAAN PENGGUNA:
${params.message}`;

  const response = await ai.models.generateContent({
    model: MODEL_NAME,
    contents: prompt,
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
    },
  });

  const text = response.text?.trim();
  if (!text) {
    throw new Error("Model AI tidak mengembalikan respons teks.");
  }

  return { reply: text, model: MODEL_NAME };
}

export async function runAiStructuredAnalysis(params: {
  user: AuthUser;
  analysisType: "inventory" | "demand" | "expiration" | "distribution" | "anomaly" | "report";
  extraData: unknown;
  reportTitle?: string;
}): Promise<{ content: string; model: string }> {
  const ai = getGeminiClient();
  const context = buildRoleScopedContext(params.user);

  const taskPrompts: Record<typeof params.analysisType, string> = {
    inventory:
      "Lakukan Analisis Inventaris Darah berdasarkan data stok aktual, ambang minimum, dan distribusi antar komponen. Jelaskan golongan darah yang aman, menipis, atau kritis serta langkah pemantauan yang disarankan untuk petugas.",
    demand:
      "Lakukan Analisis Prediksi Kebutuhan Darah berdasarkan data historis permintaan & distribusi berikut. Jelaskan estimasi kebutuhan periode berikutnya sebagai perkiraan (bukan kepastian), faktor musiman/tren yang memengaruhi, dan catatan ketidakpastian.",
    expiration:
      "Lakukan Evaluasi Risiko Kedaluwarsa terhadap daftar kantong darah berikut. Berikan rekomendasi prioritas penggunaan FEFO (First Expired First Out) dan redistribusi ke rumah sakit yang membutuhkan, tetap menunggu persetujuan petugas.",
    distribution:
      "Susun Rekomendasi Distribusi Darah untuk permintaan rumah sakit berikut berdasarkan kecocokan golongan/komponen dan sisa masa simpan kantong. Tegaskan bahwa persetujuan akhir tetap dilakukan petugas PMI/UTD.",
    anomaly:
      "Tinjau data anomali operasional (suhu Cold Chain di luar batas, koreksi stok tidak wajar, atau pembayaran berulang/gagal) dan jelaskan kemungkinan penyebab serta prioritas pengecekan oleh petugas.",
    report: `Susun Ringkasan Laporan Resmi SELARAS+ (${params.reportTitle || "Laporan Operasional & Keuangan"}) yang siap ditinjau dan diekspor ke PDF oleh petugas berwenang. Gunakan bagian terstruktur (Ringkasan Eksekutif, Temuan Utama, Rekomendasi Tindak Lanjut).`,
  };

  const prompt = `TUGAS ANALISIS: ${taskPrompts[params.analysisType]}

KONTEKS PENGGUNA (${params.user.role}):
${JSON.stringify(context, null, 2)}

DATA AKTUAL TERKAIT:
${JSON.stringify(params.extraData, null, 2)}`;

  const response = await ai.models.generateContent({
    model: MODEL_NAME,
    contents: prompt,
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
    },
  });

  const text = response.text?.trim();
  if (!text) throw new Error("Model AI gagal menyusun hasil analisis.");

  db.prepare(
    `INSERT INTO ai_analysis_logs (user_id, role, analysis_type, summary, payload_json)
     VALUES (?, ?, ?, ?, ?)`
  ).run(params.user.id, params.user.role, params.analysisType, text.slice(0, 300), JSON.stringify(params.extraData));

  return { content: text, model: MODEL_NAME };
}

import { Router } from "express";
import { z } from "zod";
import { db, withTransaction } from "../db";
import { authenticate, createNotification, requireRoles, writeAuditLog, type AuthedRequest } from "../auth";
import {
  appendTraceabilityLog,
  checkAndNotifyCriticalStock,
  createBloodBagFromDonation,
  generateDonationNumber,
  getComputedInventoryMatrix,
} from "../services/traceability";
import { EXPIRY_DAYS, evaluateKuesioner, splitBloodType, type KomponenDarah } from "../../src/shared/blood";

export const donorAndPmiRouter = Router();

// Role-specific Dashboard Metrics (100% from SQLite)
donorAndPmiRouter.get("/dashboard", authenticate, (req: AuthedRequest, res) => {
  const user = req.user!;

  if (user.role === "admin") {
    const totals = {
      pmiUnits: (db.prepare(`SELECT COUNT(*) AS c FROM pmi_units WHERE is_active = 1`).get() as { c: number }).c,
      hospitals: (db.prepare(`SELECT COUNT(*) AS c FROM hospitals WHERE is_active = 1`).get() as { c: number }).c,
      donors: (db.prepare(`SELECT COUNT(*) AS c FROM users WHERE role = 'pendonor'`).get() as { c: number }).c,
      totalBags: (db.prepare(`SELECT COUNT(*) AS c FROM blood_bags`).get() as { c: number }).c,
      availableBags: (
        db.prepare(`SELECT COUNT(*) AS c FROM blood_bags WHERE status = 'darah_tersedia' AND datetime(tanggal_kedaluwarsa) > datetime('now')`).get() as { c: number }
      ).c,
      totalRequests: (db.prepare(`SELECT COUNT(*) AS c FROM blood_requests`).get() as { c: number }).c,
      activeDistributions: (
        db.prepare(`SELECT COUNT(*) AS c FROM blood_distributions WHERE status IN ('Preparing', 'In Transit')`).get() as { c: number }
      ).c,
      totalBppdTransactions: (db.prepare(`SELECT COUNT(*) AS c FROM payments`).get() as { c: number }).c,
      totalRevenue: (
        db.prepare(`SELECT COALESCE(SUM(total_amount), 0) AS s FROM bppd_invoices WHERE status = 'settlement'`).get() as { s: number }
      ).s,
    };

    const stockByBlood = db
      .prepare(
        `SELECT golongan_darah, COUNT(*) AS jumlah
         FROM blood_bags WHERE status = 'darah_tersedia' AND datetime(tanggal_kedaluwarsa) > datetime('now')
         GROUP BY golongan_darah ORDER BY golongan_darah`
      )
      .all();

    const distributionChart = db
      .prepare(
        `SELECT strftime('%Y-%m', created_at) AS bulan, COUNT(*) AS jumlah
         FROM blood_requests
         GROUP BY bulan ORDER BY bulan ASC LIMIT 6`
      )
      .all();

    const transactionChart = db
      .prepare(
        `SELECT strftime('%Y-%m', created_at) AS bulan,
                SUM(CASE WHEN status = 'settlement' THEN total_amount ELSE 0 END) AS lunas,
                SUM(CASE WHEN status IN ('unpaid', 'pending') THEN total_amount ELSE 0 END) AS pending
         FROM bppd_invoices
         GROUP BY bulan ORDER BY bulan ASC LIMIT 6`
      )
      .all();

    const criticalAlerts = db
      .prepare(
        `SELECT m.pmi_unit_id, p.nama AS pmi_unit_name, m.golongan_darah, m.komponen_darah, m.min_qty,
                COALESCE((SELECT COUNT(*) FROM blood_bags b WHERE b.pmi_unit_id = m.pmi_unit_id AND b.golongan_darah = m.golongan_darah AND b.komponen_darah = m.komponen_darah AND b.status = 'darah_tersedia' AND datetime(b.tanggal_kedaluwarsa) > datetime('now')), 0) AS stok_aktual
         FROM minimum_stock_levels m
         JOIN pmi_units p ON p.id = m.pmi_unit_id
         GROUP BY m.id
         HAVING stok_aktual < m.min_qty
         ORDER BY stok_aktual ASC LIMIT 8`
      )
      .all();

    const recentActivities = db
      .prepare(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 10`)
      .all();

    res.json({ role: "admin", totals, stockByBlood, distributionChart, transactionChart, criticalAlerts, recentActivities });
    return;
  }

  if (user.role === "petugas") {
    const unitId = user.pmi_unit_id!;
    const totals = {
      donors: (db.prepare(`SELECT COUNT(*) AS c FROM users WHERE role = 'pendonor'`).get() as { c: number }).c,
      donorsToday: (
        db.prepare(`SELECT COUNT(*) AS c FROM blood_donations WHERE pmi_unit_id = ? AND date(collected_at) = date('now')`).get(unitId) as { c: number }
      ).c,
      bloodIn: (
        db.prepare(`SELECT COUNT(*) AS c FROM blood_inventory_movements WHERE pmi_unit_id = ? AND delta > 0`).get(unitId) as { c: number }
      ).c,
      bloodOut: (
        db.prepare(`SELECT COUNT(*) AS c FROM blood_bags WHERE pmi_unit_id = ? AND status IN ('pengiriman', 'penerimaan_rs', 'digunakan')`).get(unitId) as { c: number }
      ).c,
      nearExpiry: (
        db.prepare(
          `SELECT COUNT(*) AS c FROM blood_bags WHERE pmi_unit_id = ? AND status = 'darah_tersedia' AND datetime(tanggal_kedaluwarsa) > datetime('now') AND datetime(tanggal_kedaluwarsa) <= datetime('now', '+7 days')`
        ).get(unitId) as { c: number }
      ).c,
      openRequests: (
        db.prepare(`SELECT COUNT(*) AS c FROM blood_requests WHERE pmi_unit_id = ? AND status IN ('Submitted', 'Under Review', 'Approved', 'Preparing')`).get(unitId) as { c: number }
      ).c,
      activeDistributions: (
        db.prepare(`SELECT COUNT(*) AS c FROM blood_distributions WHERE pmi_unit_id = ? AND status IN ('Preparing', 'In Transit')`).get(unitId) as { c: number }
      ).c,
      bppdSettled: (
        db.prepare(`SELECT COALESCE(SUM(total_amount),0) AS s FROM bppd_invoices WHERE pmi_unit_id = ? AND status = 'settlement'`).get(unitId) as { s: number }
      ).s,
      bppdPending: (
        db.prepare(`SELECT COALESCE(SUM(total_amount),0) AS s FROM bppd_invoices WHERE pmi_unit_id = ? AND status IN ('unpaid', 'pending')`).get(unitId) as { s: number }
      ).s,
    };

    const stockByBlood = db
      .prepare(
        `SELECT golongan_darah, COUNT(*) AS jumlah
         FROM blood_bags WHERE pmi_unit_id = ? AND status = 'darah_tersedia' AND datetime(tanggal_kedaluwarsa) > datetime('now')
         GROUP BY golongan_darah ORDER BY golongan_darah`
      )
      .all(unitId);

    const distributionChart = db
      .prepare(
        `SELECT strftime('%Y-%m', created_at) AS bulan, COUNT(*) AS jumlah
         FROM blood_requests WHERE pmi_unit_id = ?
         GROUP BY bulan ORDER BY bulan ASC LIMIT 6`
      )
      .all(unitId);

    const warnings = db
      .prepare(
        `SELECT location_label, temperature_c, status, measured_at
         FROM blood_temperature_logs WHERE pmi_unit_id = ? AND status != 'normal'
         ORDER BY measured_at DESC LIMIT 5`
      )
      .all(unitId);

    const nearExpiryList = db
      .prepare(
        `SELECT bag_code, golongan_darah, komponen_darah, tanggal_kedaluwarsa
         FROM blood_bags
         WHERE pmi_unit_id = ? AND status = 'darah_tersedia'
           AND datetime(tanggal_kedaluwarsa) > datetime('now')
           AND datetime(tanggal_kedaluwarsa) <= datetime('now', '+7 days')
         ORDER BY tanggal_kedaluwarsa ASC LIMIT 6`
      )
      .all(unitId);

    res.json({ role: "petugas", totals, stockByBlood, distributionChart, warnings, nearExpiryList });
    return;
  }

  if (user.role === "rumah_sakit") {
    const hospitalId = user.hospital_id!;
    const totals = {
      totalRequests: (db.prepare(`SELECT COUNT(*) AS c FROM blood_requests WHERE hospital_id = ?`).get(hospitalId) as { c: number }).c,
      processingRequests: (
        db.prepare(`SELECT COUNT(*) AS c FROM blood_requests WHERE hospital_id = ? AND status IN ('Submitted', 'Under Review', 'Preparing')`).get(hospitalId) as { c: number }
      ).c,
      approvedRequests: (
        db.prepare(`SELECT COUNT(*) AS c FROM blood_requests WHERE hospital_id = ? AND status IN ('Approved', 'In Transit', 'Received', 'Completed')`).get(hospitalId) as { c: number }
      ).c,
      rejectedRequests: (
        db.prepare(`SELECT COUNT(*) AS c FROM blood_requests WHERE hospital_id = ? AND status = 'Rejected'`).get(hospitalId) as { c: number }
      ).c,
      activeDistributions: (
        db.prepare(`SELECT COUNT(*) AS c FROM blood_distributions WHERE hospital_id = ? AND status IN ('Preparing', 'In Transit')`).get(hospitalId) as { c: number }
      ).c,
      receivedBags: (
        db.prepare(`SELECT COUNT(*) AS c FROM blood_bags WHERE hospital_id = ? AND status IN ('penerimaan_rs', 'digunakan')`).get(hospitalId) as { c: number }
      ).c,
      unpaidAmount: (
        db.prepare(`SELECT COALESCE(SUM(total_amount),0) AS s FROM bppd_invoices WHERE hospital_id = ? AND status IN ('unpaid', 'pending')`).get(hospitalId) as { s: number }
      ).s,
      paidAmount: (
        db.prepare(`SELECT COALESCE(SUM(total_amount),0) AS s FROM bppd_invoices WHERE hospital_id = ? AND status = 'settlement'`).get(hospitalId) as { s: number }
      ).s,
    };

    const recentRequests = db
      .prepare(
        `SELECT r.*, p.nama AS pmi_unit_name
         FROM blood_requests r JOIN pmi_units p ON p.id = r.pmi_unit_id
         WHERE r.hospital_id = ? ORDER BY r.created_at DESC LIMIT 5`
      )
      .all(hospitalId);

    const recentPayments = db
      .prepare(
        `SELECT py.*, i.invoice_number
         FROM payments py JOIN bppd_invoices i ON i.id = py.invoice_id
         WHERE py.hospital_id = ? ORDER BY py.created_at DESC LIMIT 5`
      )
      .all(hospitalId);

    res.json({ role: "rumah_sakit", totals, recentRequests, recentPayments });
    return;
  }

  // Pendonor dashboard
  const profile = db.prepare(`SELECT * FROM donor_profiles WHERE user_id = ?`).get(user.id) as
    | {
        donor_code: string;
        golongan_darah: string | null;
        last_donation_date: string | null;
        total_donations: number;
      }
    | undefined;

  const intervalDays = Number(
    (db.prepare(`SELECT value FROM system_settings WHERE key = 'donor_interval_days'`).get() as { value: string } | undefined)?.value ?? 84
  );

  let nextEligibleDate: string | null = null;
  let isEligibleNow = true;
  if (profile?.last_donation_date) {
    const last = new Date(profile.last_donation_date);
    const next = new Date(last.getTime() + intervalDays * 86400_000);
    nextEligibleDate = next.toISOString();
    isEligibleNow = Date.now() >= next.getTime();
  }

  const lastHistory = db
    .prepare(
      `SELECT h.*, p.nama AS pmi_unit_name
       FROM donor_histories h JOIN pmi_units p ON p.id = h.pmi_unit_id
       WHERE h.donor_id = ? ORDER BY h.tanggal_donor DESC LIMIT 1`
    )
    .get(user.id);

  const upcomingEvents = db
    .prepare(
      `SELECT e.*, p.nama AS pmi_unit_name, p.kota
       FROM donor_events e JOIN pmi_units p ON p.id = e.pmi_unit_id
       WHERE e.status = 'aktif' AND e.tipe = 'umum'
       ORDER BY e.tanggal_mulai ASC LIMIT 4`
    )
    .all();

  const myRegistrations = db
    .prepare(
      `SELECT r.*, e.judul, e.lokasi, e.tanggal_mulai
       FROM donor_registrations r JOIN donor_events e ON e.id = r.event_id
       WHERE r.donor_id = ? ORDER BY r.created_at DESC LIMIT 5`
    )
    .all(user.id);

  const educations = db.prepare(`SELECT id, slug, kategori, judul, ringkasan, waktu_baca FROM donor_educations LIMIT 3`).all();
  const communities = db.prepare(`SELECT * FROM donor_communities LIMIT 3`).all();

  res.json({
    role: "pendonor",
    profile,
    intervalDays,
    nextEligibleDate,
    isEligibleNow,
    lastHistory,
    upcomingEvents,
    myRegistrations,
    educations,
    communities,
  });
});

// ================= PENDONOR ENDPOINTS =================
donorAndPmiRouter.get("/donor/profile", authenticate, requireRoles("pendonor"), (req: AuthedRequest, res) => {
  const profile = db.prepare(`SELECT * FROM donor_profiles WHERE user_id = ?`).get(req.user!.id);
  res.json({ user: req.user, profile });
});

donorAndPmiRouter.put("/donor/profile", authenticate, requireRoles("pendonor"), (req: AuthedRequest, res) => {
  const schema = z.object({
    nama: z.string().trim().min(2),
    nik: z.string().trim().min(6).max(30).optional().or(z.literal("")),
    tanggal_lahir: z.string().optional(),
    tempat_lahir: z.string().optional(),
    jenis_kelamin: z.enum(["L", "P"]),
    golongan_darah: z.string().min(2),
    alamat: z.string().trim().min(3),
    kelurahan: z.string().optional(),
    kecamatan: z.string().optional(),
    kota: z.string().optional(),
    alamat_kantor: z.string().optional(),
    telepon_kantor: z.string().optional(),
    pekerjaan: z.string().optional(),
    berat_badan: z.number().min(35).max(200).optional(),
    penghargaan_json: z.array(z.string()).optional(),
    bersedia_puasa: z.boolean().optional(),
    bersedia_keperluan_tertentu: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Data profil pendonor tidak valid" });
    return;
  }
  const d = parsed.data;
  const rhesus = d.golongan_darah.endsWith("-") ? "-" : "+";
  withTransaction(() => {
    db.prepare(`UPDATE users SET nama = ?, updated_at = datetime('now') WHERE id = ?`).run(d.nama, req.user!.id);
    db.prepare(
      `UPDATE donor_profiles
       SET nik = NULLIF(?, ''),
           tanggal_lahir = ?,
           tempat_lahir = COALESCE(?, tempat_lahir),
           jenis_kelamin = ?,
           golongan_darah = ?,
           rhesus = ?,
           alamat = ?,
           kelurahan = COALESCE(?, kelurahan),
           kecamatan = COALESCE(?, kecamatan),
           kota = COALESCE(?, kota),
           alamat_kantor = COALESCE(?, alamat_kantor),
           telepon_kantor = COALESCE(?, telepon_kantor),
           pekerjaan = COALESCE(?, pekerjaan),
           berat_badan = COALESCE(?, berat_badan),
           penghargaan_json = COALESCE(?, penghargaan_json),
           bersedia_puasa = COALESCE(?, bersedia_puasa),
           bersedia_keperluan_tertentu = COALESCE(?, bersedia_keperluan_tertentu),
           updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(
      d.nik || "",
      d.tanggal_lahir || null,
      d.tempat_lahir ?? null,
      d.jenis_kelamin,
      d.golongan_darah,
      rhesus,
      d.alamat,
      d.kelurahan ?? null,
      d.kecamatan ?? null,
      d.kota ?? null,
      d.alamat_kantor ?? null,
      d.telepon_kantor ?? null,
      d.pekerjaan ?? null,
      d.berat_badan ?? null,
      d.penghargaan_json ? JSON.stringify(d.penghargaan_json) : null,
      typeof d.bersedia_puasa === "boolean" ? (d.bersedia_puasa ? 1 : 0) : null,
      typeof d.bersedia_keperluan_tertentu === "boolean" ? (d.bersedia_keperluan_tertentu ? 1 : 0) : null,
      req.user!.id
    );
  });
  const profile = db.prepare(`SELECT * FROM donor_profiles WHERE user_id = ?`).get(req.user!.id);
  res.json({ profile, message: "Profil pendonor berhasil diperbarui." });
});

donorAndPmiRouter.get("/donor/events", authenticate, requireRoles("pendonor"), (req: AuthedRequest, res) => {
  const events = db
    .prepare(
      `SELECT e.*, p.nama AS pmi_unit_name, p.kota,
              (SELECT COUNT(*) FROM donor_registrations r WHERE r.event_id = e.id AND r.status != 'dibatalkan') AS pendaftar_count,
              (SELECT r2.id FROM donor_registrations r2 WHERE r2.event_id = e.id AND r2.donor_id = ? LIMIT 1) AS my_registration_id,
              (SELECT r3.status FROM donor_registrations r3 WHERE r3.event_id = e.id AND r3.donor_id = ? LIMIT 1) AS my_registration_status,
              (SELECT r4.registration_code FROM donor_registrations r4 WHERE r4.event_id = e.id AND r4.donor_id = ? LIMIT 1) AS my_registration_code
       FROM donor_events e
       JOIN pmi_units p ON p.id = e.pmi_unit_id
       WHERE e.status = 'aktif' AND e.tipe = 'umum'
       ORDER BY e.tanggal_mulai ASC`
    )
    .all(req.user!.id, req.user!.id, req.user!.id);
  res.json({ events });
});

donorAndPmiRouter.post("/donor/events/:id/register", authenticate, requireRoles("pendonor"), (req: AuthedRequest, res) => {
  const eventId = Number(req.params.id);
  const event = db.prepare(`SELECT * FROM donor_events WHERE id = ? AND status = 'aktif'`).get(eventId) as
    | { id: number; judul: string; kuota: number; pmi_unit_id: number }
    | undefined;
  if (!event) {
    res.status(404).json({ error: "Kegiatan donor tidak ditemukan atau belum aktif." });
    return;
  }

  const profile = db.prepare(`SELECT * FROM donor_profiles WHERE user_id = ?`).get(req.user!.id) as
    | { jenis_kelamin: string | null }
    | undefined;

  const jawaban = (req.body?.jawaban && typeof req.body.jawaban === "object" ? req.body.jawaban : {}) as Record<
    string,
    boolean
  >;
  const detail = (req.body?.detail && typeof req.body.detail === "object" ? req.body.detail : {}) as Record<
    string,
    string
  >;
  const informedConsent = req.body?.informed_consent_agreed === false ? 0 : 1;
  if (!informedConsent) {
    res.status(400).json({ error: "Persetujuan Informed Consent Donor wajib dicentang sebelum mendaftar." });
    return;
  }
  const evalResult = evaluateKuesioner(jawaban, profile?.jenis_kelamin);

  const count = (
    db.prepare(`SELECT COUNT(*) AS c FROM donor_registrations WHERE event_id = ? AND status != 'dibatalkan'`).get(eventId) as {
      c: number;
    }
  ).c;
  if (count >= event.kuota) {
    res.status(400).json({ error: "Kuota peserta untuk kegiatan ini sudah penuh." });
    return;
  }

  const regCode = `REG-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;
  try {
    const r = db
      .prepare(
        `INSERT INTO donor_registrations
          (registration_code, donor_id, event_id, status, kuesioner_json, kuesioner_detail_json, kuesioner_lolos, informed_consent_agreed)
         VALUES (?, ?, ?, 'menunggu_checkin', ?, ?, ?, ?)`
      )
      .run(regCode, req.user!.id, eventId, JSON.stringify(jawaban), JSON.stringify(detail), evalResult.lolos ? 1 : 0, informedConsent);

    createNotification({
      userId: req.user!.id,
      category: "kegiatan_donor",
      title: `Pendaftaran Kegiatan Berhasil: ${event.judul}`,
      message: `Kode registrasi QR Anda adalah ${regCode}. Tunjukkan QR Code saat check-in di lokasi.`,
      link: "/kegiatan",
    });

    res.status(201).json({
      id: Number(r.lastInsertRowid),
      registration_code: regCode,
      kuesioner_lolos: evalResult.lolos,
      keputusan: evalResult.keputusan,
      tunda_sampai: evalResult.tunda_sampai,
      catatan_kuesioner: evalResult.bermasalah,
    });
  } catch {
    res.status(409).json({ error: "Anda sudah terdaftar pada kegiatan ini." });
  }
});

donorAndPmiRouter.post("/donor/registrations/:id/cancel", authenticate, requireRoles("pendonor"), (req: AuthedRequest, res) => {
  const regId = Number(req.params.id);
  const reg = db
    .prepare(`SELECT * FROM donor_registrations WHERE id = ? AND donor_id = ?`)
    .get(regId, req.user!.id) as { id: number; status: string } | undefined;
  if (!reg) {
    res.status(404).json({ error: "Pendaftaran tidak ditemukan." });
    return;
  }
  if (reg.status !== "menunggu_checkin") {
    res.status(400).json({ error: "Pendaftaran yang sudah diproses tidak dapat dibatalkan." });
    return;
  }
  db.prepare(`UPDATE donor_registrations SET status = 'dibatalkan', updated_at = datetime('now') WHERE id = ?`).run(regId);
  res.json({ message: "Pendaftaran kegiatan berhasil dibatalkan." });
});

donorAndPmiRouter.get("/donor/histories", authenticate, requireRoles("pendonor"), (req: AuthedRequest, res) => {
  const histories = db
    .prepare(
      `SELECT h.*, p.nama AS pmi_unit_name, e.judul AS event_judul
       FROM donor_histories h
       JOIN pmi_units p ON p.id = h.pmi_unit_id
       LEFT JOIN donor_events e ON e.id = h.event_id
       WHERE h.donor_id = ?
       ORDER BY h.tanggal_donor DESC`
    )
    .all(req.user!.id);

  const registrations = db
    .prepare(
      `SELECT r.*, e.judul, e.lokasi, e.tanggal_mulai, p.nama AS pmi_unit_name
       FROM donor_registrations r
       JOIN donor_events e ON e.id = r.event_id
       JOIN pmi_units p ON p.id = e.pmi_unit_id
       WHERE r.donor_id = ?
       ORDER BY r.created_at DESC`
    )
    .all(req.user!.id);

  res.json({ histories, registrations });
});

// ================= PMI / UTD ENDPOINTS =================
donorAndPmiRouter.get("/pmi/events", authenticate, requireRoles("petugas", "admin"), (req: AuthedRequest, res) => {
  const where = req.user!.role === "petugas" ? `WHERE e.pmi_unit_id = ?` : "";
  const params = req.user!.role === "petugas" ? [req.user!.pmi_unit_id] : [];
  const events = db
    .prepare(
      `SELECT e.*, p.nama AS pmi_unit_name,
              (SELECT COUNT(*) FROM donor_registrations r WHERE r.event_id = e.id AND r.status != 'dibatalkan') AS pendaftar_count
       FROM donor_events e
       JOIN pmi_units p ON p.id = e.pmi_unit_id
       ${where}
       ORDER BY e.tanggal_mulai DESC`
    )
    .all(...params);
  res.json({ events });
});

donorAndPmiRouter.post("/pmi/events", authenticate, requireRoles("petugas", "admin"), (req: AuthedRequest, res) => {
  const schema = z.object({
    judul: z.string().trim().min(3),
    deskripsi: z.string().optional(),
    lokasi: z.string().trim().min(3),
    kuota: z.number().int().min(1).max(2000),
    tanggal_mulai: z.string().min(8),
    tanggal_selesai: z.string().min(8),
    status: z.enum(["draft", "aktif", "selesai", "dibatalkan"]).default("aktif"),
    tipe: z.enum(["umum", "internal"]).default("umum"),
    pmi_unit_id: z.number().int().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Data kegiatan tidak valid" });
    return;
  }
  const d = parsed.data;
  const unitId = req.user!.role === "petugas" ? req.user!.pmi_unit_id! : d.pmi_unit_id || 1;
  const r = db
    .prepare(
      `INSERT INTO donor_events (pmi_unit_id, judul, deskripsi, lokasi, kuota, tanggal_mulai, tanggal_selesai, status, tipe, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(unitId, d.judul, d.deskripsi || "", d.lokasi, d.kuota, d.tanggal_mulai, d.tanggal_selesai, d.status, d.tipe, req.user!.id);

  writeAuditLog({
    actor: req.user,
    action: "EVENT_CREATED",
    entityType: "donor_event",
    entityId: Number(r.lastInsertRowid),
    statusAfter: d.status,
    notes: d.judul,
  });

  res.status(201).json({ id: Number(r.lastInsertRowid), message: "Kegiatan donor berhasil dibuat." });
});

donorAndPmiRouter.patch("/pmi/events/:id/status", authenticate, requireRoles("petugas", "admin"), (req: AuthedRequest, res) => {
  const schema = z.object({ status: z.enum(["draft", "aktif", "selesai", "dibatalkan"]) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Status kegiatan tidak valid." });
    return;
  }
  const eventId = Number(req.params.id);
  const existing = db.prepare(`SELECT * FROM donor_events WHERE id = ?`).get(eventId) as
    | { id: number; pmi_unit_id: number; status: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: "Kegiatan tidak ditemukan." });
    return;
  }
  if (req.user!.role === "petugas" && existing.pmi_unit_id !== req.user!.pmi_unit_id) {
    res.status(403).json({ error: "Akses ditolak untuk unit PMI lain." });
    return;
  }
  db.prepare(`UPDATE donor_events SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(
    parsed.data.status,
    eventId
  );
  res.json({ message: "Status kegiatan diperbarui." });
});

donorAndPmiRouter.get("/pmi/registrations", authenticate, requireRoles("petugas", "admin"), (req: AuthedRequest, res) => {
  const unitFilter = req.user!.role === "petugas" ? `WHERE e.pmi_unit_id = ?` : "";
  const params = req.user!.role === "petugas" ? [req.user!.pmi_unit_id] : [];
  const rows = db
    .prepare(
      `SELECT r.*, e.judul AS event_judul, e.lokasi, p.nama AS pmi_unit_name,
              u.nama AS donor_nama, u.telepon AS donor_telepon, u.email AS donor_email,
              dp.donor_code, dp.nik, dp.golongan_darah, dp.jenis_kelamin, dp.tanggal_lahir, dp.tempat_lahir,
              dp.alamat, dp.kelurahan, dp.kecamatan, dp.kota, dp.pekerjaan, dp.alamat_kantor, dp.telepon_kantor,
              dp.berat_badan, dp.penghargaan_json, dp.bersedia_puasa, dp.bersedia_keperluan_tertentu,
              dp.total_donations, dp.last_donation_date
       FROM donor_registrations r
       JOIN donor_events e ON e.id = r.event_id
       JOIN pmi_units p ON p.id = e.pmi_unit_id
       JOIN users u ON u.id = r.donor_id
       LEFT JOIN donor_profiles dp ON dp.user_id = u.id
       ${unitFilter}
       ORDER BY r.created_at DESC`
    )
    .all(...params);
  res.json({ registrations: rows });
});

donorAndPmiRouter.post("/pmi/checkin", authenticate, requireRoles("petugas", "admin"), (req: AuthedRequest, res) => {
  const schema = z.object({
    registration_code: z.string().trim().min(3),
    administrasi: z
      .object({
        jenis_donor: z.enum(["Donor Sukarela", "Donor Pengganti"]).optional(),
        validasi_dokumen: z.array(z.string()).optional(),
        riwayat_donor_sebelumnya: z.string().optional(),
      })
      .optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Kode registrasi QR wajib diisi." });
    return;
  }
  const reg = db
    .prepare(
      `SELECT r.*, e.pmi_unit_id, e.judul AS event_judul, u.nama AS donor_nama
       FROM donor_registrations r
       JOIN donor_events e ON e.id = r.event_id
       JOIN users u ON u.id = r.donor_id
       WHERE r.registration_code = ?`
    )
    .get(parsed.data.registration_code) as
    | { id: number; status: string; pmi_unit_id: number; event_judul: string; donor_nama: string }
    | undefined;

  if (!reg) {
    res.status(404).json({ error: "Kode registrasi pendonor tidak ditemukan." });
    return;
  }
  if (req.user!.role === "petugas" && reg.pmi_unit_id !== req.user!.pmi_unit_id) {
    res.status(403).json({ error: "Registrasi ini milik cabang PMI lain." });
    return;
  }
  if (reg.status !== "menunggu_checkin") {
    res.status(400).json({ error: `Status saat ini adalah '${reg.status}', tidak dapat check-in ulang.` });
    return;
  }
  const adminJson = parsed.data.administrasi
    ? JSON.stringify({ ...parsed.data.administrasi, nama_petugas_admin: req.user!.nama })
    : null;
  db.prepare(
    `UPDATE donor_registrations
     SET status = 'checked_in',
         administrasi_json = COALESCE(?, administrasi_json),
         checked_in_at = datetime('now'),
         checked_in_by = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(adminJson, req.user!.id, reg.id);

  res.json({ message: `Check-in berhasil untuk ${reg.donor_nama} (${reg.event_judul}).` });
});

// Wawancara Dokter + Petugas HB + Administrasi + Validasi Kuesioner 41 Pertanyaan
donorAndPmiRouter.post("/pmi/wawancara/:registrationId", authenticate, requireRoles("petugas", "admin"), (req: AuthedRequest, res) => {
  const regId = Number(req.params.registrationId);
  const schema = z.object({
    // Diisi oleh Dokter
    nama_dokter: z.string().trim().min(2).optional(),
    tekanan_darah: z.string().trim().min(3),
    denyut_nadi: z.number().min(30).max(200).optional(),
    berat_badan: z.number().min(30).max(220).optional(),
    tinggi_badan: z.number().min(100).max(230).optional(),
    keadaan_umum: z.string().optional(),
    suhu: z.number().min(34).max(42).optional(),
    riwayat_medis: z.string().optional(),
    diambil_sebanyak: z.enum(["350", "450"]).default("350"),
    jenis_kantong: z.enum(["S", "D", "T", "Q"]).default("S"),
    hasil: z.enum(["lolos", "tidak_lolos"]),
    ditolak_alasan: z.array(z.string()).optional(),
    catatan: z.string().optional(),
    // Diisi oleh Petugas HB
    nama_petugas_hb: z.string().optional(),
    metode_pengambilan: z.enum(["Biasa", "Aferesis", "Autologus"]).default("Biasa"),
    hemoglobin: z.number().min(5).max(25),
    golongan_darah: z.string().min(2),
    // Diisi oleh Administrasi
    jenis_donor: z.enum(["Donor Sukarela", "Donor Pengganti"]).optional(),
    validasi_dokumen: z.array(z.string()).optional(),
    riwayat_donor_sebelumnya: z.string().optional(),
    nama_petugas_admin: z.string().optional(),
    // Halaman 2: Kolom "Diisi Petugas" pada Kuesioner 41 pertanyaan + konfirmasi jawaban
    kuesioner_petugas: z.record(z.string(), z.string()).optional(),
    kuesioner_jawaban: z.record(z.string(), z.boolean()).optional(),
    kuesioner_detail: z.record(z.string(), z.string()).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Data wawancara medis tidak valid." });
    return;
  }

  const reg = db
    .prepare(
      `SELECT r.*, e.pmi_unit_id, e.lokasi, p.nama AS pmi_unit_name
       FROM donor_registrations r
       JOIN donor_events e ON e.id = r.event_id
       JOIN pmi_units p ON p.id = e.pmi_unit_id
       WHERE r.id = ?`
    )
    .get(regId) as
    | { id: number; donor_id: number; event_id: number; status: string; pmi_unit_id: number; lokasi: string; pmi_unit_name: string }
    | undefined;

  if (!reg) {
    res.status(404).json({ error: "Data registrasi tidak ditemukan." });
    return;
  }
  if (req.user!.role === "petugas" && reg.pmi_unit_id !== req.user!.pmi_unit_id) {
    res.status(403).json({ error: "Akses ditolak untuk unit PMI lain." });
    return;
  }
  if (!["checked_in", "lolos_donor"].includes(reg.status)) {
    res.status(400).json({ error: `Registrasi berstatus '${reg.status}'. Lakukan check-in terlebih dahulu.` });
    return;
  }

  const d = parsed.data;
  const now = new Date().toISOString();
  const { abo, rhesus } = splitBloodType(d.golongan_darah);

  const wawancaraPayload = {
    namaDokter: d.nama_dokter || req.user!.nama,
    tekananDarah: d.tekanan_darah,
    denyutNadi: d.denyut_nadi ?? 78,
    beratBadan: d.berat_badan ?? 60,
    tinggiBadan: d.tinggi_badan ?? 165,
    keadaanUmum: d.keadaan_umum || "Baik",
    suhu: d.suhu ?? 36.5,
    riwayatMedis: d.riwayat_medis || "-",
    diambilSebanyak: Number(d.diambil_sebanyak),
    jenisKantong: d.jenis_kantong,
    ditolakAlasan: d.ditolak_alasan || [],
    hemoglobin: d.hemoglobin,
    hasil: d.hasil,
    catatan: d.catatan ?? "",
    petugasId: req.user!.id,
    interviewedAt: now,
  };

  const hbPayload = {
    namaPetugasHb: d.nama_petugas_hb || req.user!.nama,
    metodePengambilan: d.metode_pengambilan,
    kadarHb: d.hemoglobin,
    abo,
    rhesus: rhesus === "-" ? "Negatif" : "Positif",
    golonganDarah: d.golongan_darah,
    checkedAt: now,
  };

  const adminPayload = {
    jenisDonor: d.jenis_donor || "Donor Sukarela",
    validasiDokumen: d.validasi_dokumen || ["KTP"],
    riwayatDonorSebelumnya: d.riwayat_donor_sebelumnya || "-",
    namaPetugasAdmin: d.nama_petugas_admin || req.user!.nama,
  };

  const nextStatus = d.hasil === "lolos" ? "lolos_donor" : "tidak_lolos";

  withTransaction(() => {
    db.prepare(
      `UPDATE donor_registrations
       SET status = ?,
           wawancara_json = ?,
           petugas_hb_json = ?,
           administrasi_json = ?,
           kuesioner_json = COALESCE(?, kuesioner_json),
           kuesioner_detail_json = COALESCE(?, kuesioner_detail_json),
           kuesioner_petugas_json = COALESCE(?, kuesioner_petugas_json),
           golongan_darah_saat_donor = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      nextStatus,
      JSON.stringify(wawancaraPayload),
      JSON.stringify(hbPayload),
      JSON.stringify(adminPayload),
      d.kuesioner_jawaban ? JSON.stringify(d.kuesioner_jawaban) : null,
      d.kuesioner_detail ? JSON.stringify(d.kuesioner_detail) : null,
      d.kuesioner_petugas ? JSON.stringify(d.kuesioner_petugas) : null,
      d.golongan_darah,
      regId
    );

    if (d.hasil === "lolos") {
      createNotification({
        userId: reg.donor_id,
        category: "jadwal_donor",
        title: "Lolos Wawancara Dokter",
        message: `Anda dinyatakan lolos seleksi medis (${d.diambil_sebanyak} cc, kantong ${d.jenis_kantong}). Silakan menuju ruang Petugas Aftap untuk pengambilan darah.`,
        link: "/riwayat",
      });
    } else {
      createNotification({
        userId: reg.donor_id,
        category: "jadwal_donor",
        title: "Hasil Seleksi Medis Donor",
        message: `Mohon maaf, saat ini Anda belum lolos seleksi medis donor (${(d.ditolak_alasan || []).join(", ") || d.catatan || "pertimbangan dokter"}).`,
        link: "/riwayat",
      });
    }

    writeAuditLog({
      actor: req.user,
      action: d.hasil === "lolos" ? "WAWANCARA_DOKTER_LOLOS" : "WAWANCARA_DOKTER_DITOLAK",
      entityType: "donor_registration",
      entityId: regId,
      statusBefore: reg.status,
      statusAfter: nextStatus,
      notes: `Dokter: ${wawancaraPayload.namaDokter}, Hb: ${d.hemoglobin} g/dL, TD: ${d.tekanan_darah}`,
    });
  });

  if (d.hasil === "tidak_lolos") {
    res.json({
      message: "Hasil wawancara dokter dicatat: tidak lolos seleksi medis.",
      status: "tidak_lolos",
      bagCode: null,
    });
    return;
  }

  res.json({
    message: "Wawancara Dokter & Petugas HB selesai (Lolos). Pendonor masuk antrean menu Petugas Aftap.",
    status: "lolos_donor",
  });
});

// MENU PETUGAS AFTAP: Pengambilan Darah Pendonor -> Terbitkan Kantong Darah (SLR-YYYY-XXXXXX)
donorAndPmiRouter.post("/pmi/aftap/:registrationId", authenticate, requireRoles("petugas", "admin"), (req: AuthedRequest, res) => {
  const regId = Number(req.params.registrationId);
  const schema = z.object({
    status_pengambilan: z.enum(["Lancar", "Tak Lancar", "Stop"]),
    stop_cc: z.number().int().min(0).max(500).optional().nullable(),
    volume_ml: z.number().int().min(10).max(600),
    reaksi_pendonor: z.array(z.string()).default([]),
    reaksi_lainnya: z.string().optional(),
    nama_petugas_aftap: z.string().trim().min(2),
    jam_penusukan: z.string().trim().min(3),
    no_kantong_fisik: z.string().optional(),
    catatan: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Data pengambilan darah Petugas Aftap tidak valid." });
    return;
  }

  const reg = db
    .prepare(
      `SELECT r.*, e.pmi_unit_id, e.lokasi, p.nama AS pmi_unit_name
       FROM donor_registrations r
       JOIN donor_events e ON e.id = r.event_id
       JOIN pmi_units p ON p.id = e.pmi_unit_id
       WHERE r.id = ?`
    )
    .get(regId) as
    | {
        id: number;
        donor_id: number;
        event_id: number;
        status: string;
        pmi_unit_id: number;
        lokasi: string;
        pmi_unit_name: string;
        wawancara_json: string | null;
        petugas_hb_json: string | null;
        golongan_darah_saat_donor: string | null;
      }
    | undefined;

  if (!reg) {
    res.status(404).json({ error: "Data registrasi pendonor tidak ditemukan." });
    return;
  }
  if (req.user!.role === "petugas" && reg.pmi_unit_id !== req.user!.pmi_unit_id) {
    res.status(403).json({ error: "Akses ditolak untuk unit PMI lain." });
    return;
  }
  if (reg.status !== "lolos_donor") {
    res.status(400).json({
      error: `Pendonor berstatus '${reg.status}'. Pengambilan darah oleh Petugas Aftap hanya untuk pendonor berstatus lolos wawancara dokter.`,
    });
    return;
  }

  const d = parsed.data;
  const wawancara = reg.wawancara_json ? JSON.parse(reg.wawancara_json) : {};
  const hbInfo = reg.petugas_hb_json ? JSON.parse(reg.petugas_hb_json) : {};
  const golonganDarah = reg.golongan_darah_saat_donor || hbInfo.golonganDarah || "O+";
  const metode = (hbInfo.metodePengambilan as string) || "Biasa";
  const komponenAwal: KomponenDarah = metode === "Aferesis" ? "AFERESIS" : "WB";
  const effectiveVolume = d.status_pengambilan === "Stop" && typeof d.stop_cc === "number" ? d.stop_cc : d.volume_ml;
  const isMisluk = d.status_pengambilan === "Stop" && effectiveVolume < 250;

  const result = withTransaction(() => {
    const donationNumber = generateDonationNumber();
    const now = new Date().toISOString();

    const aftapPayload = {
      statusPengambilan: d.status_pengambilan,
      stopCc: d.stop_cc ?? null,
      volumeMl: effectiveVolume,
      reaksiPendonor: d.reaksi_pendonor,
      reaksiLainnya: d.reaksi_lainnya || "",
      namaPetugasAftap: d.nama_petugas_aftap,
      jamPenusukan: d.jam_penusukan,
      noKantongFisik: d.no_kantong_fisik || "",
      catatan: d.catatan || "",
      recordedBy: req.user!.id,
      recordedAt: now,
    };

    db.prepare(
      `UPDATE donor_registrations
       SET status = 'selesai', aftap_json = ?, selesai_at = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(JSON.stringify(aftapPayload), now, regId);

    const donRes = db
      .prepare(
        `INSERT INTO blood_donations
          (donation_number, donor_id, registration_id, pmi_unit_id, collected_by, volume_ml, tekanan_darah, hemoglobin, berat_badan,
           denyut_nadi, tinggi_badan, suhu_tubuh, keadaan_umum, jenis_kantong, metode_pengambilan,
           nama_dokter, nama_petugas_hb, nama_petugas_aftap, jam_penusukan, status_pengambilan, stop_cc, reaksi_pendonor_json, no_kantong_fisik, collected_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        donationNumber,
        reg.donor_id,
        regId,
        reg.pmi_unit_id,
        req.user!.id,
        effectiveVolume,
        wawancara.tekananDarah || "120/80",
        wawancara.hemoglobin ?? hbInfo.kadarHb ?? 14.0,
        wawancara.beratBadan ?? 60,
        wawancara.denyutNadi ?? 78,
        wawancara.tinggiBadan ?? 165,
        wawancara.suhu ?? 36.5,
        wawancara.keadaanUmum || "Baik",
        wawancara.jenisKantong || "S",
        metode,
        wawancara.namaDokter || "",
        hbInfo.namaPetugasHb || "",
        d.nama_petugas_aftap,
        d.jam_penusukan,
        d.status_pengambilan,
        d.stop_cc ?? null,
        JSON.stringify(d.reaksi_pendonor),
        d.no_kantong_fisik || "",
        now
      );

    const donationId = Number(donRes.lastInsertRowid);
    const { bagId, bagCode } = createBloodBagFromDonation({
      donationId,
      donationNumber,
      donorId: reg.donor_id,
      pmiUnitId: reg.pmi_unit_id,
      golonganDarah,
      komponen: komponenAwal,
      locationName: reg.pmi_unit_name,
      actor: req.user!,
      collectedAt: now,
    });

    if (isMisluk) {
      db.prepare(`UPDATE blood_bags SET status = 'rusak', catatan = ?, updated_at = datetime('now') WHERE id = ?`).run(
        `Pengambilan stop pada ${effectiveVolume} cc (misluk) oleh Petugas Aftap ${d.nama_petugas_aftap}`,
        bagId
      );
    }

    db.prepare(
      `INSERT INTO donor_histories (donor_id, pmi_unit_id, event_id, bag_id_code, golongan_darah, volume_ml, tanggal_donor, catatan)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      reg.donor_id,
      reg.pmi_unit_id,
      reg.event_id,
      bagCode,
      golonganDarah,
      effectiveVolume,
      now,
      d.catatan || `Aftap: ${d.status_pengambilan} (${d.jam_penusukan})`
    );

    db.prepare(
      `UPDATE donor_profiles
       SET golongan_darah = COALESCE(golongan_darah, ?),
           last_donation_date = ?,
           total_donations = total_donations + 1,
           updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(golonganDarah, now.slice(0, 10), reg.donor_id);

    createNotification({
      userId: reg.donor_id,
      category: "jadwal_donor",
      title: "Terima Kasih! Pengambilan Darah Selesai",
      message: `Kantong darah ${bagCode} (${effectiveVolume} mL) telah selesai diambil oleh Petugas Aftap ${d.nama_petugas_aftap}.`,
      link: "/riwayat",
    });

    writeAuditLog({
      actor: req.user,
      action: "PETUGAS_AFTAP_COMPLETED",
      entityType: "blood_bag",
      entityId: bagCode,
      statusBefore: "lolos_donor",
      statusAfter: isMisluk ? "rusak" : "pengambilan_darah",
      notes: `Petugas Aftap: ${d.nama_petugas_aftap}, Jam: ${d.jam_penusukan}, Status: ${d.status_pengambilan} (${effectiveVolume} cc)`,
    });

    return { bagId, bagCode, donationNumber, isMisluk };
  });

  res.status(201).json({
    message: result.isMisluk
      ? `Pengambilan stop (${effectiveVolume} cc / misluk) dicatat sebagai kantong ${result.bagCode} (tidak layak olah).`
      : `Pengambilan darah oleh Petugas Aftap selesai. Kantong ${result.bagCode} diterbitkan & siap uji lab IMLTD.`,
    ...result,
  });
});

donorAndPmiRouter.get("/pmi/donors", authenticate, requireRoles("petugas", "admin"), (_req, res) => {
  const donors = db
    .prepare(
      `SELECT u.id, u.nama, u.telepon, u.email, u.is_active, u.created_at,
              dp.donor_code, dp.golongan_darah, dp.jenis_kelamin, dp.alamat, dp.last_donation_date, dp.total_donations
       FROM users u
       LEFT JOIN donor_profiles dp ON dp.user_id = u.id
       WHERE u.role = 'pendonor'
       ORDER BY u.created_at DESC`
    )
    .all();
  res.json({ donors });
});

// Blood Lab Testing (Stage 3) & Processing (Stage 4-6)
donorAndPmiRouter.post("/blood-bags/:id/lab-test", authenticate, requireRoles("petugas", "admin"), (req: AuthedRequest, res) => {
  const bagId = Number(req.params.id);
  const schema = z.object({
    hiv: z.enum(["non_reaktif", "reaktif"]),
    hbv: z.enum(["non_reaktif", "reaktif"]),
    hcv: z.enum(["non_reaktif", "reaktif"]),
    sifilis: z.enum(["non_reaktif", "reaktif"]),
    golongan_konfirmasi: z.string().min(2),
    catatan: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Hasil uji laboratorium tidak valid." });
    return;
  }
  const bag = db
    .prepare(
      `SELECT b.*, p.nama AS pmi_unit_name
       FROM blood_bags b JOIN pmi_units p ON p.id = b.pmi_unit_id WHERE b.id = ?`
    )
    .get(bagId) as { id: number; bag_code: string; pmi_unit_id: number; status: string; pmi_unit_name: string } | undefined;

  if (!bag) {
    res.status(404).json({ error: "Kantong darah tidak ditemukan." });
    return;
  }
  if (req.user!.role === "petugas" && bag.pmi_unit_id !== req.user!.pmi_unit_id) {
    res.status(403).json({ error: "Akses ditolak untuk unit PMI lain." });
    return;
  }

  const d = parsed.data;
  const anyReactive = [d.hiv, d.hbv, d.hcv, d.sifilis].includes("reaktif");
  const hasil = anyReactive ? "karantina" : "lolos";
  const nextStatus = anyReactive ? "karantina" : "pemeriksaan_lab";
  const now = new Date().toISOString();

  withTransaction(() => {
    db.prepare(
      `INSERT INTO blood_tests (bag_id, tested_by, hiv, hbv, hcv, sifilis, golongan_konfirmasi, hasil, catatan, tested_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(bagId, req.user!.id, d.hiv, d.hbv, d.hcv, d.sifilis, d.golongan_konfirmasi, hasil, d.catatan || "", now);

    db.prepare(
      `UPDATE blood_bags
       SET status = ?, current_stage = 3, golongan_darah = ?, tanggal_pemeriksaan = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextStatus, d.golongan_konfirmasi, now, bagId);

    appendTraceabilityLog({
      bagId,
      bagCode: bag.bag_code,
      stageKey: "pemeriksaan_lab",
      statusBefore: bag.status,
      statusAfter: nextStatus,
      location: `${bag.pmi_unit_name} — Lab IMLTD`,
      actor: req.user!,
      notes: anyReactive
        ? `Reaktif IMLTD terdeteksi — kantong dialihkan ke karantina (${d.catatan || "konfirmasi ulang"})`
        : `IMLTD Non-Reaktif & Konfirmasi Golongan ${d.golongan_konfirmasi} lolos`,
      occurredAt: now,
    });
  });

  res.json({ message: `Hasil uji lab untuk ${bag.bag_code} disimpan (${hasil}).`, hasil, nextStatus });
});

donorAndPmiRouter.post("/blood-bags/:id/process", authenticate, requireRoles("petugas", "admin"), (req: AuthedRequest, res) => {
  const bagId = Number(req.params.id);
  const schema = z.object({
    komponen_hasil: z.enum(["WB", "PRC", "TC", "FFP", "AHF", "PRC_LD_TC", "AFERESIS"]),
    volume_ml: z.number().int().min(50).max(600),
    storage_location_id: z.number().int(),
    catatan: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Data pengolahan komponen tidak valid." });
    return;
  }

  const bag = db
    .prepare(
      `SELECT b.*, p.nama AS pmi_unit_name
       FROM blood_bags b JOIN pmi_units p ON p.id = b.pmi_unit_id WHERE b.id = ?`
    )
    .get(bagId) as
    | {
        id: number;
        bag_code: string;
        pmi_unit_id: number;
        status: string;
        komponen_darah: string;
        golongan_darah: string;
        tanggal_pengambilan: string;
        pmi_unit_name: string;
      }
    | undefined;

  if (!bag) {
    res.status(404).json({ error: "Kantong darah tidak ditemukan." });
    return;
  }
  if (req.user!.role === "petugas" && bag.pmi_unit_id !== req.user!.pmi_unit_id) {
    res.status(403).json({ error: "Akses ditolak." });
    return;
  }
  if (bag.status === "karantina" || bag.status === "rusak" || bag.status === "kedaluwarsa") {
    res.status(400).json({ error: `Kantong berstatus '${bag.status}' tidak dapat diolah menjadi stok tersedia.` });
    return;
  }

  const d = parsed.data;
  const storage = db.prepare(`SELECT * FROM blood_storage_locations WHERE id = ?`).get(d.storage_location_id) as
    | { id: number; nama: string; pmi_unit_id: number }
    | undefined;
  if (!storage) {
    res.status(404).json({ error: "Lokasi penyimpanan tidak ditemukan." });
    return;
  }

  const now = new Date().toISOString();
  const expDays = EXPIRY_DAYS[d.komponen_hasil as KomponenDarah] ?? 35;
  const expiryDate = new Date(new Date(bag.tanggal_pengambilan).getTime() + expDays * 86400_000).toISOString();

  withTransaction(() => {
    db.prepare(
      `INSERT INTO blood_processing_records (bag_id, processed_by, komponen_asal, komponen_hasil, volume_ml, storage_location_id, catatan, processed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(bagId, req.user!.id, bag.komponen_darah, d.komponen_hasil, d.volume_ml, d.storage_location_id, d.catatan || "", now);

    db.prepare(
      `UPDATE blood_bags
       SET komponen_darah = ?, storage_location_id = ?, tanggal_pengolahan = ?, tanggal_kedaluwarsa = ?, status = 'darah_tersedia', current_stage = 6, updated_at = datetime('now')
       WHERE id = ?`
    ).run(d.komponen_hasil, d.storage_location_id, now, expiryDate, bagId);

    db.prepare(
      `INSERT INTO blood_inventory_movements (pmi_unit_id, bag_id, golongan_darah, komponen_darah, delta, movement_type, alasan, actor_id)
       VALUES (?, ?, ?, ?, 1, 'masuk', ?, ?)`
    ).run(bag.pmi_unit_id, bagId, bag.golongan_darah, d.komponen_hasil, `Pengolahan ${d.komponen_hasil} selesai & siap distribusi`, req.user!.id);

    appendTraceabilityLog({
      bagId,
      bagCode: bag.bag_code,
      stageKey: "pengolahan_komponen",
      statusBefore: bag.status,
      statusAfter: "pengolahan_komponen",
      location: `${bag.pmi_unit_name} — Lab Pengolahan`,
      actor: req.user!,
      notes: `Komponen diolah menjadi ${d.komponen_hasil} (${d.volume_ml} mL)`,
      occurredAt: now,
    });

    appendTraceabilityLog({
      bagId,
      bagCode: bag.bag_code,
      stageKey: "penyimpanan",
      statusBefore: "pengolahan_komponen",
      statusAfter: "penyimpanan",
      location: storage.nama,
      actor: req.user!,
      notes: `Disimpan pada ${storage.nama}`,
      occurredAt: now,
    });

    appendTraceabilityLog({
      bagId,
      bagCode: bag.bag_code,
      stageKey: "darah_tersedia",
      statusBefore: "penyimpanan",
      statusAfter: "darah_tersedia",
      location: storage.nama,
      actor: req.user!,
      notes: `Kantong ${bag.bag_code} dinyatakan tersedia untuk permintaan RS`,
      occurredAt: now,
    });
  });

  res.json({ message: `Kantong ${bag.bag_code} selesai diolah menjadi ${d.komponen_hasil} dan masuk stok tersedia.` });
});

// Inventory Matrix & Adjustments
donorAndPmiRouter.get("/inventory", authenticate, (req: AuthedRequest, res) => {
  const unitParam = req.query.pmi_unit_id ? Number(req.query.pmi_unit_id) : null;
  const scopedUnit = req.user!.role === "petugas" ? req.user!.pmi_unit_id : unitParam;

  const matrix = getComputedInventoryMatrix(scopedUnit);
  const minLevels = db
    .prepare(
      `SELECT m.*, p.nama AS pmi_unit_name
       FROM minimum_stock_levels m JOIN pmi_units p ON p.id = m.pmi_unit_id
       ${scopedUnit ? "WHERE m.pmi_unit_id = ?" : ""}`
    )
    .all(...(scopedUnit ? [scopedUnit] : []));

  const movements = db
    .prepare(
      `SELECT mv.*, b.bag_code, p.nama AS pmi_unit_name, u.nama AS actor_name
       FROM blood_inventory_movements mv
       LEFT JOIN blood_bags b ON b.id = mv.bag_id
       JOIN pmi_units p ON p.id = mv.pmi_unit_id
       LEFT JOIN users u ON u.id = mv.actor_id
       ${scopedUnit ? "WHERE mv.pmi_unit_id = ?" : ""}
       ORDER BY mv.created_at DESC LIMIT 40`
    )
    .all(...(scopedUnit ? [scopedUnit] : []));

  const nearExpiryBags = db
    .prepare(
      `SELECT b.id, b.bag_code, b.golongan_darah, b.komponen_darah, b.tanggal_kedaluwarsa, b.status, p.nama AS pmi_unit_name, s.nama AS storage_name
       FROM blood_bags b
       JOIN pmi_units p ON p.id = b.pmi_unit_id
       LEFT JOIN blood_storage_locations s ON s.id = b.storage_location_id
       WHERE b.status = 'darah_tersedia'
         AND datetime(b.tanggal_kedaluwarsa) <= datetime('now', '+7 days')
         ${scopedUnit ? "AND b.pmi_unit_id = ?" : ""}
       ORDER BY b.tanggal_kedaluwarsa ASC`
    )
    .all(...(scopedUnit ? [scopedUnit] : []));

  res.json({ matrix, minLevels, movements, nearExpiryBags });
});

donorAndPmiRouter.post("/inventory/adjust", authenticate, requireRoles("petugas", "admin"), (req: AuthedRequest, res) => {
  const schema = z.object({
    bag_id: z.number().int(),
    new_status: z.enum(["darah_tersedia", "karantina", "rusak", "kedaluwarsa"]),
    alasan: z.string().trim().min(5, "Alasan penyesuaian wajib diisi (minimal 5 karakter)"),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Data penyesuaian tidak valid" });
    return;
  }

  const d = parsed.data;
  const bag = db
    .prepare(`SELECT b.*, p.nama AS pmi_unit_name FROM blood_bags b JOIN pmi_units p ON p.id = b.pmi_unit_id WHERE b.id = ?`)
    .get(d.bag_id) as
    | {
        id: number;
        bag_code: string;
        pmi_unit_id: number;
        golongan_darah: string;
        komponen_darah: string;
        status: string;
        pmi_unit_name: string;
      }
    | undefined;

  if (!bag) {
    res.status(404).json({ error: "Kantong darah tidak ditemukan." });
    return;
  }
  if (req.user!.role === "petugas" && bag.pmi_unit_id !== req.user!.pmi_unit_id) {
    res.status(403).json({ error: "Akses ditolak untuk unit PMI lain." });
    return;
  }

  withTransaction(() => {
    db.prepare(`UPDATE blood_bags SET status = ?, catatan = ?, updated_at = datetime('now') WHERE id = ?`).run(
      d.new_status,
      d.alasan,
      bag.id
    );

    const delta = bag.status === "darah_tersedia" && d.new_status !== "darah_tersedia" ? -1 : d.new_status === "darah_tersedia" && bag.status !== "darah_tersedia" ? 1 : 0;
    const mvType = d.new_status === "karantina" ? "karantina" : d.new_status === "kedaluwarsa" ? "kedaluwarsa" : "penyesuaian";

    db.prepare(
      `INSERT INTO blood_inventory_movements (pmi_unit_id, bag_id, golongan_darah, komponen_darah, delta, movement_type, alasan, actor_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(bag.pmi_unit_id, bag.id, bag.golongan_darah, bag.komponen_darah, delta, mvType, d.alasan, req.user!.id);

    writeAuditLog({
      actor: req.user,
      action: "INVENTORY_ADJUSTMENT",
      entityType: "blood_bag",
      entityId: bag.bag_code,
      statusBefore: bag.status,
      statusAfter: d.new_status,
      notes: d.alasan,
    });

    if (delta < 0) {
      checkAndNotifyCriticalStock(bag.pmi_unit_id, bag.golongan_darah, bag.komponen_darah);
    }
  });

  res.json({ message: `Status kantong ${bag.bag_code} disesuaikan menjadi '${d.new_status}'.` });
});

donorAndPmiRouter.put("/inventory/minimum", authenticate, requireRoles("petugas", "admin"), (req: AuthedRequest, res) => {
  const schema = z.object({
    pmi_unit_id: z.number().int().optional(),
    golongan_darah: z.string().min(2),
    komponen_darah: z.string().min(2),
    min_qty: z.number().int().min(0).max(500),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Input batas minimum stok tidak valid." });
    return;
  }
  const unitId = req.user!.role === "petugas" ? req.user!.pmi_unit_id! : parsed.data.pmi_unit_id || 1;
  db.prepare(
    `INSERT INTO minimum_stock_levels (pmi_unit_id, golongan_darah, komponen_darah, min_qty)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(pmi_unit_id, golongan_darah, komponen_darah) DO UPDATE SET min_qty = excluded.min_qty`
  ).run(unitId, parsed.data.golongan_darah, parsed.data.komponen_darah, parsed.data.min_qty);

  res.json({ message: "Minimum stock level diperbarui." });
});

// PMI News Management
donorAndPmiRouter.get("/pmi/news", authenticate, requireRoles("petugas", "admin"), (_req, res) => {
  const rows = db.prepare(`SELECT * FROM news_articles ORDER BY created_at DESC`).all();
  res.json({ articles: rows });
});

donorAndPmiRouter.post("/pmi/news", authenticate, requireRoles("petugas", "admin"), (req: AuthedRequest, res) => {
  const schema = z.object({
    judul: z.string().trim().min(4),
    kategori: z.string().trim().min(2),
    konten: z.string().trim().min(15),
    status: z.enum(["draft", "published"]).default("published"),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Data berita tidak valid" });
    return;
  }
  const slug =
    parsed.data.judul
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "") +
    "-" +
    Date.now().toString().slice(-4);
  const pubAt = parsed.data.status === "published" ? new Date().toISOString() : null;
  const r = db
    .prepare(
      `INSERT INTO news_articles (judul, slug, kategori, konten, cover_image, author_id, status, published_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      parsed.data.judul,
      slug,
      parsed.data.kategori,
      parsed.data.konten,
      "/src/assets/images/donor_community_drive_1796543314134.jpg",
      req.user!.id,
      parsed.data.status,
      pubAt
    );
  res.status(201).json({ id: Number(r.lastInsertRowid), slug });
});
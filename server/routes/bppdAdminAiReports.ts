import { Router } from "express";
import { z } from "zod";
import { db, withTransaction } from "../db";
import { authenticate, hashPassword, requireRoles, writeAuditLog, type AuthedRequest } from "../auth";
import { getPaymentProviderMode, initiatePayment, processPaymentWebhook, signWebhookPayload, verifyWebhookSignature } from "../services/bppd";
import { runAiChat, runAiStructuredAnalysis } from "../services/ai";

export const bppdAdminAiReportsRouter = Router();

// ================= BPPD TARIFFS, INVOICES, PAYMENTS & WEBHOOK =================
bppdAdminAiReportsRouter.get("/bppd/tariffs", authenticate, (req: AuthedRequest, res) => {
  const tariffs = db
    .prepare(
      `SELECT t.*, p.nama AS pmi_unit_name
       FROM bppd_tariffs t LEFT JOIN pmi_units p ON p.id = t.pmi_unit_id
       ORDER BY t.komponen_darah ASC, t.id ASC`
    )
    .all();
  res.json({ tariffs });
});

bppdAdminAiReportsRouter.post("/bppd/tariffs", authenticate, requireRoles("petugas", "admin"), (req: AuthedRequest, res) => {
  const schema = z.object({
    komponen_darah: z.string().min(2),
    nama_komponen_biaya: z.string().trim().min(3),
    nominal: z.number().int().min(0),
    berlaku_mulai: z.string().min(8),
    keterangan: z.string().optional(),
    pmi_unit_id: z.number().int().nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Data tarif BPPD tidak valid" });
    return;
  }
  const d = parsed.data;
  const unitId = req.user!.role === "petugas" ? req.user!.pmi_unit_id : d.pmi_unit_id ?? null;
  const r = db
    .prepare(
      `INSERT INTO bppd_tariffs (pmi_unit_id, komponen_darah, nama_komponen_biaya, nominal, berlaku_mulai, is_active, keterangan, updated_by)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)`
    )
    .run(unitId, d.komponen_darah, d.nama_komponen_biaya, d.nominal, d.berlaku_mulai, d.keterangan || "", req.user!.id);

  writeAuditLog({
    actor: req.user,
    action: "BPPD_TARIFF_CREATED",
    entityType: "bppd_tariff",
    entityId: Number(r.lastInsertRowid),
    notes: `${d.komponen_darah} — ${d.nama_komponen_biaya}: Rp ${d.nominal.toLocaleString("id-ID")}`,
  });

  res.status(201).json({ id: Number(r.lastInsertRowid), message: "Komponen tarif BPPD ditambahkan." });
});

bppdAdminAiReportsRouter.put("/bppd/tariffs/:id", authenticate, requireRoles("petugas", "admin"), (req: AuthedRequest, res) => {
  const tariffId = Number(req.params.id);
  const schema = z.object({
    nominal: z.number().int().min(0),
    is_active: z.boolean(),
    keterangan: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Input pembaruan tarif tidak valid." });
    return;
  }
  db.prepare(
    `UPDATE bppd_tariffs SET nominal = ?, is_active = ?, keterangan = COALESCE(?, keterangan), updated_by = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(parsed.data.nominal, parsed.data.is_active ? 1 : 0, parsed.data.keterangan ?? null, req.user!.id, tariffId);

  writeAuditLog({
    actor: req.user,
    action: "BPPD_TARIFF_UPDATED",
    entityType: "bppd_tariff",
    entityId: tariffId,
    notes: `Nominal baru Rp ${parsed.data.nominal.toLocaleString("id-ID")} (invoice lama tetap memakai snapshot tarif)`,
  });
  res.json({ message: "Tarif BPPD diperbarui. Invoice lama tidak berubah karena menggunakan snapshot." });
});

bppdAdminAiReportsRouter.get("/bppd/invoices", authenticate, (req: AuthedRequest, res) => {
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (req.user!.role === "rumah_sakit") {
    conditions.push("i.hospital_id = ?");
    params.push(req.user!.hospital_id);
  } else if (req.user!.role === "petugas") {
    conditions.push("i.pmi_unit_id = ?");
    params.push(req.user!.pmi_unit_id);
  } else if (req.user!.role === "pendonor") {
    res.status(403).json({ error: "Akses ditolak." });
    return;
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const invoices = db
    .prepare(
      `SELECT i.*, r.request_number, h.nama AS hospital_name, h.alamat AS hospital_alamat,
              p.nama AS pmi_unit_name, p.alamat AS pmi_unit_alamat
       FROM bppd_invoices i
       JOIN blood_requests r ON r.id = i.request_id
       JOIN hospitals h ON h.id = i.hospital_id
       JOIN pmi_units p ON p.id = i.pmi_unit_id
       ${where}
       ORDER BY i.created_at DESC`
    )
    .all(...params) as Record<string, unknown>[];

  const itemsStmt = db.prepare(`SELECT * FROM bppd_invoice_items WHERE invoice_id = ?`);
  const payStmt = db.prepare(`SELECT * FROM payments WHERE invoice_id = ? ORDER BY created_at DESC`);
  const hookStmt = db.prepare(`SELECT * FROM payment_webhook_logs WHERE invoice_id = ? ORDER BY received_at DESC LIMIT 5`);

  res.json({
    paymentMode: getPaymentProviderMode(),
    invoices: invoices.map((inv) => ({
      ...inv,
      items: itemsStmt.all(inv.id),
      payments: payStmt.all(inv.id),
      webhookLogs: hookStmt.all(inv.id),
    })),
  });
});

bppdAdminAiReportsRouter.post("/bppd/invoices/:id/pay", authenticate, requireRoles("rumah_sakit", "petugas", "admin"), (req: AuthedRequest, res) => {
  const invoiceId = Number(req.params.id);
  const schema = z.object({
    payment_method: z.enum(["QRIS", "Virtual Account", "E-Wallet", "Transfer Bank"]),
    payment_channel: z.string().trim().min(2),
    idempotency_key: z.string().trim().min(8),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Metode pembayaran tidak valid" });
    return;
  }

  try {
    const payment = initiatePayment({
      invoiceId,
      hospitalId: req.user!.hospital_id || 0,
      pmiUnitId: req.user!.pmi_unit_id || null,
      paymentMethod: parsed.data.payment_method,
      paymentChannel: parsed.data.payment_channel,
      idempotencyKey: parsed.data.idempotency_key,
      actor: req.user!,
    });
    res.status(201).json({ payment });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// External Payment Gateway Webhook (requires valid HMAC signature)
bppdAdminAiReportsRouter.post("/bppd/webhook", (req, res) => {
  const sig = req.headers["x-webhook-signature"] as string | undefined;
  const rawPayload = JSON.stringify(req.body || {});
  const signatureValid = verifyWebhookSignature(rawPayload, sig);

  const schema = z.object({
    payment_ref: z.string().min(4),
    status: z.enum(["pending", "settlement", "expire", "failed"]),
    provider: z.string().default("midtrans"),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Payload webhook tidak valid" });
    return;
  }

  try {
    const result = processPaymentWebhook({
      paymentRef: parsed.data.payment_ref,
      eventStatus: parsed.data.status,
      rawPayload,
      signatureValid,
      provider: parsed.data.provider,
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(signatureValid ? 404 : 401).json({ error: (err as Error).message });
  }
});

// Local Sandbox Webhook Simulator (explicitly labeled as simulation mode)
bppdAdminAiReportsRouter.post("/bppd/simulate-webhook", authenticate, requireRoles("rumah_sakit", "petugas", "admin"), (req: AuthedRequest, res) => {
  const mode = getPaymentProviderMode();
  if (mode !== "simulation") {
    res.status(403).json({ error: "Simulator webhook dinonaktifkan pada mode pembayaran live." });
    return;
  }

  const schema = z.object({
    payment_ref: z.string().min(4),
    status: z.enum(["settlement", "expire", "failed"]),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Input simulasi webhook tidak valid" });
    return;
  }

  const payload = JSON.stringify({
    payment_ref: parsed.data.payment_ref,
    status: parsed.data.status,
    provider: "simulation_gateway",
  });
  const sig = signWebhookPayload(payload);
  const valid = verifyWebhookSignature(payload, sig);

  try {
    const result = processPaymentWebhook({
      paymentRef: parsed.data.payment_ref,
      eventStatus: parsed.data.status,
      rawPayload: payload,
      signatureValid: valid,
      provider: "simulation_gateway",
    });
    res.json({ simulated: true, signatureVerified: valid, ...result });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// ================= NOTIFICATIONS =================
bppdAdminAiReportsRouter.get("/notifications", authenticate, (req: AuthedRequest, res) => {
  const user = req.user!;
  let rows: Record<string, unknown>[] = [];
  if (user.role === "admin") {
    rows = db.prepare(`SELECT * FROM notifications ORDER BY created_at DESC LIMIT 50`).all() as Record<string, unknown>[];
  } else if (user.role === "petugas") {
    rows = db
      .prepare(
        `SELECT * FROM notifications WHERE user_id = ? OR (target_role = 'petugas' AND (pmi_unit_id IS NULL OR pmi_unit_id = ?))
         ORDER BY created_at DESC LIMIT 50`
      )
      .all(user.id, user.pmi_unit_id) as Record<string, unknown>[];
  } else if (user.role === "rumah_sakit") {
    rows = db
      .prepare(
        `SELECT * FROM notifications WHERE user_id = ? OR (target_role = 'rumah_sakit' AND (hospital_id IS NULL OR hospital_id = ?))
         ORDER BY created_at DESC LIMIT 50`
      )
      .all(user.id, user.hospital_id) as Record<string, unknown>[];
  } else {
    rows = db
      .prepare(`SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`)
      .all(user.id) as Record<string, unknown>[];
  }
  const unreadCount = rows.filter((r) => r.is_read === 0).length;
  res.json({ notifications: rows, unreadCount });
});

bppdAdminAiReportsRouter.patch("/notifications/:id/read", authenticate, (req: AuthedRequest, res) => {
  const notifId = Number(req.params.id);
  const user = req.user!;
  if (user.role === "admin") {
    db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ?`).run(notifId);
  } else if (user.role === "petugas") {
    db.prepare(
      `UPDATE notifications SET is_read = 1 WHERE id = ? AND (user_id = ? OR (target_role = 'petugas' AND (pmi_unit_id IS NULL OR pmi_unit_id = ?)))`
    ).run(notifId, user.id, user.pmi_unit_id);
  } else if (user.role === "rumah_sakit") {
    db.prepare(
      `UPDATE notifications SET is_read = 1 WHERE id = ? AND (user_id = ? OR (target_role = 'rumah_sakit' AND (hospital_id IS NULL OR hospital_id = ?)))`
    ).run(notifId, user.id, user.hospital_id);
  } else {
    db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`).run(notifId, user.id);
  }
  res.json({ ok: true });
});

bppdAdminAiReportsRouter.post("/notifications/read-all", authenticate, (req: AuthedRequest, res) => {
  const user = req.user!;
  if (user.role === "admin") {
    db.prepare(`UPDATE notifications SET is_read = 1`).run();
  } else if (user.role === "petugas") {
    db.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ? OR (target_role = 'petugas' AND pmi_unit_id = ?)`).run(
      user.id,
      user.pmi_unit_id
    );
  } else if (user.role === "rumah_sakit") {
    db.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ? OR (target_role = 'rumah_sakit' AND hospital_id = ?)`).run(
      user.id,
      user.hospital_id
    );
  } else {
    db.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`).run(user.id);
  }
  res.json({ ok: true });
});

// ================= REPORTS (OPERATIONAL & FINANCIAL) =================
bppdAdminAiReportsRouter.get("/reports/operational", authenticate, requireRoles("admin", "petugas", "rumah_sakit"), (req: AuthedRequest, res) => {
  const { unit_id, hospital_id, golongan, komponen } = req.query as Record<string, string | undefined>;

  const bagConds: string[] = [];
  const bagParams: unknown[] = [];
  if (req.user!.role === "petugas") {
    bagConds.push("b.pmi_unit_id = ?");
    bagParams.push(req.user!.pmi_unit_id);
  } else if (unit_id && unit_id !== "ALL") {
    bagConds.push("b.pmi_unit_id = ?");
    bagParams.push(Number(unit_id));
  }
  if (golongan && golongan !== "ALL") {
    bagConds.push("b.golongan_darah = ?");
    bagParams.push(golongan);
  }
  if (komponen && komponen !== "ALL") {
    bagConds.push("b.komponen_darah = ?");
    bagParams.push(komponen);
  }

  const bagWhere = bagConds.length ? `WHERE ${bagConds.join(" AND ")}` : "";
  const stockReport = db
    .prepare(
      `SELECT p.nama AS pmi_unit_name, b.golongan_darah, b.komponen_darah, b.status, COUNT(*) AS jumlah
       FROM blood_bags b JOIN pmi_units p ON p.id = b.pmi_unit_id
       ${bagWhere}
       GROUP BY p.nama, b.golongan_darah, b.komponen_darah, b.status`
    )
    .all(...bagParams);

  const reqConds: string[] = [];
  const reqParams: unknown[] = [];
  if (req.user!.role === "petugas") {
    reqConds.push("r.pmi_unit_id = ?");
    reqParams.push(req.user!.pmi_unit_id);
  } else if (req.user!.role === "rumah_sakit") {
    reqConds.push("r.hospital_id = ?");
    reqParams.push(req.user!.hospital_id);
  }
  if (hospital_id && hospital_id !== "ALL" && req.user!.role !== "rumah_sakit") {
    reqConds.push("r.hospital_id = ?");
    reqParams.push(Number(hospital_id));
  }
  const reqWhere = reqConds.length ? `WHERE ${reqConds.join(" AND ")}` : "";
  const requestsReport = db
    .prepare(
      `SELECT r.request_number, h.nama AS hospital_name, p.nama AS pmi_unit_name, r.urgensi, r.status, r.created_at
       FROM blood_requests r
       JOIN hospitals h ON h.id = r.hospital_id
       JOIN pmi_units p ON p.id = r.pmi_unit_id
       ${reqWhere}
       ORDER BY r.created_at DESC`
    )
    .all(...reqParams);

  const eventsReport =
    req.user!.role === "rumah_sakit"
      ? []
      : db
          .prepare(
            `SELECT e.judul, p.nama AS pmi_unit_name, e.lokasi, e.tanggal_mulai, e.kuota, e.status,
                    (SELECT COUNT(*) FROM donor_registrations dr WHERE dr.event_id = e.id AND dr.status = 'selesai') AS berhasil_donor
             FROM donor_events e JOIN pmi_units p ON p.id = e.pmi_unit_id
             ORDER BY e.tanggal_mulai DESC`
          )
          .all();

  res.json({ stockReport, requestsReport, eventsReport });
});

bppdAdminAiReportsRouter.get("/reports/financial", authenticate, requireRoles("admin", "petugas", "rumah_sakit"), (req: AuthedRequest, res) => {
  const conds: string[] = [];
  const params: unknown[] = [];
  if (req.user!.role === "petugas") {
    conds.push("i.pmi_unit_id = ?");
    params.push(req.user!.pmi_unit_id);
  } else if (req.user!.role === "rumah_sakit") {
    conds.push("i.hospital_id = ?");
    params.push(req.user!.hospital_id);
  }
  const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";

  const summary = db
    .prepare(
      `SELECT
         COUNT(*) AS total_invoices,
         COALESCE(SUM(total_amount), 0) AS total_billed,
         COALESCE(SUM(CASE WHEN status = 'settlement' THEN total_amount ELSE 0 END), 0) AS total_settled,
         COALESCE(SUM(CASE WHEN status IN ('unpaid', 'pending') THEN total_amount ELSE 0 END), 0) AS total_pending,
         COALESCE(SUM(CASE WHEN status IN ('failed', 'expired') THEN total_amount ELSE 0 END), 0) AS total_failed
       FROM bppd_invoices i ${where}`
    )
    .get(...params);

  const byMethod = db
    .prepare(
      `SELECT py.payment_method, COUNT(*) AS jumlah_transaksi, COALESCE(SUM(py.amount), 0) AS total_nominal
       FROM payments py JOIN bppd_invoices i ON i.id = py.invoice_id
       ${where}
       GROUP BY py.payment_method`
    )
    .all(...params);

  const ledger = db
    .prepare(
      `SELECT i.invoice_number, r.request_number, h.nama AS hospital_name, p.nama AS pmi_unit_name,
              i.total_amount, i.status, i.paid_at, i.created_at
       FROM bppd_invoices i
       JOIN blood_requests r ON r.id = i.request_id
       JOIN hospitals h ON h.id = i.hospital_id
       JOIN pmi_units p ON p.id = i.pmi_unit_id
       ${where}
       ORDER BY i.created_at DESC`
    )
    .all(...params);

  res.json({ summary, byMethod, ledger });
});

// ================= SUPER ADMIN MANAGEMENT =================
bppdAdminAiReportsRouter.get("/admin/users", authenticate, requireRoles("admin"), (_req, res) => {
  const users = db
    .prepare(
      `SELECT u.id, u.role, u.nama, u.email, u.telepon, u.pmi_unit_id, u.jabatan, u.hospital_id, u.is_active, u.created_at,
              p.nama AS pmi_unit_name, h.nama AS hospital_name
       FROM users u
       LEFT JOIN pmi_units p ON p.id = u.pmi_unit_id
       LEFT JOIN hospitals h ON h.id = u.hospital_id
       ORDER BY u.id DESC`
    )
    .all();
  res.json({ users });
});

bppdAdminAiReportsRouter.post("/admin/users", authenticate, requireRoles("admin"), (req: AuthedRequest, res) => {
  const schema = z.object({
    role: z.enum(["admin", "petugas", "rumah_sakit", "pendonor"]),
    nama: z.string().trim().min(2),
    email: z.string().trim().email(),
    telepon: z.string().trim().min(8),
    password: z.string().min(6),
    pmi_unit_id: z.number().int().nullable().optional(),
    jabatan: z.string().nullable().optional(),
    hospital_id: z.number().int().nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Data pengguna tidak valid" });
    return;
  }
  const d = parsed.data;
  try {
    const r = db
      .prepare(
        `INSERT INTO users (role, nama, email, telepon, password_hash, pmi_unit_id, jabatan, hospital_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        d.role,
        d.nama,
        d.email.toLowerCase(),
        d.telepon,
        hashPassword(d.password),
        d.pmi_unit_id ?? null,
        d.jabatan ?? null,
        d.hospital_id ?? null
      );
    writeAuditLog({
      actor: req.user,
      action: "ADMIN_USER_CREATED",
      entityType: "user",
      entityId: Number(r.lastInsertRowid),
      notes: `Buat akun ${d.role}: ${d.email}`,
    });
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  } catch {
    res.status(409).json({ error: "Email atau nomor telepon sudah terdaftar." });
  }
});

bppdAdminAiReportsRouter.patch("/admin/users/:id/toggle", authenticate, requireRoles("admin"), (req: AuthedRequest, res) => {
  const uid = Number(req.params.id);
  if (uid === req.user!.id) {
    res.status(400).json({ error: "Tidak dapat menonaktifkan akun Anda sendiri." });
    return;
  }
  const u = db.prepare(`SELECT is_active, nama FROM users WHERE id = ?`).get(uid) as { is_active: number; nama: string } | undefined;
  if (!u) {
    res.status(404).json({ error: "Pengguna tidak ditemukan." });
    return;
  }
  const next = u.is_active ? 0 : 1;
  db.prepare(`UPDATE users SET is_active = ?, updated_at = datetime('now') WHERE id = ?`).run(next, uid);
  writeAuditLog({
    actor: req.user,
    action: "ADMIN_USER_TOGGLE",
    entityType: "user",
    entityId: uid,
    statusBefore: u.is_active ? "active" : "inactive",
    statusAfter: next ? "active" : "inactive",
    notes: u.nama,
  });
  res.json({ is_active: next });
});

bppdAdminAiReportsRouter.get("/admin/organizations", authenticate, requireRoles("admin", "petugas"), (_req, res) => {
  const pmiUnits = db.prepare(`SELECT * FROM pmi_units ORDER BY id ASC`).all();
  const hospitals = db.prepare(`SELECT * FROM hospitals ORDER BY id ASC`).all();
  res.json({ pmiUnits, hospitals });
});

bppdAdminAiReportsRouter.post("/admin/pmi-units", authenticate, requireRoles("admin"), (req: AuthedRequest, res) => {
  const schema = z.object({
    kode: z.string().trim().min(3),
    nama: z.string().trim().min(3),
    kota: z.string().trim().min(2),
    alamat: z.string().optional(),
    telepon: z.string().optional(),
    email: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Data unit PMI/UTD tidak valid." });
    return;
  }
  const d = parsed.data;
  try {
    const r = db
      .prepare(`INSERT INTO pmi_units (kode, nama, kota, alamat, telepon, email) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(d.kode.toUpperCase(), d.nama, d.kota, d.alamat || "", d.telepon || "", d.email || "");
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  } catch {
    res.status(409).json({ error: "Kode unit PMI sudah digunakan." });
  }
});

bppdAdminAiReportsRouter.post("/admin/hospitals", authenticate, requireRoles("admin"), (req: AuthedRequest, res) => {
  const schema = z.object({
    kode: z.string().trim().min(3),
    nama: z.string().trim().min(3),
    kota: z.string().trim().min(2),
    alamat: z.string().optional(),
    telepon: z.string().optional(),
    email: z.string().optional(),
    tipe: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Data rumah sakit tidak valid." });
    return;
  }
  const d = parsed.data;
  try {
    const r = db
      .prepare(`INSERT INTO hospitals (kode, nama, kota, alamat, telepon, email, tipe) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(d.kode.toUpperCase(), d.nama, d.kota, d.alamat || "", d.telepon || "", d.email || "", d.tipe || "RS Umum");
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  } catch {
    res.status(409).json({ error: "Kode rumah sakit sudah digunakan." });
  }
});

bppdAdminAiReportsRouter.get("/admin/audit-logs", authenticate, requireRoles("admin"), (_req, res) => {
  const auditLogs = db.prepare(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 120`).all();
  const loginActivities = db.prepare(`SELECT * FROM login_activities ORDER BY created_at DESC LIMIT 50`).all();
  const roles = db.prepare(`SELECT * FROM roles ORDER BY id ASC`).all();
  const permissions = db.prepare(`SELECT * FROM permissions ORDER BY module ASC, id ASC`).all();
  res.json({ auditLogs, loginActivities, roles, permissions });
});

bppdAdminAiReportsRouter.get("/admin/settings", authenticate, requireRoles("admin"), (_req, res) => {
  const settings = db.prepare(`SELECT * FROM system_settings ORDER BY category ASC, key ASC`).all();
  res.json({ settings });
});

bppdAdminAiReportsRouter.put("/admin/settings", authenticate, requireRoles("admin"), (req: AuthedRequest, res) => {
  const schema = z.object({ key: z.string().min(1), value: z.string().min(1) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Input pengaturan tidak valid." });
    return;
  }
  db.prepare(`UPDATE system_settings SET value = ?, updated_by = ?, updated_at = datetime('now') WHERE key = ?`).run(
    parsed.data.value,
    req.user!.id,
    parsed.data.key
  );
  writeAuditLog({
    actor: req.user,
    action: "SYSTEM_SETTING_UPDATED",
    entityType: "system_setting",
    entityId: parsed.data.key,
    statusAfter: parsed.data.value,
  });
  res.json({ message: "Pengaturan sistem disimpan." });
});

// ================= SELARAS AI ASSISTANT =================
bppdAdminAiReportsRouter.get("/ai/conversations", authenticate, (req: AuthedRequest, res) => {
  const conversations = db
    .prepare(`SELECT * FROM ai_conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT 20`)
    .all(req.user!.id) as Record<string, unknown>[];

  const msgStmt = db.prepare(`SELECT * FROM ai_messages WHERE conversation_id = ? ORDER BY id ASC`);
  res.json({
    conversations: conversations.map((c) => ({ ...c, messages: msgStmt.all(c.id) })),
  });
});

bppdAdminAiReportsRouter.post("/ai/chat", authenticate, async (req: AuthedRequest, res) => {
  const schema = z.object({
    conversation_id: z.number().int().optional(),
    message: z.string().trim().min(2, "Pesan tidak boleh kosong"),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Input chat tidak valid" });
    return;
  }

  let convId = parsed.data.conversation_id;
  if (convId) {
    const owned = db
      .prepare(`SELECT id FROM ai_conversations WHERE id = ? AND user_id = ?`)
      .get(convId, req.user!.id) as { id: number } | undefined;
    if (!owned) {
      res.status(403).json({ error: "Percakapan AI tidak ditemukan atau bukan milik Anda." });
      return;
    }
  } else {
    const r = db
      .prepare(`INSERT INTO ai_conversations (user_id, role, title) VALUES (?, ?, ?)`)
      .run(req.user!.id, req.user!.role, parsed.data.message.slice(0, 60));
    convId = Number(r.lastInsertRowid);
  }

  const history = db
    .prepare(`SELECT sender, content FROM ai_messages WHERE conversation_id = ? ORDER BY id ASC`)
    .all(convId) as { sender: string; content: string }[];

  db.prepare(`INSERT INTO ai_messages (conversation_id, sender, content) VALUES (?, 'user', ?)`).run(
    convId,
    parsed.data.message
  );

  try {
    const aiResp = await runAiChat({
      user: req.user!,
      message: parsed.data.message,
      history,
    });
    db.prepare(`INSERT INTO ai_messages (conversation_id, sender, content, model_name) VALUES (?, 'assistant', ?, ?)`).run(
      convId,
      aiResp.reply,
      aiResp.model
    );
    db.prepare(`UPDATE ai_conversations SET updated_at = datetime('now') WHERE id = ?`).run(convId);
    res.json({ conversation_id: convId, reply: aiResp.reply, model: aiResp.model });
  } catch (err) {
    res.status(502).json({
      conversation_id: convId,
      error: (err as Error).message || "Gagal terhubung ke layanan Gemini AI.",
    });
  }
});

bppdAdminAiReportsRouter.get("/ai/analytics-data", authenticate, requireRoles("admin", "petugas", "rumah_sakit"), (req: AuthedRequest, res) => {
  const unitId = req.user!.role === "petugas" ? req.user!.pmi_unit_id : null;
  const hospitalId = req.user!.role === "rumah_sakit" ? req.user!.hospital_id : null;

  const demandCond = unitId ? "WHERE r.pmi_unit_id = ?" : hospitalId ? "WHERE r.hospital_id = ?" : "";
  const demandParams = unitId ? [unitId] : hospitalId ? [hospitalId] : [];

  const historicalDemand = db
    .prepare(
      `SELECT strftime('%Y-%m', r.created_at) AS bulan, ri.golongan_darah, SUM(ri.jumlah_diminta) AS total_diminta
       FROM blood_requests r
       JOIN blood_request_items ri ON ri.request_id = r.id
       ${demandCond}
       GROUP BY bulan, ri.golongan_darah
       ORDER BY bulan ASC`
    )
    .all(...demandParams);

  const nearExpiry = hospitalId
    ? []
    : db
        .prepare(
          `SELECT b.bag_code, b.golongan_darah, b.komponen_darah, b.tanggal_kedaluwarsa, p.nama AS pmi_unit_name,
                  CAST(julianday(b.tanggal_kedaluwarsa) - julianday('now') AS INTEGER) AS sisa_hari
           FROM blood_bags b JOIN pmi_units p ON p.id = b.pmi_unit_id
           WHERE b.status = 'darah_tersedia' AND datetime(b.tanggal_kedaluwarsa) <= datetime('now', '+7 days')
             ${unitId ? "AND b.pmi_unit_id = ?" : ""}
           ORDER BY b.tanggal_kedaluwarsa ASC`
        )
        .all(...(unitId ? [unitId] : []));

  const anomalies = {
    temperatureExcursions: hospitalId
      ? []
      : db
          .prepare(
            `SELECT location_label, temperature_c, min_threshold, max_threshold, status, source, measured_at
             FROM blood_temperature_logs WHERE status != 'normal' ${unitId ? "AND pmi_unit_id = ?" : ""}
             ORDER BY measured_at DESC LIMIT 8`
          )
          .all(...(unitId ? [unitId] : [])),
    manualAdjustments: hospitalId
      ? []
      : db
          .prepare(
            `SELECT mv.golongan_darah, mv.komponen_darah, mv.delta, mv.alasan, mv.created_at, b.bag_code
             FROM blood_inventory_movements mv LEFT JOIN blood_bags b ON b.id = mv.bag_id
             WHERE mv.movement_type IN ('penyesuaian', 'karantina', 'kedaluwarsa') ${unitId ? "AND mv.pmi_unit_id = ?" : ""}
             ORDER BY mv.created_at DESC LIMIT 8`
          )
          .all(...(unitId ? [unitId] : [])),
    failedOrMultiplePayments: db
      .prepare(
        `SELECT py.payment_ref, py.payment_method, py.amount, py.status, i.invoice_number, py.created_at
         FROM payments py JOIN bppd_invoices i ON i.id = py.invoice_id
         WHERE py.status IN ('failed', 'expire')
         ${unitId ? "AND i.pmi_unit_id = ?" : hospitalId ? "AND i.hospital_id = ?" : ""}
         ORDER BY py.created_at DESC LIMIT 8`
      )
      .all(...demandParams),
  };

  const recentAiLogs = db
    .prepare(`SELECT id, analysis_type, summary, created_at FROM ai_analysis_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 10`)
    .all(req.user!.id);

  const openRequestsForDist = db
    .prepare(
      `SELECT r.request_number, h.nama AS hospital_name, r.urgensi, ri.golongan_darah, ri.komponen_darah, ri.jumlah_diminta
       FROM blood_requests r
       JOIN hospitals h ON h.id = r.hospital_id
       JOIN blood_request_items ri ON ri.request_id = r.id
       WHERE r.status IN ('Submitted', 'Under Review', 'Approved')
       ${unitId ? "AND r.pmi_unit_id = ?" : hospitalId ? "AND r.hospital_id = ?" : ""}`
    )
    .all(...demandParams);

  res.json({
    historicalDemand,
    nearExpiry,
    anomalies,
    openRequestsForDist,
    recentAiLogs,
    scopeUnit: unitId ? unitId : hospitalId ? `HOSPITAL_${hospitalId}` : "ALL",
  });
});

bppdAdminAiReportsRouter.post("/ai/analyze", authenticate, requireRoles("admin", "petugas", "rumah_sakit"), async (req: AuthedRequest, res) => {
  const schema = z.object({
    analysis_type: z.enum(["inventory", "demand", "expiration", "distribution", "anomaly", "report"]),
    extra_data: z.unknown().optional(),
    report_title: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Jenis analisis AI tidak valid." });
    return;
  }

  try {
    const result = await runAiStructuredAnalysis({
      user: req.user!,
      analysisType: parsed.data.analysis_type,
      extraData: parsed.data.extra_data ?? {},
      reportTitle: parsed.data.report_title,
    });
    res.json(result);
  } catch (err) {
    res.status(502).json({ error: (err as Error).message || "Gagal menjalankan analisis AI." });
  }
});

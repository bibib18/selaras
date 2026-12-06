import { Router } from "express";
import { z } from "zod";
import { db, withTransaction } from "../db";
import { authenticate, createNotification, optionalAuth, requireRoles, writeAuditLog, type AuthedRequest } from "../auth";
import {
  appendTraceabilityLog,
  checkAndNotifyCriticalStock,
  generateResiNumber,
  recordTemperatureReading,
} from "../services/traceability";
import { createInvoiceForRequest } from "../services/bppd";
import { splitBloodType } from "../../src/shared/blood";

export const traceabilityAndLogisticsRouter = Router();

// ================= BLOOD TRACEABILITY & QR LOOKUP =================
traceabilityAndLogisticsRouter.get("/traceability/bags", authenticate, (req: AuthedRequest, res) => {
  const { q, golongan, komponen, status, unit_id, date } = req.query as Record<string, string | undefined>;
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (req.user!.role === "petugas") {
    conditions.push("b.pmi_unit_id = ?");
    params.push(req.user!.pmi_unit_id);
  } else if (req.user!.role === "rumah_sakit") {
    conditions.push("(b.hospital_id = ? OR b.status = 'darah_tersedia')");
    params.push(req.user!.hospital_id);
  } else if (req.user!.role === "pendonor") {
    conditions.push("b.donor_id = ?");
    params.push(req.user!.id);
  }

  if (q && q.trim()) {
    conditions.push("(b.bag_code LIKE ? OR b.donation_number LIKE ?)");
    const like = `%${q.trim()}%`;
    params.push(like, like);
  }
  if (golongan && golongan !== "ALL") {
    conditions.push("b.golongan_darah = ?");
    params.push(golongan);
  }
  if (komponen && komponen !== "ALL") {
    conditions.push("b.komponen_darah = ?");
    params.push(komponen);
  }
  if (status && status !== "ALL") {
    conditions.push("b.status = ?");
    params.push(status);
  }
  if (unit_id && unit_id !== "ALL") {
    conditions.push("b.pmi_unit_id = ?");
    params.push(Number(unit_id));
  }
  if (date && date.trim()) {
    conditions.push("date(b.tanggal_pengambilan) = date(?)");
    params.push(date.trim());
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const bags = db
    .prepare(
      `SELECT b.id, b.bag_code, b.donation_number, b.pmi_unit_id, b.golongan_darah, b.abo, b.rhesus,
              b.komponen_darah, b.status, b.current_stage, b.tanggal_pengambilan, b.tanggal_pemeriksaan,
              b.tanggal_pengolahan, b.tanggal_kedaluwarsa, b.hospital_id,
              p.nama AS pmi_unit_name, s.nama AS storage_name, h.nama AS hospital_name
       FROM blood_bags b
       JOIN pmi_units p ON p.id = b.pmi_unit_id
       LEFT JOIN blood_storage_locations s ON s.id = b.storage_location_id
       LEFT JOIN hospitals h ON h.id = b.hospital_id
       ${where}
       ORDER BY b.id DESC LIMIT 100`
    )
    .all(...params);

  res.json({ bags });
});

traceabilityAndLogisticsRouter.get("/traceability/lookup/:code", authenticate, (req: AuthedRequest, res) => {
  let rawCode = decodeURIComponent(req.params.code).trim();
  // Support JSON QR payload
  if (rawCode.startsWith("{")) {
    try {
      const parsed = JSON.parse(rawCode);
      rawCode = parsed.bagCode || parsed.registrationCode || rawCode;
    } catch {
      // keep rawCode
    }
  }

  // Check if donor registration code
  if (rawCode.startsWith("REG-")) {
    if (req.user!.role !== "petugas" && req.user!.role !== "admin" && req.user!.role !== "pendonor") {
      res.status(403).json({ error: "Akses ditolak untuk kode registrasi pendonor." });
      return;
    }
    const reg = db
      .prepare(
        `SELECT r.id, r.registration_code, r.status, r.kuesioner_lolos, e.judul AS event_judul, e.lokasi,
                u.nama AS donor_nama, dp.golongan_darah, dp.donor_code
         FROM donor_registrations r
         JOIN donor_events e ON e.id = r.event_id
         JOIN users u ON u.id = r.donor_id
         LEFT JOIN donor_profiles dp ON dp.user_id = u.id
         WHERE r.registration_code = ?`
      )
      .get(rawCode);
    if (!reg) {
      res.status(404).json({ error: "Kode registrasi pendonor tidak ditemukan." });
      return;
    }
    res.json({ kind: "donor_registration", registration: reg });
    return;
  }

  const bag = db
    .prepare(
      `SELECT b.id, b.bag_code, b.donation_number, b.donor_id, b.pmi_unit_id, b.storage_location_id,
              b.qr_payload, b.golongan_darah, b.abo, b.rhesus, b.komponen_darah, b.status,
              b.current_stage, b.tanggal_pengambilan, b.tanggal_pemeriksaan, b.tanggal_pengolahan,
              b.tanggal_kedaluwarsa, b.blood_request_id, b.distribution_id, b.hospital_id, b.catatan,
              p.nama AS pmi_unit_name, s.nama AS storage_name, h.nama AS hospital_name
       FROM blood_bags b
       JOIN pmi_units p ON p.id = b.pmi_unit_id
       LEFT JOIN blood_storage_locations s ON s.id = b.storage_location_id
       LEFT JOIN hospitals h ON h.id = b.hospital_id
       WHERE b.bag_code = ? OR b.donation_number = ?`
    )
    .get(rawCode, rawCode) as Record<string, unknown> | undefined;

  if (!bag) {
    res.status(404).json({ error: `Kantong darah dengan kode '${rawCode}' tidak ditemukan.` });
    return;
  }

  // Privacy guard: Pendonor may only inspect their own blood bag; Hospital cannot see donor PII!
  if (req.user!.role === "pendonor" && bag.donor_id !== req.user!.id) {
    res.status(403).json({ error: "Anda hanya dapat melacak kantong darah dari donasi Anda sendiri." });
    return;
  }

  const timeline = db
    .prepare(
      `SELECT id, stage_key, stage_step, stage_label, status_before, status_after, location,
              actor_name, actor_role, notes, evidence_ref, occurred_at
       FROM blood_traceability_logs
       WHERE bag_id = ?
       ORDER BY stage_step ASC, occurred_at ASC`
    )
    .all(bag.id);

  const labTest = db
    .prepare(`SELECT hiv, hbv, hcv, sifilis, golongan_konfirmasi, hasil, tested_at FROM blood_tests WHERE bag_id = ? ORDER BY id DESC LIMIT 1`)
    .get(bag.id);

  const tempLogs = db
    .prepare(
      `SELECT temperature_c, min_threshold, max_threshold, status, source, location_label, measured_at
       FROM blood_temperature_logs
       WHERE (bag_id = ? OR (storage_location_id IS NOT NULL AND storage_location_id = ?))
       ORDER BY measured_at DESC LIMIT 10`
    )
    .all(bag.id, bag.storage_location_id);

  // Never include donor_id / donor PII in response for rumah_sakit
  const { donor_id: _omitted, ...safeBag } = bag;

  res.json({
    kind: "blood_bag",
    bag: safeBag,
    timeline,
    labTest: req.user!.role === "pendonor" ? null : labTest,
    temperatureLogs: tempLogs,
  });
});

// ================= COLD CHAIN MONITORING =================
traceabilityAndLogisticsRouter.get("/cold-chain/locations", authenticate, (req: AuthedRequest, res) => {
  const where = req.user!.role === "petugas" ? `WHERE l.pmi_unit_id = ?` : "";
  const params = req.user!.role === "petugas" ? [req.user!.pmi_unit_id] : [];
  const locations = db
    .prepare(
      `SELECT l.*, p.nama AS pmi_unit_name,
              (SELECT COUNT(*) FROM blood_bags b WHERE b.storage_location_id = l.id AND b.status IN ('penyimpanan', 'darah_tersedia')) AS active_bags,
              (SELECT temperature_c FROM blood_temperature_logs t WHERE t.storage_location_id = l.id ORDER BY t.measured_at DESC LIMIT 1) AS latest_temp,
              (SELECT status FROM blood_temperature_logs t WHERE t.storage_location_id = l.id ORDER BY t.measured_at DESC LIMIT 1) AS latest_status
       FROM blood_storage_locations l
       JOIN pmi_units p ON p.id = l.pmi_unit_id
       ${where}
       ORDER BY l.pmi_unit_id ASC, l.id ASC`
    )
    .all(...params);
  res.json({ locations });
});

traceabilityAndLogisticsRouter.get("/cold-chain", authenticate, (req: AuthedRequest, res) => {
  const locId = req.query.location_id ? Number(req.query.location_id) : null;
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (req.user!.role === "petugas") {
    conditions.push("t.pmi_unit_id = ?");
    params.push(req.user!.pmi_unit_id);
  }
  if (locId) {
    conditions.push("t.storage_location_id = ?");
    params.push(locId);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const logs = db
    .prepare(
      `SELECT t.*, p.nama AS pmi_unit_name, u.nama AS recorded_by_name
       FROM blood_temperature_logs t
       JOIN pmi_units p ON p.id = t.pmi_unit_id
       LEFT JOIN users u ON u.id = t.recorded_by
       ${where}
       ORDER BY t.measured_at DESC LIMIT 60`
    )
    .all(...params);
  res.json({ logs });
});

// Supports authenticated PMI/Admin AND external IoT sensors via x-iot-api-key
traceabilityAndLogisticsRouter.post("/cold-chain/readings", optionalAuth, (req: AuthedRequest, res) => {
  const iotKey = req.headers["x-iot-api-key"] as string | undefined;
  const configuredKey = process.env.COLD_CHAIN_IOT_API_KEY;
  const isIotAuthorized = Boolean(configuredKey && iotKey && iotKey === configuredKey);

  if (!isIotAuthorized && (!req.user || (req.user.role !== "petugas" && req.user.role !== "admin"))) {
    res.status(401).json({ error: "Otorisasi petugas PMI/Admin atau IoT API key diperlukan." });
    return;
  }

  const schema = z.object({
    pmi_unit_id: z.number().int().optional(),
    storage_location_id: z.number().int().optional(),
    bag_id: z.number().int().optional(),
    temperature_c: z.number().min(-60).max(50),
    source: z.enum(["manual", "simulasi", "iot_api"]).default(isIotAuthorized ? "iot_api" : "manual"),
    location_label: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Data suhu tidak valid" });
    return;
  }
  const d = parsed.data;
  const unitId = req.user?.role === "petugas" ? req.user.pmi_unit_id! : d.pmi_unit_id || 1;
  const result = recordTemperatureReading({
    pmiUnitId: unitId,
    storageLocationId: d.storage_location_id ?? null,
    bagId: d.bag_id ?? null,
    temperatureC: d.temperature_c,
    source: d.source,
    locationLabel: d.location_label,
    actor: req.user ?? null,
  });
  res.status(201).json(result);
});

// ================= BLOOD REQUESTS & DISTRIBUTIONS =================
traceabilityAndLogisticsRouter.get("/requests", authenticate, (req: AuthedRequest, res) => {
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (req.user!.role === "rumah_sakit") {
    conditions.push("r.hospital_id = ?");
    params.push(req.user!.hospital_id);
  } else if (req.user!.role === "petugas") {
    conditions.push("r.pmi_unit_id = ?");
    params.push(req.user!.pmi_unit_id);
  } else if (req.user!.role === "pendonor") {
    res.status(403).json({ error: "Akses ditolak." });
    return;
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const requests = db
    .prepare(
      `SELECT r.*, h.nama AS hospital_name, h.kota AS hospital_kota, p.nama AS pmi_unit_name,
              inv.id AS invoice_id, inv.invoice_number, inv.status AS invoice_status, inv.total_amount
       FROM blood_requests r
       JOIN hospitals h ON h.id = r.hospital_id
       JOIN pmi_units p ON p.id = r.pmi_unit_id
       LEFT JOIN bppd_invoices inv ON inv.request_id = r.id
       ${where}
       ORDER BY r.created_at DESC`
    )
    .all(...params) as Record<string, unknown>[];

  const itemsStmt = db.prepare(`SELECT * FROM blood_request_items WHERE request_id = ?`);
  const histStmt = db.prepare(
    `SELECT h.*, u.nama AS actor_name FROM blood_request_status_histories h LEFT JOIN users u ON u.id = h.actor_id WHERE h.request_id = ? ORDER BY h.created_at ASC`
  );

  const enriched = requests.map((r) => ({
    ...r,
    items: itemsStmt.all(r.id),
    histories: histStmt.all(r.id),
  }));

  res.json({ requests: enriched });
});

traceabilityAndLogisticsRouter.post("/requests", authenticate, requireRoles("rumah_sakit", "admin"), (req: AuthedRequest, res) => {
  const schema = z.object({
    pmi_unit_id: z.number().int(),
    urgensi: z.enum(["biasa", "mendesak", "darurat"]).default("biasa"),
    status: z.enum(["Draft", "Submitted"]).default("Submitted"),
    catatan: z.string().optional(),
    hospital_id: z.number().int().optional(),
    items: z
      .array(
        z.object({
          golongan_darah: z.string().min(2),
          komponen_darah: z.string().min(2),
          jumlah_diminta: z.number().int().min(1).max(100),
        })
      )
      .min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Data permintaan darah tidak valid" });
    return;
  }

  const d = parsed.data;
  const hospitalId = req.user!.role === "rumah_sakit" ? req.user!.hospital_id! : d.hospital_id || 1;

  const created = withTransaction(() => {
    const count = (db.prepare(`SELECT COUNT(*) AS c FROM blood_requests`).get() as { c: number }).c;
    const reqNum = `REQ-${new Date().getFullYear()}-${String(count + 1).padStart(4, "0")}`;

    const rRes = db
      .prepare(
        `INSERT INTO blood_requests (request_number, hospital_id, pmi_unit_id, requested_by, urgensi, status, catatan)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(reqNum, hospitalId, d.pmi_unit_id, req.user!.id, d.urgensi, d.status, d.catatan || "");

    const requestId = Number(rRes.lastInsertRowid);
    const insertItem = db.prepare(
      `INSERT INTO blood_request_items (request_id, golongan_darah, abo, rhesus, komponen_darah, jumlah_diminta)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    for (const item of d.items) {
      const { abo, rhesus } = splitBloodType(item.golongan_darah);
      insertItem.run(requestId, item.golongan_darah, abo, rhesus, item.komponen_darah, item.jumlah_diminta);
    }

    db.prepare(
      `INSERT INTO blood_request_status_histories (request_id, status_from, status_to, actor_id, notes)
       VALUES (?, NULL, ?, ?, ?)`
    ).run(requestId, d.status, req.user!.id, d.catatan || "Permintaan diajukan oleh Rumah Sakit");

    if (d.status === "Submitted") {
      createNotification({
        targetRole: "petugas",
        pmiUnitId: d.pmi_unit_id,
        category: "permintaan_baru",
        title: `Permintaan Darah Baru (${d.urgensi.toUpperCase()}): ${reqNum}`,
        message: `${req.user!.hospital_name || "Rumah Sakit"} mengajukan ${d.items.reduce((s, i) => s + i.jumlah_diminta, 0)} kantong darah.`,
        link: "/permintaan",
      });
    }

    writeAuditLog({
      actor: req.user,
      action: "BLOOD_REQUEST_CREATED",
      entityType: "blood_request",
      entityId: reqNum,
      statusAfter: d.status,
      notes: `Urgensi: ${d.urgensi}`,
    });

    return { id: requestId, request_number: reqNum };
  });

  res.status(201).json(created);
});

traceabilityAndLogisticsRouter.post("/requests/:id/review", authenticate, requireRoles("petugas", "admin"), (req: AuthedRequest, res) => {
  const reqId = Number(req.params.id);
  const schema = z.object({
    decision: z.enum(["Under Review", "Approved", "Rejected"]),
    catatan_petugas: z.string().trim().min(2, "Catatan keputusan wajib diisi"),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Keputusan review tidak valid" });
    return;
  }

  const reqRow = db
    .prepare(
      `SELECT r.*, h.nama AS hospital_name, p.nama AS pmi_unit_name
       FROM blood_requests r
       JOIN hospitals h ON h.id = r.hospital_id
       JOIN pmi_units p ON p.id = r.pmi_unit_id
       WHERE r.id = ?`
    )
    .get(reqId) as
    | { id: number; request_number: string; hospital_id: number; pmi_unit_id: number; status: string; hospital_name: string; pmi_unit_name: string }
    | undefined;

  if (!reqRow) {
    res.status(404).json({ error: "Permintaan darah tidak ditemukan." });
    return;
  }
  if (req.user!.role === "petugas" && reqRow.pmi_unit_id !== req.user!.pmi_unit_id) {
    res.status(403).json({ error: "Akses ditolak untuk unit PMI lain." });
    return;
  }
  if (!["Submitted", "Under Review"].includes(reqRow.status)) {
    res.status(400).json({ error: `Permintaan berstatus '${reqRow.status}' sudah diproses sebelumnya.` });
    return;
  }

  const { decision, catatan_petugas } = parsed.data;
  let allocatedBagIds: number[] = [];

  try {
    const result = withTransaction(() => {
    if (decision === "Approved") {
      const items = db.prepare(`SELECT * FROM blood_request_items WHERE request_id = ?`).all(reqId) as {
        id: number;
        golongan_darah: string;
        komponen_darah: string;
        jumlah_diminta: number;
      }[];

      for (const item of items) {
        // FEFO allocation: pick available bags expiring soonest first!
        const bags = db
          .prepare(
            `SELECT id, bag_code, status FROM blood_bags
             WHERE pmi_unit_id = ? AND golongan_darah = ? AND komponen_darah = ?
               AND status = 'darah_tersedia' AND datetime(tanggal_kedaluwarsa) > datetime('now')
             ORDER BY datetime(tanggal_kedaluwarsa) ASC
             LIMIT ?`
          )
          .all(reqRow.pmi_unit_id, item.golongan_darah, item.komponen_darah, item.jumlah_diminta) as {
          id: number;
          bag_code: string;
          status: string;
        }[];

        if (bags.length < item.jumlah_diminta) {
          throw new Error(
            `Stok ${item.golongan_darah} (${item.komponen_darah}) tidak mencukupi (diminta ${item.jumlah_diminta}, tersedia ${bags.length}).`
          );
        }

        for (const bag of bags) {
          allocatedBagIds.push(bag.id);
          db.prepare(
            `UPDATE blood_bags SET status = 'persiapan_distribusi', current_stage = 9, blood_request_id = ?, hospital_id = ?, updated_at = datetime('now') WHERE id = ?`
          ).run(reqId, reqRow.hospital_id, bag.id);

          db.prepare(
            `INSERT INTO blood_inventory_movements (pmi_unit_id, bag_id, golongan_darah, komponen_darah, delta, movement_type, alasan, actor_id)
             VALUES (?, ?, ?, ?, -1, 'keluar', ?, ?)`
          ).run(reqRow.pmi_unit_id, bag.id, item.golongan_darah, item.komponen_darah, `Dialokasikan untuk ${reqRow.request_number}`, req.user!.id);

          appendTraceabilityLog({
            bagId: bag.id,
            bagCode: bag.bag_code,
            stageKey: "permintaan_rs",
            statusBefore: bag.status,
            statusAfter: "persiapan_distribusi",
            location: reqRow.pmi_unit_name,
            actor: req.user!,
            notes: `Permintaan ${reqRow.request_number} dari ${reqRow.hospital_name}`,
          });

          appendTraceabilityLog({
            bagId: bag.id,
            bagCode: bag.bag_code,
            stageKey: "persetujuan_permintaan",
            statusBefore: "persiapan_distribusi",
            statusAfter: "persiapan_distribusi",
            location: reqRow.pmi_unit_name,
            actor: req.user!,
            notes: `Disetujui petugas: ${catatan_petugas}`,
          });

          appendTraceabilityLog({
            bagId: bag.id,
            bagCode: bag.bag_code,
            stageKey: "persiapan_distribusi",
            statusBefore: "persiapan_distribusi",
            statusAfter: "persiapan_distribusi",
            location: `${reqRow.pmi_unit_name} — Ruang Dispatch`,
            actor: req.user!,
            notes: `Kantong disiapkan untuk pengiriman ke ${reqRow.hospital_name}`,
          });
        }

        db.prepare(`UPDATE blood_request_items SET jumlah_dipenuhi = ? WHERE id = ?`).run(bags.length, item.id);
        checkAndNotifyCriticalStock(reqRow.pmi_unit_id, item.golongan_darah, item.komponen_darah);
      }

      // Create Distribution record (Preparing)
      const resi = generateResiNumber();
      const distRes = db
        .prepare(
          `INSERT INTO blood_distributions (resi_number, request_id, pmi_unit_id, hospital_id, status, catatan_pengiriman)
           VALUES (?, ?, ?, ?, 'Preparing', ?)`
        )
        .run(resi, reqId, reqRow.pmi_unit_id, reqRow.hospital_id, `Disiapkan untuk ${reqRow.request_number}`);

      const distId = Number(distRes.lastInsertRowid);
      for (const bId of allocatedBagIds) {
        db.prepare(`INSERT INTO blood_distribution_items (distribution_id, bag_id) VALUES (?, ?)`).run(distId, bId);
        db.prepare(`UPDATE blood_bags SET distribution_id = ? WHERE id = ?`).run(distId, bId);
      }

      // Generate BPPD Invoice automatically with tariff snapshot!
      createInvoiceForRequest({ requestId: reqId, actor: req.user! });
    }

    const nextStatus = decision === "Approved" ? "Preparing" : decision;
    db.prepare(
      `UPDATE blood_requests SET status = ?, catatan_petugas = ?, handled_by = ?, handled_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`
    ).run(nextStatus, catatan_petugas, req.user!.id, reqId);

    db.prepare(
      `INSERT INTO blood_request_status_histories (request_id, status_from, status_to, actor_id, notes)
       VALUES (?, ?, ?, ?, ?)`
    ).run(reqId, reqRow.status, nextStatus, req.user!.id, catatan_petugas);

    createNotification({
      targetRole: "rumah_sakit",
      hospitalId: reqRow.hospital_id,
      category: decision === "Approved" ? "permintaan_disetujui" : "permintaan_ditolak",
      title: `Permintaan ${reqRow.request_number}: ${decision}`,
      message: catatan_petugas,
      link: "/permintaan",
    });

      return { nextStatus, allocatedBags: allocatedBagIds.length };
    });

    res.json({ message: `Permintaan ${reqRow.request_number} diperbarui menjadi ${result.nextStatus}.`, ...result });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

traceabilityAndLogisticsRouter.post("/requests/:id/cancel", authenticate, requireRoles("rumah_sakit", "admin"), (req: AuthedRequest, res) => {
  const reqId = Number(req.params.id);
  const reqRow = db.prepare(`SELECT * FROM blood_requests WHERE id = ?`).get(reqId) as
    | { id: number; hospital_id: number; status: string }
    | undefined;
  if (!reqRow) {
    res.status(404).json({ error: "Permintaan tidak ditemukan." });
    return;
  }
  if (req.user!.role === "rumah_sakit" && reqRow.hospital_id !== req.user!.hospital_id) {
    res.status(403).json({ error: "Akses ditolak." });
    return;
  }
  if (!["Draft", "Submitted", "Under Review"].includes(reqRow.status)) {
    res.status(400).json({ error: "Permintaan yang sudah diproses tidak dapat dibatalkan." });
    return;
  }
  db.prepare(`UPDATE blood_requests SET status = 'Cancelled', updated_at = datetime('now') WHERE id = ?`).run(reqId);
  db.prepare(
    `INSERT INTO blood_request_status_histories (request_id, status_from, status_to, actor_id, notes) VALUES (?, ?, 'Cancelled', ?, 'Dibatalkan oleh Rumah Sakit')`
  ).run(reqId, reqRow.status, req.user!.id);
  res.json({ message: "Permintaan darah dibatalkan." });
});

// ================= DISTRIBUTIONS & RECEIPTS =================
traceabilityAndLogisticsRouter.get("/distributions", authenticate, (req: AuthedRequest, res) => {
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (req.user!.role === "petugas") {
    conditions.push("d.pmi_unit_id = ?");
    params.push(req.user!.pmi_unit_id);
  } else if (req.user!.role === "rumah_sakit") {
    conditions.push("d.hospital_id = ?");
    params.push(req.user!.hospital_id);
  } else if (req.user!.role === "pendonor") {
    res.status(403).json({ error: "Akses ditolak." });
    return;
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const list = db
    .prepare(
      `SELECT d.*, r.request_number, r.urgensi, h.nama AS hospital_name, p.nama AS pmi_unit_name,
              inv.invoice_number, inv.status AS invoice_status
       FROM blood_distributions d
       JOIN blood_requests r ON r.id = d.request_id
       JOIN hospitals h ON h.id = d.hospital_id
       JOIN pmi_units p ON p.id = d.pmi_unit_id
       LEFT JOIN bppd_invoices inv ON inv.request_id = d.request_id
       ${where}
       ORDER BY d.created_at DESC`
    )
    .all(...params) as Record<string, unknown>[];

  const bagsStmt = db.prepare(
    `SELECT b.id, b.bag_code, b.golongan_darah, b.komponen_darah, b.status, b.tanggal_kedaluwarsa, di.verified_at_receipt
     FROM blood_distribution_items di
     JOIN blood_bags b ON b.id = di.bag_id
     WHERE di.distribution_id = ?`
  );

  res.json({
    distributions: list.map((d) => ({ ...d, bags: bagsStmt.all(d.id) })),
  });
});

traceabilityAndLogisticsRouter.post("/distributions/:id/dispatch", authenticate, requireRoles("petugas", "admin"), (req: AuthedRequest, res) => {
  const distId = Number(req.params.id);
  const schema = z.object({
    kurir_nama: z.string().trim().min(2),
    suhu_berangkat: z.number().min(-40).max(30),
    catatan_pengiriman: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Data pengiriman tidak valid." });
    return;
  }

  const dist = db
    .prepare(
      `SELECT d.*, h.nama AS hospital_name, p.nama AS pmi_unit_name
       FROM blood_distributions d
       JOIN hospitals h ON h.id = d.hospital_id
       JOIN pmi_units p ON p.id = d.pmi_unit_id
       WHERE d.id = ?`
    )
    .get(distId) as { id: number; resi_number: string; request_id: number; pmi_unit_id: number; hospital_id: number; status: string; hospital_name: string; pmi_unit_name: string } | undefined;

  if (!dist) {
    res.status(404).json({ error: "Data distribusi tidak ditemukan." });
    return;
  }
  if (req.user!.role === "petugas" && dist.pmi_unit_id !== req.user!.pmi_unit_id) {
    res.status(403).json({ error: "Akses ditolak." });
    return;
  }

  const d = parsed.data;
  const now = new Date().toISOString();
  const eta = new Date(Date.now() + 2 * 3600_000).toISOString();

  withTransaction(() => {
    db.prepare(
      `UPDATE blood_distributions
       SET status = 'In Transit', kurir_nama = ?, suhu_berangkat = ?, dispatched_at = ?, estimated_arrival = ?, dispatched_by = ?, catatan_pengiriman = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(d.kurir_nama, d.suhu_berangkat, now, eta, req.user!.id, d.catatan_pengiriman || "", distId);

    db.prepare(`UPDATE blood_requests SET status = 'In Transit', updated_at = datetime('now') WHERE id = ?`).run(dist.request_id);
    db.prepare(
      `INSERT INTO blood_request_status_histories (request_id, status_from, status_to, actor_id, notes) VALUES (?, 'Preparing', 'In Transit', ?, ?)`
    ).run(dist.request_id, req.user!.id, `Dikirim oleh ${d.kurir_nama} (Suhu awal ${d.suhu_berangkat}°C)`);

    const items = db
      .prepare(`SELECT b.id, b.bag_code, b.status FROM blood_distribution_items di JOIN blood_bags b ON b.id = di.bag_id WHERE di.distribution_id = ?`)
      .all(distId) as { id: number; bag_code: string; status: string }[];

    for (const bag of items) {
      db.prepare(`UPDATE blood_bags SET status = 'pengiriman', current_stage = 10, updated_at = datetime('now') WHERE id = ?`).run(bag.id);
      appendTraceabilityLog({
        bagId: bag.id,
        bagCode: bag.bag_code,
        stageKey: "pengiriman",
        statusBefore: bag.status,
        statusAfter: "pengiriman",
        location: `Dalam Perjalanan (${d.kurir_nama})`,
        actor: req.user!,
        notes: `Resi ${dist.resi_number} berangkat menuju ${dist.hospital_name} pada suhu ${d.suhu_berangkat}°C`,
        occurredAt: now,
      });
    }

    recordTemperatureReading({
      pmiUnitId: dist.pmi_unit_id,
      distributionId: distId,
      temperatureC: d.suhu_berangkat,
      source: "manual",
      locationLabel: `Armada Pengiriman ${dist.resi_number}`,
      actor: req.user!,
    });

    createNotification({
      targetRole: "rumah_sakit",
      hospitalId: dist.hospital_id,
      category: "distribusi_mulai",
      title: `Pengiriman Darah Dimulai: ${dist.resi_number}`,
      message: `Kurir ${d.kurir_nama} sedang mengirimkan ${items.length} kantong darah (suhu awal ${d.suhu_berangkat}°C).`,
      link: "/distribusi",
    });
  });

  res.json({ message: `Pengiriman ${dist.resi_number} berstatus In Transit.` });
});

traceabilityAndLogisticsRouter.post("/distributions/:id/receive", authenticate, requireRoles("rumah_sakit", "admin"), (req: AuthedRequest, res) => {
  const distId = Number(req.params.id);
  const schema = z.object({
    suhu_terima: z.number().min(-40).max(30),
    condition_status: z.enum(["baik", "perlu_cek"]).default("baik"),
    catatan_penerimaan: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Data konfirmasi penerimaan tidak valid." });
    return;
  }

  const dist = db
    .prepare(`SELECT d.*, h.nama AS hospital_name FROM blood_distributions d JOIN hospitals h ON h.id = d.hospital_id WHERE d.id = ?`)
    .get(distId) as
    | { id: number; resi_number: string; request_id: number; pmi_unit_id: number; hospital_id: number; status: string; hospital_name: string }
    | undefined;

  if (!dist) {
    res.status(404).json({ error: "Data pengiriman tidak ditemukan." });
    return;
  }
  if (req.user!.role === "rumah_sakit" && dist.hospital_id !== req.user!.hospital_id) {
    res.status(403).json({ error: "Akses ditolak." });
    return;
  }

  const d = parsed.data;
  const now = new Date().toISOString();

  withTransaction(() => {
    db.prepare(
      `UPDATE blood_distributions
       SET status = 'Completed', suhu_tiba = ?, received_at = ?, received_by = ?, catatan_penerimaan = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(d.suhu_terima, now, req.user!.id, d.catatan_penerimaan || "", distId);

    db.prepare(`UPDATE blood_requests SET status = 'Completed', updated_at = datetime('now') WHERE id = ?`).run(dist.request_id);
    db.prepare(
      `INSERT INTO blood_request_status_histories (request_id, status_from, status_to, actor_id, notes) VALUES (?, 'In Transit', 'Completed', ?, ?)`
    ).run(dist.request_id, req.user!.id, `Diterima oleh ${dist.hospital_name} pada suhu ${d.suhu_terima}°C`);

    const items = db
      .prepare(`SELECT b.id, b.bag_code, b.status FROM blood_distribution_items di JOIN blood_bags b ON b.id = di.bag_id WHERE di.distribution_id = ?`)
      .all(distId) as { id: number; bag_code: string; status: string }[];

    for (const bag of items) {
      db.prepare(`UPDATE blood_distribution_items SET verified_at_receipt = 1, verified_at = ? WHERE distribution_id = ? AND bag_id = ?`).run(
        now,
        distId,
        bag.id
      );
      db.prepare(`UPDATE blood_bags SET status = 'penerimaan_rs', current_stage = 11, updated_at = datetime('now') WHERE id = ?`).run(bag.id);
      appendTraceabilityLog({
        bagId: bag.id,
        bagCode: bag.bag_code,
        stageKey: "penerimaan_rs",
        statusBefore: bag.status,
        statusAfter: "penerimaan_rs",
        location: dist.hospital_name,
        actor: req.user!,
        notes: `Diterima & diverifikasi RS (Suhu tiba ${d.suhu_terima}°C, kondisi: ${d.condition_status})`,
        occurredAt: now,
      });
    }

    const rcptNumber = `RCPT-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${distId}`;
    db.prepare(
      `INSERT OR IGNORE INTO blood_receipts (distribution_id, receipt_number, hospital_id, received_by, total_bags, condition_status, suhu_terima, notes, received_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(distId, rcptNumber, dist.hospital_id, req.user!.id, items.length, d.condition_status, d.suhu_terima, d.catatan_penerimaan || "", now);

    createNotification({
      targetRole: "petugas",
      pmiUnitId: dist.pmi_unit_id,
      category: "darah_diterima",
      title: `Darah Diterima RS: ${dist.resi_number}`,
      message: `${dist.hospital_name} telah mengonfirmasi penerimaan ${items.length} kantong darah (suhu ${d.suhu_terima}°C).`,
      link: "/distribusi",
    });
  });

  res.json({ message: `Penerimaan pengiriman ${dist.resi_number} telah diverifikasi.` });
});

traceabilityAndLogisticsRouter.post("/blood-bags/:id/use", authenticate, requireRoles("rumah_sakit", "admin"), (req: AuthedRequest, res) => {
  const bagId = Number(req.params.id);
  const bag = db.prepare(`SELECT * FROM blood_bags WHERE id = ?`).get(bagId) as
    | { id: number; bag_code: string; hospital_id: number | null; status: string }
    | undefined;
  if (!bag) {
    res.status(404).json({ error: "Kantong darah tidak ditemukan." });
    return;
  }
  if (req.user!.role === "rumah_sakit" && bag.hospital_id !== req.user!.hospital_id) {
    res.status(403).json({ error: "Akses ditolak." });
    return;
  }
  db.prepare(`UPDATE blood_bags SET status = 'digunakan', digunakan_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`).run(bagId);
  writeAuditLog({
    actor: req.user,
    action: "BAG_USED_CLINICAL",
    entityType: "blood_bag",
    entityId: bag.bag_code,
    statusBefore: bag.status,
    statusAfter: "digunakan",
    notes: "Ditandai telah digunakan untuk transfusi pasien di RS",
  });
  res.json({ message: `Kantong ${bag.bag_code} ditandai telah digunakan.` });
});

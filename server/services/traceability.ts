import { db, withTransaction } from "../db";
import { createNotification, writeAuditLog, type AuthUser } from "../auth";
import {
  EXPIRY_DAYS,
  TRACEABILITY_STAGES,
  splitBloodType,
  type KomponenDarah,
  type TraceabilityStageKey,
} from "../../src/shared/blood";

export function generateBagCode(): string {
  const year = new Date().getFullYear();
  const row = db.prepare(`SELECT COUNT(*) AS cnt FROM blood_bags`).get() as { cnt: number };
  let seq = (row?.cnt ?? 0) + 1;
  while (true) {
    const code = `SLR-${year}-${String(seq).padStart(6, "0")}`;
    const exists = db.prepare(`SELECT 1 FROM blood_bags WHERE bag_code = ?`).get(code);
    if (!exists) return code;
    seq += 1;
  }
}

export function generateDonationNumber(): string {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const suffix = Math.floor(10000 + Math.random() * 90000);
  return `DON-${date}-${suffix}`;
}

export function generateResiNumber(): string {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const suffix = Math.floor(10000 + Math.random() * 90000);
  return `PMI-${date}-${suffix}`;
}

export function addDaysISO(isoDate: string, days: number): string {
  const d = new Date(isoDate);
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

export function getStageMeta(stageKey: TraceabilityStageKey) {
  const found = TRACEABILITY_STAGES.find((s) => s.key === stageKey);
  return found ?? TRACEABILITY_STAGES[0];
}

export function appendTraceabilityLog(params: {
  bagId: number;
  bagCode: string;
  stageKey: TraceabilityStageKey;
  statusBefore: string | null;
  statusAfter: string;
  location: string;
  actor?: AuthUser | null;
  notes?: string;
  evidenceRef?: string;
  occurredAt?: string;
}) {
  const meta = getStageMeta(params.stageKey);
  const occurred = params.occurredAt ?? new Date().toISOString();
  db.prepare(
    `INSERT INTO blood_traceability_logs
      (bag_id, bag_code, stage_key, stage_step, stage_label, status_before, status_after, location, actor_id, actor_name, actor_role, notes, evidence_ref, occurred_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    params.bagId,
    params.bagCode,
    meta.key,
    meta.step,
    meta.label,
    params.statusBefore,
    params.statusAfter,
    params.location,
    params.actor?.id ?? null,
    params.actor?.nama || "Sistem SELARAS+",
    params.actor?.role || "system",
    params.notes ?? "",
    params.evidenceRef ?? "",
    occurred
  );

  writeAuditLog({
    actor: params.actor,
    action: `TRACEABILITY_${meta.key.toUpperCase()}`,
    entityType: "blood_bag",
    entityId: params.bagCode,
    statusBefore: params.statusBefore,
    statusAfter: params.statusAfter,
    notes: params.notes ?? meta.label,
  });
}

export function createBloodBagFromDonation(params: {
  donationId: number;
  donationNumber: string;
  donorId: number;
  pmiUnitId: number;
  golonganDarah: string;
  komponen?: KomponenDarah;
  locationName: string;
  actor: AuthUser;
  collectedAt?: string;
}) {
  return withTransaction(() => {
    const collected = params.collectedAt ?? new Date().toISOString();
    const komponen = params.komponen ?? "WB";
    const bagCode = generateBagCode();
    const { abo, rhesus } = splitBloodType(params.golonganDarah);
    const expiry = addDaysISO(collected, EXPIRY_DAYS[komponen] ?? 35);
    const qrPayload = JSON.stringify({
      type: "SELARAS_BLOOD_BAG",
      bagCode,
      donationNumber: params.donationNumber,
      golonganDarah: params.golonganDarah,
      komponen,
    });

    const res = db
      .prepare(
        `INSERT INTO blood_bags
         (bag_code, donation_id, donation_number, donor_id, pmi_unit_id, qr_payload, golongan_darah, abo, rhesus, komponen_darah, status, current_stage, tanggal_pengambilan, tanggal_kedaluwarsa, catatan)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pengambilan_darah', 2, ?, ?, ?)`
      )
      .run(
        bagCode,
        params.donationId,
        params.donationNumber,
        params.donorId,
        params.pmiUnitId,
        qrPayload,
        params.golonganDarah,
        abo,
        rhesus,
        komponen,
        collected,
        expiry,
        "Pengambilan darah selesai dari sesi wawancara lolos"
      );

    const bagId = Number(res.lastInsertRowid);

    appendTraceabilityLog({
      bagId,
      bagCode,
      stageKey: "donor_terdaftar",
      statusBefore: null,
      statusAfter: "donor_terdaftar",
      location: params.locationName,
      actor: params.actor,
      notes: `Registrasi donor & verifikasi kuesioner (${params.donationNumber})`,
      occurredAt: collected,
    });

    appendTraceabilityLog({
      bagId,
      bagCode,
      stageKey: "pengambilan_darah",
      statusBefore: "donor_terdaftar",
      statusAfter: "pengambilan_darah",
      location: params.locationName,
      actor: params.actor,
      notes: `Kantong darah ${bagCode} diambil (${komponen}, Golongan ${params.golonganDarah})`,
      occurredAt: collected,
    });

    return { bagId, bagCode };
  });
}

export function evaluateTemperatureStatus(temp: number, min: number, max: number): "normal" | "warning" | "critical" {
  if (temp < min - 1.5 || temp > max + 1.5) return "critical";
  if (temp < min || temp > max) return "warning";
  return "normal";
}

export function recordTemperatureReading(params: {
  pmiUnitId: number;
  storageLocationId?: number | null;
  bagId?: number | null;
  distributionId?: number | null;
  temperatureC: number;
  source: "manual" | "simulasi" | "iot_api";
  locationLabel?: string;
  actor?: AuthUser | null;
}) {
  let minT = 2.0;
  let maxT = 6.0;
  let locLabel = params.locationLabel ?? "Unit Penyimpanan Darah";

  if (params.storageLocationId) {
    const loc = db
      .prepare(`SELECT nama, min_temp, max_temp FROM blood_storage_locations WHERE id = ?`)
      .get(params.storageLocationId) as { nama: string; min_temp: number; max_temp: number } | undefined;
    if (loc) {
      minT = loc.min_temp;
      maxT = loc.max_temp;
      locLabel = params.locationLabel ?? loc.nama;
    }
  }

  const status = evaluateTemperatureStatus(params.temperatureC, minT, maxT);
  const now = new Date().toISOString();

  const res = db
    .prepare(
      `INSERT INTO blood_temperature_logs
        (pmi_unit_id, storage_location_id, bag_id, distribution_id, temperature_c, min_threshold, max_threshold, status, source, location_label, measured_at, recorded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      params.pmiUnitId,
      params.storageLocationId ?? null,
      params.bagId ?? null,
      params.distributionId ?? null,
      params.temperatureC,
      minT,
      maxT,
      status,
      params.source,
      locLabel,
      now,
      params.actor?.id ?? null
    );

  if (status !== "normal") {
    createNotification({
      targetRole: "petugas",
      pmiUnitId: params.pmiUnitId,
      category: "suhu",
      title: `Peringatan Suhu Cold Chain (${status.toUpperCase()})`,
      message: `${locLabel} mencatat suhu ${params.temperatureC.toFixed(1)}°C (batas standar ${minT}°C s.d. ${maxT}°C). Sumber: ${params.source}.`,
      link: "/cold-chain",
    });
  }

  return { id: Number(res.lastInsertRowid), status, minT, maxT, locationLabel: locLabel, measuredAt: now };
}

export function getComputedInventoryMatrix(pmiUnitId?: number | null) {
  const where = pmiUnitId ? `WHERE b.pmi_unit_id = ?` : "";
  const params = pmiUnitId ? [pmiUnitId] : [];
  return db
    .prepare(
      `SELECT
         b.pmi_unit_id,
         p.nama AS pmi_unit_name,
         b.golongan_darah,
         b.rhesus,
         b.komponen_darah,
         SUM(CASE WHEN b.status = 'darah_tersedia' AND datetime(b.tanggal_kedaluwarsa) > datetime('now') THEN 1 ELSE 0 END) AS tersedia,
         SUM(CASE WHEN b.status IN ('pengambilan_darah', 'pemeriksaan_lab', 'pengolahan_komponen', 'penyimpanan') THEN 1 ELSE 0 END) AS dalam_proses,
         SUM(CASE WHEN b.status IN ('persiapan_distribusi', 'pengiriman', 'penerimaan_rs', 'digunakan') THEN 1 ELSE 0 END) AS terdistribusi,
         SUM(CASE WHEN b.status = 'karantina' THEN 1 ELSE 0 END) AS karantina,
         SUM(CASE WHEN b.status = 'rusak' THEN 1 ELSE 0 END) AS rusak,
         SUM(CASE WHEN b.status = 'kedaluwarsa' OR (b.status = 'darah_tersedia' AND datetime(b.tanggal_kedaluwarsa) <= datetime('now')) THEN 1 ELSE 0 END) AS kedaluwarsa,
         SUM(CASE WHEN b.status = 'darah_tersedia' AND datetime(b.tanggal_kedaluwarsa) > datetime('now') AND datetime(b.tanggal_kedaluwarsa) <= datetime('now', '+7 days') THEN 1 ELSE 0 END) AS mendekati_kedaluwarsa
       FROM blood_bags b
       JOIN pmi_units p ON p.id = b.pmi_unit_id
       ${where}
       GROUP BY b.pmi_unit_id, b.golongan_darah, b.komponen_darah
       ORDER BY p.nama ASC, b.golongan_darah ASC, b.komponen_darah ASC`
    )
    .all(...params);
}

export function checkAndNotifyCriticalStock(pmiUnitId: number, golonganDarah: string, komponenDarah: string) {
  const countRow = db
    .prepare(
      `SELECT COUNT(*) AS tersedia
       FROM blood_bags
       WHERE pmi_unit_id = ? AND golongan_darah = ? AND komponen_darah = ?
         AND status = 'darah_tersedia' AND datetime(tanggal_kedaluwarsa) > datetime('now')`
    )
    .get(pmiUnitId, golonganDarah, komponenDarah) as { tersedia: number };

  const minRow = db
    .prepare(
      `SELECT min_qty FROM minimum_stock_levels
       WHERE pmi_unit_id = ? AND golongan_darah = ? AND komponen_darah = ?`
    )
    .get(pmiUnitId, golonganDarah, komponenDarah) as { min_qty: number } | undefined;

  const threshold = minRow?.min_qty ?? 3;
  if (countRow.tersedia < threshold) {
    createNotification({
      targetRole: "petugas",
      pmiUnitId,
      category: "stok_kritis",
      title: `Stok Kritis: ${golonganDarah} (${komponenDarah})`,
      message: `Stok tersedia tersisa ${countRow.tersedia} kantong (ambang batas minimum: ${threshold} kantong).`,
      link: "/inventaris",
    });
  }
}

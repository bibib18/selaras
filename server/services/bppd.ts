import crypto from "crypto";
import { db, withTransaction } from "../db";
import { createNotification, writeAuditLog, type AuthUser } from "../auth";

const WEBHOOK_SECRET =
  process.env.PAYMENT_WEBHOOK_SECRET ||
  process.env.MIDTRANS_SERVER_KEY ||
  process.env.XENDIT_CALLBACK_TOKEN ||
  "selaras-local-webhook-secret";

export function signWebhookPayload(rawPayload: string): string {
  return crypto.createHmac("sha256", WEBHOOK_SECRET).update(rawPayload).digest("hex");
}

export function verifyWebhookSignature(rawPayload: string, signatureHeader: string | undefined): boolean {
  if (!signatureHeader) return false;
  const expected = signWebhookPayload(rawPayload);
  const actualBuf = Buffer.from(signatureHeader.trim());
  const expectedBuf = Buffer.from(expected);
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function generateInvoiceNumber(): string {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const row = db.prepare(`SELECT COUNT(*) AS cnt FROM bppd_invoices`).get() as { cnt: number };
  return `INV-BPPD-${date}-${String((row?.cnt ?? 0) + 1).padStart(4, "0")}`;
}

export function generatePaymentRef(): string {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const suffix = Math.floor(100000 + Math.random() * 900000);
  return `PAY-${date}-${suffix}`;
}

export function getActiveTariffSnapshot(pmiUnitId: number, komponenDarah: string) {
  const unitSpecific = db
    .prepare(
      `SELECT id, nama_komponen_biaya, nominal, keterangan
       FROM bppd_tariffs
       WHERE pmi_unit_id = ? AND komponen_darah = ? AND is_active = 1 AND date(berlaku_mulai) <= date('now')
       ORDER BY id ASC`
    )
    .all(pmiUnitId, komponenDarah) as { id: number; nama_komponen_biaya: string; nominal: number; keterangan: string }[];

  const rows =
    unitSpecific.length > 0
      ? unitSpecific
      : (db
          .prepare(
            `SELECT id, nama_komponen_biaya, nominal, keterangan
             FROM bppd_tariffs
             WHERE pmi_unit_id IS NULL AND komponen_darah = ? AND is_active = 1 AND date(berlaku_mulai) <= date('now')
             ORDER BY id ASC`
          )
          .all(komponenDarah) as { id: number; nama_komponen_biaya: string; nominal: number; keterangan: string }[]);

  const totalPerBag = rows.reduce((sum, r) => sum + r.nominal, 0);
  return {
    totalPerBag,
    breakdown: rows.map((r) => ({ nama: r.nama_komponen_biaya, nominal: r.nominal, keterangan: r.keterangan })),
  };
}

export function createInvoiceForRequest(params: {
  requestId: number;
  actor: AuthUser;
  penyesuaian?: number;
  catatanPenyesuaian?: string;
  biayaAdmin?: number;
}) {
  return withTransaction(() => {
    const existing = db
      .prepare(`SELECT id, invoice_number FROM bppd_invoices WHERE request_id = ?`)
      .get(params.requestId) as { id: number; invoice_number: string } | undefined;
    if (existing) return existing;

    const reqRow = db
      .prepare(`SELECT id, request_number, hospital_id, pmi_unit_id FROM blood_requests WHERE id = ?`)
      .get(params.requestId) as
      | { id: number; request_number: string; hospital_id: number; pmi_unit_id: number }
      | undefined;
    if (!reqRow) throw new Error("Permintaan darah tidak ditemukan.");

    const items = db
      .prepare(
        `SELECT golongan_darah, komponen_darah,
                CASE WHEN jumlah_dipenuhi > 0 THEN jumlah_dipenuhi ELSE jumlah_diminta END AS qty
         FROM blood_request_items WHERE request_id = ?`
      )
      .all(params.requestId) as { golongan_darah: string; komponen_darah: string; qty: number }[];

    if (items.length === 0) throw new Error("Item permintaan darah kosong.");

    let subtotal = 0;
    const computedItems = items.map((item) => {
      const snap = getActiveTariffSnapshot(reqRow.pmi_unit_id, item.komponen_darah);
      const lineTotal = snap.totalPerBag * item.qty;
      subtotal += lineTotal;
      return {
        ...item,
        tarifSatuan: snap.totalPerBag,
        breakdownJson: JSON.stringify(snap.breakdown),
        lineTotal,
      };
    });

    const penyesuaian = params.penyesuaian ?? 0;
    const biayaAdmin = params.biayaAdmin ?? 0;
    const totalAmount = Math.max(0, subtotal + penyesuaian + biayaAdmin);
    const invoiceNumber = generateInvoiceNumber();
    const dueDate = new Date(Date.now() + 7 * 86400_000).toISOString();

    const invRes = db
      .prepare(
        `INSERT INTO bppd_invoices
          (invoice_number, request_id, pmi_unit_id, hospital_id, subtotal, penyesuaian, catatan_penyesuaian, biaya_admin, total_amount, status, due_date, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'unpaid', ?, ?)`
      )
      .run(
        invoiceNumber,
        reqRow.id,
        reqRow.pmi_unit_id,
        reqRow.hospital_id,
        subtotal,
        penyesuaian,
        params.catatanPenyesuaian ?? "",
        biayaAdmin,
        totalAmount,
        dueDate,
        params.actor.id
      );

    const invoiceId = Number(invRes.lastInsertRowid);

    const insertItemStmt = db.prepare(
      `INSERT INTO bppd_invoice_items
        (invoice_id, komponen_darah, golongan_darah, qty_kantong, tarif_satuan_snapshot, breakdown_json, line_total)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    for (const ci of computedItems) {
      insertItemStmt.run(
        invoiceId,
        ci.komponen_darah,
        ci.golongan_darah,
        ci.qty,
        ci.tarifSatuan,
        ci.breakdownJson,
        ci.lineTotal
      );
    }

    createNotification({
      targetRole: "rumah_sakit",
      hospitalId: reqRow.hospital_id,
      category: "bppd_tagihan",
      title: `Tagihan BPPD Terbit: ${invoiceNumber}`,
      message: `Tagihan BPPD untuk permintaan ${reqRow.request_number} sebesar Rp ${totalAmount.toLocaleString("id-ID")} telah diterbitkan.`,
      link: "/bppd",
    });

    writeAuditLog({
      actor: params.actor,
      action: "BPPD_INVOICE_CREATED",
      entityType: "bppd_invoice",
      entityId: invoiceNumber,
      statusBefore: null,
      statusAfter: "unpaid",
      notes: `Total tagihan Rp ${totalAmount.toLocaleString("id-ID")} (snapshot tarif tersimpan)`,
    });

    return { id: invoiceId, invoice_number: invoiceNumber };
  });
}

export const STATIC_PAYMENT_CHANNELS: Record<
  "QRIS" | "Virtual Account" | "E-Wallet" | "Transfer Bank",
  { channel: string; instruction: string; holder: string }
> = {
  QRIS: {
    channel: "QRIS Statis SELARAS+",
    instruction: "ID.CO.SELARAS.PMI.010211-STATIS",
    holder: "UTD PMI — BPPD SELARAS+",
  },
  "Virtual Account": {
    channel: "Mandiri Virtual Account",
    instruction: "8809-0020-2600-001",
    holder: "UTD PMI — BPPD SELARAS+",
  },
  "E-Wallet": {
    channel: "GoPay / OVO / DANA",
    instruction: "0811-5555-2026",
    holder: "Bendahara BPPD PMI",
  },
  "Transfer Bank": {
    channel: "BRI Corporate",
    instruction: "0091-01-000889-30-4",
    holder: "UTD PMI — BPPD SELARAS+",
  },
};

export function getPaymentProviderMode(): "static" | "simulation" | "midtrans" | "xendit" {
  const raw = (process.env.PAYMENT_PROVIDER || "").trim().toLowerCase();
  if (raw === "simulation" || raw === "midtrans" || raw === "xendit") {
    return raw;
  }
  return "static";
}

export function initiatePayment(params: {
  invoiceId: number;
  hospitalId: number;
  pmiUnitId?: number | null;
  paymentMethod: "QRIS" | "Virtual Account" | "E-Wallet" | "Transfer Bank";
  paymentChannel: string;
  idempotencyKey: string;
  actor: AuthUser;
}) {
  return withTransaction(() => {
    const existingByIdem = db
      .prepare(`SELECT * FROM payments WHERE idempotency_key = ?`)
      .get(params.idempotencyKey);
    if (existingByIdem) return existingByIdem;

    const inv = db
      .prepare(`SELECT * FROM bppd_invoices WHERE id = ?`)
      .get(params.invoiceId) as
      | { id: number; invoice_number: string; hospital_id: number; pmi_unit_id: number; total_amount: number; status: string }
      | undefined;

    if (!inv) throw new Error("Invoice BPPD tidak ditemukan.");
    if (params.actor.role === "rumah_sakit" && inv.hospital_id !== params.hospitalId) {
      throw new Error("Akses ditolak untuk invoice rumah sakit lain.");
    }
    if (params.actor.role === "petugas" && inv.pmi_unit_id !== params.pmiUnitId) {
      throw new Error("Akses ditolak untuk invoice unit PMI lain.");
    }
    if (inv.status === "settlement") {
      throw new Error("Invoice ini sudah berstatus lunas. Pembayaran ganda dicegah.");
    }

    const provider = getPaymentProviderMode();
    const staticInfo = STATIC_PAYMENT_CHANNELS[params.paymentMethod];

    if (provider === "static") {
      const paymentRef = generatePaymentRef();
      const now = new Date().toISOString();
      const expiresAt = new Date(Date.now() + 24 * 3600_000).toISOString();
      const instruction =
        params.paymentMethod === "Transfer Bank"
          ? `${staticInfo.instruction} (${staticInfo.holder} · Berita: ${inv.invoice_number})`
          : `${staticInfo.instruction} (${staticInfo.holder})`;

      // Close any previous pending attempt if replacing with direct static settlement
      db.prepare(`UPDATE payments SET status = 'expire', updated_at = datetime('now') WHERE invoice_id = ? AND status = 'pending'`).run(inv.id);

      const res = db
        .prepare(
          `INSERT INTO payments
            (payment_ref, invoice_id, hospital_id, provider, payment_method, payment_channel, payment_instruction, amount, status, idempotency_key, is_simulation, settled_at, expires_at, created_by)
           VALUES (?, ?, ?, 'static', ?, ?, ?, ?, 'settlement', ?, 0, ?, ?, ?)`
        )
        .run(
          paymentRef,
          inv.id,
          inv.hospital_id,
          params.paymentMethod,
          params.paymentChannel || staticInfo.channel,
          instruction,
          inv.total_amount,
          params.idempotencyKey,
          now,
          expiresAt,
          params.actor.id
        );

      db.prepare(`UPDATE bppd_invoices SET status = 'settlement', paid_at = ?, updated_at = datetime('now') WHERE id = ?`).run(
        now,
        inv.id
      );

      createNotification({
        targetRole: "rumah_sakit",
        hospitalId: inv.hospital_id,
        category: "pembayaran_berhasil",
        title: `Pembayaran BPPD Lunas: ${inv.invoice_number}`,
        message: `Pembayaran statis (${params.paymentMethod}) referensi ${paymentRef} sebesar Rp ${inv.total_amount.toLocaleString("id-ID")} telah tercatat lunas.`,
        link: "/bppd",
      });
      createNotification({
        targetRole: "petugas",
        pmiUnitId: inv.pmi_unit_id,
        category: "pembayaran_berhasil",
        title: `Pembayaran BPPD Diterima: ${inv.invoice_number}`,
        message: `Tagihan ${inv.invoice_number} (${paymentRef}) telah dikonfirmasi lunas melalui ${params.paymentMethod}.`,
        link: "/bppd",
      });

      writeAuditLog({
        actor: params.actor,
        action: "BPPD_STATIC_PAYMENT_SETTLED",
        entityType: "bppd_invoice",
        entityId: inv.invoice_number,
        statusBefore: inv.status,
        statusAfter: "settlement",
        notes: `Pembayaran statis ${params.paymentMethod} (${paymentRef}) senilai Rp ${inv.total_amount.toLocaleString("id-ID")}`,
      });

      return db.prepare(`SELECT * FROM payments WHERE id = ?`).get(Number(res.lastInsertRowid));
    }

    const activePending = db
      .prepare(
        `SELECT * FROM payments
         WHERE invoice_id = ? AND status = 'pending' AND datetime(expires_at) > datetime('now')
         ORDER BY id DESC LIMIT 1`
      )
      .get(inv.id);
    if (activePending) {
      return activePending;
    }

    const isSimulation = provider === "simulation" ? 1 : 0;
    const paymentRef = generatePaymentRef();
    const expiresAt = new Date(Date.now() + 24 * 3600_000).toISOString();

    let instruction = "";
    if (params.paymentMethod === "QRIS") {
      instruction = `QRIS-SELARAS-${paymentRef}`;
    } else if (params.paymentMethod === "Virtual Account") {
      instruction = `8809${String(inv.id).padStart(4, "0")}${String(Math.floor(10000000 + Math.random() * 89999999))}`;
    } else if (params.paymentMethod === "E-Wallet") {
      instruction = `${params.paymentChannel.toUpperCase()}-PAY-${paymentRef}`;
    } else {
      instruction = `TRF-${params.paymentChannel.toUpperCase()}-0091827364 (Berita: ${inv.invoice_number})`;
    }

    const res = db
      .prepare(
        `INSERT INTO payments
          (payment_ref, invoice_id, hospital_id, provider, payment_method, payment_channel, payment_instruction, amount, status, idempotency_key, is_simulation, expires_at, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`
      )
      .run(
        paymentRef,
        inv.id,
        inv.hospital_id,
        provider,
        params.paymentMethod,
        params.paymentChannel,
        instruction,
        inv.total_amount,
        params.idempotencyKey,
        isSimulation,
        expiresAt,
        params.actor.id
      );

    db.prepare(`UPDATE bppd_invoices SET status = 'pending', updated_at = datetime('now') WHERE id = ?`).run(inv.id);

    writeAuditLog({
      actor: params.actor,
      action: "BPPD_PAYMENT_INITIATED",
      entityType: "payment",
      entityId: paymentRef,
      statusBefore: inv.status,
      statusAfter: "pending",
      notes: `Metode ${params.paymentMethod} (${params.paymentChannel}) senilai Rp ${inv.total_amount.toLocaleString("id-ID")}`,
    });

    return db.prepare(`SELECT * FROM payments WHERE id = ?`).get(Number(res.lastInsertRowid));
  });
}

export function processPaymentWebhook(params: {
  paymentRef: string;
  eventStatus: "pending" | "settlement" | "expire" | "failed";
  rawPayload: string;
  signatureValid: boolean;
  provider: string;
}) {
  return withTransaction(() => {
    const payment = db
      .prepare(`SELECT * FROM payments WHERE payment_ref = ?`)
      .get(params.paymentRef) as
      | { id: number; invoice_id: number; hospital_id: number; amount: number; status: string; payment_ref: string }
      | undefined;

    if (!payment) {
      db.prepare(
        `INSERT INTO payment_webhook_logs (payment_ref, invoice_id, provider, event_type, signature_valid, payload_json, processed_status)
         VALUES (?, NULL, ?, ?, ?, ?, 'ignored_not_found')`
      ).run(params.paymentRef, params.provider, params.eventStatus, params.signatureValid ? 1 : 0, params.rawPayload);
      throw new Error("Referensi pembayaran tidak ditemukan.");
    }

    if (!params.signatureValid) {
      db.prepare(
        `INSERT INTO payment_webhook_logs (payment_ref, invoice_id, provider, event_type, signature_valid, payload_json, processed_status)
         VALUES (?, ?, ?, ?, 0, ?, 'rejected_invalid_signature')`
      ).run(params.paymentRef, payment.invoice_id, params.provider, params.eventStatus, params.rawPayload);
      throw new Error("Signature webhook tidak valid.");
    }

    if (payment.status === "settlement") {
      db.prepare(
        `INSERT INTO payment_webhook_logs (payment_ref, invoice_id, provider, event_type, signature_valid, payload_json, processed_status)
         VALUES (?, ?, ?, ?, 1, ?, 'idempotent_already_settled')`
      ).run(params.paymentRef, payment.invoice_id, params.provider, params.eventStatus, params.rawPayload);
      return { alreadySettled: true, status: "settlement" };
    }

    const now = new Date().toISOString();
    const settledAt = params.eventStatus === "settlement" ? now : null;
    const invoiceStatus =
      params.eventStatus === "settlement"
        ? "settlement"
        : params.eventStatus === "expire"
          ? "expired"
          : params.eventStatus === "failed"
            ? "failed"
            : "pending";

    db.prepare(
      `UPDATE payments SET status = ?, settled_at = COALESCE(?, settled_at), updated_at = datetime('now') WHERE id = ?`
    ).run(params.eventStatus, settledAt, payment.id);

    db.prepare(
      `UPDATE bppd_invoices SET status = ?, paid_at = COALESCE(?, paid_at), updated_at = datetime('now') WHERE id = ?`
    ).run(invoiceStatus, settledAt, payment.invoice_id);

    db.prepare(
      `INSERT INTO payment_webhook_logs (payment_ref, invoice_id, provider, event_type, signature_valid, payload_json, processed_status)
       VALUES (?, ?, ?, ?, 1, ?, 'processed')`
    ).run(params.paymentRef, payment.invoice_id, params.provider, params.eventStatus, params.rawPayload);

    const inv = db
      .prepare(`SELECT invoice_number, pmi_unit_id, hospital_id FROM bppd_invoices WHERE id = ?`)
      .get(payment.invoice_id) as { invoice_number: string; pmi_unit_id: number; hospital_id: number };

    if (params.eventStatus === "settlement") {
      createNotification({
        targetRole: "rumah_sakit",
        hospitalId: inv.hospital_id,
        category: "pembayaran_berhasil",
        title: `Pembayaran BPPD Lunas: ${inv.invoice_number}`,
        message: `Pembayaran referensi ${payment.payment_ref} sebesar Rp ${payment.amount.toLocaleString("id-ID")} telah terverifikasi.`,
        link: "/bppd",
      });
      createNotification({
        targetRole: "petugas",
        pmiUnitId: inv.pmi_unit_id,
        category: "pembayaran_berhasil",
        title: `Pembayaran BPPD Diterima: ${inv.invoice_number}`,
        message: `Pembayaran ${payment.payment_ref} dari RS telah berstatus settlement.`,
        link: "/bppd",
      });
    } else if (params.eventStatus === "failed" || params.eventStatus === "expire") {
      createNotification({
        targetRole: "rumah_sakit",
        hospitalId: inv.hospital_id,
        category: "pembayaran_gagal",
        title: `Pembayaran BPPD ${params.eventStatus === "expire" ? "Kedaluwarsa" : "Gagal"}: ${inv.invoice_number}`,
        message: `Transaksi ${payment.payment_ref} berstatus ${params.eventStatus}. Silakan buat instruksi pembayaran baru.`,
        link: "/bppd",
      });
    }

    writeAuditLog({
      actor: null,
      action: `BPPD_WEBHOOK_${params.eventStatus.toUpperCase()}`,
      entityType: "bppd_invoice",
      entityId: inv.invoice_number,
      statusBefore: payment.status,
      statusAfter: invoiceStatus,
      notes: `Webhook ${params.provider} terverifikasi untuk ${payment.payment_ref}`,
    });

    return { alreadySettled: false, status: invoiceStatus };
  });
}

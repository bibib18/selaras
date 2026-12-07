<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;

class BppdService
{
    public const STATIC_PAYMENT_CHANNELS = [
        'QRIS' => [
            'channel' => 'QRIS Statis SELARAS+',
            'instruction' => 'ID.CO.SELARAS.PMI.010211-STATIS',
            'holder' => 'UTD PMI – BPPD SELARAS+',
        ],
        'Virtual Account' => [
            'channel' => 'Mandiri Virtual Account',
            'instruction' => '8809-0020-2600-001',
            'holder' => 'UTD PMI – BPPD SELARAS+',
        ],
        'E-Wallet' => [
            'channel' => 'GoPay / OVO / DANA',
            'instruction' => '0811-5555-2026',
            'holder' => 'Bendahara BPPD PMI',
        ],
        'Transfer Bank' => [
            'channel' => 'BRI Corporate',
            'instruction' => '0091-01-000889-30-4',
            'holder' => 'UTD PMI – BPPD SELARAS+',
        ],
    ];

    public function __construct(private AuthService $authService)
    {
    }

    private function getWebhookSecret(): string
    {
        return (string) config('selaras.payment_webhook_secret', 'selaras-local-webhook-secret');
    }

    public function signWebhookPayload(string $rawPayload): string
    {
        return hash_hmac('sha256', $rawPayload, $this->getWebhookSecret());
    }

    public function verifyWebhookSignature(string $rawPayload, ?string $signatureHeader): bool
    {
        if (!$signatureHeader) {
            return false;
        }
        $expected = $this->signWebhookPayload($rawPayload);
        return hash_equals($expected, trim($signatureHeader));
    }

    public function generateInvoiceNumber(): string
    {
        $date = date('Ymd');
        $row = DB::selectOne('SELECT COUNT(*) AS cnt FROM bppd_invoices');
        $seq = ((int) ($row->cnt ?? 0)) + 1;
        return sprintf('INV-BPPD-%s-%04d', $date, $seq);
    }

    public function generatePaymentRef(): string
    {
        $date = date('Ymd');
        $suffix = random_int(100000, 999999);
        return "PAY-{$date}-{$suffix}";
    }

    public function getActiveTariffSnapshot(int $pmiUnitId, string $komponenDarah): array
    {
        $rows = DB::select(
            "SELECT id, nama_komponen_biaya, nominal, keterangan
             FROM bppd_tariffs
             WHERE pmi_unit_id = ? AND komponen_darah = ? AND is_active = 1 AND date(berlaku_mulai) <= date('now')
             ORDER BY id ASC",
            [$pmiUnitId, $komponenDarah]
        );

        if (count($rows) === 0) {
            $rows = DB::select(
                "SELECT id, nama_komponen_biaya, nominal, keterangan
                 FROM bppd_tariffs
                 WHERE pmi_unit_id IS NULL AND komponen_darah = ? AND is_active = 1 AND date(berlaku_mulai) <= date('now')
                 ORDER BY id ASC",
                [$komponenDarah]
            );
        }

        $totalPerBag = 0;
        $breakdown = [];
        foreach ($rows as $r) {
            $totalPerBag += (int) $r->nominal;
            $breakdown[] = [
                'nama' => $r->nama_komponen_biaya,
                'nominal' => (int) $r->nominal,
                'keterangan' => $r->keterangan,
            ];
        }

        return [
            'totalPerBag' => $totalPerBag,
            'breakdown' => $breakdown,
        ];
    }

    public function createInvoiceForRequest(array $params): array
    {
        return DB::transaction(function () use ($params) {
            $requestId = (int) $params['requestId'];
            $actor = $params['actor'];

            $existing = DB::selectOne('SELECT id, invoice_number FROM bppd_invoices WHERE request_id = ?', [$requestId]);
            if ($existing) {
                return ['id' => (int) $existing->id, 'invoice_number' => $existing->invoice_number];
            }

            $reqRow = DB::selectOne('SELECT id, request_number, hospital_id, pmi_unit_id FROM blood_requests WHERE id = ?', [$requestId]);
            if (!$reqRow) {
                throw new \RuntimeException('Permintaan darah tidak ditemukan.');
            }

            $items = DB::select(
                'SELECT golongan_darah, komponen_darah,
                        CASE WHEN jumlah_dipenuhi > 0 THEN jumlah_dipenuhi ELSE jumlah_diminta END AS qty
                 FROM blood_request_items WHERE request_id = ?',
                [$requestId]
            );

            if (count($items) === 0) {
                throw new \RuntimeException('Item permintaan darah kosong.');
            }

            $subtotal = 0;
            $computedItems = [];
            foreach ($items as $item) {
                $snap = $this->getActiveTariffSnapshot((int) $reqRow->pmi_unit_id, $item->komponen_darah);
                $lineTotal = $snap['totalPerBag'] * (int) $item->qty;
                $subtotal += $lineTotal;
                $computedItems[] = [
                    'komponen_darah' => $item->komponen_darah,
                    'golongan_darah' => $item->golongan_darah,
                    'qty' => (int) $item->qty,
                    'tarifSatuan' => $snap['totalPerBag'],
                    'breakdownJson' => json_encode($snap['breakdown'], JSON_UNESCAPED_SLASHES),
                    'lineTotal' => $lineTotal,
                ];
            }

            $penyesuaian = (int) ($params['penyesuaian'] ?? 0);
            $biayaAdmin = (int) ($params['biayaAdmin'] ?? 0);
            $totalAmount = max(0, $subtotal + $penyesuaian + $biayaAdmin);
            $invoiceNumber = $this->generateInvoiceNumber();
            $dueDate = now()->addDays(7)->toIso8601String();

            DB::insert(
                "INSERT INTO bppd_invoices
                 (invoice_number, request_id, pmi_unit_id, hospital_id, subtotal, penyesuaian, catatan_penyesuaian, biaya_admin, total_amount, status, due_date, created_by)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'unpaid', ?, ?)",
                [
                    $invoiceNumber,
                    (int) $reqRow->id,
                    (int) $reqRow->pmi_unit_id,
                    (int) $reqRow->hospital_id,
                    $subtotal,
                    $penyesuaian,
                    $params['catatanPenyesuaian'] ?? '',
                    $biayaAdmin,
                    $totalAmount,
                    $dueDate,
                    $actor['id'],
                ]
            );

            $invoiceId = (int) DB::getPdo()->lastInsertId();

            foreach ($computedItems as $ci) {
                DB::insert(
                    'INSERT INTO bppd_invoice_items
                     (invoice_id, komponen_darah, golongan_darah, qty_kantong, tarif_satuan_snapshot, breakdown_json, line_total)
                     VALUES (?, ?, ?, ?, ?, ?, ?)',
                    [
                        $invoiceId,
                        $ci['komponen_darah'],
                        $ci['golongan_darah'],
                        $ci['qty'],
                        $ci['tarifSatuan'],
                        $ci['breakdownJson'],
                        $ci['lineTotal'],
                    ]
                );
            }

            $formattedTotal = number_format($totalAmount, 0, ',', '.');
            $this->authService->createNotification([
                'targetRole' => 'rumah_sakit',
                'hospitalId' => (int) $reqRow->hospital_id,
                'category' => 'bppd_tagihan',
                'title' => "Tagihan BPPD Terbit: {$invoiceNumber}",
                'message' => "Tagihan BPPD untuk permintaan {$reqRow->request_number} sebesar Rp {$formattedTotal} telah diterbitkan.",
                'link' => '/bppd',
            ]);

            $this->authService->writeAuditLog([
                'actor' => $actor,
                'action' => 'BPPD_INVOICE_CREATED',
                'entityType' => 'bppd_invoice',
                'entityId' => $invoiceNumber,
                'statusBefore' => null,
                'statusAfter' => 'unpaid',
                'notes' => "Total tagihan Rp {$formattedTotal} (snapshot tarif tersimpan)",
            ]);

            return ['id' => $invoiceId, 'invoice_number' => $invoiceNumber];
        });
    }

    public function getPaymentProviderMode(): string
    {
        $raw = strtolower(trim((string) config('selaras.payment_provider', 'static')));
        if (in_array($raw, ['simulation', 'midtrans', 'xendit'], true)) {
            return $raw;
        }
        return 'static';
    }

    public function initiatePayment(array $params)
    {
        return DB::transaction(function () use ($params) {
            $existingByIdem = DB::selectOne('SELECT * FROM payments WHERE idempotency_key = ?', [$params['idempotencyKey']]);
            if ($existingByIdem) {
                return $existingByIdem;
            }

            $inv = DB::selectOne('SELECT * FROM bppd_invoices WHERE id = ?', [$params['invoiceId']]);
            if (!$inv) {
                throw new \RuntimeException('Invoice BPPD tidak ditemukan.');
            }

            $actor = $params['actor'];
            if ($actor['role'] === 'rumah_sakit' && (int) $inv->hospital_id !== (int) $params['hospitalId']) {
                throw new \RuntimeException('Akses ditolak untuk invoice rumah sakit lain.');
            }
            if ($actor['role'] === 'petugas' && (int) $inv->pmi_unit_id !== (int) ($params['pmiUnitId'] ?? 0)) {
                throw new \RuntimeException('Akses ditolak untuk invoice unit PMI lain.');
            }
            if ($inv->status === 'settlement') {
                throw new \RuntimeException('Invoice ini sudah berstatus lunas. Pembayaran ganda dicegah.');
            }

            $provider = $this->getPaymentProviderMode();
            $method = $params['paymentMethod'];
            $staticInfo = self::STATIC_PAYMENT_CHANNELS[$method] ?? self::STATIC_PAYMENT_CHANNELS['Virtual Account'];

            if ($provider === 'static') {
                $paymentRef = $this->generatePaymentRef();
                $now = now()->toIso8601String();
                $expiresAt = now()->addDay()->toIso8601String();
                $instruction = $method === 'Transfer Bank'
                    ? "{$staticInfo['instruction']} ({$staticInfo['holder']}) · Berita: {$inv->invoice_number}"
                    : "{$staticInfo['instruction']} ({$staticInfo['holder']})";

                DB::update("UPDATE payments SET status = 'expire', updated_at = datetime('now') WHERE invoice_id = ? AND status = 'pending'", [$inv->id]);

                DB::insert(
                    "INSERT INTO payments
                     (payment_ref, invoice_id, hospital_id, provider, payment_method, payment_channel, payment_instruction, amount, status, idempotency_key, is_simulation, settled_at, expires_at, created_by)
                     VALUES (?, ?, ?, 'static', ?, ?, ?, ?, 'settlement', ?, 0, ?, ?, ?)",
                    [
                        $paymentRef,
                        $inv->id,
                        $inv->hospital_id,
                        $method,
                        $params['paymentChannel'] ?: $staticInfo['channel'],
                        $instruction,
                        $inv->total_amount,
                        $params['idempotencyKey'],
                        $now,
                        $expiresAt,
                        $actor['id'],
                    ]
                );
                $paymentId = (int) DB::getPdo()->lastInsertId();

                DB::update("UPDATE bppd_invoices SET status = 'settlement', paid_at = ?, updated_at = datetime('now') WHERE id = ?", [$now, $inv->id]);

                $formattedTotal = number_format((int) $inv->total_amount, 0, ',', '.');
                $this->authService->createNotification([
                    'targetRole' => 'rumah_sakit',
                    'hospitalId' => $inv->hospital_id,
                    'category' => 'pembayaran_berhasil',
                    'title' => "Pembayaran BPPD Lunas: {$inv->invoice_number}",
                    'message' => "Pembayaran statis ({$method}) referensi {$paymentRef} sebesar Rp {$formattedTotal} telah tercatat lunas.",
                    'link' => '/bppd',
                ]);
                $this->authService->createNotification([
                    'targetRole' => 'petugas',
                    'pmiUnitId' => $inv->pmi_unit_id,
                    'category' => 'pembayaran_berhasil',
                    'title' => "Pembayaran BPPD Diterima: {$inv->invoice_number}",
                    'message' => "Tagihan {$inv->invoice_number} ({$paymentRef}) telah dikonfirmasi lunas melalui {$method}.",
                    'link' => '/bppd',
                ]);
                $this->authService->writeAuditLog([
                    'actor' => $actor,
                    'action' => 'BPPD_STATIC_PAYMENT_SETTLED',
                    'entityType' => 'bppd_invoice',
                    'entityId' => $inv->invoice_number,
                    'statusBefore' => $inv->status,
                    'statusAfter' => 'settlement',
                    'notes' => "Pembayaran statis {$method} ({$paymentRef}) senilai Rp {$formattedTotal}",
                ]);

                return DB::selectOne('SELECT * FROM payments WHERE id = ?', [$paymentId]);
            }

            $activePending = DB::selectOne(
                "SELECT * FROM payments
                 WHERE invoice_id = ? AND status = 'pending' AND datetime(expires_at) > datetime('now')
                 ORDER BY id DESC LIMIT 1",
                [$inv->id]
            );
            if ($activePending) {
                return $activePending;
            }

            $isSimulation = $provider === 'simulation' ? 1 : 0;
            $paymentRef = $this->generatePaymentRef();
            $expiresAt = now()->addDay()->toIso8601String();
            $channel = $params['paymentChannel'];

            if ($method === 'QRIS') {
                $instruction = "QRIS-SELARAS-{$paymentRef}";
            } elseif ($method === 'Virtual Account') {
                $instruction = '8809' . str_pad((string) $inv->id, 4, '0', STR_PAD_LEFT) . (string) random_int(10000000, 99999999);
            } elseif ($method === 'E-Wallet') {
                $instruction = strtoupper($channel) . "-PAY-{$paymentRef}";
            } else {
                $instruction = 'TRF-' . strtoupper($channel) . "-0091827364 (Berita: {$inv->invoice_number})";
            }

            DB::insert(
                "INSERT INTO payments
                 (payment_ref, invoice_id, hospital_id, provider, payment_method, payment_channel, payment_instruction, amount, status, idempotency_key, is_simulation, expires_at, created_by)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)",
                [
                    $paymentRef,
                    $inv->id,
                    $inv->hospital_id,
                    $provider,
                    $method,
                    $channel,
                    $instruction,
                    $inv->total_amount,
                    $params['idempotencyKey'],
                    $isSimulation,
                    $expiresAt,
                    $actor['id'],
                ]
            );
            $paymentId = (int) DB::getPdo()->lastInsertId();

            DB::update("UPDATE bppd_invoices SET status = 'pending', updated_at = datetime('now') WHERE id = ?", [$inv->id]);

            $formattedTotal = number_format((int) $inv->total_amount, 0, ',', '.');
            $this->authService->writeAuditLog([
                'actor' => $actor,
                'action' => 'BPPD_PAYMENT_INITIATED',
                'entityType' => 'payment',
                'entityId' => $paymentRef,
                'statusBefore' => $inv->status,
                'statusAfter' => 'pending',
                'notes' => "Metode {$method} ({$channel}) senilai Rp {$formattedTotal}",
            ]);

            return DB::selectOne('SELECT * FROM payments WHERE id = ?', [$paymentId]);
        });
    }

    public function processPaymentWebhook(array $params): array
    {
        return DB::transaction(function () use ($params) {
            $payment = DB::selectOne('SELECT * FROM payments WHERE payment_ref = ?', [$params['paymentRef']]);

            if (!$payment) {
                DB::insert(
                    "INSERT INTO payment_webhook_logs (payment_ref, invoice_id, provider, event_type, signature_valid, payload_json, processed_status)
                     VALUES (?, NULL, ?, ?, ?, ?, 'ignored_not_found')",
                    [$params['paymentRef'], $params['provider'], $params['eventStatus'], $params['signatureValid'] ? 1 : 0, $params['rawPayload']]
                );
                throw new \RuntimeException('Referensi pembayaran tidak ditemukan.');
            }

            if (!$params['signatureValid']) {
                DB::insert(
                    "INSERT INTO payment_webhook_logs (payment_ref, invoice_id, provider, event_type, signature_valid, payload_json, processed_status)
                     VALUES (?, ?, ?, ?, 0, ?, 'rejected_invalid_signature')",
                    [$params['paymentRef'], $payment->invoice_id, $params['provider'], $params['eventStatus'], $params['rawPayload']]
                );
                throw new \RuntimeException('Signature webhook tidak valid.');
            }

            if ($payment->status === 'settlement') {
                DB::insert(
                    "INSERT INTO payment_webhook_logs (payment_ref, invoice_id, provider, event_type, signature_valid, payload_json, processed_status)
                     VALUES (?, ?, ?, ?, 1, ?, 'idempotent_already_settled')",
                    [$params['paymentRef'], $payment->invoice_id, $params['provider'], $params['eventStatus'], $params['rawPayload']]
                );
                return ['alreadySettled' => true, 'status' => 'settlement'];
            }

            $now = now()->toIso8601String();
            $eventStatus = $params['eventStatus'];
            $settledAt = $eventStatus === 'settlement' ? $now : null;
            $invoiceStatus = match ($eventStatus) {
                'settlement' => 'settlement',
                'expire' => 'expired',
                'failed' => 'failed',
                default => 'pending',
            };

            DB::update(
                "UPDATE payments SET status = ?, settled_at = COALESCE(?, settled_at), updated_at = datetime('now') WHERE id = ?",
                [$eventStatus, $settledAt, $payment->id]
            );
            DB::update(
                "UPDATE bppd_invoices SET status = ?, paid_at = COALESCE(?, paid_at), updated_at = datetime('now') WHERE id = ?",
                [$invoiceStatus, $settledAt, $payment->invoice_id]
            );
            DB::insert(
                "INSERT INTO payment_webhook_logs (payment_ref, invoice_id, provider, event_type, signature_valid, payload_json, processed_status)
                 VALUES (?, ?, ?, ?, 1, ?, 'processed')",
                [$params['paymentRef'], $payment->invoice_id, $params['provider'], $eventStatus, $params['rawPayload']]
            );

            $inv = DB::selectOne('SELECT invoice_number, pmi_unit_id, hospital_id FROM bppd_invoices WHERE id = ?', [$payment->invoice_id]);
            $formattedAmount = number_format((int) $payment->amount, 0, ',', '.');

            if ($eventStatus === 'settlement') {
                $this->authService->createNotification([
                    'targetRole' => 'rumah_sakit',
                    'hospitalId' => $inv->hospital_id,
                    'category' => 'pembayaran_berhasil',
                    'title' => "Pembayaran BPPD Lunas: {$inv->invoice_number}",
                    'message' => "Pembayaran referensi {$payment->payment_ref} sebesar Rp {$formattedAmount} telah terverifikasi.",
                    'link' => '/bppd',
                ]);
                $this->authService->createNotification([
                    'targetRole' => 'petugas',
                    'pmiUnitId' => $inv->pmi_unit_id,
                    'category' => 'pembayaran_berhasil',
                    'title' => "Pembayaran BPPD Diterima: {$inv->invoice_number}",
                    'message' => "Pembayaran {$payment->payment_ref} dari RS telah berstatus settlement.",
                    'link' => '/bppd',
                ]);
            } elseif (in_array($eventStatus, ['failed', 'expire'], true)) {
                $label = $eventStatus === 'expire' ? 'Kedaluwarsa' : 'Gagal';
                $this->authService->createNotification([
                    'targetRole' => 'rumah_sakit',
                    'hospitalId' => $inv->hospital_id,
                    'category' => 'pembayaran_gagal',
                    'title' => "Pembayaran BPPD {$label}: {$inv->invoice_number}",
                    'message' => "Transaksi {$payment->payment_ref} berstatus {$eventStatus}. Silakan buat instruksi pembayaran baru.",
                    'link' => '/bppd',
                ]);
            }

            $this->authService->writeAuditLog([
                'actor' => null,
                'action' => 'BPPD_WEBHOOK_' . strtoupper($eventStatus),
                'entityType' => 'bppd_invoice',
                'entityId' => $inv->invoice_number,
                'statusBefore' => $payment->status,
                'statusAfter' => $invoiceStatus,
                'notes' => "Webhook {$params['provider']} terverifikasi untuk {$payment->payment_ref}",
            ]);

            return ['alreadySettled' => false, 'status' => $invoiceStatus];
        });
    }
}

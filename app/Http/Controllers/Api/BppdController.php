<?php

namespace App\Http\Controllers\Api;

use App\Services\AuthService;
use App\Services\BppdService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;

class BppdController
{
    public function __construct(
        private AuthService $authService,
        private BppdService $bppdService
    ) {
    }

    public function listTariffs(): JsonResponse
    {
        $tariffs = DB::select(
            'SELECT t.*, p.nama AS pmi_unit_name
             FROM bppd_tariffs t LEFT JOIN pmi_units p ON p.id = t.pmi_unit_id
             ORDER BY t.komponen_darah ASC, t.id ASC'
        );
        return response()->json(['tariffs' => $tariffs]);
    }

    public function createTariff(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $validator = Validator::make($request->all(), [
            'komponen_darah' => 'required|string|min:2',
            'nama_komponen_biaya' => 'required|string|min:3',
            'nominal' => 'required|integer|min:0',
            'berlaku_mulai' => 'required|string|min:8',
            'keterangan' => 'nullable|string',
            'pmi_unit_id' => 'nullable|integer',
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => $validator->errors()->first()], 400);
        }

        $d = $request->all();
        $unitId = $user['role'] === 'petugas' ? $user['pmi_unit_id'] : ($d['pmi_unit_id'] ?? null);

        DB::insert(
            'INSERT INTO bppd_tariffs (pmi_unit_id, komponen_darah, nama_komponen_biaya, nominal, berlaku_mulai, is_active, keterangan, updated_by)
             VALUES (?, ?, ?, ?, ?, 1, ?, ?)',
            [$unitId, $d['komponen_darah'], trim((string) $d['nama_komponen_biaya']), (int) $d['nominal'], $d['berlaku_mulai'], $d['keterangan'] ?? '', $user['id']]
        );
        $tariffId = (int) DB::getPdo()->lastInsertId();

        $formatted = number_format((int) $d['nominal'], 0, ',', '.');
        $this->authService->writeAuditLog([
            'actor' => $user,
            'action' => 'BPPD_TARIFF_CREATED',
            'entityType' => 'bppd_tariff',
            'entityId' => $tariffId,
            'notes' => "{$d['komponen_darah']} - {$d['nama_komponen_biaya']}: Rp {$formatted}",
        ]);

        return response()->json(['id' => $tariffId, 'message' => 'Komponen tarif BPPD ditambahkan.'], 201);
    }

    public function updateTariff(Request $request, int $id): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $validator = Validator::make($request->all(), [
            'nominal' => 'required|integer|min:0',
            'is_active' => 'required|boolean',
            'keterangan' => 'nullable|string',
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => 'Input pembaruan tarif tidak valid.'], 400);
        }

        $d = $request->all();
        DB::update(
            "UPDATE bppd_tariffs SET nominal = ?, is_active = ?, keterangan = COALESCE(?, keterangan), updated_by = ?, updated_at = datetime('now') WHERE id = ?",
            [(int) $d['nominal'], $d['is_active'] ? 1 : 0, $d['keterangan'] ?? null, $user['id'], $id]
        );

        $formatted = number_format((int) $d['nominal'], 0, ',', '.');
        $this->authService->writeAuditLog([
            'actor' => $user,
            'action' => 'BPPD_TARIFF_UPDATED',
            'entityType' => 'bppd_tariff',
            'entityId' => $id,
            'notes' => "Nominal baru Rp {$formatted} (invoice lama tetap memakai snapshot tarif)",
        ]);

        return response()->json(['message' => 'Tarif BPPD diperbarui. Invoice lama tidak berubah karena menggunakan snapshot.']);
    }

    public function listInvoices(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $conditions = [];
        $params = [];

        if ($user['role'] === 'rumah_sakit') {
            $conditions[] = 'i.hospital_id = ?';
            $params[] = $user['hospital_id'];
        } elseif ($user['role'] === 'petugas') {
            $conditions[] = 'i.pmi_unit_id = ?';
            $params[] = $user['pmi_unit_id'];
        } elseif ($user['role'] === 'pendonor') {
            return response()->json(['error' => 'Akses ditolak.'], 403);
        }

        $where = count($conditions) > 0 ? 'WHERE ' . implode(' AND ', $conditions) : '';
        $invoices = DB::select(
            "SELECT i.*, r.request_number, r.penjamin, r.no_sep_bpjs, h.nama AS hospital_name, h.alamat AS hospital_alamat,
                    p.nama AS pmi_unit_name, p.alamat AS pmi_unit_alamat
             FROM bppd_invoices i
             JOIN blood_requests r ON r.id = i.request_id
             JOIN hospitals h ON h.id = i.hospital_id
             JOIN pmi_units p ON p.id = i.pmi_unit_id
             {$where}
             ORDER BY i.created_at DESC",
            $params
        );

        $enriched = array_map(function ($inv) {
            $arr = (array) $inv;
            $arr['items'] = DB::select('SELECT * FROM bppd_invoice_items WHERE invoice_id = ?', [$inv->id]);
            $arr['payments'] = DB::select('SELECT * FROM payments WHERE invoice_id = ? ORDER BY created_at DESC', [$inv->id]);
            $arr['webhookLogs'] = DB::select('SELECT * FROM payment_webhook_logs WHERE invoice_id = ? ORDER BY received_at DESC LIMIT 5', [$inv->id]);
            return $arr;
        }, $invoices);

        return response()->json([
            'paymentMode' => $this->bppdService->getPaymentProviderMode(),
            'invoices' => $enriched,
        ]);
    }

    public function payInvoice(Request $request, int $id): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $validator = Validator::make($request->all(), [
            'payment_method' => 'required|in:QRIS,Virtual Account,E-Wallet,Transfer Bank',
            'payment_channel' => 'required|string|min:2',
            'idempotency_key' => 'required|string|min:8',
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => $validator->errors()->first()], 400);
        }

        try {
            $payment = $this->bppdService->initiatePayment([
                'invoiceId' => $id,
                'hospitalId' => $user['hospital_id'] ?? 0,
                'pmiUnitId' => $user['pmi_unit_id'] ?? null,
                'paymentMethod' => $request->input('payment_method'),
                'paymentChannel' => trim((string) $request->input('payment_channel')),
                'idempotencyKey' => trim((string) $request->input('idempotency_key')),
                'actor' => $user,
            ]);
            return response()->json(['payment' => $payment], 201);
        } catch (\Throwable $e) {
            return response()->json(['error' => $e->getMessage()], 400);
        }
    }

    public function webhook(Request $request): JsonResponse
    {
        $sig = $request->header('x-webhook-signature');
        $rawPayload = json_encode($request->all() ?: new \stdClass());
        $signatureValid = $this->bppdService->verifyWebhookSignature($rawPayload, $sig);

        $validator = Validator::make($request->all(), [
            'payment_ref' => 'required|string|min:4',
            'status' => 'required|in:pending,settlement,expire,failed',
            'provider' => 'nullable|string',
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => 'Payload webhook tidak valid'], 400);
        }

        try {
            $result = $this->bppdService->processPaymentWebhook([
                'paymentRef' => $request->input('payment_ref'),
                'eventStatus' => $request->input('status'),
                'rawPayload' => $rawPayload,
                'signatureValid' => $signatureValid,
                'provider' => $request->input('provider', 'midtrans'),
            ]);
            return response()->json(array_merge(['ok' => true], $result));
        } catch (\Throwable $e) {
            return response()->json(['error' => $e->getMessage()], $signatureValid ? 404 : 401);
        }
    }

    public function simulateWebhook(Request $request): JsonResponse
    {
        if ($this->bppdService->getPaymentProviderMode() !== 'simulation') {
            return response()->json(['error' => 'Simulator webhook dinonaktifkan pada mode pembayaran live.'], 403);
        }

        $validator = Validator::make($request->all(), [
            'payment_ref' => 'required|string|min:4',
            'status' => 'required|in:settlement,expire,failed',
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => 'Input simulasi webhook tidak valid'], 400);
        }

        $payload = json_encode([
            'payment_ref' => $request->input('payment_ref'),
            'status' => $request->input('status'),
            'provider' => 'simulation_gateway',
        ]);
        $sig = $this->bppdService->signWebhookPayload($payload);
        $valid = $this->bppdService->verifyWebhookSignature($payload, $sig);

        try {
            $result = $this->bppdService->processPaymentWebhook([
                'paymentRef' => $request->input('payment_ref'),
                'eventStatus' => $request->input('status'),
                'rawPayload' => $payload,
                'signatureValid' => $valid,
                'provider' => 'simulation_gateway',
            ]);
            return response()->json(array_merge(['simulated' => true, 'signatureVerified' => $valid], $result));
        } catch (\Throwable $e) {
            return response()->json(['error' => $e->getMessage()], 400);
        }
    }
}
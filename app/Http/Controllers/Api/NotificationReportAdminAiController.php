<?php

namespace App\Http\Controllers\Api;

use App\Services\AiService;
use App\Services\AuthService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;

class NotificationReportAdminAiController
{
    public function __construct(
        private AuthService $authService,
        private AiService $aiService
    ) {
    }

    public function listNotifications(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        if ($user['role'] === 'admin') {
            $rows = DB::select('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 50');
        } elseif ($user['role'] === 'petugas') {
            $rows = DB::select(
                "SELECT * FROM notifications WHERE user_id = ? OR (target_role = 'petugas' AND (pmi_unit_id IS NULL OR pmi_unit_id = ?))
                 ORDER BY created_at DESC LIMIT 50",
                [$user['id'], $user['pmi_unit_id']]
            );
        } elseif ($user['role'] === 'rumah_sakit') {
            $rows = DB::select(
                "SELECT * FROM notifications WHERE user_id = ? OR (target_role = 'rumah_sakit' AND (hospital_id IS NULL OR hospital_id = ?))
                 ORDER BY created_at DESC LIMIT 50",
                [$user['id'], $user['hospital_id']]
            );
        } else {
            $rows = DB::select('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50', [$user['id']]);
        }

        $unreadCount = count(array_filter($rows, fn ($r) => (int) $r->is_read === 0));
        return response()->json(['notifications' => $rows, 'unreadCount' => $unreadCount]);
    }

    public function readNotification(Request $request, int $id): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        if ($user['role'] === 'admin') {
            DB::update('UPDATE notifications SET is_read = 1 WHERE id = ?', [$id]);
        } elseif ($user['role'] === 'petugas') {
            DB::update(
                "UPDATE notifications SET is_read = 1 WHERE id = ? AND (user_id = ? OR (target_role = 'petugas' AND (pmi_unit_id IS NULL OR pmi_unit_id = ?)))",
                [$id, $user['id'], $user['pmi_unit_id']]
            );
        } elseif ($user['role'] === 'rumah_sakit') {
            DB::update(
                "UPDATE notifications SET is_read = 1 WHERE id = ? AND (user_id = ? OR (target_role = 'rumah_sakit' AND (hospital_id IS NULL OR hospital_id = ?)))",
                [$id, $user['id'], $user['hospital_id']]
            );
        } else {
            DB::update('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', [$id, $user['id']]);
        }
        return response()->json(['ok' => true]);
    }

    public function readAllNotifications(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        if ($user['role'] === 'admin') {
            DB::update('UPDATE notifications SET is_read = 1');
        } elseif ($user['role'] === 'petugas') {
            DB::update("UPDATE notifications SET is_read = 1 WHERE user_id = ? OR (target_role = 'petugas' AND pmi_unit_id = ?)", [$user['id'], $user['pmi_unit_id']]);
        } elseif ($user['role'] === 'rumah_sakit') {
            DB::update("UPDATE notifications SET is_read = 1 WHERE user_id = ? OR (target_role = 'rumah_sakit' AND hospital_id = ?)", [$user['id'], $user['hospital_id']]);
        } else {
            DB::update('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [$user['id']]);
        }
        return response()->json(['ok' => true]);
    }

    public function operationalReport(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $bagConds = [];
        $bagParams = [];

        if ($user['role'] === 'petugas') {
            $bagConds[] = 'b.pmi_unit_id = ?';
            $bagParams[] = $user['pmi_unit_id'];
        } elseif ($request->query('unit_id') && $request->query('unit_id') !== 'ALL') {
            $bagConds[] = 'b.pmi_unit_id = ?';
            $bagParams[] = (int) $request->query('unit_id');
        }
        if ($request->query('golongan') && $request->query('golongan') !== 'ALL') {
            $bagConds[] = 'b.golongan_darah = ?';
            $bagParams[] = $request->query('golongan');
        }
        if ($request->query('komponen') && $request->query('komponen') !== 'ALL') {
            $bagConds[] = 'b.komponen_darah = ?';
            $bagParams[] = $request->query('komponen');
        }

        $bagWhere = count($bagConds) ? 'WHERE ' . implode(' AND ', $bagConds) : '';
        $stockReport = DB::select(
            "SELECT p.nama AS pmi_unit_name, b.golongan_darah, b.komponen_darah, b.status, COUNT(*) AS jumlah
             FROM blood_bags b JOIN pmi_units p ON p.id = b.pmi_unit_id
             {$bagWhere}
             GROUP BY p.nama, b.golongan_darah, b.komponen_darah, b.status",
            $bagParams
        );

        $reqConds = [];
        $reqParams = [];
        if ($user['role'] === 'petugas') {
            $reqConds[] = 'r.pmi_unit_id = ?';
            $reqParams[] = $user['pmi_unit_id'];
        } elseif ($user['role'] === 'rumah_sakit') {
            $reqConds[] = 'r.hospital_id = ?';
            $reqParams[] = $user['hospital_id'];
        }
        if ($request->query('hospital_id') && $request->query('hospital_id') !== 'ALL' && $user['role'] !== 'rumah_sakit') {
            $reqConds[] = 'r.hospital_id = ?';
            $reqParams[] = (int) $request->query('hospital_id');
        }
        $reqWhere = count($reqConds) ? 'WHERE ' . implode(' AND ', $reqConds) : '';
        $requestsReport = DB::select(
            "SELECT r.request_number, h.nama AS hospital_name, p.nama AS pmi_unit_name, r.urgensi, r.status, r.created_at
             FROM blood_requests r
             JOIN hospitals h ON h.id = r.hospital_id
             JOIN pmi_units p ON p.id = r.pmi_unit_id
             {$reqWhere}
             ORDER BY r.created_at DESC",
            $reqParams
        );

        $eventsReport = $user['role'] === 'rumah_sakit' ? [] : DB::select(
            "SELECT e.judul, p.nama AS pmi_unit_name, e.lokasi, e.tanggal_mulai, e.kuota, e.status,
                    (SELECT COUNT(*) FROM donor_registrations dr WHERE dr.event_id = e.id AND dr.status = 'selesai') AS berhasil_donor
             FROM donor_events e JOIN pmi_units p ON p.id = e.pmi_unit_id
             ORDER BY e.tanggal_mulai DESC"
        );

        return response()->json(compact('stockReport', 'requestsReport', 'eventsReport'));
    }

    public function financialReport(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $conds = [];
        $params = [];

        if ($user['role'] === 'petugas') {
            $conds[] = 'i.pmi_unit_id = ?';
            $params[] = $user['pmi_unit_id'];
        } elseif ($user['role'] === 'rumah_sakit') {
            $conds[] = 'i.hospital_id = ?';
            $params[] = $user['hospital_id'];
        }
        $where = count($conds) ? 'WHERE ' . implode(' AND ', $conds) : '';

        $summary = DB::selectOne(
            "SELECT
                COUNT(*) AS total_invoices,
                COALESCE(SUM(total_amount), 0) AS total_billed,
                COALESCE(SUM(CASE WHEN status = 'settlement' THEN total_amount ELSE 0 END), 0) AS total_settled,
                COALESCE(SUM(CASE WHEN status IN ('unpaid', 'pending') THEN total_amount ELSE 0 END), 0) AS total_pending,
                COALESCE(SUM(CASE WHEN status IN ('failed', 'expired') THEN total_amount ELSE 0 END), 0) AS total_failed
             FROM bppd_invoices i {$where}",
            $params
        );

        $byMethod = DB::select(
            "SELECT py.payment_method, COUNT(*) AS jumlah_transaksi, COALESCE(SUM(py.amount), 0) AS total_nominal
             FROM payments py JOIN bppd_invoices i ON i.id = py.invoice_id
             {$where}
             GROUP BY py.payment_method",
            $params
        );

        $ledger = DB::select(
            "SELECT i.invoice_number, r.request_number, h.nama AS hospital_name, p.nama AS pmi_unit_name,
                    i.total_amount, i.status, i.paid_at, i.created_at
             FROM bppd_invoices i
             JOIN blood_requests r ON r.id = i.request_id
             JOIN hospitals h ON h.id = i.hospital_id
             JOIN pmi_units p ON p.id = i.pmi_unit_id
             {$where}
             ORDER BY i.created_at DESC",
            $params
        );

        return response()->json(compact('summary', 'byMethod', 'ledger'));
    }

    public function adminUsers(): JsonResponse
    {
        $users = DB::select(
            'SELECT u.id, u.role, u.nama, u.email, u.telepon, u.pmi_unit_id, u.jabatan, u.hospital_id, u.is_active, u.created_at,
                    p.nama AS pmi_unit_name, h.nama AS hospital_name
             FROM users u
             LEFT JOIN pmi_units p ON p.id = u.pmi_unit_id
             LEFT JOIN hospitals h ON h.id = u.hospital_id
             ORDER BY u.id DESC'
        );
        return response()->json(['users' => $users]);
    }

    public function adminCreateUser(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $validator = Validator::make($request->all(), [
            'role' => 'required|in:admin,petugas,rumah_sakit,pendonor',
            'nama' => 'required|string|min:2',
            'email' => 'required|email',
            'telepon' => 'required|string|min:8',
            'password' => 'required|string|min:6',
            'pmi_unit_id' => 'nullable|integer',
            'jabatan' => 'nullable|string',
            'hospital_id' => 'nullable|integer',
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => $validator->errors()->first()], 400);
        }

        $d = $request->all();
        try {
            DB::insert(
                'INSERT INTO users (role, nama, email, telepon, password_hash, pmi_unit_id, jabatan, hospital_id)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                [
                    $d['role'],
                    trim((string) $d['nama']),
                    strtolower(trim((string) $d['email'])),
                    trim((string) $d['telepon']),
                    $this->authService->hashPassword((string) $d['password']),
                    $d['pmi_unit_id'] ?? null,
                    $d['jabatan'] ?? null,
                    $d['hospital_id'] ?? null,
                ]
            );
            $newId = (int) DB::getPdo()->lastInsertId();
            $this->authService->writeAuditLog([
                'actor' => $user,
                'action' => 'ADMIN_USER_CREATED',
                'entityType' => 'user',
                'entityId' => $newId,
                'notes' => "Buat akun {$d['role']}: {$d['email']}",
            ]);
            return response()->json(['id' => $newId], 201);
        } catch (\Throwable $e) {
            return response()->json(['error' => 'Email atau nomor telepon sudah terdaftar.'], 409);
        }
    }

    public function adminToggleUser(Request $request, int $id): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        if ($id === (int) $user['id']) {
            return response()->json(['error' => 'Tidak dapat menonaktifkan akun Anda sendiri.'], 400);
        }
        $u = DB::selectOne('SELECT is_active, nama FROM users WHERE id = ?', [$id]);
        if (!$u) {
            return response()->json(['error' => 'Pengguna tidak ditemukan.'], 404);
        }
        $next = (int) $u->is_active ? 0 : 1;
        DB::update("UPDATE users SET is_active = ?, updated_at = datetime('now') WHERE id = ?", [$next, $id]);
        $this->authService->writeAuditLog([
            'actor' => $user,
            'action' => 'ADMIN_USER_TOGGLE',
            'entityType' => 'user',
            'entityId' => $id,
            'statusBefore' => $u->is_active ? 'active' : 'inactive',
            'statusAfter' => $next ? 'active' : 'inactive',
            'notes' => $u->nama,
        ]);
        return response()->json(['is_active' => $next]);
    }

    public function adminOrganizations(): JsonResponse
    {
        return response()->json([
            'pmiUnits' => DB::select('SELECT * FROM pmi_units ORDER BY id ASC'),
            'hospitals' => DB::select('SELECT * FROM hospitals ORDER BY id ASC'),
        ]);
    }

    public function adminCreatePmiUnit(Request $request): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'kode' => 'required|string|min:3',
            'nama' => 'required|string|min:3',
            'kota' => 'required|string|min:2',
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => 'Data unit PMI/UTD tidak valid.'], 400);
        }
        $d = $request->all();
        try {
            DB::insert(
                'INSERT INTO pmi_units (kode, nama, kota, alamat, telepon, email) VALUES (?, ?, ?, ?, ?, ?)',
                [strtoupper(trim((string) $d['kode'])), trim((string) $d['nama']), trim((string) $d['kota']), $d['alamat'] ?? '', $d['telepon'] ?? '', $d['email'] ?? '']
            );
            return response()->json(['id' => (int) DB::getPdo()->lastInsertId()], 201);
        } catch (\Throwable $e) {
            return response()->json(['error' => 'Kode unit PMI sudah digunakan.'], 409);
        }
    }

    public function adminCreateHospital(Request $request): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'kode' => 'required|string|min:3',
            'nama' => 'required|string|min:3',
            'kota' => 'required|string|min:2',
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => 'Data rumah sakit tidak valid.'], 400);
        }
        $d = $request->all();
        try {
            DB::insert(
                'INSERT INTO hospitals (kode, nama, kota, alamat, telepon, email, tipe) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [strtoupper(trim((string) $d['kode'])), trim((string) $d['nama']), trim((string) $d['kota']), $d['alamat'] ?? '', $d['telepon'] ?? '', $d['email'] ?? '', $d['tipe'] ?? 'RS Umum']
            );
            return response()->json(['id' => (int) DB::getPdo()->lastInsertId()], 201);
        } catch (\Throwable $e) {
            return response()->json(['error' => 'Kode rumah sakit sudah digunakan.'], 409);
        }
    }

    public function adminAuditLogs(): JsonResponse
    {
        return response()->json([
            'auditLogs' => DB::select('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 120'),
            'loginActivities' => DB::select('SELECT * FROM login_activities ORDER BY created_at DESC LIMIT 50'),
            'roles' => DB::select('SELECT * FROM roles ORDER BY id ASC'),
            'permissions' => DB::select('SELECT * FROM permissions ORDER BY module ASC, id ASC'),
        ]);
    }

    public function adminSettings(): JsonResponse
    {
        return response()->json(['settings' => DB::select('SELECT * FROM system_settings ORDER BY category ASC, key ASC')]);
    }

    public function adminUpdateSetting(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $validator = Validator::make($request->all(), [
            'key' => 'required|string|min:1',
            'value' => 'required|string|min:1',
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => 'Input pengaturan tidak valid.'], 400);
        }

        DB::update(
            "UPDATE system_settings SET value = ?, updated_by = ?, updated_at = datetime('now') WHERE key = ?",
            [$request->input('value'), $user['id'], $request->input('key')]
        );
        $this->authService->writeAuditLog([
            'actor' => $user,
            'action' => 'SYSTEM_SETTING_UPDATED',
            'entityType' => 'system_setting',
            'entityId' => $request->input('key'),
            'statusAfter' => $request->input('value'),
        ]);
        return response()->json(['message' => 'Pengaturan sistem disimpan.']);
    }

    public function aiConversations(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $conversations = DB::select('SELECT * FROM ai_conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT 20', [$user['id']]);
        $enriched = array_map(function ($c) {
            $arr = (array) $c;
            $arr['messages'] = DB::select('SELECT * FROM ai_messages WHERE conversation_id = ? ORDER BY id ASC', [$c->id]);
            return $arr;
        }, $conversations);
        return response()->json(['conversations' => $enriched]);
    }

    public function aiChat(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $validator = Validator::make($request->all(), [
            'conversation_id' => 'nullable|integer',
            'message' => 'required|string|min:2',
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => $validator->errors()->first()], 400);
        }

        $convId = $request->input('conversation_id') ? (int) $request->input('conversation_id') : null;
        $message = trim((string) $request->input('message'));

        if ($convId) {
            $owned = DB::selectOne('SELECT id FROM ai_conversations WHERE id = ? AND user_id = ?', [$convId, $user['id']]);
            if (!$owned) {
                return response()->json(['error' => 'Percakapan AI tidak ditemukan atau bukan milik Anda.'], 403);
            }
        } else {
            DB::insert(
                'INSERT INTO ai_conversations (user_id, role, title) VALUES (?, ?, ?)',
                [$user['id'], $user['role'], mb_substr($message, 0, 60)]
            );
            $convId = (int) DB::getPdo()->lastInsertId();
        }

        $history = DB::select('SELECT sender, content FROM ai_messages WHERE conversation_id = ? ORDER BY id ASC', [$convId]);
        DB::insert("INSERT INTO ai_messages (conversation_id, sender, content) VALUES (?, 'user', ?)", [$convId, $message]);

        try {
            $aiResp = $this->aiService->runAiChat(['user' => $user, 'message' => $message, 'history' => $history]);
            DB::insert("INSERT INTO ai_messages (conversation_id, sender, content, model_name) VALUES (?, 'assistant', ?, ?)", [$convId, $aiResp['reply'], $aiResp['model']]);
            DB::update("UPDATE ai_conversations SET updated_at = datetime('now') WHERE id = ?", [$convId]);
            return response()->json(['conversation_id' => $convId, 'reply' => $aiResp['reply'], 'model' => $aiResp['model']]);
        } catch (\Throwable $e) {
            return response()->json(['conversation_id' => $convId, 'error' => $e->getMessage() ?: 'Gagal terhubung ke layanan Gemini AI.'], 502);
        }
    }

    public function aiAnalyticsData(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $unitId = $user['role'] === 'petugas' ? $user['pmi_unit_id'] : null;
        $hospitalId = $user['role'] === 'rumah_sakit' ? $user['hospital_id'] : null;

        $demandCond = $unitId ? 'WHERE r.pmi_unit_id = ?' : ($hospitalId ? 'WHERE r.hospital_id = ?' : '');
        $demandParams = $unitId ? [$unitId] : ($hospitalId ? [$hospitalId] : []);

        $historicalDemand = DB::select(
            "SELECT strftime('%Y-%m', r.created_at) AS bulan, ri.golongan_darah, SUM(ri.jumlah_diminta) AS total_diminta
             FROM blood_requests r
             JOIN blood_request_items ri ON ri.request_id = r.id
             {$demandCond}
             GROUP BY bulan, ri.golongan_darah
             ORDER BY bulan ASC",
            $demandParams
        );

        $nearExpiry = $hospitalId ? [] : DB::select(
            "SELECT b.bag_code, b.golongan_darah, b.komponen_darah, b.tanggal_kedaluwarsa, p.nama AS pmi_unit_name,
                    CAST(julianday(b.tanggal_kedaluwarsa) - julianday('now') AS INTEGER) AS sisa_hari
             FROM blood_bags b JOIN pmi_units p ON p.id = b.pmi_unit_id
             WHERE b.status = 'darah_tersedia' AND datetime(b.tanggal_kedaluwarsa) <= datetime('now', '+7 days') " .
            ($unitId ? 'AND b.pmi_unit_id = ? ' : '') .
            'ORDER BY b.tanggal_kedaluwarsa ASC',
            $unitId ? [$unitId] : []
        );

        $anomalies = [
            'temperatureExcursions' => $hospitalId ? [] : DB::select(
                "SELECT location_label, temperature_c, min_threshold, max_threshold, status, source, measured_at
                 FROM blood_temperature_logs WHERE status != 'normal' " . ($unitId ? 'AND pmi_unit_id = ? ' : '') .
                'ORDER BY measured_at DESC LIMIT 8',
                $unitId ? [$unitId] : []
            ),
            'manualAdjustments' => $hospitalId ? [] : DB::select(
                "SELECT mv.golongan_darah, mv.komponen_darah, mv.delta, mv.alasan, mv.created_at, b.bag_code
                 FROM blood_inventory_movements mv LEFT JOIN blood_bags b ON b.id = mv.bag_id
                 WHERE mv.movement_type IN ('penyesuaian', 'karantina', 'kedaluwarsa') " . ($unitId ? 'AND mv.pmi_unit_id = ? ' : '') .
                'ORDER BY mv.created_at DESC LIMIT 8',
                $unitId ? [$unitId] : []
            ),
            'failedOrMultiplePayments' => DB::select(
                "SELECT py.payment_ref, py.payment_method, py.amount, py.status, i.invoice_number, py.created_at
                 FROM payments py JOIN bppd_invoices i ON i.id = py.invoice_id
                 WHERE py.status IN ('failed', 'expire') " .
                ($unitId ? 'AND i.pmi_unit_id = ? ' : ($hospitalId ? 'AND i.hospital_id = ? ' : '')) .
                'ORDER BY py.created_at DESC LIMIT 8',
                $demandParams
            ),
        ];

        $recentAiLogs = DB::select('SELECT id, analysis_type, summary, created_at FROM ai_analysis_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 10', [$user['id']]);
        $openRequestsForDist = DB::select(
            "SELECT r.request_number, h.nama AS hospital_name, r.urgensi, ri.golongan_darah, ri.komponen_darah, ri.jumlah_diminta
             FROM blood_requests r
             JOIN hospitals h ON h.id = r.hospital_id
             JOIN blood_request_items ri ON ri.request_id = r.id
             WHERE r.status IN ('Submitted', 'Under Review', 'Approved') " .
            ($unitId ? 'AND r.pmi_unit_id = ?' : ($hospitalId ? 'AND r.hospital_id = ?' : '')),
            $demandParams
        );

        return response()->json([
            'historicalDemand' => $historicalDemand,
            'nearExpiry' => $nearExpiry,
            'anomalies' => $anomalies,
            'openRequestsForDist' => $openRequestsForDist,
            'recentAiLogs' => $recentAiLogs,
            'scopeUnit' => $unitId ?: ($hospitalId ? "HOSPITAL_{$hospitalId}" : 'ALL'),
        ]);
    }

    public function aiAnalyze(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $validator = Validator::make($request->all(), [
            'analysis_type' => 'required|in:inventory,demand,expiration,distribution,anomaly,report',
            'report_title' => 'nullable|string',
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => 'Jenis analisis AI tidak valid.'], 400);
        }

        try {
            $result = $this->aiService->runAiStructuredAnalysis([
                'user' => $user,
                'analysisType' => $request->input('analysis_type'),
                'extraData' => $request->input('extra_data', []),
                'reportTitle' => $request->input('report_title'),
            ]);
            return response()->json($result);
        } catch (\Throwable $e) {
            return response()->json(['error' => $e->getMessage() ?: 'Gagal menjalankan analisis AI.'], 502);
        }
    }
}

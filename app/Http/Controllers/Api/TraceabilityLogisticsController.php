<?php

namespace App\Http\Controllers\Api;

use App\Services\AuthService;
use App\Services\BppdService;
use App\Services\TraceabilityService;
use App\Support\BloodConstants;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;

class TraceabilityLogisticsController
{
    public function __construct(
        private AuthService $authService,
        private TraceabilityService $traceabilityService,
        private BppdService $bppdService
    ) {
    }

    public function listBags(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $conditions = [];
        $params = [];

        if ($user['role'] === 'petugas') {
            $conditions[] = 'b.pmi_unit_id = ?';
            $params[] = $user['pmi_unit_id'];
        } elseif ($user['role'] === 'rumah_sakit') {
            $conditions[] = "(b.hospital_id = ? OR b.status = 'darah_tersedia')";
            $params[] = $user['hospital_id'];
        } elseif ($user['role'] === 'pendonor') {
            $conditions[] = 'b.donor_id = ?';
            $params[] = $user['id'];
        }

        $q = trim((string) $request->query('q', ''));
        if ($q !== '') {
            $conditions[] = '(b.bag_code LIKE ? OR b.donation_number LIKE ?)';
            $like = "%{$q}%";
            $params[] = $like;
            $params[] = $like;
        }
        foreach (['golongan' => 'b.golongan_darah', 'komponen' => 'b.komponen_darah', 'status' => 'b.status'] as $key => $col) {
            $val = $request->query($key);
            if ($val && $val !== 'ALL') {
                $conditions[] = "{$col} = ?";
                $params[] = $val;
            }
        }
        $unitId = $request->query('unit_id');
        if ($unitId && $unitId !== 'ALL') {
            $conditions[] = 'b.pmi_unit_id = ?';
            $params[] = (int) $unitId;
        }
        $date = trim((string) $request->query('date', ''));
        if ($date !== '') {
            $conditions[] = 'date(b.tanggal_pengambilan) = date(?)';
            $params[] = $date;
        }

        $where = count($conditions) > 0 ? 'WHERE ' . implode(' AND ', $conditions) : '';
        $bags = DB::select(
            "SELECT b.id, b.bag_code, b.donation_number, b.pmi_unit_id, b.golongan_darah, b.abo, b.rhesus,
                    b.komponen_darah, b.status, b.current_stage, b.tanggal_pengambilan, b.tanggal_pemeriksaan,
                    b.tanggal_pengolahan, b.tanggal_kedaluwarsa, b.hospital_id,
                    p.nama AS pmi_unit_name, s.nama AS storage_name, h.nama AS hospital_name
             FROM blood_bags b
             JOIN pmi_units p ON p.id = b.pmi_unit_id
             LEFT JOIN blood_storage_locations s ON s.id = b.storage_location_id
             LEFT JOIN hospitals h ON h.id = b.hospital_id
             {$where}
             ORDER BY b.id DESC LIMIT 100",
            $params
        );

        return response()->json(['bags' => $bags]);
    }

    public function lookup(Request $request, string $code): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $rawCode = trim(urldecode($code));

        if (str_starts_with($rawCode, '{')) {
            $parsed = json_decode($rawCode, true);
            if (is_array($parsed)) {
                $rawCode = $parsed['bagCode'] ?? $parsed['registrationCode'] ?? $rawCode;
            }
        }

        if (str_starts_with($rawCode, 'REG-')) {
            if (!in_array($user['role'], ['petugas', 'admin', 'pendonor'], true)) {
                return response()->json(['error' => 'Akses ditolak untuk kode registrasi pendonor.'], 403);
            }
            $reg = DB::selectOne(
                'SELECT r.id, r.registration_code, r.status, r.kuesioner_lolos, e.judul AS event_judul, e.lokasi,
                        u.nama AS donor_nama, dp.golongan_darah, dp.donor_code
                 FROM donor_registrations r
                 JOIN donor_events e ON e.id = r.event_id
                 JOIN users u ON u.id = r.donor_id
                 LEFT JOIN donor_profiles dp ON dp.user_id = u.id
                 WHERE r.registration_code = ?',
                [$rawCode]
            );
            if (!$reg) {
                return response()->json(['error' => 'Kode registrasi pendonor tidak ditemukan.'], 404);
            }
            return response()->json(['kind' => 'donor_registration', 'registration' => $reg]);
        }

        $bag = DB::selectOne(
            'SELECT b.id, b.bag_code, b.donation_number, b.donor_id, b.pmi_unit_id, b.storage_location_id,
                    b.qr_payload, b.golongan_darah, b.abo, b.rhesus, b.komponen_darah, b.status,
                    b.current_stage, b.tanggal_pengambilan, b.tanggal_pemeriksaan, b.tanggal_pengolahan,
                    b.tanggal_kedaluwarsa, b.blood_request_id, b.distribution_id, b.hospital_id, b.catatan,
                    p.nama AS pmi_unit_name, s.nama AS storage_name, h.nama AS hospital_name
             FROM blood_bags b
             JOIN pmi_units p ON p.id = b.pmi_unit_id
             LEFT JOIN blood_storage_locations s ON s.id = b.storage_location_id
             LEFT JOIN hospitals h ON h.id = b.hospital_id
             WHERE b.bag_code = ? OR b.donation_number = ?',
            [$rawCode, $rawCode]
        );

        if (!$bag) {
            return response()->json(['error' => "Kantong darah dengan kode '{$rawCode}' tidak ditemukan."], 404);
        }

        if ($user['role'] === 'pendonor' && (int) $bag->donor_id !== (int) $user['id']) {
            return response()->json(['error' => 'Anda hanya dapat melacak kantong darah dari donasi Anda sendiri.'], 403);
        }

        $timeline = DB::select(
            'SELECT id, stage_key, stage_step, stage_label, status_before, status_after, location,
                    actor_name, actor_role, notes, evidence_ref, occurred_at
             FROM blood_traceability_logs
             WHERE bag_id = ?
             ORDER BY stage_step ASC, occurred_at ASC',
            [$bag->id]
        );

        $labTest = DB::selectOne(
            'SELECT hiv, hbv, hcv, sifilis, golongan_konfirmasi, hasil, tested_at FROM blood_tests WHERE bag_id = ? ORDER BY id DESC LIMIT 1',
            [$bag->id]
        );

        $tempLogs = DB::select(
            'SELECT temperature_c, min_threshold, max_threshold, status, source, location_label, measured_at
             FROM blood_temperature_logs
             WHERE (bag_id = ? OR (storage_location_id IS NOT NULL AND storage_location_id = ?))
             ORDER BY measured_at DESC LIMIT 10',
            [$bag->id, $bag->storage_location_id]
        );

        $safeBag = (array) $bag;
        unset($safeBag['donor_id']);

        return response()->json([
            'kind' => 'blood_bag',
            'bag' => $safeBag,
            'timeline' => $timeline,
            'labTest' => $user['role'] === 'pendonor' ? null : $labTest,
            'temperatureLogs' => $tempLogs,
        ]);
    }

    public function coldChainLocations(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $where = $user['role'] === 'petugas' ? 'WHERE l.pmi_unit_id = ?' : '';
        $params = $user['role'] === 'petugas' ? [$user['pmi_unit_id']] : [];

        $locations = DB::select(
            "SELECT l.*, p.nama AS pmi_unit_name,
                    (SELECT COUNT(*) FROM blood_bags b WHERE b.storage_location_id = l.id AND b.status IN ('penyimpanan', 'darah_tersedia')) AS active_bags,
                    (SELECT temperature_c FROM blood_temperature_logs t WHERE t.storage_location_id = l.id ORDER BY t.measured_at DESC LIMIT 1) AS latest_temp,
                    (SELECT status FROM blood_temperature_logs t WHERE t.storage_location_id = l.id ORDER BY t.measured_at DESC LIMIT 1) AS latest_status
             FROM blood_storage_locations l
             JOIN pmi_units p ON p.id = l.pmi_unit_id
             {$where}
             ORDER BY l.pmi_unit_id ASC, l.id ASC",
            $params
        );
        return response()->json(['locations' => $locations]);
    }

    public function coldChainLogs(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $conditions = [];
        $params = [];

        if ($user['role'] === 'petugas') {
            $conditions[] = 't.pmi_unit_id = ?';
            $params[] = $user['pmi_unit_id'];
        }
        if ($request->query('location_id')) {
            $conditions[] = 't.storage_location_id = ?';
            $params[] = (int) $request->query('location_id');
        }

        $where = count($conditions) > 0 ? 'WHERE ' . implode(' AND ', $conditions) : '';
        $logs = DB::select(
            "SELECT t.*, p.nama AS pmi_unit_name, u.nama AS recorded_by_name
             FROM blood_temperature_logs t
             JOIN pmi_units p ON p.id = t.pmi_unit_id
             LEFT JOIN users u ON u.id = t.recorded_by
             {$where}
             ORDER BY t.measured_at DESC LIMIT 60",
            $params
        );
        return response()->json(['logs' => $logs]);
    }

    public function recordColdChainReading(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $iotKey = $request->header('x-iot-api-key');
        $configuredKey = (string) config('selaras.cold_chain_iot_api_key', '');
        $isIotAuthorized = $configuredKey !== '' && $iotKey && hash_equals($configuredKey, $iotKey);

        if (!$isIotAuthorized && (!$user || !in_array($user['role'], ['petugas', 'admin'], true))) {
            return response()->json(['error' => 'Otorisasi petugas PMI/Admin atau IoT API key diperlukan.'], 401);
        }

        $validator = Validator::make($request->all(), [
            'pmi_unit_id' => 'nullable|integer',
            'storage_location_id' => 'nullable|integer',
            'bag_id' => 'nullable|integer',
            'temperature_c' => 'required|numeric|min:-60|max:50',
            'source' => 'nullable|in:manual,simulasi,iot_api',
            'location_label' => 'nullable|string',
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => $validator->errors()->first()], 400);
        }

        $d = $request->all();
        $unitId = ($user && $user['role'] === 'petugas') ? (int) $user['pmi_unit_id'] : (int) ($d['pmi_unit_id'] ?? 1);
        $source = $d['source'] ?? ($isIotAuthorized ? 'iot_api' : 'manual');

        $result = $this->traceabilityService->recordTemperatureReading([
            'pmiUnitId' => $unitId,
            'storageLocationId' => $d['storage_location_id'] ?? null,
            'bagId' => $d['bag_id'] ?? null,
            'temperatureC' => (float) $d['temperature_c'],
            'source' => $source,
            'locationLabel' => $d['location_label'] ?? null,
            'actor' => $user,
        ]);

        return response()->json($result, 201);
    }

    public function listRequests(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $conditions = [];
        $params = [];

        if ($user['role'] === 'rumah_sakit') {
            $conditions[] = 'r.hospital_id = ?';
            $params[] = $user['hospital_id'];
        } elseif ($user['role'] === 'petugas') {
            $conditions[] = 'r.pmi_unit_id = ?';
            $params[] = $user['pmi_unit_id'];
        } elseif ($user['role'] === 'pendonor') {
            return response()->json(['error' => 'Akses ditolak.'], 403);
        }

        $where = count($conditions) > 0 ? 'WHERE ' . implode(' AND ', $conditions) : '';
        $requests = DB::select(
            "SELECT r.*, h.nama AS hospital_name, h.kota AS hospital_kota, p.nama AS pmi_unit_name,
                    inv.id AS invoice_id, inv.invoice_number, inv.status AS invoice_status, inv.total_amount
             FROM blood_requests r
             JOIN hospitals h ON h.id = r.hospital_id
             JOIN pmi_units p ON p.id = r.pmi_unit_id
             LEFT JOIN bppd_invoices inv ON inv.request_id = r.id
             {$where}
             ORDER BY r.created_at DESC",
            $params
        );

        $enriched = array_map(function ($r) {
            $arr = (array) $r;
            $arr['items'] = DB::select('SELECT * FROM blood_request_items WHERE request_id = ?', [$r->id]);
            $arr['histories'] = DB::select(
                'SELECT h.*, u.nama AS actor_name FROM blood_request_status_histories h LEFT JOIN users u ON u.id = h.actor_id WHERE h.request_id = ? ORDER BY h.created_at ASC',
                [$r->id]
            );
            return $arr;
        }, $requests);

        return response()->json(['requests' => $enriched]);
    }

    public function createRequest(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $validator = Validator::make($request->all(), [
            'pmi_unit_id' => 'required|integer',
            'urgensi' => 'nullable|in:biasa,mendesak,darurat',
            'penjamin' => 'nullable|in:umum,bpjs',
            'no_sep_bpjs' => 'nullable|string|max:60',
            'status' => 'nullable|in:Draft,Submitted',
            'catatan' => 'nullable|string',
            'hospital_id' => 'nullable|integer',
            'items' => 'required|array|min:1',
            'items.*.golongan_darah' => 'required|string|min:2',
            'items.*.komponen_darah' => 'required|string|min:2',
            'items.*.jumlah_diminta' => 'required|integer|min:1|max:100',
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => $validator->errors()->first()], 400);
        }

        $d = $request->all();
        $hospitalId = $user['role'] === 'rumah_sakit' ? (int) $user['hospital_id'] : (int) ($d['hospital_id'] ?? 1);
        $urgensi = $d['urgensi'] ?? 'biasa';
        $penjamin = ($d['penjamin'] ?? 'umum') === 'bpjs' ? 'bpjs' : 'umum';
        $noSep = $penjamin === 'bpjs' ? trim((string) ($d['no_sep_bpjs'] ?? '')) : '';
        $status = $d['status'] ?? 'Submitted';

        $created = DB::transaction(function () use ($d, $hospitalId, $urgensi, $penjamin, $noSep, $status, $user) {
            $count = (int) DB::selectOne('SELECT COUNT(*) AS c FROM blood_requests')->c;
            $reqNum = sprintf('REQ-%s-%04d', date('Y'), $count + 1);

            DB::insert(
                'INSERT INTO blood_requests (request_number, hospital_id, pmi_unit_id, requested_by, urgensi, penjamin, no_sep_bpjs, status, catatan)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [$reqNum, $hospitalId, (int) $d['pmi_unit_id'], $user['id'], $urgensi, $penjamin, $noSep, $status, $d['catatan'] ?? '']
            );
            $requestId = (int) DB::getPdo()->lastInsertId();

            foreach ($d['items'] as $item) {
                $split = BloodConstants::splitBloodType((string) $item['golongan_darah']);
                DB::insert(
                    'INSERT INTO blood_request_items (request_id, golongan_darah, abo, rhesus, komponen_darah, jumlah_diminta)
                     VALUES (?, ?, ?, ?, ?, ?)',
                    [$requestId, $item['golongan_darah'], $split['abo'], $split['rhesus'], $item['komponen_darah'], (int) $item['jumlah_diminta']]
                );
            }

            DB::insert(
                'INSERT INTO blood_request_status_histories (request_id, status_from, status_to, actor_id, notes)
                 VALUES (?, NULL, ?, ?, ?)',
                [$requestId, $status, $user['id'], $d['catatan'] ?? 'Permintaan diajukan oleh Rumah Sakit']
            );

            $penjaminLabel = $penjamin === 'bpjs'
                ? 'BPJS Kesehatan' . ($noSep !== '' ? " (No. SEP: {$noSep})" : '')
                : 'Umum';

            if ($status === 'Submitted') {
                $totalQty = array_sum(array_map(fn ($i) => (int) $i['jumlah_diminta'], $d['items']));
                $rsName = $user['hospital_name'] ?? 'Rumah Sakit';
                $upperUrg = strtoupper($urgensi);
                $this->authService->createNotification([
                    'targetRole' => 'petugas',
                    'pmiUnitId' => (int) $d['pmi_unit_id'],
                    'category' => 'permintaan_baru',
                    'title' => "Permintaan Darah Baru ({$upperUrg}): {$reqNum}",
                    'message' => "{$rsName} mengajukan {$totalQty} kantong darah · Penjamin: {$penjaminLabel}.",
                    'link' => '/permintaan',
                ]);
            }

            $this->authService->writeAuditLog([
                'actor' => $user,
                'action' => 'BLOOD_REQUEST_CREATED',
                'entityType' => 'blood_request',
                'entityId' => $reqNum,
                'statusAfter' => $status,
                'notes' => "Urgensi: {$urgensi} · Penjamin: {$penjaminLabel}",
            ]);

            return ['id' => $requestId, 'request_number' => $reqNum, 'penjamin' => $penjamin, 'no_sep_bpjs' => $noSep];
        });

        return response()->json($created, 201);
    }

    public function reviewRequest(Request $request, int $id): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $validator = Validator::make($request->all(), [
            'decision' => 'required|in:Under Review,Approved,Rejected',
            'catatan_petugas' => 'required|string|min:2',
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => $validator->errors()->first()], 400);
        }

        $reqRow = DB::selectOne(
            'SELECT r.*, h.nama AS hospital_name, p.nama AS pmi_unit_name
             FROM blood_requests r
             JOIN hospitals h ON h.id = r.hospital_id
             JOIN pmi_units p ON p.id = r.pmi_unit_id
             WHERE r.id = ?',
            [$id]
        );
        if (!$reqRow) {
            return response()->json(['error' => 'Permintaan darah tidak ditemukan.'], 404);
        }
        if ($user['role'] === 'petugas' && (int) $reqRow->pmi_unit_id !== (int) $user['pmi_unit_id']) {
            return response()->json(['error' => 'Akses ditolak untuk unit PMI lain.'], 403);
        }
        if (!in_array($reqRow->status, ['Submitted', 'Under Review'], true)) {
            return response()->json(['error' => "Permintaan berstatus '{$reqRow->status}' sudah diproses sebelumnya."], 400);
        }

        $decision = $request->input('decision');
        $catatan = trim((string) $request->input('catatan_petugas'));

        try {
            $result = DB::transaction(function () use ($id, $reqRow, $decision, $catatan, $user) {
                $allocatedBagIds = [];

                if ($decision === 'Approved') {
                    $items = DB::select('SELECT * FROM blood_request_items WHERE request_id = ?', [$id]);

                    foreach ($items as $item) {
                        $bags = DB::select(
                            "SELECT id, bag_code, status FROM blood_bags
                             WHERE pmi_unit_id = ? AND golongan_darah = ? AND komponen_darah = ?
                               AND status = 'darah_tersedia' AND datetime(tanggal_kedaluwarsa) > datetime('now')
                             ORDER BY datetime(tanggal_kedaluwarsa) ASC
                             LIMIT ?",
                            [$reqRow->pmi_unit_id, $item->golongan_darah, $item->komponen_darah, (int) $item->jumlah_diminta]
                        );

                        if (count($bags) < (int) $item->jumlah_diminta) {
                            throw new \RuntimeException(
                                "Stok {$item->golongan_darah} ({$item->komponen_darah}) tidak mencukupi (diminta {$item->jumlah_diminta}, tersedia " . count($bags) . ').'
                            );
                        }

                        foreach ($bags as $bag) {
                            $allocatedBagIds[] = (int) $bag->id;
                            DB::update(
                                "UPDATE blood_bags SET status = 'persiapan_distribusi', current_stage = 9, blood_request_id = ?, hospital_id = ?, updated_at = datetime('now') WHERE id = ?",
                                [$id, $reqRow->hospital_id, $bag->id]
                            );

                            DB::insert(
                                "INSERT INTO blood_inventory_movements (pmi_unit_id, bag_id, golongan_darah, komponen_darah, delta, movement_type, alasan, actor_id)
                                 VALUES (?, ?, ?, ?, -1, 'keluar', ?, ?)",
                                [$reqRow->pmi_unit_id, $bag->id, $item->golongan_darah, $item->komponen_darah, "Dialokasikan untuk {$reqRow->request_number}", $user['id']]
                            );

                            $this->traceabilityService->appendTraceabilityLog([
                                'bagId' => $bag->id,
                                'bagCode' => $bag->bag_code,
                                'stageKey' => 'permintaan_rs',
                                'statusBefore' => $bag->status,
                                'statusAfter' => 'persiapan_distribusi',
                                'location' => $reqRow->pmi_unit_name,
                                'actor' => $user,
                                'notes' => "Permintaan {$reqRow->request_number} dari {$reqRow->hospital_name}",
                            ]);
                            $this->traceabilityService->appendTraceabilityLog([
                                'bagId' => $bag->id,
                                'bagCode' => $bag->bag_code,
                                'stageKey' => 'persetujuan_permintaan',
                                'statusBefore' => 'persiapan_distribusi',
                                'statusAfter' => 'persiapan_distribusi',
                                'location' => $reqRow->pmi_unit_name,
                                'actor' => $user,
                                'notes' => "Disetujui petugas: {$catatan}",
                            ]);
                            $this->traceabilityService->appendTraceabilityLog([
                                'bagId' => $bag->id,
                                'bagCode' => $bag->bag_code,
                                'stageKey' => 'persiapan_distribusi',
                                'statusBefore' => 'persiapan_distribusi',
                                'statusAfter' => 'persiapan_distribusi',
                                'location' => "{$reqRow->pmi_unit_name} - Ruang Dispatch",
                                'actor' => $user,
                                'notes' => "Kantong disiapkan untuk pengiriman ke {$reqRow->hospital_name}",
                            ]);
                        }

                        DB::update('UPDATE blood_request_items SET jumlah_dipenuhi = ? WHERE id = ?', [count($bags), $item->id]);
                        $this->traceabilityService->checkAndNotifyCriticalStock((int) $reqRow->pmi_unit_id, $item->golongan_darah, $item->komponen_darah);
                    }

                    $resi = $this->traceabilityService->generateResiNumber();
                    DB::insert(
                        "INSERT INTO blood_distributions (resi_number, request_id, pmi_unit_id, hospital_id, status, catatan_pengiriman)
                         VALUES (?, ?, ?, ?, 'Preparing', ?)",
                        [$resi, $id, $reqRow->pmi_unit_id, $reqRow->hospital_id, "Disiapkan untuk {$reqRow->request_number}"]
                    );
                    $distId = (int) DB::getPdo()->lastInsertId();

                    foreach ($allocatedBagIds as $bId) {
                        DB::insert('INSERT INTO blood_distribution_items (distribution_id, bag_id) VALUES (?, ?)', [$distId, $bId]);
                        DB::update('UPDATE blood_bags SET distribution_id = ? WHERE id = ?', [$distId, $bId]);
                    }

                    $this->bppdService->createInvoiceForRequest(['requestId' => $id, 'actor' => $user]);
                }

                $nextStatus = $decision === 'Approved' ? 'Preparing' : $decision;
                DB::update(
                    "UPDATE blood_requests SET status = ?, catatan_petugas = ?, handled_by = ?, handled_at = datetime('now'), updated_at = datetime('now') WHERE id = ?",
                    [$nextStatus, $catatan, $user['id'], $id]
                );
                DB::insert(
                    'INSERT INTO blood_request_status_histories (request_id, status_from, status_to, actor_id, notes) VALUES (?, ?, ?, ?, ?)',
                    [$id, $reqRow->status, $nextStatus, $user['id'], $catatan]
                );

                $this->authService->createNotification([
                    'targetRole' => 'rumah_sakit',
                    'hospitalId' => $reqRow->hospital_id,
                    'category' => $decision === 'Approved' ? 'permintaan_disetujui' : 'permintaan_ditolak',
                    'title' => "Permintaan {$reqRow->request_number}: {$decision}",
                    'message' => $catatan,
                    'link' => '/permintaan',
                ]);

                return ['nextStatus' => $nextStatus, 'allocatedBags' => count($allocatedBagIds)];
            });

            return response()->json(array_merge(['message' => "Permintaan {$reqRow->request_number} diperbarui menjadi {$result['nextStatus']}."], $result));
        } catch (\Throwable $e) {
            return response()->json(['error' => $e->getMessage()], 400);
        }
    }

    public function cancelRequest(Request $request, int $id): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $reqRow = DB::selectOne('SELECT * FROM blood_requests WHERE id = ?', [$id]);
        if (!$reqRow) {
            return response()->json(['error' => 'Permintaan tidak ditemukan.'], 404);
        }
        if ($user['role'] === 'rumah_sakit' && (int) $reqRow->hospital_id !== (int) $user['hospital_id']) {
            return response()->json(['error' => 'Akses ditolak.'], 403);
        }
        if (!in_array($reqRow->status, ['Draft', 'Submitted', 'Under Review'], true)) {
            return response()->json(['error' => 'Permintaan yang sudah diproses tidak dapat dibatalkan.'], 400);
        }

        DB::update("UPDATE blood_requests SET status = 'Cancelled', updated_at = datetime('now') WHERE id = ?", [$id]);
        DB::insert(
            "INSERT INTO blood_request_status_histories (request_id, status_from, status_to, actor_id, notes) VALUES (?, ?, 'Cancelled', ?, 'Dibatalkan oleh Rumah Sakit')",
            [$id, $reqRow->status, $user['id']]
        );
        return response()->json(['message' => 'Permintaan darah dibatalkan.']);
    }

    public function listDistributions(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $conditions = [];
        $params = [];

        if ($user['role'] === 'petugas') {
            $conditions[] = 'd.pmi_unit_id = ?';
            $params[] = $user['pmi_unit_id'];
        } elseif ($user['role'] === 'rumah_sakit') {
            $conditions[] = 'd.hospital_id = ?';
            $params[] = $user['hospital_id'];
        } elseif ($user['role'] === 'pendonor') {
            return response()->json(['error' => 'Akses ditolak.'], 403);
        }

        $where = count($conditions) > 0 ? 'WHERE ' . implode(' AND ', $conditions) : '';
        $list = DB::select(
            "SELECT d.*, r.request_number, r.urgensi, h.nama AS hospital_name, p.nama AS pmi_unit_name,
                    inv.invoice_number, inv.status AS invoice_status
             FROM blood_distributions d
             JOIN blood_requests r ON r.id = d.request_id
             JOIN hospitals h ON h.id = d.hospital_id
             JOIN pmi_units p ON p.id = d.pmi_unit_id
             LEFT JOIN bppd_invoices inv ON inv.request_id = d.request_id
             {$where}
             ORDER BY d.created_at DESC",
            $params
        );

        $enriched = array_map(function ($d) {
            $arr = (array) $d;
            $arr['bags'] = DB::select(
                'SELECT b.id, b.bag_code, b.golongan_darah, b.komponen_darah, b.status, b.tanggal_kedaluwarsa, di.verified_at_receipt
                 FROM blood_distribution_items di
                 JOIN blood_bags b ON b.id = di.bag_id
                 WHERE di.distribution_id = ?',
                [$d->id]
            );
            return $arr;
        }, $list);

        return response()->json(['distributions' => $enriched]);
    }

    public function dispatchDistribution(Request $request, int $id): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $validator = Validator::make($request->all(), [
            'kurir_nama' => 'required|string|min:2',
            'suhu_berangkat' => 'required|numeric|min:-40|max:30',
            'catatan_pengiriman' => 'nullable|string',
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => 'Data pengiriman tidak valid.'], 400);
        }

        $dist = DB::selectOne(
            'SELECT d.*, h.nama AS hospital_name, p.nama AS pmi_unit_name
             FROM blood_distributions d
             JOIN hospitals h ON h.id = d.hospital_id
             JOIN pmi_units p ON p.id = d.pmi_unit_id
             WHERE d.id = ?',
            [$id]
        );
        if (!$dist) {
            return response()->json(['error' => 'Data distribusi tidak ditemukan.'], 404);
        }
        if ($user['role'] === 'petugas' && (int) $dist->pmi_unit_id !== (int) $user['pmi_unit_id']) {
            return response()->json(['error' => 'Akses ditolak.'], 403);
        }

        $d = $request->all();
        $now = now()->toIso8601String();
        $eta = now()->addHours(2)->toIso8601String();

        DB::transaction(function () use ($id, $dist, $d, $now, $eta, $user) {
            DB::update(
                "UPDATE blood_distributions
                 SET status = 'In Transit', kurir_nama = ?, suhu_berangkat = ?, dispatched_at = ?, estimated_arrival = ?, dispatched_by = ?, catatan_pengiriman = ?, updated_at = datetime('now')
                 WHERE id = ?",
                [trim((string) $d['kurir_nama']), (float) $d['suhu_berangkat'], $now, $eta, $user['id'], $d['catatan_pengiriman'] ?? '', $id]
            );

            DB::update("UPDATE blood_requests SET status = 'In Transit', updated_at = datetime('now') WHERE id = ?", [$dist->request_id]);
            DB::insert(
                "INSERT INTO blood_request_status_histories (request_id, status_from, status_to, actor_id, notes) VALUES (?, 'Preparing', 'In Transit', ?, ?)",
                [$dist->request_id, $user['id'], "Dikirim oleh {$d['kurir_nama']} (Suhu awal {$d['suhu_berangkat']}°C)"]
            );

            $items = DB::select(
                'SELECT b.id, b.bag_code, b.status FROM blood_distribution_items di JOIN blood_bags b ON b.id = di.bag_id WHERE di.distribution_id = ?',
                [$id]
            );

            foreach ($items as $bag) {
                DB::update("UPDATE blood_bags SET status = 'pengiriman', current_stage = 10, updated_at = datetime('now') WHERE id = ?", [$bag->id]);
                $this->traceabilityService->appendTraceabilityLog([
                    'bagId' => $bag->id,
                    'bagCode' => $bag->bag_code,
                    'stageKey' => 'pengiriman',
                    'statusBefore' => $bag->status,
                    'statusAfter' => 'pengiriman',
                    'location' => "Dalam Perjalanan ({$d['kurir_nama']})",
                    'actor' => $user,
                    'notes' => "Resi {$dist->resi_number} berangkat menuju {$dist->hospital_name} pada suhu {$d['suhu_berangkat']}°C",
                    'occurredAt' => $now,
                ]);
            }

            $this->traceabilityService->recordTemperatureReading([
                'pmiUnitId' => (int) $dist->pmi_unit_id,
                'distributionId' => $id,
                'temperatureC' => (float) $d['suhu_berangkat'],
                'source' => 'manual',
                'locationLabel' => "Armada Pengiriman {$dist->resi_number}",
                'actor' => $user,
            ]);

            $this->authService->createNotification([
                'targetRole' => 'rumah_sakit',
                'hospitalId' => $dist->hospital_id,
                'category' => 'distribusi_mulai',
                'title' => "Pengiriman Darah Dimulai: {$dist->resi_number}",
                'message' => "Kurir {$d['kurir_nama']} sedang mengirimkan " . count($items) . " kantong darah (suhu awal {$d['suhu_berangkat']}°C).",
                'link' => '/distribusi',
            ]);
        });

        return response()->json(['message' => "Pengiriman {$dist->resi_number} berstatus In Transit."]);
    }

    public function receiveDistribution(Request $request, int $id): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $validator = Validator::make($request->all(), [
            'suhu_terima' => 'required|numeric|min:-40|max:30',
            'condition_status' => 'nullable|in:baik,perlu_cek',
            'catatan_penerimaan' => 'nullable|string',
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => 'Data konfirmasi penerimaan tidak valid.'], 400);
        }

        $dist = DB::selectOne(
            'SELECT d.*, h.nama AS hospital_name FROM blood_distributions d JOIN hospitals h ON h.id = d.hospital_id WHERE d.id = ?',
            [$id]
        );
        if (!$dist) {
            return response()->json(['error' => 'Data pengiriman tidak ditemukan.'], 404);
        }
        if ($user['role'] === 'rumah_sakit' && (int) $dist->hospital_id !== (int) $user['hospital_id']) {
            return response()->json(['error' => 'Akses ditolak.'], 403);
        }

        $d = $request->all();
        $condition = $d['condition_status'] ?? 'baik';
        $now = now()->toIso8601String();

        DB::transaction(function () use ($id, $dist, $d, $condition, $now, $user) {
            DB::update(
                "UPDATE blood_distributions
                 SET status = 'Completed', suhu_tiba = ?, received_at = ?, received_by = ?, catatan_penerimaan = ?, updated_at = datetime('now')
                 WHERE id = ?",
                [(float) $d['suhu_terima'], $now, $user['id'], $d['catatan_penerimaan'] ?? '', $id]
            );

            DB::update("UPDATE blood_requests SET status = 'Completed', updated_at = datetime('now') WHERE id = ?", [$dist->request_id]);
            DB::insert(
                "INSERT INTO blood_request_status_histories (request_id, status_from, status_to, actor_id, notes) VALUES (?, 'In Transit', 'Completed', ?, ?)",
                [$dist->request_id, $user['id'], "Diterima oleh {$dist->hospital_name} pada suhu {$d['suhu_terima']}°C"]
            );

            $items = DB::select(
                'SELECT b.id, b.bag_code, b.status FROM blood_distribution_items di JOIN blood_bags b ON b.id = di.bag_id WHERE di.distribution_id = ?',
                [$id]
            );

            foreach ($items as $bag) {
                DB::update(
                    'UPDATE blood_distribution_items SET verified_at_receipt = 1, verified_at = ? WHERE distribution_id = ? AND bag_id = ?',
                    [$now, $id, $bag->id]
                );
                DB::update("UPDATE blood_bags SET status = 'penerimaan_rs', current_stage = 11, updated_at = datetime('now') WHERE id = ?", [$bag->id]);
                $this->traceabilityService->appendTraceabilityLog([
                    'bagId' => $bag->id,
                    'bagCode' => $bag->bag_code,
                    'stageKey' => 'penerimaan_rs',
                    'statusBefore' => $bag->status,
                    'statusAfter' => 'penerimaan_rs',
                    'location' => $dist->hospital_name,
                    'actor' => $user,
                    'notes' => "Diterima & diverifikasi RS (Suhu tiba {$d['suhu_terima']}°C, kondisi: {$condition})",
                    'occurredAt' => $now,
                ]);
            }

            $rcptNumber = 'RCPT-' . date('Ymd') . "-{$id}";
            DB::statement(
                'INSERT OR IGNORE INTO blood_receipts (distribution_id, receipt_number, hospital_id, received_by, total_bags, condition_status, suhu_terima, notes, received_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [$id, $rcptNumber, $dist->hospital_id, $user['id'], count($items), $condition, (float) $d['suhu_terima'], $d['catatan_penerimaan'] ?? '', $now]
            );

            $this->authService->createNotification([
                'targetRole' => 'petugas',
                'pmiUnitId' => $dist->pmi_unit_id,
                'category' => 'darah_diterima',
                'title' => "Darah Diterima RS: {$dist->resi_number}",
                'message' => "{$dist->hospital_name} telah mengonfirmasi penerimaan " . count($items) . " kantong darah (suhu {$d['suhu_terima']}°C).",
                'link' => '/distribusi',
            ]);
        });

        return response()->json(['message' => "Penerimaan pengiriman {$dist->resi_number} telah diverifikasi."]);
    }

    public function useBag(Request $request, int $id): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $bag = DB::selectOne('SELECT * FROM blood_bags WHERE id = ?', [$id]);
        if (!$bag) {
            return response()->json(['error' => 'Kantong darah tidak ditemukan.'], 404);
        }
        if ($user['role'] === 'rumah_sakit' && (int) $bag->hospital_id !== (int) $user['hospital_id']) {
            return response()->json(['error' => 'Akses ditolak.'], 403);
        }

        DB::update("UPDATE blood_bags SET status = 'digunakan', digunakan_at = datetime('now'), updated_at = datetime('now') WHERE id = ?", [$id]);
        $this->authService->writeAuditLog([
            'actor' => $user,
            'action' => 'BAG_USED_CLINICAL',
            'entityType' => 'blood_bag',
            'entityId' => $bag->bag_code,
            'statusBefore' => $bag->status,
            'statusAfter' => 'digunakan',
            'notes' => 'Ditandai telah digunakan untuk transfusi pasien di RS',
        ]);

        return response()->json(['message' => "Kantong {$bag->bag_code} ditandai telah digunakan."]);
    }
}
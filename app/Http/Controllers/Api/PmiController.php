<?php

namespace App\Http\Controllers\Api;

use App\Services\AuthService;
use App\Services\TraceabilityService;
use App\Support\BloodConstants;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;

class PmiController
{
    public function __construct(
        private AuthService $authService,
        private TraceabilityService $traceabilityService
    ) {
    }

    public function listEvents(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $where = $user['role'] === 'petugas' ? 'WHERE e.pmi_unit_id = ?' : '';
        $params = $user['role'] === 'petugas' ? [$user['pmi_unit_id']] : [];

        $events = DB::select(
            "SELECT e.*, p.nama AS pmi_unit_name,
                    (SELECT COUNT(*) FROM donor_registrations r WHERE r.event_id = e.id AND r.status != 'dibatalkan') AS pendaftar_count
             FROM donor_events e
             JOIN pmi_units p ON p.id = e.pmi_unit_id
             {$where}
             ORDER BY e.tanggal_mulai DESC",
            $params
        );
        return response()->json(['events' => $events]);
    }

    public function createEvent(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $validator = Validator::make($request->all(), [
            'judul' => 'required|string|min:3',
            'deskripsi' => 'nullable|string',
            'lokasi' => 'required|string|min:3',
            'kuota' => 'required|integer|min:1|max:2000',
            'tanggal_mulai' => 'required|string|min:8',
            'tanggal_selesai' => 'required|string|min:8',
            'status' => 'nullable|in:draft,aktif,selesai,dibatalkan',
            'tipe' => 'nullable|in:umum,internal',
            'pmi_unit_id' => 'nullable|integer',
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => $validator->errors()->first()], 400);
        }

        $d = $request->all();
        $unitId = $user['role'] === 'petugas' ? $user['pmi_unit_id'] : (int) ($d['pmi_unit_id'] ?? 1);
        $status = $d['status'] ?? 'aktif';
        $tipe = $d['tipe'] ?? 'umum';

        DB::insert(
            'INSERT INTO donor_events (pmi_unit_id, judul, deskripsi, lokasi, kuota, tanggal_mulai, tanggal_selesai, status, tipe, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [
                $unitId,
                trim((string) $d['judul']),
                $d['deskripsi'] ?? '',
                trim((string) $d['lokasi']),
                (int) $d['kuota'],
                $d['tanggal_mulai'],
                $d['tanggal_selesai'],
                $status,
                $tipe,
                $user['id'],
            ]
        );
        $eventId = (int) DB::getPdo()->lastInsertId();

        $this->authService->writeAuditLog([
            'actor' => $user,
            'action' => 'EVENT_CREATED',
            'entityType' => 'donor_event',
            'entityId' => $eventId,
            'statusAfter' => $status,
            'notes' => trim((string) $d['judul']),
        ]);

        return response()->json(['id' => $eventId, 'message' => 'Kegiatan donor berhasil dibuat.'], 201);
    }

    public function updateEventStatus(Request $request, int $id): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $validator = Validator::make($request->all(), [
            'status' => 'required|in:draft,aktif,selesai,dibatalkan',
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => 'Status kegiatan tidak valid.'], 400);
        }

        $existing = DB::selectOne('SELECT * FROM donor_events WHERE id = ?', [$id]);
        if (!$existing) {
            return response()->json(['error' => 'Kegiatan tidak ditemukan.'], 404);
        }
        if ($user['role'] === 'petugas' && (int) $existing->pmi_unit_id !== (int) $user['pmi_unit_id']) {
            return response()->json(['error' => 'Akses ditolak untuk unit PMI lain.'], 403);
        }

        DB::update("UPDATE donor_events SET status = ?, updated_at = datetime('now') WHERE id = ?", [$request->input('status'), $id]);
        return response()->json(['message' => 'Status kegiatan diperbarui.']);
    }

    public function listRegistrations(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $unitFilter = $user['role'] === 'petugas' ? 'WHERE e.pmi_unit_id = ?' : '';
        $params = $user['role'] === 'petugas' ? [$user['pmi_unit_id']] : [];

        $rows = DB::select(
            "SELECT r.*, e.judul AS event_judul, e.lokasi, p.nama AS pmi_unit_name,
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
             {$unitFilter}
             ORDER BY r.created_at DESC",
            $params
        );
        return response()->json(['registrations' => $rows]);
    }

    public function checkin(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $validator = Validator::make($request->all(), [
            'registration_code' => 'required|string|min:3',
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => 'Kode registrasi QR wajib diisi.'], 400);
        }

        $code = trim((string) $request->input('registration_code'));
        $reg = DB::selectOne(
            'SELECT r.*, e.pmi_unit_id, e.judul AS event_judul, u.nama AS donor_nama
             FROM donor_registrations r
             JOIN donor_events e ON e.id = r.event_id
             JOIN users u ON u.id = r.donor_id
             WHERE r.registration_code = ?',
            [$code]
        );

        if (!$reg) {
            return response()->json(['error' => 'Kode registrasi pendonor tidak ditemukan.'], 404);
        }
        if ($user['role'] === 'petugas' && (int) $reg->pmi_unit_id !== (int) $user['pmi_unit_id']) {
            return response()->json(['error' => 'Registrasi ini milik cabang PMI lain.'], 403);
        }
        if ($reg->status !== 'menunggu_checkin') {
            return response()->json(['error' => "Status saat ini adalah '{$reg->status}', tidak dapat check-in ulang."], 400);
        }

        $adminData = $request->input('administrasi');
        $adminJson = is_array($adminData)
            ? json_encode(array_merge($adminData, ['nama_petugas_admin' => $user['nama']]))
            : null;

        DB::update(
            "UPDATE donor_registrations
             SET status = 'checked_in',
                 administrasi_json = COALESCE(?, administrasi_json),
                 checked_in_at = datetime('now'),
                 checked_in_by = ?,
                 updated_at = datetime('now')
             WHERE id = ?",
            [$adminJson, $user['id'], $reg->id]
        );

        return response()->json(['message' => "Check-in berhasil untuk {$reg->donor_nama} ({$reg->event_judul})."]);
    }

    public function wawancara(Request $request, int $registrationId): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $validator = Validator::make($request->all(), [
            'tekanan_darah' => 'required|string|min:3',
            'hasil' => 'required|in:lolos,tidak_lolos',
            'hemoglobin' => 'required|numeric|min:5|max:25',
            'golongan_darah' => 'required|string|min:2',
            'diambil_sebanyak' => 'nullable|in:350,450',
            'jenis_kantong' => 'nullable|in:S,D,T,Q',
            'metode_pengambilan' => 'nullable|in:Biasa,Aferesis,Autologus',
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => $validator->errors()->first() ?: 'Data wawancara medis tidak valid.'], 400);
        }

        $reg = DB::selectOne(
            'SELECT r.*, e.pmi_unit_id, e.lokasi, p.nama AS pmi_unit_name
             FROM donor_registrations r
             JOIN donor_events e ON e.id = r.event_id
             JOIN pmi_units p ON p.id = e.pmi_unit_id
             WHERE r.id = ?',
            [$registrationId]
        );

        if (!$reg) {
            return response()->json(['error' => 'Data registrasi tidak ditemukan.'], 404);
        }
        if ($user['role'] === 'petugas' && (int) $reg->pmi_unit_id !== (int) $user['pmi_unit_id']) {
            return response()->json(['error' => 'Akses ditolak untuk unit PMI lain.'], 403);
        }
        if (!in_array($reg->status, ['checked_in', 'lolos_donor'], true)) {
            return response()->json(['error' => "Registrasi berstatus '{$reg->status}'. Lakukan check-in terlebih dahulu."], 400);
        }

        $d = $request->all();
        $now = now()->toIso8601String();
        $split = BloodConstants::splitBloodType((string) $d['golongan_darah']);
        $diambilSebanyak = (string) ($d['diambil_sebanyak'] ?? '350');
        $jenisKantong = (string) ($d['jenis_kantong'] ?? 'S');
        $metode = (string) ($d['metode_pengambilan'] ?? 'Biasa');

        $wawancaraPayload = [
            'namaDokter' => $d['nama_dokter'] ?? $user['nama'],
            'tekananDarah' => trim((string) $d['tekanan_darah']),
            'denyutNadi' => (int) ($d['denyut_nadi'] ?? 78),
            'beratBadan' => (float) ($d['berat_badan'] ?? 60),
            'tinggiBadan' => (float) ($d['tinggi_badan'] ?? 165),
            'keadaanUmum' => $d['keadaan_umum'] ?? 'Baik',
            'suhu' => (float) ($d['suhu'] ?? 36.5),
            'riwayatMedis' => $d['riwayat_medis'] ?? '-',
            'diambilSebanyak' => (int) $diambilSebanyak,
            'jenisKantong' => $jenisKantong,
            'ditolakAlasan' => $d['ditolak_alasan'] ?? [],
            'hemoglobin' => (float) $d['hemoglobin'],
            'hasil' => $d['hasil'],
            'catatan' => $d['catatan'] ?? '',
            'petugasId' => $user['id'],
            'interviewedAt' => $now,
        ];

        $hbPayload = [
            'namaPetugasHb' => $d['nama_petugas_hb'] ?? $user['nama'],
            'metodePengambilan' => $metode,
            'kadarHb' => (float) $d['hemoglobin'],
            'abo' => $split['abo'],
            'rhesus' => $split['rhesus'] === '-' ? 'Negatif' : 'Positif',
            'golonganDarah' => $d['golongan_darah'],
            'checkedAt' => $now,
        ];

        $adminPayload = [
            'jenisDonor' => $d['jenis_donor'] ?? 'Donor Sukarela',
            'validasiDokumen' => $d['validasi_dokumen'] ?? ['KTP'],
            'riwayatDonorSebelumnya' => $d['riwayat_donor_sebelumnya'] ?? '-',
            'namaPetugasAdmin' => $d['nama_petugas_admin'] ?? $user['nama'],
        ];

        $nextStatus = $d['hasil'] === 'lolos' ? 'lolos_donor' : 'tidak_lolos';

        DB::transaction(function () use ($reg, $registrationId, $user, $d, $wawancaraPayload, $hbPayload, $adminPayload, $nextStatus, $diambilSebanyak, $jenisKantong) {
            DB::update(
                "UPDATE donor_registrations
                 SET status = ?,
                     wawancara_json = ?,
                     petugas_hb_json = ?,
                     administrasi_json = ?,
                     kuesioner_json = COALESCE(?, kuesioner_json),
                     kuesioner_detail_json = COALESCE(?, kuesioner_detail_json),
                     kuesioner_petugas_json = COALESCE(?, kuesioner_petugas_json),
                     golongan_darah_saat_donor = ?,
                     updated_at = datetime('now')
                 WHERE id = ?",
                [
                    $nextStatus,
                    json_encode($wawancaraPayload),
                    json_encode($hbPayload),
                    json_encode($adminPayload),
                    isset($d['kuesioner_jawaban']) ? json_encode($d['kuesioner_jawaban']) : null,
                    isset($d['kuesioner_detail']) ? json_encode($d['kuesioner_detail']) : null,
                    isset($d['kuesioner_petugas']) ? json_encode($d['kuesioner_petugas']) : null,
                    $d['golongan_darah'],
                    $registrationId,
                ]
            );

            if ($d['hasil'] === 'lolos') {
                $this->authService->createNotification([
                    'userId' => $reg->donor_id,
                    'category' => 'jadwal_donor',
                    'title' => 'Lolos Wawancara Dokter',
                    'message' => "Anda dinyatakan lolos seleksi medis ({$diambilSebanyak} cc, kantong {$jenisKantong}). Silakan menuju ruang Petugas Aftap untuk pengambilan darah.",
                    'link' => '/riwayat',
                ]);
            } else {
                $alasan = implode(', ', $d['ditolak_alasan'] ?? []) ?: ($d['catatan'] ?? 'pertimbangan dokter');
                $this->authService->createNotification([
                    'userId' => $reg->donor_id,
                    'category' => 'jadwal_donor',
                    'title' => 'Hasil Seleksi Medis Donor',
                    'message' => "Mohon maaf, saat ini Anda belum lolos seleksi medis donor ({$alasan}).",
                    'link' => '/riwayat',
                ]);
            }

            $this->authService->writeAuditLog([
                'actor' => $user,
                'action' => $d['hasil'] === 'lolos' ? 'WAWANCARA_DOKTER_LOLOS' : 'WAWANCARA_DOKTER_DITOLAK',
                'entityType' => 'donor_registration',
                'entityId' => $registrationId,
                'statusBefore' => $reg->status,
                'statusAfter' => $nextStatus,
                'notes' => "Dokter: {$wawancaraPayload['namaDokter']}, Hb: {$d['hemoglobin']} g/dL, TD: {$d['tekanan_darah']}",
            ]);
        });

        if ($d['hasil'] === 'tidak_lolos') {
            return response()->json([
                'message' => 'Hasil wawancara medis disimpan (Belum lolos seleksi).',
                'status' => 'tidak_lolos',
                'bagCode' => null,
            ]);
        }

        return response()->json([
            'message' => 'Wawancara Dokter & Petugas HB selesai (Lolos). Pendonor masuk antrean menu Petugas Aftap.',
            'status' => 'lolos_donor',
        ]);
    }

    public function aftap(Request $request, int $registrationId): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $validator = Validator::make($request->all(), [
            'status_pengambilan' => 'required|in:Lancar,Tak Lancar,Stop',
            'stop_cc' => 'nullable|integer|min:0|max:500',
            'volume_ml' => 'required|integer|min:10|max:600',
            'reaksi_pendonor' => 'nullable|array',
            'nama_petugas_aftap' => 'required|string|min:2',
            'jam_penusukan' => 'required|string|min:3',
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => $validator->errors()->first() ?: 'Data pengambilan darah Petugas Aftap tidak valid.'], 400);
        }

        $reg = DB::selectOne(
            'SELECT r.*, e.pmi_unit_id, e.lokasi, p.nama AS pmi_unit_name
             FROM donor_registrations r
             JOIN donor_events e ON e.id = r.event_id
             JOIN pmi_units p ON p.id = e.pmi_unit_id
             WHERE r.id = ?',
            [$registrationId]
        );

        if (!$reg) {
            return response()->json(['error' => 'Data registrasi pendonor tidak ditemukan.'], 404);
        }
        if ($user['role'] === 'petugas' && (int) $reg->pmi_unit_id !== (int) $user['pmi_unit_id']) {
            return response()->json(['error' => 'Akses ditolak untuk unit PMI lain.'], 403);
        }
        if ($reg->status !== 'lolos_donor') {
            return response()->json(['error' => "Pendonor berstatus '{$reg->status}'. Pengambilan darah oleh Petugas Aftap hanya untuk pendonor berstatus lolos wawancara dokter."], 400);
        }

        $d = $request->all();
        $wawancara = $reg->wawancara_json ? json_decode($reg->wawancara_json, true) : [];
        $hbInfo = $reg->petugas_hb_json ? json_decode($reg->petugas_hb_json, true) : [];
        $golonganDarah = $reg->golongan_darah_saat_donor ?: ($hbInfo['golonganDarah'] ?? 'O+');
        $metode = $hbInfo['metodePengambilan'] ?? 'Biasa';
        $komponenAwal = $metode === 'Aferesis' ? 'AFERESIS' : 'WB';
        $effectiveVolume = ($d['status_pengambilan'] === 'Stop' && isset($d['stop_cc']) && $d['stop_cc'] !== null)
            ? (int) $d['stop_cc']
            : (int) $d['volume_ml'];
        $isMisluk = $d['status_pengambilan'] === 'Stop' && $effectiveVolume < 250;
        $reaksi = is_array($d['reaksi_pendonor'] ?? null) ? $d['reaksi_pendonor'] : [];

        $result = DB::transaction(function () use ($reg, $registrationId, $user, $d, $wawancara, $hbInfo, $golonganDarah, $metode, $komponenAwal, $effectiveVolume, $isMisluk, $reaksi) {
            $donationNumber = $this->traceabilityService->generateDonationNumber();
            $now = now()->toIso8601String();

            $aftapPayload = [
                'statusPengambilan' => $d['status_pengambilan'],
                'stopCc' => $d['stop_cc'] ?? null,
                'volumeMl' => $effectiveVolume,
                'reaksiPendonor' => $reaksi,
                'reaksiLainnya' => $d['reaksi_lainnya'] ?? '',
                'namaPetugasAftap' => trim((string) $d['nama_petugas_aftap']),
                'jamPenusukan' => trim((string) $d['jam_penusukan']),
                'noKantongFisik' => $d['no_kantong_fisik'] ?? '',
                'catatan' => $d['catatan'] ?? '',
                'recordedBy' => $user['id'],
                'recordedAt' => $now,
            ];

            DB::update(
                "UPDATE donor_registrations SET status = 'selesai', aftap_json = ?, selesai_at = ?, updated_at = datetime('now') WHERE id = ?",
                [json_encode($aftapPayload), $now, $registrationId]
            );

            DB::insert(
                'INSERT INTO blood_donations
                 (donation_number, donor_id, registration_id, pmi_unit_id, collected_by, volume_ml, tekanan_darah, hemoglobin, berat_badan,
                  denyut_nadi, tinggi_badan, suhu_tubuh, keadaan_umum, jenis_kantong, metode_pengambilan,
                  nama_dokter, nama_petugas_hb, nama_petugas_aftap, jam_penusukan, status_pengambilan, stop_cc, reaksi_pendonor_json, no_kantong_fisik, collected_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [
                    $donationNumber,
                    $reg->donor_id,
                    $registrationId,
                    $reg->pmi_unit_id,
                    $user['id'],
                    $effectiveVolume,
                    $wawancara['tekananDarah'] ?? '120/80',
                    $wawancara['hemoglobin'] ?? $hbInfo['kadarHb'] ?? 14.0,
                    $wawancara['beratBadan'] ?? 60,
                    $wawancara['denyutNadi'] ?? 78,
                    $wawancara['tinggiBadan'] ?? 165,
                    $wawancara['suhu'] ?? 36.5,
                    $wawancara['keadaanUmum'] ?? 'Baik',
                    $wawancara['jenisKantong'] ?? 'S',
                    $metode,
                    $wawancara['namaDokter'] ?? '',
                    $hbInfo['namaPetugasHb'] ?? '',
                    trim((string) $d['nama_petugas_aftap']),
                    trim((string) $d['jam_penusukan']),
                    $d['status_pengambilan'],
                    $d['stop_cc'] ?? null,
                    json_encode($reaksi),
                    $d['no_kantong_fisik'] ?? '',
                    $now,
                ]
            );

            $donationId = (int) DB::getPdo()->lastInsertId();
            $createdBag = $this->traceabilityService->createBloodBagFromDonation([
                'donationId' => $donationId,
                'donationNumber' => $donationNumber,
                'donorId' => (int) $reg->donor_id,
                'pmiUnitId' => (int) $reg->pmi_unit_id,
                'golonganDarah' => $golonganDarah,
                'komponen' => $komponenAwal,
                'locationName' => $reg->pmi_unit_name,
                'actor' => $user,
                'collectedAt' => $now,
            ]);

            if ($isMisluk) {
                DB::update(
                    "UPDATE blood_bags SET status = 'rusak', catatan = ?, updated_at = datetime('now') WHERE id = ?",
                    ["Pengambilan stop pada {$effectiveVolume} cc (misluk) oleh Petugas Aftap {$d['nama_petugas_aftap']}", $createdBag['bagId']]
                );
            }

            DB::insert(
                'INSERT INTO donor_histories (donor_id, pmi_unit_id, event_id, bag_id_code, golongan_darah, volume_ml, tanggal_donor, catatan)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                [
                    $reg->donor_id,
                    $reg->pmi_unit_id,
                    $reg->event_id,
                    $createdBag['bagCode'],
                    $golonganDarah,
                    $effectiveVolume,
                    $now,
                    $d['catatan'] ?? "Aftap: {$d['status_pengambilan']} ({$d['jam_penusukan']})",
                ]
            );

            DB::update(
                "UPDATE donor_profiles
                 SET golongan_darah = COALESCE(golongan_darah, ?),
                     last_donation_date = ?,
                     total_donations = total_donations + 1,
                     updated_at = datetime('now')
                 WHERE user_id = ?",
                [$golonganDarah, substr($now, 0, 10), $reg->donor_id]
            );

            $this->authService->createNotification([
                'userId' => $reg->donor_id,
                'category' => 'jadwal_donor',
                'title' => 'Terima Kasih! Pengambilan Darah Selesai',
                'message' => "Kantong darah {$createdBag['bagCode']} ({$effectiveVolume} mL) telah selesai diambil oleh Petugas Aftap {$d['nama_petugas_aftap']}.",
                'link' => '/riwayat',
            ]);

            $this->authService->writeAuditLog([
                'actor' => $user,
                'action' => 'PETUGAS_AFTAP_COMPLETED',
                'entityType' => 'blood_bag',
                'entityId' => $createdBag['bagCode'],
                'statusBefore' => 'lolos_donor',
                'statusAfter' => $isMisluk ? 'rusak' : 'pengambilan_darah',
                'notes' => "Petugas Aftap: {$d['nama_petugas_aftap']}, Jam: {$d['jam_penusukan']}, Status: {$d['status_pengambilan']} ({$effectiveVolume} cc)",
            ]);

            return [
                'bagId' => $createdBag['bagId'],
                'bagCode' => $createdBag['bagCode'],
                'donationNumber' => $donationNumber,
                'isMisluk' => $isMisluk,
            ];
        });

        $msg = $result['isMisluk']
            ? "Pengambilan stop ({$effectiveVolume} cc / misluk) dicatat sebagai kantong {$result['bagCode']} (tidak layak olah)."
            : "Pengambilan darah oleh Petugas Aftap selesai. Kantong {$result['bagCode']} diterbitkan & siap uji lab IMLTD.";

        return response()->json(array_merge(['message' => $msg], $result), 201);
    }

    public function listDonors(): JsonResponse
    {
        $donors = DB::select(
            "SELECT u.id, u.nama, u.telepon, u.email, u.is_active, u.created_at,
                    dp.donor_code, dp.golongan_darah, dp.jenis_kelamin, dp.alamat, dp.last_donation_date, dp.total_donations
             FROM users u
             LEFT JOIN donor_profiles dp ON dp.user_id = u.id
             WHERE u.role = 'pendonor'
             ORDER BY u.created_at DESC"
        );
        return response()->json(['donors' => $donors]);
    }

    public function labTest(Request $request, int $id): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $validator = Validator::make($request->all(), [
            'hiv' => 'required|in:non_reaktif,reaktif',
            'hbv' => 'required|in:non_reaktif,reaktif',
            'hcv' => 'required|in:non_reaktif,reaktif',
            'sifilis' => 'required|in:non_reaktif,reaktif',
            'golongan_konfirmasi' => 'required|string|min:2',
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => 'Hasil uji laboratorium tidak valid.'], 400);
        }

        $bag = DB::selectOne(
            'SELECT b.*, p.nama AS pmi_unit_name FROM blood_bags b JOIN pmi_units p ON p.id = b.pmi_unit_id WHERE b.id = ?',
            [$id]
        );
        if (!$bag) {
            return response()->json(['error' => 'Kantong darah tidak ditemukan.'], 404);
        }
        if ($user['role'] === 'petugas' && (int) $bag->pmi_unit_id !== (int) $user['pmi_unit_id']) {
            return response()->json(['error' => 'Akses ditolak untuk unit PMI lain.'], 403);
        }

        $d = $request->all();
        $anyReactive = in_array('reaktif', [$d['hiv'], $d['hbv'], $d['hcv'], $d['sifilis']], true);
        $hasil = $anyReactive ? 'karantina' : 'lolos';
        $nextStatus = $anyReactive ? 'karantina' : 'pemeriksaan_lab';
        $now = now()->toIso8601String();

        DB::transaction(function () use ($id, $bag, $user, $d, $anyReactive, $hasil, $nextStatus, $now) {
            DB::insert(
                'INSERT INTO blood_tests (bag_id, tested_by, hiv, hbv, hcv, sifilis, golongan_konfirmasi, hasil, catatan, tested_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [$id, $user['id'], $d['hiv'], $d['hbv'], $d['hcv'], $d['sifilis'], $d['golongan_konfirmasi'], $hasil, $d['catatan'] ?? '', $now]
            );

            DB::update(
                "UPDATE blood_bags SET status = ?, current_stage = 3, golongan_darah = ?, tanggal_pemeriksaan = ?, updated_at = datetime('now') WHERE id = ?",
                [$nextStatus, $d['golongan_konfirmasi'], $now, $id]
            );

            $this->traceabilityService->appendTraceabilityLog([
                'bagId' => $id,
                'bagCode' => $bag->bag_code,
                'stageKey' => 'pemeriksaan_lab',
                'statusBefore' => $bag->status,
                'statusAfter' => $nextStatus,
                'location' => "{$bag->pmi_unit_name} - Lab IMLTD",
                'actor' => $user,
                'notes' => $anyReactive
                    ? 'Reaktif IMLTD terdeteksi — kantong dialihkan ke karantina (' . ($d['catatan'] ?? 'konfirmasi ulang') . ')'
                    : "IMLTD Non-Reaktif & Konfirmasi Golongan {$d['golongan_konfirmasi']} lolos",
                'occurredAt' => $now,
            ]);
        });

        return response()->json(['message' => "Hasil uji lab untuk {$bag->bag_code} disimpan ({$hasil}).", 'hasil' => $hasil, 'nextStatus' => $nextStatus]);
    }

    public function processBag(Request $request, int $id): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $validator = Validator::make($request->all(), [
            'komponen_hasil' => 'required|in:WB,PRC,TC,FFP,AHF,PRC_LD_TC,AFERESIS',
            'volume_ml' => 'required|integer|min:50|max:600',
            'storage_location_id' => 'required|integer',
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => 'Data pengolahan komponen tidak valid.'], 400);
        }

        $bag = DB::selectOne(
            'SELECT b.*, p.nama AS pmi_unit_name FROM blood_bags b JOIN pmi_units p ON p.id = b.pmi_unit_id WHERE b.id = ?',
            [$id]
        );
        if (!$bag) {
            return response()->json(['error' => 'Kantong darah tidak ditemukan.'], 404);
        }
        if ($user['role'] === 'petugas' && (int) $bag->pmi_unit_id !== (int) $user['pmi_unit_id']) {
            return response()->json(['error' => 'Akses ditolak.'], 403);
        }
        if (in_array($bag->status, ['karantina', 'rusak', 'kedaluwarsa'], true)) {
            return response()->json(['error' => "Kantong berstatus '{$bag->status}' tidak dapat diolah menjadi stok tersedia."], 400);
        }

        $d = $request->all();
        $storage = DB::selectOne('SELECT * FROM blood_storage_locations WHERE id = ?', [$d['storage_location_id']]);
        if (!$storage) {
            return response()->json(['error' => 'Lokasi penyimpanan tidak ditemukan.'], 404);
        }

        $now = now()->toIso8601String();
        $expDays = BloodConstants::EXPIRY_DAYS[$d['komponen_hasil']] ?? 35;
        $expiryDate = (new \DateTimeImmutable($bag->tanggal_pengambilan))->modify("+{$expDays} days")->format(\DateTimeInterface::ATOM);

        DB::transaction(function () use ($id, $bag, $user, $d, $storage, $now, $expiryDate) {
            DB::insert(
                'INSERT INTO blood_processing_records (bag_id, processed_by, komponen_asal, komponen_hasil, volume_ml, storage_location_id, catatan, processed_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                [$id, $user['id'], $bag->komponen_darah, $d['komponen_hasil'], (int) $d['volume_ml'], (int) $d['storage_location_id'], $d['catatan'] ?? '', $now]
            );

            DB::update(
                "UPDATE blood_bags
                 SET komponen_darah = ?, storage_location_id = ?, tanggal_pengolahan = ?, tanggal_kedaluwarsa = ?, status = 'darah_tersedia', current_stage = 6, updated_at = datetime('now')
                 WHERE id = ?",
                [$d['komponen_hasil'], (int) $d['storage_location_id'], $now, $expiryDate, $id]
            );

            DB::insert(
                "INSERT INTO blood_inventory_movements (pmi_unit_id, bag_id, golongan_darah, komponen_darah, delta, movement_type, alasan, actor_id)
                 VALUES (?, ?, ?, ?, 1, 'masuk', ?, ?)",
                [$bag->pmi_unit_id, $id, $bag->golongan_darah, $d['komponen_hasil'], "Pengolahan {$d['komponen_hasil']} selesai & siap distribusi", $user['id']]
            );

            $this->traceabilityService->appendTraceabilityLog([
                'bagId' => $id,
                'bagCode' => $bag->bag_code,
                'stageKey' => 'pengolahan_komponen',
                'statusBefore' => $bag->status,
                'statusAfter' => 'pengolahan_komponen',
                'location' => "{$bag->pmi_unit_name} - Lab Pengolahan",
                'actor' => $user,
                'notes' => "Komponen diolah menjadi {$d['komponen_hasil']} ({$d['volume_ml']} mL)",
                'occurredAt' => $now,
            ]);

            $this->traceabilityService->appendTraceabilityLog([
                'bagId' => $id,
                'bagCode' => $bag->bag_code,
                'stageKey' => 'penyimpanan',
                'statusBefore' => 'pengolahan_komponen',
                'statusAfter' => 'penyimpanan',
                'location' => $storage->nama,
                'actor' => $user,
                'notes' => "Disimpan pada {$storage->nama}",
                'occurredAt' => $now,
            ]);

            $this->traceabilityService->appendTraceabilityLog([
                'bagId' => $id,
                'bagCode' => $bag->bag_code,
                'stageKey' => 'darah_tersedia',
                'statusBefore' => 'penyimpanan',
                'statusAfter' => 'darah_tersedia',
                'location' => $storage->nama,
                'actor' => $user,
                'notes' => "Kantong {$bag->bag_code} dinyatakan tersedia untuk permintaan RS",
                'occurredAt' => $now,
            ]);
        });

        return response()->json(['message' => "Kantong {$bag->bag_code} selesai diolah menjadi {$d['komponen_hasil']} dan masuk stok tersedia."]);
    }

    public function inventory(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $unitParam = $request->query('pmi_unit_id') ? (int) $request->query('pmi_unit_id') : null;
        $scopedUnit = $user['role'] === 'petugas' ? $user['pmi_unit_id'] : $unitParam;

        $matrix = $this->traceabilityService->getComputedInventoryMatrix($scopedUnit);
        $params = $scopedUnit ? [$scopedUnit] : [];

        $minLevels = DB::select(
            'SELECT m.*, p.nama AS pmi_unit_name
             FROM minimum_stock_levels m JOIN pmi_units p ON p.id = m.pmi_unit_id ' .
            ($scopedUnit ? 'WHERE m.pmi_unit_id = ?' : ''),
            $params
        );

        $movements = DB::select(
            'SELECT mv.*, b.bag_code, p.nama AS pmi_unit_name, u.nama AS actor_name
             FROM blood_inventory_movements mv
             LEFT JOIN blood_bags b ON b.id = mv.bag_id
             JOIN pmi_units p ON p.id = mv.pmi_unit_id
             LEFT JOIN users u ON u.id = mv.actor_id ' .
            ($scopedUnit ? 'WHERE mv.pmi_unit_id = ? ' : '') .
            'ORDER BY mv.created_at DESC LIMIT 40',
            $params
        );

        $nearExpiryBags = DB::select(
            "SELECT b.id, b.bag_code, b.golongan_darah, b.komponen_darah, b.tanggal_kedaluwarsa, b.status, p.nama AS pmi_unit_name, s.nama AS storage_name
             FROM blood_bags b
             JOIN pmi_units p ON p.id = b.pmi_unit_id
             LEFT JOIN blood_storage_locations s ON s.id = b.storage_location_id
             WHERE b.status = 'darah_tersedia'
               AND datetime(b.tanggal_kedaluwarsa) <= datetime('now', '+7 days') " .
            ($scopedUnit ? 'AND b.pmi_unit_id = ? ' : '') .
            'ORDER BY b.tanggal_kedaluwarsa ASC',
            $params
        );

        return response()->json(compact('matrix', 'minLevels', 'movements', 'nearExpiryBags'));
    }

    public function adjustInventory(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $validator = Validator::make($request->all(), [
            'bag_id' => 'required|integer',
            'new_status' => 'required|in:darah_tersedia,karantina,rusak,kedaluwarsa',
            'alasan' => 'required|string|min:5',
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => $validator->errors()->first()], 400);
        }

        $d = $request->all();
        $bag = DB::selectOne(
            'SELECT b.*, p.nama AS pmi_unit_name FROM blood_bags b JOIN pmi_units p ON p.id = b.pmi_unit_id WHERE b.id = ?',
            [$d['bag_id']]
        );
        if (!$bag) {
            return response()->json(['error' => 'Kantong darah tidak ditemukan.'], 404);
        }
        if ($user['role'] === 'petugas' && (int) $bag->pmi_unit_id !== (int) $user['pmi_unit_id']) {
            return response()->json(['error' => 'Akses ditolak untuk unit PMI lain.'], 403);
        }

        DB::transaction(function () use ($bag, $d, $user) {
            DB::update("UPDATE blood_bags SET status = ?, catatan = ?, updated_at = datetime('now') WHERE id = ?", [$d['new_status'], $d['alasan'], $bag->id]);

            $delta = 0;
            if ($bag->status === 'darah_tersedia' && $d['new_status'] !== 'darah_tersedia') {
                $delta = -1;
            } elseif ($d['new_status'] === 'darah_tersedia' && $bag->status !== 'darah_tersedia') {
                $delta = 1;
            }

            $mvType = match ($d['new_status']) {
                'karantina' => 'karantina',
                'kedaluwarsa' => 'kedaluwarsa',
                default => 'penyesuaian',
            };

            DB::insert(
                'INSERT INTO blood_inventory_movements (pmi_unit_id, bag_id, golongan_darah, komponen_darah, delta, movement_type, alasan, actor_id)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                [$bag->pmi_unit_id, $bag->id, $bag->golongan_darah, $bag->komponen_darah, $delta, $mvType, $d['alasan'], $user['id']]
            );

            $this->authService->writeAuditLog([
                'actor' => $user,
                'action' => 'INVENTORY_ADJUSTMENT',
                'entityType' => 'blood_bag',
                'entityId' => $bag->bag_code,
                'statusBefore' => $bag->status,
                'statusAfter' => $d['new_status'],
                'notes' => $d['alasan'],
            ]);

            if ($delta < 0) {
                $this->traceabilityService->checkAndNotifyCriticalStock((int) $bag->pmi_unit_id, $bag->golongan_darah, $bag->komponen_darah);
            }
        });

        return response()->json(['message' => "Status kantong {$bag->bag_code} disesuaikan menjadi '{$d['new_status']}'."]);
    }

    public function updateMinimumStock(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $validator = Validator::make($request->all(), [
            'golongan_darah' => 'required|string|min:2',
            'komponen_darah' => 'required|string|min:2',
            'min_qty' => 'required|integer|min:0|max:500',
            'pmi_unit_id' => 'nullable|integer',
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => 'Input batas minimum stok tidak valid.'], 400);
        }

        $unitId = $user['role'] === 'petugas' ? $user['pmi_unit_id'] : (int) ($request->input('pmi_unit_id') ?? 1);
        DB::statement(
            'INSERT INTO minimum_stock_levels (pmi_unit_id, golongan_darah, komponen_darah, min_qty)
             VALUES (?, ?, ?, ?)
             ON CONFLICT(pmi_unit_id, golongan_darah, komponen_darah) DO UPDATE SET min_qty = excluded.min_qty',
            [$unitId, $request->input('golongan_darah'), $request->input('komponen_darah'), (int) $request->input('min_qty')]
        );

        return response()->json(['message' => 'Minimum stock level diperbarui.']);
    }

    public function listNews(): JsonResponse
    {
        return response()->json(['articles' => DB::select('SELECT * FROM news_articles ORDER BY created_at DESC')]);
    }

    public function createNews(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $validator = Validator::make($request->all(), [
            'judul' => 'required|string|min:4',
            'kategori' => 'required|string|min:2',
            'konten' => 'required|string|min:15',
            'status' => 'nullable|in:draft,published',
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => $validator->errors()->first()], 400);
        }

        $judul = trim((string) $request->input('judul'));
        $status = $request->input('status') ?? 'published';
        $slug = trim(preg_replace('/[^a-z0-9]+/', '-', strtolower($judul)), '-') . '-' . substr((string) time(), -4);
        $pubAt = $status === 'published' ? now()->toIso8601String() : null;

        DB::insert(
            'INSERT INTO news_articles (judul, slug, kategori, konten, cover_image, author_id, status, published_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [
                $judul,
                $slug,
                trim((string) $request->input('kategori')),
                trim((string) $request->input('konten')),
                '/src/assets/images/donor_community_drive_1796543314134.jpg',
                $user['id'],
                $status,
                $pubAt,
            ]
        );

        return response()->json(['id' => (int) DB::getPdo()->lastInsertId(), 'slug' => $slug], 201);
    }
}

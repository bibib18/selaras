<?php

namespace App\Http\Controllers\Api;

use App\Services\AuthService;
use App\Support\BloodConstants;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;

class DonorController
{
    public function __construct(private AuthService $authService)
    {
    }

    public function getProfile(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $profile = DB::selectOne('SELECT * FROM donor_profiles WHERE user_id = ?', [$user['id']]);
        return response()->json(['user' => $user, 'profile' => $profile]);
    }

    public function updateProfile(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $validator = Validator::make($request->all(), [
            'nama' => 'required|string|min:2',
            'nik' => 'nullable|string|max:30',
            'tanggal_lahir' => 'nullable|string',
            'tempat_lahir' => 'nullable|string',
            'jenis_kelamin' => 'required|in:L,P',
            'golongan_darah' => 'required|string|min:2',
            'alamat' => 'required|string|min:3',
            'kelurahan' => 'nullable|string',
            'kecamatan' => 'nullable|string',
            'kota' => 'nullable|string',
            'alamat_kantor' => 'nullable|string',
            'telepon_kantor' => 'nullable|string',
            'pekerjaan' => 'nullable|string',
            'berat_badan' => 'nullable|numeric|min:35|max:200',
            'penghargaan_json' => 'nullable|array',
            'bersedia_puasa' => 'nullable|boolean',
            'bersedia_keperluan_tertentu' => 'nullable|boolean',
        ]);

        if ($validator->fails()) {
            return response()->json(['error' => $validator->errors()->first()], 400);
        }

        $d = $request->all();
        $rhesus = str_ends_with((string) $d['golongan_darah'], '-') ? '-' : '+';

        DB::transaction(function () use ($d, $rhesus, $user) {
            DB::update("UPDATE users SET nama = ?, updated_at = datetime('now') WHERE id = ?", [trim((string) $d['nama']), $user['id']]);
            DB::update(
                "UPDATE donor_profiles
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
                 WHERE user_id = ?",
                [
                    $d['nik'] ?? '',
                    $d['tanggal_lahir'] ?? null,
                    $d['tempat_lahir'] ?? null,
                    $d['jenis_kelamin'],
                    $d['golongan_darah'],
                    $rhesus,
                    trim((string) $d['alamat']),
                    $d['kelurahan'] ?? null,
                    $d['kecamatan'] ?? null,
                    $d['kota'] ?? null,
                    $d['alamat_kantor'] ?? null,
                    $d['telepon_kantor'] ?? null,
                    $d['pekerjaan'] ?? null,
                    $d['berat_badan'] ?? null,
                    isset($d['penghargaan_json']) ? json_encode($d['penghargaan_json']) : null,
                    isset($d['bersedia_puasa']) ? ($d['bersedia_puasa'] ? 1 : 0) : null,
                    isset($d['bersedia_keperluan_tertentu']) ? ($d['bersedia_keperluan_tertentu'] ? 1 : 0) : null,
                    $user['id'],
                ]
            );
        });

        $profile = DB::selectOne('SELECT * FROM donor_profiles WHERE user_id = ?', [$user['id']]);
        return response()->json(['profile' => $profile, 'message' => 'Profil pendonor berhasil diperbarui.']);
    }

    public function listEvents(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $events = DB::select(
            "SELECT e.*, p.nama AS pmi_unit_name, p.kota,
                    (SELECT COUNT(*) FROM donor_registrations r WHERE r.event_id = e.id AND r.status != 'dibatalkan') AS pendaftar_count,
                    (SELECT r2.id FROM donor_registrations r2 WHERE r2.event_id = e.id AND r2.donor_id = ? LIMIT 1) AS my_registration_id,
                    (SELECT r3.status FROM donor_registrations r3 WHERE r3.event_id = e.id AND r3.donor_id = ? LIMIT 1) AS my_registration_status,
                    (SELECT r4.registration_code FROM donor_registrations r4 WHERE r4.event_id = e.id AND r4.donor_id = ? LIMIT 1) AS my_registration_code,
                    (SELECT r5.nomor_antrian FROM donor_registrations r5 WHERE r5.event_id = e.id AND r5.donor_id = ? LIMIT 1) AS my_nomor_antrian
             FROM donor_events e
             JOIN pmi_units p ON p.id = e.pmi_unit_id
             WHERE e.status = 'aktif' AND e.tipe = 'umum'
             ORDER BY e.tanggal_mulai ASC",
            [$user['id'], $user['id'], $user['id'], $user['id']]
        );
        return response()->json(['events' => $events]);
    }

    public function registerEvent(Request $request, int $id): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $event = DB::selectOne("SELECT * FROM donor_events WHERE id = ? AND status = 'aktif'", [$id]);
        if (!$event) {
            return response()->json(['error' => 'Kegiatan donor tidak ditemukan atau belum aktif.'], 404);
        }

        $profile = DB::selectOne('SELECT * FROM donor_profiles WHERE user_id = ?', [$user['id']]);
        $jawaban = is_array($request->input('jawaban')) ? $request->input('jawaban') : [];
        $detail = is_array($request->input('detail')) ? $request->input('detail') : [];
        $informedConsent = $request->input('informed_consent_agreed') === false ? 0 : 1;

        if (!$informedConsent) {
            return response()->json(['error' => 'Persetujuan Informed Consent Donor wajib dicentang sebelum mendaftar.'], 400);
        }

        $evalResult = BloodConstants::evaluateKuesioner($jawaban, $profile->jenis_kelamin ?? null);

        $count = (int) DB::selectOne("SELECT COUNT(*) AS c FROM donor_registrations WHERE event_id = ? AND status != 'dibatalkan'", [$id])->c;
        if ($count >= (int) $event->kuota) {
            return response()->json(['error' => 'Kuota peserta untuk kegiatan ini sudah penuh.'], 400);
        }

        $maxAntrian = (int) (DB::selectOne(
            'SELECT COALESCE(MAX(nomor_antrian), 0) AS max_no FROM donor_registrations WHERE event_id = ?',
            [$id]
        )->max_no ?? 0);
        $nomorAntrian = $maxAntrian + 1;
        $kodeAntrian = sprintf('A-%03d', $nomorAntrian);

        $regCode = sprintf('REG-%s-%d', date('Y'), random_int(1000, 9999));

        try {
            DB::insert(
                "INSERT INTO donor_registrations
                 (registration_code, nomor_antrian, donor_id, event_id, status, kuesioner_json, kuesioner_detail_json, kuesioner_lolos, informed_consent_agreed)
                 VALUES (?, ?, ?, ?, 'menunggu_checkin', ?, ?, ?, ?)",
                [
                    $regCode,
                    $nomorAntrian,
                    $user['id'],
                    $id,
                    json_encode($jawaban),
                    json_encode($detail),
                    $evalResult['lolos'] ? 1 : 0,
                    $informedConsent,
                ]
            );
            $regId = (int) DB::getPdo()->lastInsertId();

            $this->authService->createNotification([
                'userId' => $user['id'],
                'category' => 'kegiatan_donor',
                'title' => "Pendaftaran Kegiatan Berhasil: {$event->judul}",
                'message' => "Nomor antrian Anda {$kodeAntrian} (Kode QR: {$regCode}). Tunjukkan QR Code saat check-in di lokasi.",
                'link' => '/kegiatan',
            ]);

            return response()->json([
                'id' => $regId,
                'registration_code' => $regCode,
                'nomor_antrian' => $nomorAntrian,
                'kuesioner_lolos' => $evalResult['lolos'],
                'keputusan' => $evalResult['keputusan'],
                'tunda_sampai' => $evalResult['tunda_sampai'],
                'catatan_kuesioner' => $evalResult['bermasalah'],
            ], 201);
        } catch (\Throwable $e) {
            return response()->json(['error' => 'Anda sudah terdaftar pada kegiatan ini.'], 409);
        }
    }

    public function cancelRegistration(Request $request, int $id): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $reg = DB::selectOne('SELECT * FROM donor_registrations WHERE id = ? AND donor_id = ?', [$id, $user['id']]);
        if (!$reg) {
            return response()->json(['error' => 'Pendaftaran tidak ditemukan.'], 404);
        }
        if ($reg->status !== 'menunggu_checkin') {
            return response()->json(['error' => 'Pendaftaran yang sudah diproses tidak dapat dibatalkan.'], 400);
        }

        DB::update("UPDATE donor_registrations SET status = 'dibatalkan', updated_at = datetime('now') WHERE id = ?", [$id]);
        return response()->json(['message' => 'Pendaftaran kegiatan berhasil dibatalkan.']);
    }

    public function histories(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $histories = DB::select(
            'SELECT h.*, p.nama AS pmi_unit_name, e.judul AS event_judul
             FROM donor_histories h
             JOIN pmi_units p ON p.id = h.pmi_unit_id
             LEFT JOIN donor_events e ON e.id = h.event_id
             WHERE h.donor_id = ?
             ORDER BY h.tanggal_donor DESC',
            [$user['id']]
        );

        $registrations = DB::select(
            'SELECT r.*, e.judul, e.lokasi, e.tanggal_mulai, p.nama AS pmi_unit_name
             FROM donor_registrations r
             JOIN donor_events e ON e.id = r.event_id
             JOIN pmi_units p ON p.id = e.pmi_unit_id
             WHERE r.donor_id = ?
             ORDER BY r.created_at DESC',
            [$user['id']]
        );

        return response()->json(['histories' => $histories, 'registrations' => $registrations]);
    }
}
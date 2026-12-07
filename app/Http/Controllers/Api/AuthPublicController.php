<?php

namespace App\Http\Controllers\Api;

use App\Services\AuthService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;

class AuthPublicController
{
    public function __construct(private AuthService $authService)
    {
    }

    public function health(): JsonResponse
    {
        return response()->json([
            'status' => 'ok',
            'app' => 'SELARAS+',
            'backend' => 'laravel',
            'database' => 'sqlite',
        ]);
    }

    public function login(Request $request): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'identifier' => 'required|string|min:3',
            'password' => 'required|string|min:6',
        ], [
            'identifier.required' => 'Email atau nomor telepon wajib diisi',
            'identifier.min' => 'Email atau nomor telepon wajib diisi',
            'password.min' => 'Password minimal 6 karakter',
        ]);

        if ($validator->fails()) {
            return response()->json(['error' => $validator->errors()->first()], 400);
        }

        $identifier = trim((string) $request->input('identifier'));
        $password = (string) $request->input('password');
        $normalized = strtolower($identifier);

        $userRow = DB::selectOne(
            'SELECT id, role, email, telepon, password_hash, is_active
             FROM users
             WHERE lower(email) = ? OR telepon = ?',
            [$normalized, $identifier]
        );

        if (!$userRow || !$this->authService->verifyPassword($password, $userRow->password_hash)) {
            DB::insert(
                "INSERT INTO login_activities (user_id, identifier, role, status, ip_address, user_agent)
                 VALUES (?, ?, ?, 'failed', ?, ?)",
                [
                    $userRow->id ?? null,
                    $identifier,
                    $userRow->role ?? null,
                    $request->ip() ?? '',
                    (string) $request->userAgent(),
                ]
            );
            return response()->json(['error' => 'Email/telepon atau password salah.'], 401);
        }

        if (!(int) $userRow->is_active) {
            return response()->json(['error' => 'Akun Anda dinonaktifkan. Hubungi Super Admin.'], 403);
        }

        $user = $this->authService->loadAuthUser((int) $userRow->id);
        if (!$user) {
            return response()->json(['error' => 'Gagal memuat profil pengguna.'], 401);
        }

        DB::insert(
            "INSERT INTO login_activities (user_id, identifier, role, status, ip_address, user_agent)
             VALUES (?, ?, ?, 'success', ?, ?)",
            [
                $user['id'],
                $identifier,
                $user['role'],
                $request->ip() ?? '',
                (string) $request->userAgent(),
            ]
        );

        $token = $this->authService->signAuthToken($user['id'], $user['role']);
        return response()->json(['token' => $token, 'user' => $user]);
    }

    public function registerPendonor(Request $request): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'nama' => 'required|string|min:2',
            'telepon' => 'required|string|min:9',
            'email' => 'nullable|email',
            'password' => 'required|string|min:6',
            'golongan_darah' => 'nullable|string',
            'jenis_kelamin' => 'nullable|in:L,P',
        ]);

        if ($validator->fails()) {
            return response()->json(['error' => $validator->errors()->first()], 400);
        }

        $nama = trim((string) $request->input('nama'));
        $telepon = trim((string) $request->input('telepon'));
        $rawEmail = trim((string) $request->input('email', ''));
        $emailVal = $rawEmail !== '' ? strtolower($rawEmail) : null;
        $password = (string) $request->input('password');
        $gol = $request->input('golongan_darah') ?: null;
        $jenisKelamin = $request->input('jenis_kelamin') ?: null;

        $duplicate = DB::selectOne(
            'SELECT id FROM users WHERE telepon = ? OR (? IS NOT NULL AND lower(email) = ?)',
            [$telepon, $emailVal, $emailVal]
        );
        if ($duplicate) {
            return response()->json(['error' => 'Nomor telepon atau email sudah terdaftar.'], 409);
        }

        $createdUser = DB::transaction(function () use ($nama, $emailVal, $telepon, $password, $gol, $jenisKelamin) {
            $passHash = $this->authService->hashPassword($password);
            DB::insert(
                "INSERT INTO users (role, nama, email, telepon, password_hash) VALUES ('pendonor', ?, ?, ?, ?)",
                [$nama, $emailVal, $telepon, $passHash]
            );
            $userId = (int) DB::getPdo()->lastInsertId();
            $donorCode = sprintf('DNR-%s-%04d', date('Y'), $userId);
            $rhesus = $gol ? (str_ends_with($gol, '-') ? '-' : '+') : null;

            DB::insert(
                'INSERT INTO donor_profiles (user_id, donor_code, jenis_kelamin, golongan_darah, rhesus) VALUES (?, ?, ?, ?, ?)',
                [$userId, $donorCode, $jenisKelamin, $gol, $rhesus]
            );

            return $this->authService->loadAuthUser($userId);
        });

        $this->authService->writeAuditLog([
            'actor' => $createdUser,
            'action' => 'PENDONOR_REGISTERED',
            'entityType' => 'user',
            'entityId' => $createdUser['id'],
            'statusAfter' => 'active',
            'notes' => 'Registrasi pendonor baru melalui halaman publik',
        ]);

        $token = $this->authService->signAuthToken($createdUser['id'], $createdUser['role']);
        return response()->json(['token' => $token, 'user' => $createdUser], 201);
    }

    public function me(Request $request): JsonResponse
    {
        return response()->json(['user' => $request->attributes->get('auth_user')]);
    }

    public function updateProfile(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $validator = Validator::make($request->all(), [
            'nama' => 'required|string|min:2',
            'email' => 'nullable|email',
            'telepon' => 'required|string|min:9',
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => $validator->errors()->first()], 400);
        }

        $rawEmail = trim((string) $request->input('email', ''));
        $emailVal = $rawEmail !== '' ? strtolower($rawEmail) : null;

        try {
            DB::update(
                "UPDATE users SET nama = ?, email = ?, telepon = ?, updated_at = datetime('now') WHERE id = ?",
                [trim((string) $request->input('nama')), $emailVal, trim((string) $request->input('telepon')), $user['id']]
            );
            return response()->json(['user' => $this->authService->loadAuthUser($user['id'])]);
        } catch (\Throwable $e) {
            return response()->json(['error' => 'Email atau telepon sudah digunakan akun lain.'], 409);
        }
    }

    public function updatePassword(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $validator = Validator::make($request->all(), [
            'currentPassword' => 'required|string|min:1',
            'newPassword' => 'required|string|min:6',
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => $validator->errors()->first()], 400);
        }

        $row = DB::selectOne('SELECT password_hash FROM users WHERE id = ?', [$user['id']]);
        if (!$row || !$this->authService->verifyPassword((string) $request->input('currentPassword'), $row->password_hash)) {
            return response()->json(['error' => 'Password saat ini tidak sesuai.'], 400);
        }

        DB::update(
            "UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?",
            [$this->authService->hashPassword((string) $request->input('newPassword')), $user['id']]
        );

        return response()->json(['message' => 'Password berhasil diperbarui.']);
    }

    public function publicLanding(): JsonResponse
    {
        $pmiUnits = (int) DB::selectOne('SELECT COUNT(*) AS c FROM pmi_units WHERE is_active = 1')->c;
        $hospitals = (int) DB::selectOne('SELECT COUNT(*) AS c FROM hospitals WHERE is_active = 1')->c;
        $donors = (int) DB::selectOne("SELECT COUNT(*) AS c FROM users WHERE role = 'pendonor' AND is_active = 1")->c;
        $availableBags = (int) DB::selectOne(
            "SELECT COUNT(*) AS c FROM blood_bags WHERE status = 'darah_tersedia' AND datetime(tanggal_kedaluwarsa) > datetime('now')"
        )->c;

        $stockSummary = DB::select(
            "SELECT golongan_darah, COUNT(*) AS jumlah
             FROM blood_bags
             WHERE status = 'darah_tersedia' AND datetime(tanggal_kedaluwarsa) > datetime('now')
             GROUP BY golongan_darah
             ORDER BY golongan_darah ASC"
        );

        $events = DB::select(
            "SELECT e.id, e.judul, e.lokasi, e.kuota, e.tanggal_mulai, p.nama AS pmi_unit_name, p.kota,
                    (SELECT COUNT(*) FROM donor_registrations r WHERE r.event_id = e.id AND r.status != 'dibatalkan') AS pendaftar_count
             FROM donor_events e
             JOIN pmi_units p ON p.id = e.pmi_unit_id
             WHERE e.status = 'aktif' AND e.tipe = 'umum'
             ORDER BY e.tanggal_mulai ASC LIMIT 4"
        );

        $news = DB::select(
            "SELECT id, judul, slug, kategori, cover_image, published_at, substr(konten, 1, 160) AS ringkasan
             FROM news_articles WHERE status = 'published' ORDER BY published_at DESC LIMIT 3"
        );

        return response()->json([
            'stats' => compact('pmiUnits', 'hospitals', 'donors', 'availableBags'),
            'stockSummary' => $stockSummary,
            'events' => $events,
            'news' => $news,
        ]);
    }

    public function publicNews(): JsonResponse
    {
        $rows = DB::select(
            "SELECT n.*, u.nama AS author_name
             FROM news_articles n LEFT JOIN users u ON u.id = n.author_id
             WHERE n.status = 'published'
             ORDER BY n.published_at DESC"
        );
        return response()->json(['articles' => $rows]);
    }

    public function publicNewsDetail(string $slug): JsonResponse
    {
        $row = DB::selectOne(
            "SELECT n.*, u.nama AS author_name
             FROM news_articles n LEFT JOIN users u ON u.id = n.author_id
             WHERE n.slug = ? AND n.status = 'published'",
            [$slug]
        );
        if (!$row) {
            return response()->json(['error' => 'Artikel tidak ditemukan.'], 404);
        }
        return response()->json(['article' => $row]);
    }

    public function publicEdukasi(): JsonResponse
    {
        return response()->json(['items' => DB::select('SELECT * FROM donor_educations ORDER BY id ASC')]);
    }

    public function publicKomunitas(): JsonResponse
    {
        return response()->json(['items' => DB::select('SELECT * FROM donor_communities ORDER BY anggota_count DESC')]);
    }

    public function publicPmiUnits(): JsonResponse
    {
        $units = DB::select('SELECT id, kode, nama, kota, alamat, telepon FROM pmi_units WHERE is_active = 1');
        $hospitals = DB::select('SELECT id, kode, nama, kota FROM hospitals WHERE is_active = 1');
        return response()->json(['pmiUnits' => $units, 'hospitals' => $hospitals]);
    }
}

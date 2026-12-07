<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class AuthService
{
    private function getTokenSecret(): string
    {
        return (string) config('selaras.session_secret', 'selaras-local-session-secret-change-in-prod');
    }

    public function hashPassword(string $password): string
    {
        return Hash::make($password);
    }

    public function verifyPassword(string $password, string $storedHash): bool
    {
        if (str_starts_with($storedHash, '$2y$') || str_starts_with($storedHash, '$2a$') || str_starts_with($storedHash, '$argon2')) {
            return Hash::check($password, $storedHash);
        }
        return false;
    }

    private function base64UrlEncode(string $data): string
    {
        return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
    }

    private function base64UrlDecode(string $data): string
    {
        $remainder = strlen($data) % 4;
        if ($remainder) {
            $data .= str_repeat('=', 4 - $remainder);
        }
        return base64_decode(strtr($data, '-_', '+/')) ?: '';
    }

    public function signAuthToken(int $userId, string $role): string
    {
        $payload = [
            'uid' => $userId,
            'role' => $role,
            'exp' => (int) (microtime(true) * 1000) + (1000 * 60 * 60 * 24 * 7),
        ];
        $encoded = $this->base64UrlEncode(json_encode($payload, JSON_UNESCAPED_SLASHES));
        $sig = $this->base64UrlEncode(hash_hmac('sha256', $encoded, $this->getTokenSecret(), true));
        return "{$encoded}.{$sig}";
    }

    public function verifyAuthToken(string $token): ?array
    {
        $parts = explode('.', $token);
        if (count($parts) !== 2) {
            return null;
        }
        [$encoded, $sig] = $parts;
        $expectedSig = $this->base64UrlEncode(hash_hmac('sha256', $encoded, $this->getTokenSecret(), true));
        if (!hash_equals($expectedSig, $sig)) {
            return null;
        }
        $payload = json_decode($this->base64UrlDecode($encoded), true);
        if (!is_array($payload) || empty($payload['uid']) || empty($payload['role']) || !isset($payload['exp'])) {
            return null;
        }
        if ((float) $payload['exp'] < (microtime(true) * 1000)) {
            return null;
        }
        return [
            'uid' => (int) $payload['uid'],
            'role' => (string) $payload['role'],
        ];
    }

    public function loadAuthUser(int $userId): ?array
    {
        $row = DB::selectOne(
            'SELECT u.id, u.role, u.nama, u.email, u.telepon, u.pmi_unit_id, u.jabatan,
                    u.hospital_id, u.default_pmi_unit_id, u.is_active,
                    p.nama AS pmi_unit_name, h.nama AS hospital_name
             FROM users u
             LEFT JOIN pmi_units p ON p.id = u.pmi_unit_id
             LEFT JOIN hospitals h ON h.id = u.hospital_id
             WHERE u.id = ?',
            [$userId]
        );

        if (!$row || !(int) $row->is_active) {
            return null;
        }

        $permRows = DB::select(
            'SELECT pr.slug
             FROM permissions pr
             JOIN role_permissions rp ON rp.permission_id = pr.id
             JOIN roles r ON r.id = rp.role_id
             WHERE r.slug = ?',
            [$row->role]
        );

        return [
            'id' => (int) $row->id,
            'role' => $row->role,
            'nama' => $row->nama,
            'email' => $row->email,
            'telepon' => $row->telepon,
            'pmi_unit_id' => $row->pmi_unit_id !== null ? (int) $row->pmi_unit_id : null,
            'jabatan' => $row->jabatan,
            'hospital_id' => $row->hospital_id !== null ? (int) $row->hospital_id : null,
            'default_pmi_unit_id' => $row->default_pmi_unit_id !== null ? (int) $row->default_pmi_unit_id : null,
            'pmi_unit_name' => $row->pmi_unit_name,
            'hospital_name' => $row->hospital_name,
            'permissions' => array_map(fn ($p) => $p->slug, $permRows),
        ];
    }

    public function writeAuditLog(array $params): void
    {
        $actor = $params['actor'] ?? null;
        DB::insert(
            'INSERT INTO audit_logs (actor_id, actor_name, actor_role, action, entity_type, entity_id, status_before, status_after, notes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [
                $actor['id'] ?? null,
                $actor['nama'] ?? 'Sistem',
                $actor['role'] ?? 'system',
                $params['action'],
                $params['entityType'],
                (string) $params['entityId'],
                $params['statusBefore'] ?? null,
                $params['statusAfter'] ?? null,
                $params['notes'] ?? '',
            ]
        );
    }

    public function createNotification(array $params): void
    {
        DB::insert(
            'INSERT INTO notifications (user_id, target_role, pmi_unit_id, hospital_id, category, title, message, link)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [
                $params['userId'] ?? null,
                $params['targetRole'] ?? null,
                $params['pmiUnitId'] ?? null,
                $params['hospitalId'] ?? null,
                $params['category'],
                $params['title'],
                $params['message'],
                $params['link'] ?? '',
            ]
        );
    }
}

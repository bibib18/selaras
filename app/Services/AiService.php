<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

class AiService
{
    private const SYSTEM_INSTRUCTION = <<<'TXT'
Anda adalah SELARAS AI Assistant untuk sistem manajemen donor darah dan bank darah Indonesia (SELARAS).
Aturan WAJIB:
1. Selalu jawab dalam Bahasa Indonesia yang jelas, terstruktur, profesional, dan ringkas.
2. Prinsip utama: "AI assists, humans decide." Anda HANYA asisten analisis operasional dan edukasi umum.
3. Anda DILARANG keras membuat keputusan medis/diagnosis, menentukan kelayakan medis pendonor secara final, menyetujui permintaan darah, mengubah status pembayaran, atau mengubah stok.
4. Jawab hanya berdasarkan data operasional teragregasi sesuai hak akses pengguna yang diberikan pada konteks. Jangan mengarang angka yang tidak ada di konteks.
5. Selalu sertakan pengingat singkat bahwa hasil analisis AI bersifat pendukung keputusan dan perlu diverifikasi petugas berwenang.
6. JANGAN gunakan format Markdown seperti tanda bintang (**tebal**, *miring*, * bullet) atau tanda pagar (#). Gunakan teks biasa yang rapi dengan penomoran angka (1., 2.) atau tanda hubung (-) dan baris baru.
TXT;

    private function callGemini(string $prompt): array
    {
        $apiKey = trim((string) config('selaras.gemini_api_key', ''));
        $model = (string) config('selaras.gemini_model', 'gemini-4-hydrogen');

        if ($apiKey === '' || $apiKey === 'MY_GEMINI_API_KEY') {
            throw new \RuntimeException(
                'GEMINI_API_KEY belum dikonfigurasi pada server. Silakan atur GEMINI_API_KEY di file .env agar SELARAS AI Assistant dapat terhubung ke model Gemini.'
            );
        }

        $url = "https://generativelanguage.googleapis.com/v1beta/models/{$model}:generateContent?key={$apiKey}";
        $response = Http::timeout(45)->post($url, [
            'systemInstruction' => [
                'parts' => [['text' => self::SYSTEM_INSTRUCTION]],
            ],
            'contents' => [
                ['role' => 'user', 'parts' => [['text' => $prompt]]],
            ],
        ]);

        if (!$response->successful()) {
            throw new \RuntimeException('Gagal terhubung ke layanan Gemini AI: HTTP ' . $response->status());
        }

        $data = $response->json();
        $text = trim((string) ($data['candidates'][0]['content']['parts'][0]['text'] ?? ''));
        if ($text === '') {
            throw new \RuntimeException('Model AI tidak mengembalikan respons teks.');
        }

        return ['reply' => $text, 'model' => $model];
    }

    public function buildRoleScopedContext(array $user): array
    {
        $role = $user['role'];

        if ($role === 'admin') {
            return [
                'roleScope' => 'SUPER_ADMIN_GLOBAL_AGGREGATE',
                'units' => DB::select(
                    "SELECT p.id, p.nama, p.kota,
                            SUM(CASE WHEN b.status = 'darah_tersedia' AND datetime(b.tanggal_kedaluwarsa) > datetime('now') THEN 1 ELSE 0 END) AS stok_tersedia,
                            SUM(CASE WHEN b.status = 'darah_tersedia' AND datetime(b.tanggal_kedaluwarsa) <= datetime('now', '+7 days') AND datetime(b.tanggal_kedaluwarsa) > datetime('now') THEN 1 ELSE 0 END) AS mendekati_kedaluwarsa
                     FROM pmi_units p
                     LEFT JOIN blood_bags b ON b.pmi_unit_id = p.id
                     GROUP BY p.id"
                ),
                'stockByBlood' => DB::select(
                    "SELECT golongan_darah, komponen_darah, COUNT(*) AS jumlah
                     FROM blood_bags
                     WHERE status = 'darah_tersedia' AND datetime(tanggal_kedaluwarsa) > datetime('now')
                     GROUP BY golongan_darah, komponen_darah"
                ),
                'requestSummary' => DB::select('SELECT status, COUNT(*) AS total FROM blood_requests GROUP BY status'),
                'bppdSummary' => DB::select('SELECT status, COUNT(*) AS jumlah, COALESCE(SUM(total_amount),0) AS nominal FROM bppd_invoices GROUP BY status'),
                'recentTemperatureAlerts' => DB::select(
                    "SELECT location_label, temperature_c, status, measured_at
                     FROM blood_temperature_logs WHERE status != 'normal'
                     ORDER BY measured_at DESC LIMIT 5"
                ),
            ];
        }

        if ($role === 'petugas') {
            $unitId = $user['pmi_unit_id'];
            return [
                'roleScope' => 'PMI_UTD_' . ($user['pmi_unit_name'] ?? $unitId),
                'stockByBlood' => DB::select(
                    "SELECT golongan_darah, komponen_darah, COUNT(*) AS jumlah
                     FROM blood_bags
                     WHERE pmi_unit_id = ? AND status = 'darah_tersedia' AND datetime(tanggal_kedaluwarsa) > datetime('now')
                     GROUP BY golongan_darah, komponen_darah",
                    [$unitId]
                ),
                'nearExpiryBags' => DB::select(
                    "SELECT bag_code, golongan_darah, komponen_darah, tanggal_kedaluwarsa
                     FROM blood_bags
                     WHERE pmi_unit_id = ? AND status = 'darah_tersedia'
                       AND datetime(tanggal_kedaluwarsa) > datetime('now')
                       AND datetime(tanggal_kedaluwarsa) <= datetime('now', '+7 days')
                     ORDER BY tanggal_kedaluwarsa ASC LIMIT 10",
                    [$unitId]
                ),
                'openRequests' => DB::select(
                    "SELECT r.request_number, h.nama AS rumah_sakit, r.urgensi, r.status, r.created_at
                     FROM blood_requests r
                     JOIN hospitals h ON h.id = r.hospital_id
                     WHERE r.pmi_unit_id = ? AND r.status IN ('Submitted', 'Under Review', 'Approved', 'Preparing')
                     ORDER BY r.created_at DESC LIMIT 10",
                    [$unitId]
                ),
                'bppdSummary' => DB::select(
                    'SELECT status, COUNT(*) AS jumlah, COALESCE(SUM(total_amount),0) AS nominal
                     FROM bppd_invoices WHERE pmi_unit_id = ? GROUP BY status',
                    [$unitId]
                ),
                'recentTemperatureAlerts' => DB::select(
                    "SELECT location_label, temperature_c, status, measured_at
                     FROM blood_temperature_logs
                     WHERE pmi_unit_id = ? AND status != 'normal'
                     ORDER BY measured_at DESC LIMIT 5",
                    [$unitId]
                ),
            ];
        }

        if ($role === 'rumah_sakit') {
            $hospitalId = $user['hospital_id'];
            return [
                'roleScope' => 'RUMAH_SAKIT_' . ($user['hospital_name'] ?? $hospitalId),
                'myRequests' => DB::select(
                    'SELECT r.request_number, p.nama AS pmi_unit, r.urgensi, r.status, r.created_at
                     FROM blood_requests r
                     JOIN pmi_units p ON p.id = r.pmi_unit_id
                     WHERE r.hospital_id = ?
                     ORDER BY r.created_at DESC LIMIT 10',
                    [$hospitalId]
                ),
                'myDistributions' => DB::select(
                    'SELECT resi_number, status, suhu_berangkat, dispatched_at, estimated_arrival
                     FROM blood_distributions WHERE hospital_id = ?
                     ORDER BY created_at DESC LIMIT 8',
                    [$hospitalId]
                ),
                'myInvoices' => DB::select(
                    'SELECT invoice_number, total_amount, status, due_date
                     FROM bppd_invoices WHERE hospital_id = ?
                     ORDER BY created_at DESC LIMIT 10',
                    [$hospitalId]
                ),
                'availableStockAcrossPmi' => DB::select(
                    "SELECT p.nama AS pmi_unit, b.golongan_darah, b.komponen_darah, COUNT(*) AS tersedia
                     FROM blood_bags b
                     JOIN pmi_units p ON p.id = b.pmi_unit_id
                     WHERE b.status = 'darah_tersedia' AND datetime(b.tanggal_kedaluwarsa) > datetime('now')
                     GROUP BY p.id, b.golongan_darah, b.komponen_darah"
                ),
            ];
        }

        $profile = DB::selectOne(
            'SELECT golongan_darah, last_donation_date, total_donations FROM donor_profiles WHERE user_id = ?',
            [$user['id']]
        );
        $upcomingEvents = DB::select(
            "SELECT e.judul, e.lokasi, e.tanggal_mulai, p.nama AS penyelenggara
             FROM donor_events e
             JOIN pmi_units p ON p.id = e.pmi_unit_id
             WHERE e.status = 'aktif' AND e.tipe = 'umum'
             ORDER BY e.tanggal_mulai ASC LIMIT 5"
        );

        return [
            'roleScope' => 'PENDONOR_EDUKASI_DAN_JADWAL',
            'golonganDarah' => $profile->golongan_darah ?? 'Belum diisi',
            'totalDonasi' => (int) ($profile->total_donations ?? 0),
            'donorTerakhir' => $profile->last_donation_date ?? null,
            'kegiatanAktifTerdekat' => $upcomingEvents,
        ];
    }

    public function runAiChat(array $params): array
    {
        $context = $this->buildRoleScopedContext($params['user']);
        $historySlice = array_slice($params['history'], -8);
        $historyLines = [];
        foreach ($historySlice as $m) {
            $label = ($m->sender ?? $m['sender'] ?? 'user') === 'user' ? 'Pengguna' : 'SELARAS AI';
            $content = $m->content ?? $m['content'] ?? '';
            $historyLines[] = "{$label}: {$content}";
        }
        $historyText = count($historyLines) > 0 ? implode("\n", $historyLines) : '(Percakapan baru)';

        $contextJson = json_encode($context, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
        $prompt = "KONTEKS OPERASIONAL TERBATAS ROLE ({$params['user']['role']}):\n{$contextJson}\n\nRIWAYAT PERCAKAPAN TERAKHIR:\n{$historyText}\n\nPERTANYAAN PENGGUNA:\n{$params['message']}";

        return $this->callGemini($prompt);
    }

    public function runAiStructuredAnalysis(array $params): array
    {
        $user = $params['user'];
        $analysisType = $params['analysisType'];
        $extraData = $params['extraData'] ?? [];
        $reportTitle = $params['reportTitle'] ?? "Analisis {$analysisType}";
        $context = $this->buildRoleScopedContext($user);

        $contextJson = json_encode($context, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
        $extraJson = json_encode($extraData, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);

        $prompt = "Lakukan analisis operasional terstruktur bertipe '{$analysisType}' dengan judul '{$reportTitle}'.\n"
            . "KONTEKS DATA REAL:\n{$contextJson}\n\nDATA TAMBAHAN:\n{$extraJson}\n\n"
            . "Berikan ringkasan eksekutif, temuan utama berbasis angka nyata, risiko/anomali, serta rekomendasi tindakan konkret dalam Bahasa Indonesia.";

        $resp = $this->callGemini($prompt);

        DB::insert(
            'INSERT INTO ai_analysis_logs (user_id, role, analysis_type, summary, payload_json) VALUES (?, ?, ?, ?, ?)',
            [
                $user['id'],
                $user['role'],
                $analysisType,
                mb_substr($resp['reply'], 0, 500),
                json_encode(['title' => $reportTitle, 'extraData' => $extraData], JSON_UNESCAPED_UNICODE),
            ]
        );

        return [
            'analysis_type' => $analysisType,
            'title' => $reportTitle,
            'summary' => $resp['reply'],
            'model' => $resp['model'],
        ];
    }
}
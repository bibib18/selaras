<?php

namespace App\Services;

use App\Support\BloodConstants;
use Illuminate\Support\Facades\DB;

class TraceabilityService
{
    public function __construct(private AuthService $authService)
    {
    }

    public function generateBagCode(): string
    {
        $year = date('Y');
        $row = DB::selectOne('SELECT COUNT(*) AS cnt FROM blood_bags');
        $seq = ((int) ($row->cnt ?? 0)) + 1;

        while (true) {
            $code = sprintf('SLR-%s-%06d', $year, $seq);
            $exists = DB::selectOne('SELECT 1 FROM blood_bags WHERE bag_code = ?', [$code]);
            if (!$exists) {
                return $code;
            }
            $seq++;
        }
    }

    public function generateDonationNumber(): string
    {
        $date = date('Ymd');
        $suffix = random_int(10000, 99999);
        return "DON-{$date}-{$suffix}";
    }

    public function generateResiNumber(): string
    {
        $date = date('Ymd');
        $suffix = random_int(10000, 99999);
        return "PMI-{$date}-{$suffix}";
    }

    public function appendTraceabilityLog(array $params): void
    {
        $meta = BloodConstants::getStageMeta($params['stageKey']);
        $occurred = $params['occurredAt'] ?? now()->toIso8601String();
        $actor = $params['actor'] ?? null;

        DB::insert(
            'INSERT INTO blood_traceability_logs
             (bag_id, bag_code, stage_key, stage_step, stage_label, status_before, status_after, location, actor_id, actor_name, actor_role, notes, evidence_ref, occurred_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [
                $params['bagId'],
                $params['bagCode'],
                $meta['key'],
                $meta['step'],
                $meta['label'],
                $params['statusBefore'] ?? null,
                $params['statusAfter'],
                $params['location'],
                $actor['id'] ?? null,
                $actor['nama'] ?? 'Sistem SELARAS+',
                $actor['role'] ?? 'system',
                $params['notes'] ?? '',
                $params['evidenceRef'] ?? '',
                $occurred,
            ]
        );

        $this->authService->writeAuditLog([
            'actor' => $actor,
            'action' => 'TRACEABILITY_' . strtoupper($meta['key']),
            'entityType' => 'blood_bag',
            'entityId' => $params['bagCode'],
            'statusBefore' => $params['statusBefore'] ?? null,
            'statusAfter' => $params['statusAfter'],
            'notes' => $params['notes'] ?? $meta['label'],
        ]);
    }

    public function createBloodBagFromDonation(array $params): array
    {
        return DB::transaction(function () use ($params) {
            $collected = $params['collectedAt'] ?? now()->toIso8601String();
            $komponen = $params['komponen'] ?? 'WB';
            $bagCode = $this->generateBagCode();
            $split = BloodConstants::splitBloodType($params['golonganDarah']);
            $expDays = BloodConstants::EXPIRY_DAYS[$komponen] ?? 35;
            $expiry = (new \DateTimeImmutable($collected))->modify("+{$expDays} days")->format(\DateTimeInterface::ATOM);

            $qrPayload = json_encode([
                'type' => 'SELARAS_BLOOD_BAG',
                'bagCode' => $bagCode,
                'donationNumber' => $params['donationNumber'],
                'golonganDarah' => $params['golonganDarah'],
                'komponen' => $komponen,
            ], JSON_UNESCAPED_SLASHES);

            DB::insert(
                "INSERT INTO blood_bags
                 (bag_code, donation_id, donation_number, donor_id, pmi_unit_id, qr_payload, golongan_darah, abo, rhesus, komponen_darah, status, current_stage, tanggal_pengambilan, tanggal_kedaluwarsa, catatan)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pengambilan_darah', 2, ?, ?, ?)",
                [
                    $bagCode,
                    $params['donationId'],
                    $params['donationNumber'],
                    $params['donorId'],
                    $params['pmiUnitId'],
                    $qrPayload,
                    $params['golonganDarah'],
                    $split['abo'],
                    $split['rhesus'],
                    $komponen,
                    $collected,
                    $expiry,
                    'Pengambilan darah selesai dari sesi wawancara lolos',
                ]
            );

            $bagId = (int) DB::getPdo()->lastInsertId();

            $this->appendTraceabilityLog([
                'bagId' => $bagId,
                'bagCode' => $bagCode,
                'stageKey' => 'donor_terdaftar',
                'statusBefore' => null,
                'statusAfter' => 'donor_terdaftar',
                'location' => $params['locationName'],
                'actor' => $params['actor'],
                'notes' => "Registrasi donor & verifikasi kuesioner ({$params['donationNumber']})",
                'occurredAt' => $collected,
            ]);

            $this->appendTraceabilityLog([
                'bagId' => $bagId,
                'bagCode' => $bagCode,
                'stageKey' => 'pengambilan_darah',
                'statusBefore' => 'donor_terdaftar',
                'statusAfter' => 'pengambilan_darah',
                'location' => $params['locationName'],
                'actor' => $params['actor'],
                'notes' => "Kantong darah {$bagCode} diambil ({$komponen}, Golongan {$params['golonganDarah']})",
                'occurredAt' => $collected,
            ]);

            return ['bagId' => $bagId, 'bagCode' => $bagCode];
        });
    }

    public function evaluateTemperatureStatus(float $temp, float $min, float $max): string
    {
        if ($temp < $min - 1.5 || $temp > $max + 1.5) {
            return 'critical';
        }
        if ($temp < $min || $temp > $max) {
            return 'warning';
        }
        return 'normal';
    }

    public function recordTemperatureReading(array $params): array
    {
        $minT = 2.0;
        $maxT = 6.0;
        $locLabel = $params['locationLabel'] ?? 'Unit Penyimpanan Darah';

        if (!empty($params['storageLocationId'])) {
            $loc = DB::selectOne('SELECT nama, min_temp, max_temp FROM blood_storage_locations WHERE id = ?', [$params['storageLocationId']]);
            if ($loc) {
                $minT = (float) $loc->min_temp;
                $maxT = (float) $loc->max_temp;
                $locLabel = $params['locationLabel'] ?? $loc->nama;
            }
        }

        $tempC = (float) $params['temperatureC'];
        $status = $this->evaluateTemperatureStatus($tempC, $minT, $maxT);
        $now = now()->toIso8601String();

        DB::insert(
            'INSERT INTO blood_temperature_logs
             (pmi_unit_id, storage_location_id, bag_id, distribution_id, temperature_c, min_threshold, max_threshold, status, source, location_label, measured_at, recorded_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [
                $params['pmiUnitId'],
                $params['storageLocationId'] ?? null,
                $params['bagId'] ?? null,
                $params['distributionId'] ?? null,
                $tempC,
                $minT,
                $maxT,
                $status,
                $params['source'],
                $locLabel,
                $now,
                $params['actor']['id'] ?? null,
            ]
        );

        $id = (int) DB::getPdo()->lastInsertId();

        if ($status !== 'normal') {
            $upperStatus = strtoupper($status);
            $tempStr = number_format($tempC, 1);
            $this->authService->createNotification([
                'targetRole' => 'petugas',
                'pmiUnitId' => $params['pmiUnitId'],
                'category' => 'suhu',
                'title' => "Peringatan Suhu Cold Chain ({$upperStatus})",
                'message' => "{$locLabel} mencatat suhu {$tempStr}°C (batas standar {$minT}°C s.d. {$maxT}°C). Sumber: {$params['source']}.",
                'link' => '/cold-chain',
            ]);
        }

        return [
            'id' => $id,
            'status' => $status,
            'minT' => $minT,
            'maxT' => $maxT,
            'locationLabel' => $locLabel,
            'measuredAt' => $now,
        ];
    }

    public function getComputedInventoryMatrix(?int $pmiUnitId = null): array
    {
        $where = $pmiUnitId ? 'WHERE b.pmi_unit_id = ?' : '';
        $params = $pmiUnitId ? [$pmiUnitId] : [];

        return DB::select(
            "SELECT
                b.pmi_unit_id,
                p.nama AS pmi_unit_name,
                b.golongan_darah,
                b.rhesus,
                b.komponen_darah,
                SUM(CASE WHEN b.status = 'darah_tersedia' AND datetime(b.tanggal_kedaluwarsa) > datetime('now') THEN 1 ELSE 0 END) AS tersedia,
                SUM(CASE WHEN b.status IN ('pengambilan_darah', 'pemeriksaan_lab', 'pengolahan_komponen', 'penyimpanan') THEN 1 ELSE 0 END) AS dalam_proses,
                SUM(CASE WHEN b.status IN ('persiapan_distribusi', 'pengiriman', 'penerimaan_rs', 'digunakan') THEN 1 ELSE 0 END) AS terdistribusi,
                SUM(CASE WHEN b.status = 'karantina' THEN 1 ELSE 0 END) AS karantina,
                SUM(CASE WHEN b.status = 'rusak' THEN 1 ELSE 0 END) AS rusak,
                SUM(CASE WHEN b.status = 'kedaluwarsa' OR (b.status = 'darah_tersedia' AND datetime(b.tanggal_kedaluwarsa) <= datetime('now')) THEN 1 ELSE 0 END) AS kedaluwarsa,
                SUM(CASE WHEN b.status = 'darah_tersedia' AND datetime(b.tanggal_kedaluwarsa) > datetime('now') AND datetime(b.tanggal_kedaluwarsa) <= datetime('now', '+7 days') THEN 1 ELSE 0 END) AS mendekati_kedaluwarsa
             FROM blood_bags b
             JOIN pmi_units p ON p.id = b.pmi_unit_id
             {$where}
             GROUP BY b.pmi_unit_id, b.golongan_darah, b.komponen_darah
             ORDER BY p.nama ASC, b.golongan_darah ASC, b.komponen_darah ASC",
            $params
        );
    }

    public function checkAndNotifyCriticalStock(int $pmiUnitId, string $golonganDarah, string $komponenDarah): void
    {
        $countRow = DB::selectOne(
            "SELECT COUNT(*) AS tersedia
             FROM blood_bags
             WHERE pmi_unit_id = ? AND golongan_darah = ? AND komponen_darah = ?
               AND status = 'darah_tersedia' AND datetime(tanggal_kedaluwarsa) > datetime('now')",
            [$pmiUnitId, $golonganDarah, $komponenDarah]
        );

        $minRow = DB::selectOne(
            'SELECT min_qty FROM minimum_stock_levels
             WHERE pmi_unit_id = ? AND golongan_darah = ? AND komponen_darah = ?',
            [$pmiUnitId, $golonganDarah, $komponenDarah]
        );

        $threshold = (int) ($minRow->min_qty ?? 3);
        $tersedia = (int) ($countRow->tersedia ?? 0);

        if ($tersedia < $threshold) {
            $this->authService->createNotification([
                'targetRole' => 'petugas',
                'pmiUnitId' => $pmiUnitId,
                'category' => 'stok_kritis',
                'title' => "Stok Kritis: {$golonganDarah} ({$komponenDarah})",
                'message' => "Stok tersedia tersisa {$tersedia} kantong (ambang batas minimum: {$threshold} kantong).",
                'link' => '/inventaris',
            ]);
        }
    }
}

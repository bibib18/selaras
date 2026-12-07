<?php

namespace App\Http\Controllers\Api;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class DashboardController
{
    public function index(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');
        $role = $user['role'];

        if ($role === 'admin') {
            $totals = [
                'pmiUnits' => (int) DB::selectOne('SELECT COUNT(*) AS c FROM pmi_units WHERE is_active = 1')->c,
                'hospitals' => (int) DB::selectOne('SELECT COUNT(*) AS c FROM hospitals WHERE is_active = 1')->c,
                'donors' => (int) DB::selectOne("SELECT COUNT(*) AS c FROM users WHERE role = 'pendonor'")->c,
                'totalBags' => (int) DB::selectOne('SELECT COUNT(*) AS c FROM blood_bags')->c,
                'availableBags' => (int) DB::selectOne("SELECT COUNT(*) AS c FROM blood_bags WHERE status = 'darah_tersedia' AND datetime(tanggal_kedaluwarsa) > datetime('now')")->c,
                'totalRequests' => (int) DB::selectOne('SELECT COUNT(*) AS c FROM blood_requests')->c,
                'activeDistributions' => (int) DB::selectOne("SELECT COUNT(*) AS c FROM blood_distributions WHERE status IN ('Preparing', 'In Transit')")->c,
                'totalBppdTransactions' => (int) DB::selectOne('SELECT COUNT(*) AS c FROM payments')->c,
                'totalRevenue' => (int) DB::selectOne("SELECT COALESCE(SUM(total_amount), 0) AS s FROM bppd_invoices WHERE status = 'settlement'")->s,
            ];

            $stockByBlood = DB::select(
                "SELECT golongan_darah, COUNT(*) AS jumlah
                 FROM blood_bags WHERE status = 'darah_tersedia' AND datetime(tanggal_kedaluwarsa) > datetime('now')
                 GROUP BY golongan_darah ORDER BY golongan_darah"
            );

            $distributionChart = DB::select(
                "SELECT strftime('%Y-%m', created_at) AS bulan, COUNT(*) AS jumlah
                 FROM blood_requests GROUP BY bulan ORDER BY bulan ASC LIMIT 6"
            );

            $transactionChart = DB::select(
                "SELECT strftime('%Y-%m', created_at) AS bulan,
                        SUM(CASE WHEN status = 'settlement' THEN total_amount ELSE 0 END) AS lunas,
                        SUM(CASE WHEN status IN ('unpaid', 'pending') THEN total_amount ELSE 0 END) AS pending
                 FROM bppd_invoices GROUP BY bulan ORDER BY bulan ASC LIMIT 6"
            );

            $criticalAlerts = DB::select(
                "SELECT m.pmi_unit_id, p.nama AS pmi_unit_name, m.golongan_darah, m.komponen_darah, m.min_qty,
                        COALESCE((SELECT COUNT(*) FROM blood_bags b WHERE b.pmi_unit_id = m.pmi_unit_id AND b.golongan_darah = m.golongan_darah AND b.komponen_darah = m.komponen_darah AND b.status = 'darah_tersedia' AND datetime(b.tanggal_kedaluwarsa) > datetime('now')), 0) AS stok_aktual
                 FROM minimum_stock_levels m
                 JOIN pmi_units p ON p.id = m.pmi_unit_id
                 GROUP BY m.id
                 HAVING stok_aktual < m.min_qty
                 ORDER BY stok_aktual ASC LIMIT 8"
            );

            $recentActivities = DB::select('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 10');

            return response()->json([
                'role' => 'admin',
                'totals' => $totals,
                'stockByBlood' => $stockByBlood,
                'distributionChart' => $distributionChart,
                'transactionChart' => $transactionChart,
                'criticalAlerts' => $criticalAlerts,
                'recentActivities' => $recentActivities,
            ]);
        }

        if ($role === 'petugas') {
            $unitId = $user['pmi_unit_id'];
            $totals = [
                'donors' => (int) DB::selectOne("SELECT COUNT(*) AS c FROM users WHERE role = 'pendonor'")->c,
                'donorsToday' => (int) DB::selectOne("SELECT COUNT(*) AS c FROM blood_donations WHERE pmi_unit_id = ? AND date(collected_at) = date('now')", [$unitId])->c,
                'bloodIn' => (int) DB::selectOne('SELECT COUNT(*) AS c FROM blood_inventory_movements WHERE pmi_unit_id = ? AND delta > 0', [$unitId])->c,
                'bloodOut' => (int) DB::selectOne("SELECT COUNT(*) AS c FROM blood_bags WHERE pmi_unit_id = ? AND status IN ('pengiriman', 'penerimaan_rs', 'digunakan')", [$unitId])->c,
                'nearExpiry' => (int) DB::selectOne(
                    "SELECT COUNT(*) AS c FROM blood_bags WHERE pmi_unit_id = ? AND status = 'darah_tersedia' AND datetime(tanggal_kedaluwarsa) > datetime('now') AND datetime(tanggal_kedaluwarsa) <= datetime('now', '+7 days')",
                    [$unitId]
                )->c,
                'openRequests' => (int) DB::selectOne(
                    "SELECT COUNT(*) AS c FROM blood_requests WHERE pmi_unit_id = ? AND status IN ('Submitted', 'Under Review', 'Approved', 'Preparing')",
                    [$unitId]
                )->c,
                'activeDistributions' => (int) DB::selectOne(
                    "SELECT COUNT(*) AS c FROM blood_distributions WHERE pmi_unit_id = ? AND status IN ('Preparing', 'In Transit')",
                    [$unitId]
                )->c,
                'bppdSettled' => (int) DB::selectOne(
                    "SELECT COALESCE(SUM(total_amount), 0) AS s FROM bppd_invoices WHERE pmi_unit_id = ? AND status = 'settlement'",
                    [$unitId]
                )->s,
                'bppdPending' => (int) DB::selectOne(
                    "SELECT COALESCE(SUM(total_amount), 0) AS s FROM bppd_invoices WHERE pmi_unit_id = ? AND status IN ('unpaid', 'pending')",
                    [$unitId]
                )->s,
            ];

            $stockByBlood = DB::select(
                "SELECT golongan_darah, COUNT(*) AS jumlah
                 FROM blood_bags WHERE pmi_unit_id = ? AND status = 'darah_tersedia' AND datetime(tanggal_kedaluwarsa) > datetime('now')
                 GROUP BY golongan_darah ORDER BY golongan_darah",
                [$unitId]
            );

            $distributionChart = DB::select(
                "SELECT strftime('%Y-%m', created_at) AS bulan, COUNT(*) AS jumlah
                 FROM blood_requests WHERE pmi_unit_id = ?
                 GROUP BY bulan ORDER BY bulan ASC LIMIT 6",
                [$unitId]
            );

            $warnings = DB::select(
                "SELECT location_label, temperature_c, status, measured_at
                 FROM blood_temperature_logs WHERE pmi_unit_id = ? AND status != 'normal'
                 ORDER BY measured_at DESC LIMIT 5",
                [$unitId]
            );

            $nearExpiryList = DB::select(
                "SELECT bag_code, golongan_darah, komponen_darah, tanggal_kedaluwarsa
                 FROM blood_bags
                 WHERE pmi_unit_id = ? AND status = 'darah_tersedia'
                   AND datetime(tanggal_kedaluwarsa) > datetime('now')
                   AND datetime(tanggal_kedaluwarsa) <= datetime('now', '+7 days')
                 ORDER BY tanggal_kedaluwarsa ASC LIMIT 6",
                [$unitId]
            );

            return response()->json([
                'role' => 'petugas',
                'totals' => $totals,
                'stockByBlood' => $stockByBlood,
                'distributionChart' => $distributionChart,
                'warnings' => $warnings,
                'nearExpiryList' => $nearExpiryList,
            ]);
        }

        if ($role === 'rumah_sakit') {
            $hospitalId = $user['hospital_id'];
            $totals = [
                'totalRequests' => (int) DB::selectOne('SELECT COUNT(*) AS c FROM blood_requests WHERE hospital_id = ?', [$hospitalId])->c,
                'processingRequests' => (int) DB::selectOne("SELECT COUNT(*) AS c FROM blood_requests WHERE hospital_id = ? AND status IN ('Submitted', 'Under Review', 'Preparing')", [$hospitalId])->c,
                'approvedRequests' => (int) DB::selectOne("SELECT COUNT(*) AS c FROM blood_requests WHERE hospital_id = ? AND status IN ('Approved', 'In Transit', 'Received', 'Completed')", [$hospitalId])->c,
                'rejectedRequests' => (int) DB::selectOne("SELECT COUNT(*) AS c FROM blood_requests WHERE hospital_id = ? AND status = 'Rejected'", [$hospitalId])->c,
                'activeDistributions' => (int) DB::selectOne("SELECT COUNT(*) AS c FROM blood_distributions WHERE hospital_id = ? AND status IN ('Preparing', 'In Transit')", [$hospitalId])->c,
                'receivedBags' => (int) DB::selectOne("SELECT COUNT(*) AS c FROM blood_bags WHERE hospital_id = ? AND status IN ('penerimaan_rs', 'digunakan')", [$hospitalId])->c,
                'unpaidAmount' => (int) DB::selectOne("SELECT COALESCE(SUM(total_amount),0) AS s FROM bppd_invoices WHERE hospital_id = ? AND status IN ('unpaid', 'pending')", [$hospitalId])->s,
                'paidAmount' => (int) DB::selectOne("SELECT COALESCE(SUM(total_amount),0) AS s FROM bppd_invoices WHERE hospital_id = ? AND status = 'settlement'", [$hospitalId])->s,
            ];

            $recentRequests = DB::select(
                'SELECT r.*, p.nama AS pmi_unit_name
                 FROM blood_requests r JOIN pmi_units p ON p.id = r.pmi_unit_id
                 WHERE r.hospital_id = ? ORDER BY r.created_at DESC LIMIT 5',
                [$hospitalId]
            );

            $recentPayments = DB::select(
                'SELECT py.*, i.invoice_number
                 FROM payments py JOIN bppd_invoices i ON i.id = py.invoice_id
                 WHERE py.hospital_id = ? ORDER BY py.created_at DESC LIMIT 5',
                [$hospitalId]
            );

            return response()->json([
                'role' => 'rumah_sakit',
                'totals' => $totals,
                'recentRequests' => $recentRequests,
                'recentPayments' => $recentPayments,
            ]);
        }

        // Pendonor
        $profile = DB::selectOne('SELECT * FROM donor_profiles WHERE user_id = ?', [$user['id']]);
        $setting = DB::selectOne("SELECT value FROM system_settings WHERE key = 'donor_interval_days'");
        $intervalDays = (int) ($setting->value ?? 84);

        $nextEligibleDate = null;
        $isEligibleNow = true;
        if ($profile && $profile->last_donation_date) {
            $last = new \DateTimeImmutable($profile->last_donation_date);
            $next = $last->modify("+{$intervalDays} days");
            $nextEligibleDate = $next->format(\DateTimeInterface::ATOM);
            $isEligibleNow = (new \DateTimeImmutable()) >= $next;
        }

        $lastHistory = DB::selectOne(
            'SELECT h.*, p.nama AS pmi_unit_name
             FROM donor_histories h JOIN pmi_units p ON p.id = h.pmi_unit_id
             WHERE h.donor_id = ? ORDER BY h.tanggal_donor DESC LIMIT 1',
            [$user['id']]
        );

        $upcomingEvents = DB::select(
            "SELECT e.*, p.nama AS pmi_unit_name, p.kota
             FROM donor_events e JOIN pmi_units p ON p.id = e.pmi_unit_id
             WHERE e.status = 'aktif' AND e.tipe = 'umum'
             ORDER BY e.tanggal_mulai ASC LIMIT 4"
        );

        $myRegistrations = DB::select(
            'SELECT r.*, e.judul, e.lokasi, e.tanggal_mulai
             FROM donor_registrations r JOIN donor_events e ON e.id = r.event_id
             WHERE r.donor_id = ? ORDER BY r.created_at DESC LIMIT 5',
            [$user['id']]
        );

        $educations = DB::select('SELECT id, slug, kategori, judul, ringkasan, waktu_baca FROM donor_educations LIMIT 3');
        $communities = DB::select('SELECT * FROM donor_communities LIMIT 3');

        return response()->json([
            'role' => 'pendonor',
            'profile' => $profile,
            'intervalDays' => $intervalDays,
            'nextEligibleDate' => $nextEligibleDate,
            'isEligibleNow' => $isEligibleNow,
            'lastHistory' => $lastHistory,
            'upcomingEvents' => $upcomingEvents,
            'myRegistrations' => $myRegistrations,
            'educations' => $educations,
            'communities' => $communities,
        ]);
    }
}

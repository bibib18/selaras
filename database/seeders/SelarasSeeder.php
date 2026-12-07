<?php

namespace Database\Seeders;

use App\Support\BloodConstants;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class SelarasSeeder extends Seeder
{
    private function daysAgoISO(int $days, int $hoursOffset = 0): string
    {
        return now()->subDays($days)->addHours($hoursOffset)->toIso8601String();
    }

    private function daysAheadISO(int $days): string
    {
        return now()->addDays($days)->toIso8601String();
    }

    public function run(): void
    {
        $userCount = (int) DB::selectOne('SELECT COUNT(*) AS cnt FROM users')->cnt;
        if ($userCount > 0) {
            return;
        }

        DB::transaction(function () {
            $rolesData = [
                ['admin', 'Super Admin', 'Pengelola utama seluruh unit dan konfigurasi SELARAS+'],
                ['petugas', 'PMI / UTD', 'Pengelola operasional darah, laboratorium, stok, dan BPPD unit'],
                ['rumah_sakit', 'Rumah Sakit', 'Pemohon darah, penerima distribusi, dan pembayar tagihan BPPD'],
                ['pendonor', 'Pendonor', 'Masyarakat pendonor darah sukarela'],
            ];
            foreach ($rolesData as $r) {
                DB::insert('INSERT INTO roles (slug, name, description) VALUES (?, ?, ?)', $r);
            }

            $permsData = [
                ['users.manage', 'Kelola Pengguna & Role', 'Keamanan'],
                ['pmi.manage', 'Kelola Unit PMI/UTD', 'Organisasi'],
                ['hospital.manage', 'Kelola Rumah Sakit', 'Organisasi'],
                ['donor.events', 'Kelola Kegiatan Donor', 'Donor'],
                ['donor.interview', 'Check-in & Wawancara Medis', 'Donor'],
                ['blood.lab', 'Pemeriksaan & Pengolahan Darah', 'Darah'],
                ['blood.traceability', 'Pelacakan QR & Audit Trail', 'Traceability'],
                ['cold_chain.manage', 'Pemantauan Suhu Cold Chain', 'Traceability'],
                ['inventory.manage', 'Kelola Inventaris & Penyesuaian', 'Stok'],
                ['requests.create', 'Ajukan Permintaan Darah', 'Permintaan'],
                ['requests.approve', 'Proses & Setujui Permintaan', 'Permintaan'],
                ['distribution.manage', 'Kelola Pengiriman & Penerimaan', 'Distribusi'],
                ['bppd.tariff', 'Kelola Tarif BPPD', 'BPPD'],
                ['bppd.pay', 'Pembayaran & Invoice BPPD', 'BPPD'],
                ['ai.use', 'Akses SELARAS AI Assistant', 'AI'],
                ['reports.view', 'Lihat & Ekspor Laporan', 'Laporan'],
                ['audit.view', 'Lihat Audit Log Sistem', 'Keamanan'],
            ];
            foreach ($permsData as $p) {
                DB::insert('INSERT INTO permissions (slug, name, module) VALUES (?, ?, ?)', $p);
            }

            $rolePerms = [
                'admin' => array_map(fn ($p) => $p[0], $permsData),
                'petugas' => [
                    'donor.events', 'donor.interview', 'blood.lab', 'blood.traceability',
                    'cold_chain.manage', 'inventory.manage', 'requests.approve',
                    'distribution.manage', 'bppd.tariff', 'ai.use', 'reports.view',
                ],
                'rumah_sakit' => ['requests.create', 'blood.traceability', 'distribution.manage', 'bppd.pay', 'ai.use', 'reports.view'],
                'pendonor' => ['ai.use'],
            ];
            foreach ($rolePerms as $roleSlug => $permSlugs) {
                $roleRow = DB::selectOne('SELECT id FROM roles WHERE slug = ?', [$roleSlug]);
                foreach ($permSlugs as $pSlug) {
                    $permRow = DB::selectOne('SELECT id FROM permissions WHERE slug = ?', [$pSlug]);
                    DB::statement('INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)', [$roleRow->id, $permRow->id]);
                }
            }

            $pmiUnits = [
                ['UTD-SMR-01', 'PMI Cabang Samarinda', 'Samarinda', 'Jl. Palang Merah No. 1, Samarinda', '0541-741234', 'utd.samarinda@pmi.or.id'],
                ['UTD-BTG-02', 'PMI Cabang Bontang', 'Bontang', 'Jl. Ahmad Yani No. 22, Bontang', '0548-21888', 'utd.bontang@pmi.or.id'],
                ['UTD-BPN-03', 'PMI Kota Balikpapan', 'Balikpapan', 'Jl. Jenderal Sudirman No. 45, Balikpapan', '0542-732111', 'utd.balikpapan@pmi.or.id'],
            ];
            foreach ($pmiUnits as $u) {
                DB::insert('INSERT INTO pmi_units (kode, nama, kota, alamat, telepon, email) VALUES (?, ?, ?, ?, ?, ?)', $u);
            }

            $hospitals = [
                ['RS-AWS-01', 'RSUD Abdul Wahab Sjahranie', 'Samarinda', 'Jl. Palang Merah Indonesia No. 1, Samarinda', '0541-738118', 'bdrs@rsudaws.go.id', 'RS Umum Pusat Daerah'],
                ['RS-DRG-02', 'RS Dirgahayu Samarinda', 'Samarinda', 'Jl. Gunung Merbabu No. 62, Samarinda', '0541-742161', 'bankdarah@rsdirgahayu.id', 'RS Swasta Tipe B'],
                ['RS-PKT-03', 'RS Pupuk Kaltim Bontang', 'Bontang', 'Jl. Oxigen No. 1, Bontang', '0548-41118', 'lab@rspkt.com', 'RS Umum Tipe B'],
            ];
            foreach ($hospitals as $h) {
                DB::insert('INSERT INTO hospitals (kode, nama, kota, alamat, telepon, email, tipe) VALUES (?, ?, ?, ?, ?, ?, ?)', $h);
            }

            $passHash = Hash::make('password123');
            $insertUser = function ($role, $nama, $email, $telepon, $pmiId, $jabatan, $hospId, $defPmiId) use ($passHash): int {
                DB::insert(
                    'INSERT INTO users (role, nama, email, telepon, password_hash, pmi_unit_id, jabatan, hospital_id, default_pmi_unit_id)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                    [$role, $nama, $email, $telepon, $passHash, $pmiId, $jabatan, $hospId, $defPmiId]
                );
                return (int) DB::getPdo()->lastInsertId();
            };

            $adminId = $insertUser('admin', 'Dr. Hendra Wijaya (Super Admin)', 'admin@selaras.test', '08000000001', null, null, null, null);
            $staffSmrId = $insertUser('petugas', 'Rina Kusuma, A.Md.Kes', 'staff.samarinda@pmi.test', '08000000100', 1, 'staff', null, null);
            $dokterSmrId = $insertUser('petugas', 'dr. Aditya Pratama', 'dokter.samarinda@pmi.test', '08000000101', 1, 'dokter', null, null);
            $insertUser('petugas', 'Fajar Nugroho', 'staff.bontang@pmi.test', '08000000102', 2, 'staff', null, null);

            $rsAwsId = $insertUser('rumah_sakit', 'BDRS RSUD A.W. Sjahranie', 'rs.aws@selaras.test', '08000000201', null, null, 1, 1);
            $rsDrgId = $insertUser('rumah_sakit', 'Unit Transfusi RS Dirgahayu', 'rs.dirgahayu@selaras.test', '08000000202', null, null, 2, 1);

            $donor1Id = $insertUser('pendonor', 'Budi Santoso', 'budi.pendonor@selaras.test', '081234567890', null, null, null, null);
            $donor2Id = $insertUser('pendonor', 'Siti Rahma', 'siti.pendonor@selaras.test', '081234567891', null, null, null, null);
            $donor3Id = $insertUser('pendonor', 'Andi Wijaya', 'andi.pendonor@selaras.test', '081234567892', null, null, null, null);
            $donor4Id = $insertUser('pendonor', 'Dewi Lestari', 'dewi.pendonor@selaras.test', '081234567893', null, null, null, null);

            $donorProfiles = [
                [$donor1Id, 'DNR-2026-0001', '6472011205940001', '1994-05-12', 'L', 'O+', '+', 'Jl. Antasari No. 14, Samarinda', 68, substr($this->daysAgoISO(98), 0, 10), 4],
                [$donor2Id, 'DNR-2026-0002', '6472022408970002', '1997-08-24', 'P', 'A+', '+', 'Jl. Pramuka No. 8, Samarinda', 55, substr($this->daysAgoISO(45), 0, 10), 2],
                [$donor3Id, 'DNR-2026-0003', '6472031911920003', '1992-11-19', 'L', 'B+', '+', 'Jl. Juanda No. 33, Samarinda', 72, substr($this->daysAgoISO(120), 0, 10), 6],
                [$donor4Id, 'DNR-2026-0004', '6474010503990004', '1999-03-05', 'P', 'AB+', '+', 'Jl. Bhayangkara No. 7, Bontang', 53, substr($this->daysAgoISO(105), 0, 10), 1],
            ];
            foreach ($donorProfiles as $dp) {
                DB::insert(
                    'INSERT INTO donor_profiles (user_id, donor_code, nik, tanggal_lahir, jenis_kelamin, golongan_darah, rhesus, alamat, berat_badan, last_donation_date, total_donations)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                    $dp
                );
            }

            $storages = [
                [1, 'SMR-REF-01', 'Blood Bank Refrigerator A (PRC/WB)', 'refrigerator', 2.0, 6.0, 250],
                [1, 'SMR-AGI-01', 'Platelet Agitator & Incubator (TC)', 'agitator', 20.0, 24.0, 80],
                [1, 'SMR-FRZ-01', 'Ultra-Low Plasma Freezer (FFP/AHF)', 'freezer', -30.0, -18.0, 180],
                [1, 'SMR-BOX-01', 'Cold Box Transport Unit 01', 'cold_box', 2.0, 6.0, 40],
                [2, 'BTG-REF-01', 'Blood Bank Refrigerator Bontang', 'refrigerator', 2.0, 6.0, 150],
                [3, 'BPN-REF-01', 'Blood Bank Refrigerator Balikpapan', 'refrigerator', 2.0, 6.0, 220],
            ];
            foreach ($storages as $s) {
                DB::insert('INSERT INTO blood_storage_locations (pmi_unit_id, kode, nama, tipe, min_temp, max_temp, kapasitas_kantong) VALUES (?, ?, ?, ?, ?, ?, ?)', $s);
            }

            foreach ([1, 2, 3] as $unitId) {
                foreach (BloodConstants::GOLONGAN_DARAH as $gol) {
                    $minQty = ($gol === 'O+' || $gol === 'A+') ? 4 : (str_ends_with($gol, '-') ? 1 : 2);
                    DB::insert("INSERT INTO minimum_stock_levels (pmi_unit_id, golongan_darah, komponen_darah, min_qty) VALUES (?, ?, 'PRC', ?)", [$unitId, $gol, $minQty]);
                    DB::insert("INSERT INTO minimum_stock_levels (pmi_unit_id, golongan_darah, komponen_darah, min_qty) VALUES (?, ?, 'WB', ?)", [$unitId, $gol, 2]);
                }
            }

            $events = [
                [1, 'Aksi Donor Darah Balai Kota Samarinda', 'Donor darah sukarela terbuka untuk masyarakat umum bekerja sama dengan Pemerintah Kota Samarinda.', 'Aula Balai Kota Samarinda', 100, $this->daysAheadISO(3), $this->daysAheadISO(3), 'aktif', 'umum', $staffSmrId],
                [1, 'Donor Darah Kampus Universitas Mulawarman', 'Kegiatan donor darah rutin mahasiswa dan civitas akademika.', 'Gedung Gor 27 September Unmul', 80, $this->daysAheadISO(9), $this->daysAheadISO(9), 'aktif', 'umum', $staffSmrId],
                [2, 'Bakti Sosial Donor Darah PKT Bontang', 'Kegiatan donor darah berkala untuk pegawai dan masyarakat sekitar Bontang.', 'Gedung Koperasi PKT Bontang', 75, $this->daysAheadISO(5), $this->daysAheadISO(5), 'aktif', 'umum', $staffSmrId],
                [1, 'Donor Darah Internal Korps Sukarela PMI', 'Sesi pengambilan darah khusus relawan internal PMI Samarinda.', 'Markas PMI Cabang Samarinda', 30, $this->daysAgoISO(10), $this->daysAgoISO(10), 'selesai', 'internal', $staffSmrId],
            ];
            foreach ($events as $ev) {
                DB::insert('INSERT INTO donor_events (pmi_unit_id, judul, deskripsi, lokasi, kuota, tanggal_mulai, tanggal_selesai, status, tipe, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', $ev);
            }

            DB::insert(
                "INSERT INTO donor_registrations (registration_code, donor_id, event_id, status, kuesioner_json, kuesioner_lolos) VALUES (?, ?, ?, 'menunggu_checkin', ?, 1)",
                ['REG-2026-0001', $donor1Id, 1, json_encode(['sehatHariIni' => true])]
            );
            DB::insert(
                "INSERT INTO donor_registrations (registration_code, donor_id, event_id, status, kuesioner_json, kuesioner_lolos, checked_in_at, checked_in_by) VALUES (?, ?, ?, 'checked_in', ?, 1, ?, ?)",
                ['REG-2026-0002', $donor3Id, 1, json_encode(['sehatHariIni' => true]), $this->daysAgoISO(0, -1), $staffSmrId]
            );
            DB::insert(
                "INSERT INTO donor_registrations (registration_code, donor_id, event_id, status, kuesioner_json, kuesioner_lolos, administrasi_json, wawancara_json, petugas_hb_json, golongan_darah_saat_donor, checked_in_at, checked_in_by) VALUES (?, ?, ?, 'lolos_donor', ?, 1, ?, ?, ?, 'A+', ?, ?)",
                [
                    'REG-2026-0003',
                    $donor2Id,
                    1,
                    json_encode(['sehatHariIni' => true]),
                    json_encode(['jenisDonor' => 'Donor Sukarela', 'validasiDokumen' => ['KTP', 'Kartu Donor'], 'riwayatDonorSebelumnya' => 'Donor rutin 3 kali', 'namaPetugasAdmin' => 'Rina Wulandari']),
                    json_encode(['namaDokter' => 'dr. Hendra Wijaya', 'tekananDarah' => '120/80', 'denyutNadi' => 76, 'beratBadan' => 58, 'tinggiBadan' => 162, 'keadaanUmum' => 'Baik', 'suhu' => 36.6, 'riwayatMedis' => 'Tidak ada keluhan', 'diambilSebanyak' => 350, 'jenisKantong' => 'D', 'hemoglobin' => 13.4, 'hasil' => 'lolos', 'catatan' => 'Memenuhi syarat, lanjut ke ruang Aftap']),
                    json_encode(['namaPetugasHb' => 'Rina Wulandari', 'metodePengambilan' => 'Biasa', 'kadarHb' => 13.4, 'abo' => 'A', 'rhesus' => 'Positif', 'golonganDarah' => 'A+']),
                    $this->daysAgoISO(0, -2),
                    $staffSmrId,
                ]
            );

            $educations = [
                ['persiapan-sebelum-donor-darah', 'Persiapan Donor', 'Panduan Lengkap Persiapan Fisik Sebelum Donor Darah', 'Tidur cukup, konsumsi makanan bergizi rendah lemak, dan penuhi kebutuhan cairan sebelum mendonor.', 'Donor darah yang aman dimulai dari kondisi fisik yang prima. Pastikan Anda tidur minimal 6 jam pada malam sebelumnya, sarapan atau makan siang 2-3 jam sebelum pengambilan darah, serta minum minimal 500 ml air putih sebelum datang ke lokasi UTD.', '4 menit'],
                ['mengenal-komponen-darah-wb-prc-tc-ffp', 'Komponen Darah', 'Mengenal Komponen Darah: WB, PRC, TC, dan FFP', 'Satu kantong darah utuh dapat diolah menjadi beberapa komponen spesifik sesuai kebutuhan klinis pasien.', 'Di Unit Transfusi Darah (UTD), darah utuh (WB) dapat diproses menjadi Packed Red Cell (PRC), Trombosit Concentrate (TC), serta Fresh Frozen Plasma (FFP). Setiap komponen memiliki suhu penyimpanan dan masa kedaluwarsa berbeda.', '5 menit'],
                ['transparansi-biaya-pengolahan-bppd', 'Tata Kelola & BPPD', 'Apa Itu BPPD? Memahami Biaya Pengganti Pengolahan Darah', 'Darah tidak diperjualbelikan; BPPD mengganti biaya pemeriksaan IMLTD, kantong steril, pengolahan, dan rantai dingin.', 'Biaya Pengganti Pengolahan Darah (BPPD) adalah penggantian biaya operasional UTD meliputi kantong darah steril sekali pakai, uji saring IMLTD, pemrosesan komponen, serta penyimpanan rantai dingin.', '4 menit'],
            ];
            foreach ($educations as $ed) {
                DB::insert('INSERT INTO donor_educations (slug, kategori, judul, ringkasan, konten, waktu_baca) VALUES (?, ?, ?, ?, ?, ?)', $ed);
            }

            $communities = [
                ['Komunitas Pendonor Rutin Kaltim', 'Samarinda', 'Donor Sukarela 3 Bulanan', 420, 'Sabtu minggu ke-2 setiap bulan', '@pendonorkaltim', 'Wadah koordinasi pendonor rutin golongan darah umum dan rhesus langka di Kalimantan Timur.'],
                ['Sahabat Rhesus Negatif Borneo', 'Balikpapan & Samarinda', 'Siaga Rhesus Negatif', 68, 'Siaga Darurat 24 Jam', '0811-555-8899', 'Jaringan komunikasi cepat pendonor rhesus negatif (A-, B-, O-, AB-) untuk kebutuhan mendesak rumah sakit.'],
                ['Relawan Donor Mahasiswa Mulawarman', 'Samarinda', 'Edukasi & Kampanye Kampus', 215, 'Bulanan di lingkungan kampus', 'korps.donor@unmul.ac.id', 'Kelompok mahasiswa penggerak donor darah pemula dan literasi kesehatan.'],
            ];
            foreach ($communities as $cm) {
                DB::insert('INSERT INTO donor_communities (nama, kota, fokus, anggota_count, jadwal_rutin, kontak, deskripsi) VALUES (?, ?, ?, ?, ?, ?, ?)', $cm);
            }

            $news = [
                ['SELARAS+ Resmi Menerapkan Pelacakan Kantong Darah QR Code End-to-End', 'selaras-resmi-menerapkan-pelacakan-qr-code', 'Teknologi Layanan', 'Unit Transfusi Darah kini dapat melacak setiap kantong darah melalui 11 tahapan terverifikasi.', '/src/assets/images/traceability_lab_scan_1796543314092.jpg', $staffSmrId, 'published', $this->daysAgoISO(4)],
                ['Aksi Donor Darah Terpadu Menjaga Ketersediaan Stok Golongan O+ dan A+', 'aksi-donor-darah-terpadu-samarinda', 'Kegiatan Donor', 'PMI Cabang Samarinda mengajak pendonor sukarela berpartisipasi dalam aksi donor darah terpadu di Balai Kota.', '/src/assets/images/donor_community_drive_1796543314134.jpg', $staffSmrId, 'published', $this->daysAgoISO(2)],
            ];
            foreach ($news as $n) {
                DB::insert('INSERT INTO news_articles (judul, slug, kategori, konten, cover_image, author_id, status, published_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', $n);
            }

            $bagDefinitions = [
                ['unit' => 1, 'donor' => $donor1Id, 'gol' => 'O+', 'comp' => 'PRC', 'status' => 'darah_tersedia', 'stage' => 6, 'daysOld' => 5, 'storageId' => 1],
                ['unit' => 1, 'donor' => $donor1Id, 'gol' => 'O+', 'comp' => 'PRC', 'status' => 'darah_tersedia', 'stage' => 6, 'daysOld' => 8, 'storageId' => 1],
                ['unit' => 1, 'donor' => $donor1Id, 'gol' => 'O+', 'comp' => 'PRC', 'status' => 'darah_tersedia', 'stage' => 6, 'daysOld' => 31, 'expiryOffsetDays' => 4, 'storageId' => 1],
                ['unit' => 1, 'donor' => $donor3Id, 'gol' => 'O+', 'comp' => 'WB', 'status' => 'darah_tersedia', 'stage' => 6, 'daysOld' => 4, 'storageId' => 1],
                ['unit' => 1, 'donor' => $donor3Id, 'gol' => 'O+', 'comp' => 'TC', 'status' => 'darah_tersedia', 'stage' => 6, 'daysOld' => 2, 'expiryOffsetDays' => 3, 'storageId' => 2],
                ['unit' => 1, 'donor' => $donor2Id, 'gol' => 'A+', 'comp' => 'PRC', 'status' => 'darah_tersedia', 'stage' => 6, 'daysOld' => 6, 'storageId' => 1],
                ['unit' => 1, 'donor' => $donor2Id, 'gol' => 'A+', 'comp' => 'PRC', 'status' => 'darah_tersedia', 'stage' => 6, 'daysOld' => 10, 'storageId' => 1],
                ['unit' => 1, 'donor' => $donor2Id, 'gol' => 'A+', 'comp' => 'FFP', 'status' => 'darah_tersedia', 'stage' => 6, 'daysOld' => 12, 'storageId' => 3],
                ['unit' => 1, 'donor' => $donor3Id, 'gol' => 'B+', 'comp' => 'PRC', 'status' => 'darah_tersedia', 'stage' => 6, 'daysOld' => 7, 'storageId' => 1],
                ['unit' => 1, 'donor' => $donor3Id, 'gol' => 'B+', 'comp' => 'PRC', 'status' => 'darah_tersedia', 'stage' => 6, 'daysOld' => 32, 'expiryOffsetDays' => 3, 'storageId' => 1],
                ['unit' => 1, 'donor' => $donor3Id, 'gol' => 'B+', 'comp' => 'TC', 'status' => 'darah_tersedia', 'stage' => 6, 'daysOld' => 1, 'expiryOffsetDays' => 4, 'storageId' => 2],
                ['unit' => 1, 'donor' => $donor4Id, 'gol' => 'AB+', 'comp' => 'PRC', 'status' => 'darah_tersedia', 'stage' => 6, 'daysOld' => 9, 'storageId' => 1],
                ['unit' => 1, 'donor' => $donor4Id, 'gol' => 'AB+', 'comp' => 'FFP', 'status' => 'darah_tersedia', 'stage' => 6, 'daysOld' => 15, 'storageId' => 3],
                ['unit' => 1, 'donor' => $donor1Id, 'gol' => 'O-', 'comp' => 'PRC', 'status' => 'darah_tersedia', 'stage' => 6, 'daysOld' => 4, 'storageId' => 1],
                ['unit' => 1, 'donor' => $donor2Id, 'gol' => 'A-', 'comp' => 'PRC', 'status' => 'darah_tersedia', 'stage' => 6, 'daysOld' => 6, 'storageId' => 1],
                ['unit' => 1, 'donor' => $donor1Id, 'gol' => 'O+', 'comp' => 'WB', 'status' => 'pemeriksaan_lab', 'stage' => 3, 'daysOld' => 0, 'storageId' => 1],
                ['unit' => 1, 'donor' => $donor2Id, 'gol' => 'A+', 'comp' => 'WB', 'status' => 'pengolahan_komponen', 'stage' => 4, 'daysOld' => 1, 'storageId' => 1],
                ['unit' => 1, 'donor' => $donor3Id, 'gol' => 'B+', 'comp' => 'PRC', 'status' => 'penyimpanan', 'stage' => 5, 'daysOld' => 1, 'storageId' => 1],
                ['unit' => 1, 'donor' => $donor4Id, 'gol' => 'B-', 'comp' => 'PRC', 'status' => 'karantina', 'stage' => 3, 'daysOld' => 3, 'storageId' => 1],
                ['unit' => 1, 'donor' => $donor1Id, 'gol' => 'O+', 'comp' => 'TC', 'status' => 'kedaluwarsa', 'stage' => 6, 'daysOld' => 7, 'expiryOffsetDays' => -2, 'storageId' => 2],
                ['unit' => 1, 'donor' => $donor1Id, 'gol' => 'O+', 'comp' => 'PRC', 'status' => 'persiapan_distribusi', 'stage' => 9, 'daysOld' => 10, 'storageId' => 4],
                ['unit' => 1, 'donor' => $donor2Id, 'gol' => 'A+', 'comp' => 'PRC', 'status' => 'pengiriman', 'stage' => 10, 'daysOld' => 11, 'storageId' => 4],
                ['unit' => 1, 'donor' => $donor1Id, 'gol' => 'O+', 'comp' => 'PRC', 'status' => 'penerimaan_rs', 'stage' => 11, 'daysOld' => 14, 'storageId' => 1],
                ['unit' => 1, 'donor' => $donor3Id, 'gol' => 'B+', 'comp' => 'PRC', 'status' => 'digunakan', 'stage' => 11, 'daysOld' => 20, 'storageId' => 1],
                ['unit' => 2, 'donor' => $donor4Id, 'gol' => 'O+', 'comp' => 'PRC', 'status' => 'darah_tersedia', 'stage' => 6, 'daysOld' => 5, 'storageId' => 5],
                ['unit' => 2, 'donor' => $donor4Id, 'gol' => 'A+', 'comp' => 'PRC', 'status' => 'darah_tersedia', 'stage' => 6, 'daysOld' => 7, 'storageId' => 5],
                ['unit' => 2, 'donor' => $donor4Id, 'gol' => 'AB+', 'comp' => 'WB', 'status' => 'darah_tersedia', 'stage' => 6, 'daysOld' => 4, 'storageId' => 5],
                ['unit' => 3, 'donor' => $donor1Id, 'gol' => 'O+', 'comp' => 'PRC', 'status' => 'darah_tersedia', 'stage' => 6, 'daysOld' => 3, 'storageId' => 6],
                ['unit' => 3, 'donor' => $donor2Id, 'gol' => 'A+', 'comp' => 'PRC', 'status' => 'darah_tersedia', 'stage' => 6, 'daysOld' => 6, 'storageId' => 6],
                ['unit' => 3, 'donor' => $donor3Id, 'gol' => 'B+', 'comp' => 'PRC', 'status' => 'darah_tersedia', 'stage' => 6, 'daysOld' => 5, 'storageId' => 6],
            ];

            $bagIds = [];
            foreach ($bagDefinitions as $idx => $def) {
                $seq = $idx + 1;
                $bagCode = sprintf('SLR-2026-%06d', $seq);
                $donationNumber = sprintf('DON-2026-%05d', $seq);
                $collectedAt = $this->daysAgoISO($def['daysOld'], -2);
                $split = BloodConstants::splitBloodType($def['gol']);
                $expDays = BloodConstants::EXPIRY_DAYS[$def['comp']] ?? 35;
                $expiryIso = isset($def['expiryOffsetDays'])
                    ? $this->daysAheadISO($def['expiryOffsetDays'])
                    : (new \DateTimeImmutable($collectedAt))->modify("+{$expDays} days")->format(\DateTimeInterface::ATOM);

                DB::insert(
                    "INSERT INTO blood_donations (donation_number, donor_id, pmi_unit_id, collected_by, volume_ml, tekanan_darah, hemoglobin, berat_badan, collected_at)
                     VALUES (?, ?, ?, ?, 350, '120/80', 14.2, 65, ?)",
                    [$donationNumber, $def['donor'], $def['unit'], $dokterSmrId, $collectedAt]
                );
                $donationId = (int) DB::getPdo()->lastInsertId();

                $qrPayload = json_encode(['type' => 'SELARAS_BLOOD_BAG', 'bagCode' => $bagCode, 'donationNumber' => $donationNumber, 'golonganDarah' => $def['gol'], 'komponen' => $def['comp']], JSON_UNESCAPED_SLASHES);

                DB::insert(
                    'INSERT INTO blood_bags (bag_code, donation_id, donation_number, donor_id, pmi_unit_id, storage_location_id, qr_payload, golongan_darah, abo, rhesus, komponen_darah, status, current_stage, tanggal_pengambilan, tanggal_pemeriksaan, tanggal_pengolahan, tanggal_kedaluwarsa, catatan)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                    [
                        $bagCode, $donationId, $donationNumber, $def['donor'], $def['unit'], $def['storageId'], $qrPayload,
                        $def['gol'], $split['abo'], $split['rhesus'], $def['comp'], $def['status'], $def['stage'],
                        $collectedAt, $def['stage'] >= 3 ? $this->daysAgoISO($def['daysOld'], -1) : null,
                        $def['stage'] >= 4 ? $this->daysAgoISO($def['daysOld'], 0) : null, $expiryIso,
                        "Kantong darah {$def['comp']} golongan {$def['gol']}",
                    ]
                );
                $bagId = (int) DB::getPdo()->lastInsertId();
                $bagIds[] = $bagId;

                if ($def['stage'] >= 3) {
                    $testResult = $def['status'] === 'karantina' ? 'karantina' : 'lolos';
                    DB::insert(
                        "INSERT INTO blood_tests (bag_id, tested_by, hiv, hbv, hcv, sifilis, golongan_konfirmasi, hasil, catatan, tested_at)
                         VALUES (?, ?, 'non_reaktif', ?, 'non_reaktif', 'non_reaktif', ?, ?, ?, ?)",
                        [
                            $bagId, $dokterSmrId, $def['status'] === 'karantina' ? 'reaktif' : 'non_reaktif', $def['gol'], $testResult,
                            $def['status'] === 'karantina' ? 'Reaktif uji saring awal - dikarantina untuk konfirmasi ulang' : 'IMLTD non-reaktif, siap pengolahan',
                            $collectedAt,
                        ]
                    );
                }
                if ($def['stage'] >= 4) {
                    DB::insert(
                        "INSERT INTO blood_processing_records (bag_id, processed_by, komponen_asal, komponen_hasil, volume_ml, storage_location_id, catatan, processed_at)
                         VALUES (?, ?, 'WB', ?, 250, ?, 'Sentrifugasi & pemisahan komponen steril', ?)",
                        [$bagId, $staffSmrId, $def['comp'], $def['storageId'], $collectedAt]
                    );
                }
                if ($def['status'] === 'darah_tersedia') {
                    DB::insert(
                        "INSERT INTO blood_inventory_movements (pmi_unit_id, bag_id, golongan_darah, komponen_darah, delta, movement_type, alasan, actor_id)
                         VALUES (?, ?, ?, ?, 1, 'masuk', 'Lulus uji saring & masuk stok tersedia', ?)",
                        [$def['unit'], $bagId, $def['gol'], $def['comp'], $staffSmrId]
                    );
                }

                $maxStep = min($def['stage'], 11);
                for ($s = 1; $s <= $maxStep; $s++) {
                    $stageMeta = BloodConstants::TRACEABILITY_STAGES[$s - 1];
                    $prevKey = $s > 1 ? BloodConstants::TRACEABILITY_STAGES[$s - 2]['key'] : null;
                    $unitLabel = $def['unit'] === 1 ? 'PMI Cabang Samarinda' : ($def['unit'] === 2 ? 'PMI Cabang Bontang' : 'PMI Kota Balikpapan');
                    $loc = $s >= 10 ? 'RSUD Abdul Wahab Sjahranie' : $unitLabel;
                    DB::insert(
                        'INSERT INTO blood_traceability_logs (bag_id, bag_code, stage_key, stage_step, stage_label, status_before, status_after, location, actor_id, actor_name, actor_role, notes, occurred_at)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                        [
                            $bagId, $bagCode, $stageMeta['key'], $stageMeta['step'], $stageMeta['label'], $prevKey,
                            $s === $maxStep ? $def['status'] : $stageMeta['key'], $loc,
                            $s >= 10 ? $rsAwsId : $staffSmrId,
                            $s >= 10 ? 'BDRS RSUD A.W. Sjahranie' : 'Rina Kusuma, A.Md.Kes',
                            $s >= 10 ? 'rumah_sakit' : 'petugas',
                            "{$stageMeta['label']} untuk {$bagCode}",
                            $this->daysAgoISO($def['daysOld'], $s - 6),
                        ]
                    );
                }
            }

            DB::insert(
                "INSERT INTO donor_histories (donor_id, pmi_unit_id, bag_id_code, golongan_darah, volume_ml, tanggal_donor, catatan) VALUES (?, 1, 'SLR-2026-000001', 'O+', 350, ?, 'Donor darah rutin sukarela – kondisi prima')",
                [$donor1Id, $this->daysAgoISO(98)]
            );

            $tempLogs = [
                [1, 1, null, null, 3.8, 2.0, 6.0, 'normal', 'simulasi', 'Blood Bank Refrigerator A (PRC/WB)', $this->daysAgoISO(0, -5)],
                [1, 1, null, null, 4.1, 2.0, 6.0, 'normal', 'simulasi', 'Blood Bank Refrigerator A (PRC/WB)', $this->daysAgoISO(0, -3)],
                [1, 1, null, null, 6.8, 2.0, 6.0, 'warning', 'simulasi', 'Blood Bank Refrigerator A (PRC/WB)', $this->daysAgoISO(0, -2)],
                [1, 1, null, null, 4.0, 2.0, 6.0, 'normal', 'manual', 'Blood Bank Refrigerator A (PRC/WB)', $this->daysAgoISO(0, -1)],
                [1, 2, null, null, 22.1, 20.0, 24.0, 'normal', 'simulasi', 'Platelet Agitator & Incubator (TC)', $this->daysAgoISO(0, -4)],
                [1, 3, null, null, -24.5, -30.0, -18.0, 'normal', 'simulasi', 'Ultra-Low Plasma Freezer (FFP/AHF)', $this->daysAgoISO(0, -4)],
                [1, 4, null, null, 8.2, 2.0, 6.0, 'critical', 'simulasi', 'Cold Box Transport Unit 01', $this->daysAgoISO(1)],
                [2, 5, null, null, 4.3, 2.0, 6.0, 'normal', 'simulasi', 'Blood Bank Refrigerator Bontang', $this->daysAgoISO(0, -2)],
            ];
            foreach ($tempLogs as $tl) {
                DB::insert(
                    'INSERT INTO blood_temperature_logs (pmi_unit_id, storage_location_id, bag_id, distribution_id, temperature_c, min_threshold, max_threshold, status, source, location_label, measured_at, recorded_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                    array_merge($tl, [$staffSmrId])
                );
            }

            $tariffs = [
                ['PRC', 'Biaya Pengambilan & Kantong Steril', 95000, 'Kantong darah ganda & bahan habis pakai'],
                ['PRC', 'Biaya Pemeriksaan Laboratorium IMLTD', 145000, 'Uji saring HIV, HBV, HCV, Sifilis & golongan'],
                ['PRC', 'Biaya Pengolahan Komponen PRC', 75000, 'Sentrifugasi dan pemisahan sel darah merah'],
                ['PRC', 'Biaya Penyimpanan Cold Chain & Administrasi', 45000, 'Pemeliharaan suhu +2°C s.d. +6°C & dokumentasi'],
                ['WB', 'Biaya Pengambilan & Kantong Steril', 90000, 'Kantong darah tunggal steril'],
                ['WB', 'Biaya Pemeriksaan Laboratorium IMLTD', 145000, 'Uji saring IMLTD & konfirmasi ABO/Rh'],
                ['WB', 'Biaya Penyimpanan Cold Chain & Administrasi', 45000, 'Rantai dingin dan pelacakan QR'],
                ['TC', 'Biaya Pengambilan & Uji Saring IMLTD', 220000, 'Pengambilan dan skrining lengkap'],
                ['TC', 'Biaya Pengolahan & Agitator Trombosit', 110000, 'Inkubasi 20-24°C dengan agitasi kontinu'],
                ['FFP', 'Biaya Pengambilan & Uji Saring IMLTD', 210000, 'Skrining IMLTD & plasma'],
                ['FFP', 'Biaya Pembekuan Cepat & Freezer', 90000, 'Penyimpanan suhu -18°C s.d. -30°C'],
                ['AHF', 'Biaya Pengambilan & Uji Saring IMLTD', 210000, 'Skrining standar'],
                ['AHF', 'Biaya Kriopresipitasi Faktor VIII', 140000, 'Pemrosesan AHF khusus'],
                ['PRC_LD_TC', 'Biaya Pengambilan, Filter Leukosit & Uji IMLTD', 340000, 'Leukodepleted filter + IMLTD'],
                ['AFERESIS', 'Biaya Kit Aferesis & Pemeriksaan Lengkap', 1450000, 'Kit aferesis sekali pakai & pemantauan medis'],
            ];
            foreach ($tariffs as $t) {
                DB::insert("INSERT INTO bppd_tariffs (pmi_unit_id, komponen_darah, nama_komponen_biaya, nominal, berlaku_mulai, is_active, keterangan, updated_by) VALUES (NULL, ?, ?, ?, '2026-01-01', 1, ?, ?)", [$t[0], $t[1], $t[2], $t[3], $adminId]);
            }

            $historicalRequests = [
                ['num' => 'REQ-2026-0001', 'rs' => 1, 'pmi' => 1, 'user' => $rsAwsId, 'urg' => 'biasa', 'status' => 'Completed', 'daysAgo' => 90, 'gol' => 'O+', 'comp' => 'PRC', 'qty' => 4],
                ['num' => 'REQ-2026-0002', 'rs' => 2, 'pmi' => 1, 'user' => $rsDrgId, 'urg' => 'mendesak', 'status' => 'Completed', 'daysAgo' => 62, 'gol' => 'A+', 'comp' => 'PRC', 'qty' => 3],
                ['num' => 'REQ-2026-0003', 'rs' => 1, 'pmi' => 1, 'user' => $rsAwsId, 'urg' => 'biasa', 'status' => 'Completed', 'daysAgo' => 35, 'gol' => 'B+', 'comp' => 'PRC', 'qty' => 5],
                ['num' => 'REQ-2026-0004', 'rs' => 1, 'pmi' => 1, 'user' => $rsAwsId, 'urg' => 'darurat', 'status' => 'In Transit', 'daysAgo' => 1, 'gol' => 'A+', 'comp' => 'PRC', 'qty' => 1],
                ['num' => 'REQ-2026-0005', 'rs' => 2, 'pmi' => 1, 'user' => $rsDrgId, 'urg' => 'mendesak', 'status' => 'Approved', 'daysAgo' => 0, 'gol' => 'O+', 'comp' => 'PRC', 'qty' => 2],
                ['num' => 'REQ-2026-0006', 'rs' => 1, 'pmi' => 1, 'user' => $rsAwsId, 'urg' => 'biasa', 'status' => 'Submitted', 'daysAgo' => 0, 'gol' => 'B+', 'comp' => 'TC', 'qty' => 2],
            ];
            foreach ($historicalRequests as $idx => $hr) {
                $createdAt = $this->daysAgoISO($hr['daysAgo']);
                $split = BloodConstants::splitBloodType($hr['gol']);
                DB::insert(
                    'INSERT INTO blood_requests (request_number, hospital_id, pmi_unit_id, requested_by, urgensi, status, catatan, catatan_petugas, handled_by, handled_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                    [
                        $hr['num'], $hr['rs'], $hr['pmi'], $hr['user'], $hr['urg'], $hr['status'],
                        "Kebutuhan pasien rawat inap / IGD ({$hr['gol']} {$hr['comp']})",
                        $hr['status'] === 'Submitted' ? '' : 'Diverifikasi petugas UTD',
                        $hr['status'] === 'Submitted' ? null : $staffSmrId,
                        $hr['status'] === 'Submitted' ? null : $createdAt,
                        $createdAt, $createdAt,
                    ]
                );
                $reqId = (int) DB::getPdo()->lastInsertId();
                $fulfilled = $hr['status'] === 'Submitted' ? 0 : $hr['qty'];

                DB::insert(
                    'INSERT INTO blood_request_items (request_id, golongan_darah, abo, rhesus, komponen_darah, jumlah_diminta, jumlah_dipenuhi) VALUES (?, ?, ?, ?, ?, ?, ?)',
                    [$reqId, $hr['gol'], $split['abo'], $split['rhesus'], $hr['comp'], $hr['qty'], $fulfilled]
                );
                DB::insert(
                    "INSERT INTO blood_request_status_histories (request_id, status_from, status_to, actor_id, notes, created_at) VALUES (?, NULL, ?, ?, 'Permintaan dicatat dalam sistem', ?)",
                    [$reqId, $hr['status'], $hr['user'], $createdAt]
                );

                if (in_array($hr['status'], ['Completed', 'In Transit', 'Approved'], true)) {
                    $unitTariff = $hr['comp'] === 'PRC' ? 360000 : ($hr['comp'] === 'TC' ? 330000 : 280000);
                    $subtotal = $unitTariff * $hr['qty'];
                    $invNum = 'INV-BPPD-2026-000' . ($idx + 1);
                    $invStatus = $hr['status'] === 'Completed' ? 'settlement' : ($hr['status'] === 'In Transit' ? 'unpaid' : 'pending');
                    DB::insert(
                        'INSERT INTO bppd_invoices (invoice_number, request_id, pmi_unit_id, hospital_id, subtotal, penyesuaian, biaya_admin, total_amount, status, due_date, paid_at, created_by, created_at) VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?)',
                        [$invNum, $reqId, $hr['pmi'], $hr['rs'], $subtotal, $subtotal, $invStatus, $this->daysAheadISO(7), $invStatus === 'settlement' ? $createdAt : null, $staffSmrId, $createdAt]
                    );
                    $invId = (int) DB::getPdo()->lastInsertId();
                    DB::insert(
                        'INSERT INTO bppd_invoice_items (invoice_id, komponen_darah, golongan_darah, qty_kantong, tarif_satuan_snapshot, breakdown_json, line_total) VALUES (?, ?, ?, ?, ?, ?, ?)',
                        [$invId, $hr['comp'], $hr['gol'], $hr['qty'], $unitTariff, json_encode([['nama' => "Tarif Paket Pengolahan {$hr['comp']}", 'nominal' => $unitTariff]]), $subtotal]
                    );
                    if ($invStatus === 'settlement') {
                        DB::insert(
                            "INSERT INTO payments (payment_ref, invoice_id, hospital_id, provider, payment_method, payment_channel, payment_instruction, amount, status, idempotency_key, is_simulation, settled_at, expires_at, created_by, created_at) VALUES (?, ?, ?, 'static', 'Virtual Account', 'Mandiri VA', '8809-0020-2600-001 (UTD PMI - BPPD SELARAS+)', ?, 'settlement', ?, 0, ?, ?, ?, ?)",
                            ['PAY-2026-000' . ($idx + 1), $invId, $hr['rs'], $subtotal, 'idem-seed-' . ($idx + 1), $createdAt, $this->daysAheadISO(1), $hr['user'], $createdAt]
                        );
                    }
                }

                if (in_array($hr['status'], ['In Transit', 'Completed'], true)) {
                    $distStatus = $hr['status'] === 'In Transit' ? 'In Transit' : 'Completed';
                    DB::insert(
                        "INSERT INTO blood_distributions (resi_number, request_id, pmi_unit_id, hospital_id, status, kurir_nama, suhu_berangkat, suhu_tiba, dispatched_at, estimated_arrival, dispatched_by, received_at, received_by, catatan_pengiriman) VALUES (?, ?, ?, ?, ?, 'Armada Cold Chain PMI-01', 3.9, ?, ?, ?, ?, ?, ?, ?)",
                        [
                            'PMI-2026-0000' . ($idx + 1), $reqId, $hr['pmi'], $hr['rs'], $distStatus,
                            $distStatus === 'Completed' ? 4.2 : null, $createdAt, $this->daysAheadISO(0), $staffSmrId,
                            $distStatus === 'Completed' ? $createdAt : null, $distStatus === 'Completed' ? $hr['user'] : null,
                            "Pengiriman rantai dingin {$hr['gol']} {$hr['comp']}",
                        ]
                    );
                    $distId = (int) DB::getPdo()->lastInsertId();
                    $sampleBagId = $hr['status'] === 'In Transit' ? ($bagIds[21] ?? null) : ($bagIds[22] ?? null);
                    if ($sampleBagId) {
                        DB::insert('INSERT INTO blood_distribution_items (distribution_id, bag_id, verified_at_receipt) VALUES (?, ?, ?)', [$distId, $sampleBagId, $distStatus === 'Completed' ? 1 : 0]);
                        DB::update('UPDATE blood_bags SET blood_request_id = ?, distribution_id = ?, hospital_id = ? WHERE id = ?', [$reqId, $distId, $hr['rs'], $sampleBagId]);
                    }
                }
            }

            $notifs = [
                [null, 'petugas', 1, null, 'permintaan_baru', 'Permintaan Darah Baru: REQ-2026-0006', 'RSUD Abdul Wahab Sjahranie mengajukan 2 kantong TC (B+).', '/permintaan'],
                [null, 'petugas', 1, null, 'kedaluwarsa', 'Peringatan Kedaluwarsa Dekat', 'Terdapat 4 kantong darah di PMI Samarinda yang mendekati masa kedaluwarsa (<= 5 hari).', '/inventaris'],
                [null, 'petugas', 1, null, 'suhu', 'Peringatan Suhu Cold Box Transport Unit 01', 'Suhu tercatat 8.2°C melewati batas atas 6.0°C.', '/cold-chain'],
                [null, 'rumah_sakit', null, 1, 'distribusi_mulai', 'Pengiriman Dalam Perjalanan: PMI-2026-00004', '1 kantong A+ PRC sedang dikirim menuju RSUD Abdul Wahab Sjahranie.', '/distribusi'],
                [null, 'rumah_sakit', null, 1, 'bppd_tagihan', 'Tagihan BPPD Belum Dibayar: INV-BPPD-2026-0004', 'Segera selesaikan pembayaran BPPD sebesar Rp 360.000.', '/bppd'],
                [$donor1Id, 'pendonor', null, null, 'jadwal_donor', 'Anda Sudah Memenuhi Jarak Donor Berikutnya', 'Sudah lebih dari 12 minggu sejak donor terakhir Anda. Daftar kegiatan Balai Kota sekarang.', '/kegiatan'],
            ];
            foreach ($notifs as $nf) {
                DB::insert('INSERT INTO notifications (user_id, target_role, pmi_unit_id, hospital_id, category, title, message, link) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', $nf);
            }

            $settings = [
                ['cold_chain_rbc_min', '2.0', 'Batas Bawah Suhu PRC/WB (°C)', 'Cold Chain'],
                ['cold_chain_rbc_max', '6.0', 'Batas Atas Suhu PRC/WB (°C)', 'Cold Chain'],
                ['cold_chain_tc_min', '20.0', 'Batas Bawah Suhu Trombosit (°C)', 'Cold Chain'],
                ['cold_chain_tc_max', '24.0', 'Batas Atas Suhu Trombosit (°C)', 'Cold Chain'],
                ['cold_chain_ffp_min', '-30.0', 'Batas Bawah Suhu FFP/AHF (°C)', 'Cold Chain'],
                ['cold_chain_ffp_max', '-18.0', 'Batas Atas Suhu FFP/AHF (°C)', 'Cold Chain'],
                ['donor_interval_days', '84', 'Jarak Minimal Antar Donor (Hari / 12 Minggu)', 'Donor'],
                ['payment_mode', 'static', 'Mode Pembayaran BPPD (static / live)', 'BPPD'],
            ];
            foreach ($settings as $st) {
                DB::insert('INSERT INTO system_settings (key, value, label, category, updated_by) VALUES (?, ?, ?, ?, ?)', array_merge($st, [$adminId]));
            }
        });
    }
}

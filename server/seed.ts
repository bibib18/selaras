import { db, withTransaction } from "./db";
import { hashPassword } from "./auth";
import { EXPIRY_DAYS, TRACEABILITY_STAGES, splitBloodType, type KomponenDarah } from "../src/shared/blood";

function daysAgoISO(days: number, hoursOffset = 0): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(d.getHours() + hoursOffset);
  return d.toISOString();
}

function daysAheadISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

export function seedIfEmpty() {
  const userCount = db.prepare(`SELECT COUNT(*) AS cnt FROM users`).get() as { cnt: number };
  if (userCount.cnt > 0) return;

  withTransaction(() => {
    // 1. Roles & Permissions
    const rolesData = [
      { slug: "admin", name: "Super Admin", description: "Pengelola utama seluruh unit dan konfigurasi SELARAS+" },
      { slug: "petugas", name: "PMI / UTD", description: "Pengelola operasional darah, laboratorium, stok, dan BPPD unit" },
      { slug: "rumah_sakit", name: "Rumah Sakit", description: "Pemohon darah, penerima distribusi, dan pembayar tagihan BPPD" },
      { slug: "pendonor", name: "Pendonor", description: "Masyarakat pendonor darah sukarela" },
    ];
    for (const r of rolesData) {
      db.prepare(`INSERT INTO roles (slug, name, description) VALUES (?, ?, ?)`).run(r.slug, r.name, r.description);
    }

    const permsData = [
      ["users.manage", "Kelola Pengguna & Role", "Keamanan"],
      ["pmi.manage", "Kelola Unit PMI/UTD", "Organisasi"],
      ["hospital.manage", "Kelola Rumah Sakit", "Organisasi"],
      ["donor.events", "Kelola Kegiatan Donor", "Donor"],
      ["donor.interview", "Check-in & Wawancara Medis", "Donor"],
      ["blood.lab", "Pemeriksaan & Pengolahan Darah", "Darah"],
      ["blood.traceability", "Pelacakan QR & Audit Trail", "Traceability"],
      ["cold_chain.manage", "Pemantauan Suhu Cold Chain", "Traceability"],
      ["inventory.manage", "Kelola Inventaris & Penyesuaian", "Stok"],
      ["requests.create", "Ajukan Permintaan Darah", "Permintaan"],
      ["requests.approve", "Proses & Setujui Permintaan", "Permintaan"],
      ["distribution.manage", "Kelola Pengiriman & Penerimaan", "Distribusi"],
      ["bppd.tariff", "Kelola Tarif BPPD", "BPPD"],
      ["bppd.pay", "Pembayaran & Invoice BPPD", "BPPD"],
      ["ai.use", "Akses SELARAS AI Assistant", "AI"],
      ["reports.view", "Lihat & Ekspor Laporan", "Laporan"],
      ["audit.view", "Lihat Audit Log Sistem", "Keamanan"],
    ];
    for (const [slug, name, module] of permsData) {
      db.prepare(`INSERT INTO permissions (slug, name, module) VALUES (?, ?, ?)`).run(slug, name, module);
    }

    const rolePerms: Record<string, string[]> = {
      admin: permsData.map((p) => p[0]),
      petugas: [
        "donor.events",
        "donor.interview",
        "blood.lab",
        "blood.traceability",
        "cold_chain.manage",
        "inventory.manage",
        "requests.approve",
        "distribution.manage",
        "bppd.tariff",
        "ai.use",
        "reports.view",
      ],
      rumah_sakit: ["requests.create", "blood.traceability", "distribution.manage", "bppd.pay", "ai.use", "reports.view"],
      pendonor: ["ai.use"],
    };

    for (const [roleSlug, permSlugs] of Object.entries(rolePerms)) {
      const roleRow = db.prepare(`SELECT id FROM roles WHERE slug = ?`).get(roleSlug) as { id: number };
      for (const pSlug of permSlugs) {
        const permRow = db.prepare(`SELECT id FROM permissions WHERE slug = ?`).get(pSlug) as { id: number };
        db.prepare(`INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)`).run(
          roleRow.id,
          permRow.id
        );
      }
    }

    // 2. PMI Units & Hospitals
    const pmiUnits = [
      ["UTD-SMR-01", "PMI Cabang Samarinda", "Samarinda", "Jl. Palang Merah No. 1, Samarinda", "0541-741234", "utd.samarinda@pmi.or.id"],
      ["UTD-BTG-02", "PMI Cabang Bontang", "Bontang", "Jl. Ahmad Yani No. 22, Bontang", "0548-21888", "utd.bontang@pmi.or.id"],
      ["UTD-BPN-03", "PMI Kota Balikpapan", "Balikpapan", "Jl. Jenderal Sudirman No. 45, Balikpapan", "0542-732111", "utd.balikpapan@pmi.or.id"],
    ];
    for (const u of pmiUnits) {
      db.prepare(`INSERT INTO pmi_units (kode, nama, kota, alamat, telepon, email) VALUES (?, ?, ?, ?, ?, ?)`).run(...u);
    }

    const hospitals = [
      ["RS-AWS-01", "RSUD Abdul Wahab Sjahranie", "Samarinda", "Jl. Palang Merah Indonesia No. 1, Samarinda", "0541-738118", "bdrs@rsudaws.go.id", "RS Umum Pusat Daerah"],
      ["RS-DRG-02", "RS Dirgahayu Samarinda", "Samarinda", "Jl. Gunung Merbabu No. 62, Samarinda", "0541-742161", "bankdarah@rsdirgahayu.id", "RS Swasta Tipe B"],
      ["RS-PKT-03", "RS Pupuk Kaltim Bontang", "Bontang", "Jl. Oxigen No. 1, Bontang", "0548-41118", "lab@rspkt.com", "RS Umum Tipe B"],
    ];
    for (const h of hospitals) {
      db.prepare(`INSERT INTO hospitals (kode, nama, kota, alamat, telepon, email, tipe) VALUES (?, ?, ?, ?, ?, ?, ?)`).run(...h);
    }

    // 3. Users (password: password123)
    const demoPassHash = hashPassword("password123");
    const insertUser = db.prepare(
      `INSERT INTO users (role, nama, email, telepon, password_hash, pmi_unit_id, jabatan, hospital_id, default_pmi_unit_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const adminId = Number(insertUser.run("admin", "Dr. Hendra Wijaya (Super Admin)", "admin@selaras.test", "080000000001", demoPassHash, null, null, null, null).lastInsertRowid);
    const staffSmrId = Number(insertUser.run("petugas", "Rina Kusuma, A.Md.Kes", "staff.samarinda@pmi.test", "080000000100", demoPassHash, 1, "staff", null, null).lastInsertRowid);
    const dokterSmrId = Number(insertUser.run("petugas", "dr. Aditya Pratama", "dokter.samarinda@pmi.test", "080000000101", demoPassHash, 1, "dokter", null, null).lastInsertRowid);
    insertUser.run("petugas", "Fajar Nugroho", "staff.bontang@pmi.test", "080000000102", demoPassHash, 2, "staff", null, null);

    const rsAwsId = Number(insertUser.run("rumah_sakit", "BDRS RSUD A.W. Sjahranie", "rs.aws@selaras.test", "080000000201", demoPassHash, null, null, 1, 1).lastInsertRowid);
    const rsDrgId = Number(insertUser.run("rumah_sakit", "Unit Transfusi RS Dirgahayu", "rs.dirgahayu@selaras.test", "080000000202", demoPassHash, null, null, 2, 1).lastInsertRowid);

    const donor1Id = Number(insertUser.run("pendonor", "Budi Santoso", "budi.pendonor@selaras.test", "081234567890", demoPassHash, null, null, null, null).lastInsertRowid);
    const donor2Id = Number(insertUser.run("pendonor", "Siti Rahma", "siti.pendonor@selaras.test", "081234567891", demoPassHash, null, null, null, null).lastInsertRowid);
    const donor3Id = Number(insertUser.run("pendonor", "Andi Wijaya", "andi.pendonor@selaras.test", "081234567892", demoPassHash, null, null, null, null).lastInsertRowid);
    const donor4Id = Number(insertUser.run("pendonor", "Dewi Lestari", "dewi.pendonor@selaras.test", "081234567893", demoPassHash, null, null, null, null).lastInsertRowid);

    const donorProfiles = [
      [donor1Id, "DNR-2026-0001", "6472011205940001", "1994-05-12", "L", "O+", "+", "Jl. Antasari No. 14, Samarinda", 68, daysAgoISO(98).slice(0, 10), 4],
      [donor2Id, "DNR-2026-0002", "6472022408970002", "1997-08-24", "P", "A+", "+", "Jl. Pramuka No. 8, Samarinda", 55, daysAgoISO(45).slice(0, 10), 2],
      [donor3Id, "DNR-2026-0003", "6472031911920003", "1992-11-19", "L", "B+", "+", "Jl. Juanda No. 33, Samarinda", 72, daysAgoISO(120).slice(0, 10), 6],
      [donor4Id, "DNR-2026-0004", "6474010503990004", "1999-03-05", "P", "AB+", "+", "Jl. Bhayangkara No. 7, Bontang", 53, daysAgoISO(105).slice(0, 10), 1],
    ];
    for (const dp of donorProfiles) {
      db.prepare(
        `INSERT INTO donor_profiles (user_id, donor_code, nik, tanggal_lahir, jenis_kelamin, golongan_darah, rhesus, alamat, berat_badan, last_donation_date, total_donations)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(...dp);
    }

    // 4. Storage Locations
    const storages = [
      [1, "SMR-REF-01", "Blood Bank Refrigerator A (PRC/WB)", "refrigerator", 2.0, 6.0, 250],
      [1, "SMR-AGI-01", "Platelet Agitator & Incubator (TC)", "agitator", 20.0, 24.0, 80],
      [1, "SMR-FRZ-01", "Ultra-Low Plasma Freezer (FFP/AHF)", "freezer", -30.0, -18.0, 180],
      [1, "SMR-BOX-01", "Cold Box Transport Unit 01", "cold_box", 2.0, 6.0, 40],
      [2, "BTG-REF-01", "Blood Bank Refrigerator Bontang", "refrigerator", 2.0, 6.0, 150],
      [3, "BPN-REF-01", "Blood Bank Refrigerator Balikpapan", "refrigerator", 2.0, 6.0, 220],
    ];
    for (const s of storages) {
      db.prepare(
        `INSERT INTO blood_storage_locations (pmi_unit_id, kode, nama, tipe, min_temp, max_temp, kapasitas_kantong)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(...s);
    }

    // 5. Minimum stock levels
    const golList = ["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"];
    for (const unitId of [1, 2, 3]) {
      for (const gol of golList) {
        const minQty = gol === "O+" || gol === "A+" ? 4 : gol.endsWith("-") ? 1 : 2;
        db.prepare(`INSERT INTO minimum_stock_levels (pmi_unit_id, golongan_darah, komponen_darah, min_qty) VALUES (?, ?, 'PRC', ?)`).run(unitId, gol, minQty);
        db.prepare(`INSERT INTO minimum_stock_levels (pmi_unit_id, golongan_darah, komponen_darah, min_qty) VALUES (?, ?, 'WB', ?)`).run(unitId, gol, 2);
      }
    }

    // 6. Donor Events, Registrations, Educations, Communities, News
    const events = [
      [1, "Aksi Donor Darah Balai Kota Samarinda", "Donor darah sukarela terbuka untuk masyarakat umum bekerja sama dengan Pemerintah Kota Samarinda.", "Aula Balai Kota Samarinda", 100, daysAheadISO(3), daysAheadISO(3), "aktif", "umum", staffSmrId],
      [1, "Donor Darah Kampus Universitas Mulawarman", "Kegiatan donor darah rutin mahasiswa dan civitas akademika.", "Gedung Gor 27 September Unmul", 80, daysAheadISO(9), daysAheadISO(9), "aktif", "umum", staffSmrId],
      [2, "Bakti Sosial Donor Darah PKT Bontang", "Kegiatan donor darah berkala untuk pegawai dan masyarakat sekitar Bontang.", "Gedung Koperasi PKT Bontang", 75, daysAheadISO(5), daysAheadISO(5), "aktif", "umum", staffSmrId],
      [1, "Donor Darah Internal Korps Sukarela PMI", "Sesi pengambilan darah khusus relawan internal PMI Samarinda.", "Markas PMI Cabang Samarinda", 30, daysAgoISO(10), daysAgoISO(10), "selesai", "internal", staffSmrId],
    ];
    for (const ev of events) {
      db.prepare(
        `INSERT INTO donor_events (pmi_unit_id, judul, deskripsi, lokasi, kuota, tanggal_mulai, tanggal_selesai, status, tipe, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(...ev);
    }

    db.prepare(
      `INSERT INTO donor_registrations (registration_code, donor_id, event_id, status, kuesioner_json, kuesioner_lolos)
       VALUES (?, ?, ?, 'menunggu_checkin', ?, 1)`
    ).run("REG-2026-0001", donor1Id, 1, JSON.stringify({ sehatHariIni: true }));

    db.prepare(
      `INSERT INTO donor_registrations (registration_code, donor_id, event_id, status, kuesioner_json, kuesioner_lolos, checked_in_at, checked_in_by)
       VALUES (?, ?, ?, 'checked_in', ?, 1, ?, ?)`
    ).run("REG-2026-0002", donor3Id, 1, JSON.stringify({ sehatHariIni: true }), daysAgoISO(0, -1), staffSmrId);

    db.prepare(
      `INSERT INTO donor_registrations
        (registration_code, donor_id, event_id, status, kuesioner_json, kuesioner_lolos, administrasi_json, wawancara_json, petugas_hb_json, golongan_darah_saat_donor, checked_in_at, checked_in_by)
       VALUES (?, ?, ?, 'lolos_donor', ?, 1, ?, ?, ?, 'A+', ?, ?)`
    ).run(
      "REG-2026-0003",
      donor2Id,
      1,
      JSON.stringify({ sehatHariIni: true }),
      JSON.stringify({
        jenisDonor: "Donor Sukarela",
        validasiDokumen: ["KTP", "Kartu Donor"],
        riwayatDonorSebelumnya: "Donor rutin 3 kali",
        namaPetugasAdmin: "Rina Wulandari",
      }),
      JSON.stringify({
        namaDokter: "dr. Hendra Wijaya",
        tekananDarah: "120/80",
        denyutNadi: 76,
        beratBadan: 58,
        tinggiBadan: 162,
        keadaanUmum: "Baik",
        suhu: 36.6,
        riwayatMedis: "Tidak ada keluhan",
        diambilSebanyak: 350,
        jenisKantong: "D",
        hemoglobin: 13.4,
        hasil: "lolos",
        catatan: "Memenuhi syarat, lanjut ke ruang Aftap",
      }),
      JSON.stringify({
        namaPetugasHb: "Rina Wulandari",
        metodePengambilan: "Biasa",
        kadarHb: 13.4,
        abo: "A",
        rhesus: "Positif",
        golonganDarah: "A+",
      }),
      daysAgoISO(0, -2),
      staffSmrId
    );

    const educations = [
      [
        "persiapan-sebelum-donor-darah",
        "Persiapan Donor",
        "Panduan Lengkap Persiapan Fisik Sebelum Donor Darah",
        "Tidur cukup, konsumsi makanan bergizi rendah lemak, dan penuhi kebutuhan cairan sebelum mendonor.",
        "Donor darah yang aman dimulai dari kondisi fisik yang prima. Pastikan Anda tidur minimal 6 jam pada malam sebelumnya, sarapan atau makan siang 2–3 jam sebelum pengambilan darah (hindari makanan berlemak tinggi karena dapat memengaruhi kejernihan plasma), serta minum minimal 500 ml air putih sebelum datang ke lokasi UTD. Bawa kartu identitas resmi (KTP/SIM) untuk verifikasi data registrasi.",
        "4 menit",
      ],
      [
        "mengenal-komponen-darah-wb-prc-tc-ffp",
        "Komponen Darah",
        "Mengenal Komponen Darah: WB, PRC, TC, dan FFP",
        "Satu kantong darah utuh dapat diolah menjadi beberapa komponen spesifik sesuai kebutuhan klinis pasien.",
        "Di Unit Transfusi Darah (UTD), darah utuh (Whole Blood / WB) dapat diproses melalui sentrifugasi menjadi Packed Red Cell (PRC) untuk pasien anemia atau perdarahan, Trombosit Concentrate (TC) untuk pasien demam berdarah atau gangguan pembekuan, serta Fresh Frozen Plasma (FFP) untuk menggantikan faktor koagulasi. Setiap komponen memiliki suhu penyimpanan dan masa kedaluwarsa berbeda (misalnya TC hanya 5 hari pada suhu 20–24°C dengan agitasi konstan).",
        "5 menit",
      ],
      [
        "transparansi-biaya-pengolahan-bppd",
        "Tata Kelola & BPPD",
        "Apa Itu BPPD? Memahami Biaya Pengganti Pengolahan Darah",
        "Darah tidak diperjualbelikan; BPPD mengganti biaya pemeriksaan IMLTD, kantong steril, pengolahan, dan rantai dingin.",
        "Berdasarkan peraturan perundang-undangan kesehatan di Indonesia, darah manusia bersifat sukarela dan dilarang diperjualbelikan. Biaya Pengganti Pengolahan Darah (BPPD) adalah penggantian biaya operasional UTD yang meliputi pengadaan kantong darah steril sekali pakai, pemeriksaan uji saring Infeksi Menular Lewat Transfusi Darah (HIV, Hepatitis B, Hepatitis C, Sifilis) berbasis serologi maupun NAT, pemrosesan komponen, serta penyimpanan rantai dingin (cold chain).",
        "4 menit",
      ],
    ];
    for (const ed of educations) {
      db.prepare(`INSERT INTO donor_educations (slug, kategori, judul, ringkasan, konten, waktu_baca) VALUES (?, ?, ?, ?, ?, ?)`).run(...ed);
    }

    const communities = [
      ["Komunitas Pendonor Rutin Kaltim", "Samarinda", "Donor Sukarela 3 Bulanan", 420, "Sabtu minggu ke-2 setiap bulan", "@pendonorkaltim", "Wadah koordinasi pendonor rutin golongan darah umum dan rhesus langka di Kalimantan Timur."],
      ["Sahabat Rhesus Negatif Borneo", "Balikpapan & Samarinda", "Siaga Rhesus Negatif", 68, "Siaga Darurat 24 Jam", "0811-555-8899", "Jaringan komunikasi cepat pendonor rhesus negatif (A-, B-, O-, AB-) untuk kebutuhan mendesak rumah sakit."],
      ["Relawan Donor Mahasiswa Mulawarman", "Samarinda", "Edukasi & Kampanye Kampus", 215, "Bulanan di lingkungan kampus", "korps.donor@unmul.ac.id", "Kelompok mahasiswa penggerak donor darah pemula dan literasi kesehatan."],
    ];
    for (const cm of communities) {
      db.prepare(
        `INSERT INTO donor_communities (nama, kota, fokus, anggota_count, jadwal_rutin, kontak, deskripsi) VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(...cm);
    }

    const news = [
      [
        "SELARAS+ Resmi Menerapkan Pelacakan Kantong Darah QR Code End-to-End",
        "selaras-resmi-menerapkan-pelacakan-qr-code",
        "Teknologi Layanan",
        "Unit Transfusi Darah kini dapat melacak setiap kantong darah melalui 11 tahapan terverifikasi mulai dari registrasi pendonor, pemeriksaan laboratorium, pengolahan komponen, penyimpanan rantai dingin, hingga konfirmasi penerimaan di rumah sakit.",
        "/src/assets/images/traceability_lab_scan_1796543314092.jpg",
        staffSmrId,
        "published",
        daysAgoISO(4),
      ],
      [
        "Aksi Donor Darah Terpadu Menjaga Ketersediaan Stok Golongan O+ dan A+",
        "aksi-donor-darah-terpadu-samarinda",
        "Kegiatan Donor",
        "PMI Cabang Samarinda mengajak pendonor sukarela berpartisipasi dalam aksi donor darah terpadu di Balai Kota untuk memastikan stok komponen PRC dan TC tetap terjaga pada level aman.",
        "/src/assets/images/donor_community_drive_1796543314134.jpg",
        staffSmrId,
        "published",
        daysAgoISO(2),
      ],
    ];
    for (const n of news) {
      db.prepare(
        `INSERT INTO news_articles (judul, slug, kategori, konten, cover_image, author_id, status, published_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(...n);
    }

    // 7. Blood Donations, Bags (SLR-2026-000001..000032) & 11-Stage Traceability
    const bagDefinitions: {
      unit: number;
      donor: number;
      gol: string;
      comp: KomponenDarah;
      status: string;
      stage: number;
      daysOld: number;
      expiryOffsetDays?: number;
      storageId: number;
    }[] = [
      // Available bags at PMI Samarinda (Unit 1)
      { unit: 1, donor: donor1Id, gol: "O+", comp: "PRC", status: "darah_tersedia", stage: 6, daysOld: 5, storageId: 1 },
      { unit: 1, donor: donor1Id, gol: "O+", comp: "PRC", status: "darah_tersedia", stage: 6, daysOld: 8, storageId: 1 },
      { unit: 1, donor: donor1Id, gol: "O+", comp: "PRC", status: "darah_tersedia", stage: 6, daysOld: 31, expiryOffsetDays: 4, storageId: 1 }, // near expiry!
      { unit: 1, donor: donor3Id, gol: "O+", comp: "WB", status: "darah_tersedia", stage: 6, daysOld: 4, storageId: 1 },
      { unit: 1, donor: donor3Id, gol: "O+", comp: "TC", status: "darah_tersedia", stage: 6, daysOld: 2, expiryOffsetDays: 3, storageId: 2 }, // near expiry!
      { unit: 1, donor: donor2Id, gol: "A+", comp: "PRC", status: "darah_tersedia", stage: 6, daysOld: 6, storageId: 1 },
      { unit: 1, donor: donor2Id, gol: "A+", comp: "PRC", status: "darah_tersedia", stage: 6, daysOld: 10, storageId: 1 },
      { unit: 1, donor: donor2Id, gol: "A+", comp: "FFP", status: "darah_tersedia", stage: 6, daysOld: 12, storageId: 3 },
      { unit: 1, donor: donor3Id, gol: "B+", comp: "PRC", status: "darah_tersedia", stage: 6, daysOld: 7, storageId: 1 },
      { unit: 1, donor: donor3Id, gol: "B+", comp: "PRC", status: "darah_tersedia", stage: 6, daysOld: 32, expiryOffsetDays: 3, storageId: 1 }, // near expiry!
      { unit: 1, donor: donor3Id, gol: "B+", comp: "TC", status: "darah_tersedia", stage: 6, daysOld: 1, expiryOffsetDays: 4, storageId: 2 },
      { unit: 1, donor: donor4Id, gol: "AB+", comp: "PRC", status: "darah_tersedia", stage: 6, daysOld: 9, storageId: 1 },
      { unit: 1, donor: donor4Id, gol: "AB+", comp: "FFP", status: "darah_tersedia", stage: 6, daysOld: 15, storageId: 3 },
      { unit: 1, donor: donor1Id, gol: "O-", comp: "PRC", status: "darah_tersedia", stage: 6, daysOld: 4, storageId: 1 },
      { unit: 1, donor: donor2Id, gol: "A-", comp: "PRC", status: "darah_tersedia", stage: 6, daysOld: 6, storageId: 1 },
      // Bags in process (Lab, Processing, Storage)
      { unit: 1, donor: donor1Id, gol: "O+", comp: "WB", status: "pemeriksaan_lab", stage: 3, daysOld: 0, storageId: 1 },
      { unit: 1, donor: donor2Id, gol: "A+", comp: "WB", status: "pengolahan_komponen", stage: 4, daysOld: 1, storageId: 1 },
      { unit: 1, donor: donor3Id, gol: "B+", comp: "PRC", status: "penyimpanan", stage: 5, daysOld: 1, storageId: 1 },
      // Quarantine / Expired
      { unit: 1, donor: donor4Id, gol: "B-", comp: "PRC", status: "karantina", stage: 3, daysOld: 3, storageId: 1 },
      { unit: 1, donor: donor1Id, gol: "O+", comp: "TC", status: "kedaluwarsa", stage: 6, daysOld: 7, expiryOffsetDays: -2, storageId: 2 },
      // Preparing / In Transit / Received / Used
      { unit: 1, donor: donor1Id, gol: "O+", comp: "PRC", status: "persiapan_distribusi", stage: 9, daysOld: 10, storageId: 4 },
      { unit: 1, donor: donor2Id, gol: "A+", comp: "PRC", status: "pengiriman", stage: 10, daysOld: 11, storageId: 4 },
      { unit: 1, donor: donor1Id, gol: "O+", comp: "PRC", status: "penerimaan_rs", stage: 11, daysOld: 14, storageId: 1 },
      { unit: 1, donor: donor3Id, gol: "B+", comp: "PRC", status: "digunakan", stage: 11, daysOld: 20, storageId: 1 },
      // Unit 2 (Bontang) & Unit 3 (Balikpapan)
      { unit: 2, donor: donor4Id, gol: "O+", comp: "PRC", status: "darah_tersedia", stage: 6, daysOld: 5, storageId: 5 },
      { unit: 2, donor: donor4Id, gol: "A+", comp: "PRC", status: "darah_tersedia", stage: 6, daysOld: 7, storageId: 5 },
      { unit: 2, donor: donor4Id, gol: "AB+", comp: "WB", status: "darah_tersedia", stage: 6, daysOld: 4, storageId: 5 },
      { unit: 3, donor: donor1Id, gol: "O+", comp: "PRC", status: "darah_tersedia", stage: 6, daysOld: 3, storageId: 6 },
      { unit: 3, donor: donor2Id, gol: "A+", comp: "PRC", status: "darah_tersedia", stage: 6, daysOld: 6, storageId: 6 },
      { unit: 3, donor: donor3Id, gol: "B+", comp: "PRC", status: "darah_tersedia", stage: 6, daysOld: 5, storageId: 6 },
    ];

    const bagIds: number[] = [];
    bagDefinitions.forEach((def, idx) => {
      const seq = idx + 1;
      const bagCode = `SLR-2026-${String(seq).padStart(6, "0")}`;
      const donationNumber = `DON-2026-${String(seq).padStart(5, "0")}`;
      const collectedAt = daysAgoISO(def.daysOld, -2);
      const { abo, rhesus } = splitBloodType(def.gol);
      const expiryIso =
        def.expiryOffsetDays !== undefined
          ? daysAheadISO(def.expiryOffsetDays)
          : new Date(new Date(collectedAt).getTime() + (EXPIRY_DAYS[def.comp] ?? 35) * 86400_000).toISOString();

      const donRes = db
        .prepare(
          `INSERT INTO blood_donations (donation_number, donor_id, pmi_unit_id, collected_by, volume_ml, tekanan_darah, hemoglobin, berat_badan, collected_at)
           VALUES (?, ?, ?, ?, 350, '120/80', 14.2, 65, ?)`
        )
        .run(donationNumber, def.donor, def.unit, dokterSmrId, collectedAt);

      const qrPayload = JSON.stringify({
        type: "SELARAS_BLOOD_BAG",
        bagCode,
        donationNumber,
        golonganDarah: def.gol,
        komponen: def.comp,
      });

      const bagRes = db
        .prepare(
          `INSERT INTO blood_bags
            (bag_code, donation_id, donation_number, donor_id, pmi_unit_id, storage_location_id, qr_payload, golongan_darah, abo, rhesus, komponen_darah, status, current_stage, tanggal_pengambilan, tanggal_pemeriksaan, tanggal_pengolahan, tanggal_kedaluwarsa, catatan)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          bagCode,
          Number(donRes.lastInsertRowid),
          donationNumber,
          def.donor,
          def.unit,
          def.storageId,
          qrPayload,
          def.gol,
          abo,
          rhesus,
          def.comp,
          def.status,
          def.stage,
          collectedAt,
          def.stage >= 3 ? daysAgoISO(Math.max(0, def.daysOld - 0), -1) : null,
          def.stage >= 4 ? daysAgoISO(Math.max(0, def.daysOld - 0), 0) : null,
          expiryIso,
          `Kantong darah ${def.comp} golongan ${def.gol}`
        );

      const bagId = Number(bagRes.lastInsertRowid);
      bagIds.push(bagId);

      if (def.stage >= 3) {
        const testResult = def.status === "karantina" ? "karantina" : "lolos";
        db.prepare(
          `INSERT INTO blood_tests (bag_id, tested_by, hiv, hbv, hcv, sifilis, golongan_konfirmasi, hasil, catatan, tested_at)
           VALUES (?, ?, 'non_reaktif', ?, 'non_reaktif', 'non_reaktif', ?, ?, ?, ?)`
        ).run(
          bagId,
          dokterSmrId,
          def.status === "karantina" ? "reaktif" : "non_reaktif",
          def.gol,
          testResult,
          def.status === "karantina" ? "Reaktif uji saring awal — dikarantina untuk konfirmasi ulang" : "IMLTD non-reaktif, siap pengolahan",
          collectedAt
        );
      }

      if (def.stage >= 4) {
        db.prepare(
          `INSERT INTO blood_processing_records (bag_id, processed_by, komponen_asal, komponen_hasil, volume_ml, storage_location_id, catatan, processed_at)
           VALUES (?, ?, 'WB', ?, 250, ?, 'Sentrifugasi & pemisahan komponen steril', ?)`
        ).run(bagId, staffSmrId, def.comp, def.storageId, collectedAt);
      }

      if (def.status === "darah_tersedia") {
        db.prepare(
          `INSERT INTO blood_inventory_movements (pmi_unit_id, bag_id, golongan_darah, komponen_darah, delta, movement_type, alasan, actor_id)
           VALUES (?, ?, ?, ?, 1, 'masuk', 'Lulus uji saring & masuk stok tersedia', ?)`
        ).run(def.unit, bagId, def.gol, def.comp, staffSmrId);
      }

      // Build Traceability Logs up to def.stage
      const maxStep = Math.min(def.stage, 11);
      for (let s = 1; s <= maxStep; s++) {
        const stageMeta = TRACEABILITY_STAGES[s - 1];
        const prevKey = s > 1 ? TRACEABILITY_STAGES[s - 2].key : null;
        const unitLabel = def.unit === 1 ? "PMI Cabang Samarinda" : def.unit === 2 ? "PMI Cabang Bontang" : "PMI Kota Balikpapan";
        const loc = s >= 10 ? "RSUD Abdul Wahab Sjahranie" : unitLabel;
        db.prepare(
          `INSERT INTO blood_traceability_logs
            (bag_id, bag_code, stage_key, stage_step, stage_label, status_before, status_after, location, actor_id, actor_name, actor_role, notes, occurred_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          bagId,
          bagCode,
          stageMeta.key,
          stageMeta.step,
          stageMeta.label,
          prevKey,
          s === maxStep ? def.status : stageMeta.key,
          loc,
          s >= 10 ? rsAwsId : staffSmrId,
          s >= 10 ? "BDRS RSUD A.W. Sjahranie" : "Rina Kusuma, A.Md.Kes",
          s >= 10 ? "rumah_sakit" : "petugas",
          `${stageMeta.label} untuk ${bagCode}`,
          daysAgoISO(Math.max(0, def.daysOld), s - 6)
        );
      }
    });

    // Donor histories for Budi Santoso
    db.prepare(
      `INSERT INTO donor_histories (donor_id, pmi_unit_id, bag_id_code, golongan_darah, volume_ml, tanggal_donor, catatan)
       VALUES (?, 1, 'SLR-2026-000001', 'O+', 350, ?, 'Donor darah rutin sukarela — kondisi prima')`
    ).run(donor1Id, daysAgoISO(98));

    // 8. Cold Chain Temperature Logs
    const tempLogs = [
      [1, 1, null, null, 3.8, 2.0, 6.0, "normal", "simulasi", "Blood Bank Refrigerator A (PRC/WB)", daysAgoISO(0, -5)],
      [1, 1, null, null, 4.1, 2.0, 6.0, "normal", "simulasi", "Blood Bank Refrigerator A (PRC/WB)", daysAgoISO(0, -3)],
      [1, 1, null, null, 6.8, 2.0, 6.0, "warning", "simulasi", "Blood Bank Refrigerator A (PRC/WB)", daysAgoISO(0, -2)],
      [1, 1, null, null, 4.0, 2.0, 6.0, "normal", "manual", "Blood Bank Refrigerator A (PRC/WB)", daysAgoISO(0, -1)],
      [1, 2, null, null, 22.1, 20.0, 24.0, "normal", "simulasi", "Platelet Agitator & Incubator (TC)", daysAgoISO(0, -4)],
      [1, 3, null, null, -24.5, -30.0, -18.0, "normal", "simulasi", "Ultra-Low Plasma Freezer (FFP/AHF)", daysAgoISO(0, -4)],
      [1, 4, null, null, 8.2, 2.0, 6.0, "critical", "simulasi", "Cold Box Transport Unit 01", daysAgoISO(1)],
      [2, 5, null, null, 4.3, 2.0, 6.0, "normal", "simulasi", "Blood Bank Refrigerator Bontang", daysAgoISO(0, -2)],
    ];
    for (const tl of tempLogs) {
      db.prepare(
        `INSERT INTO blood_temperature_logs (pmi_unit_id, storage_location_id, bag_id, distribution_id, temperature_c, min_threshold, max_threshold, status, source, location_label, measured_at, recorded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(...tl, staffSmrId);
    }

    // 9. BPPD Tariffs (Editable dynamic components per component type)
    const tariffTemplates: [string, string, number, string][] = [
      ["PRC", "Biaya Pengambilan & Kantong Steril", 95000, "Kantong darah ganda & bahan habis pakai"],
      ["PRC", "Biaya Pemeriksaan Laboratorium IMLTD", 145000, "Uji saring HIV, HBV, HCV, Sifilis & golongan"],
      ["PRC", "Biaya Pengolahan Komponen PRC", 75000, "Sentrifugasi dan pemisahan sel darah merah"],
      ["PRC", "Biaya Penyimpanan Cold Chain & Administrasi", 45000, "Pemeliharaan suhu +2°C s.d. +6°C & dokumentasi"],
      ["WB", "Biaya Pengambilan & Kantong Steril", 90000, "Kantong darah tunggal steril"],
      ["WB", "Biaya Pemeriksaan Laboratorium IMLTD", 145000, "Uji saring IMLTD & konfirmasi ABO/Rh"],
      ["WB", "Biaya Penyimpanan Cold Chain & Administrasi", 45000, "Rantai dingin dan pelacakan QR"],
      ["TC", "Biaya Pengambilan & Uji Saring IMLTD", 220000, "Pengambilan dan skrining lengkap"],
      ["TC", "Biaya Pengolahan & Agitator Trombosit", 110000, "Inkubasi 20-24°C dengan agitasi kontinu"],
      ["FFP", "Biaya Pengambilan & Uji Saring IMLTD", 210000, "Skrining IMLTD & plasma"],
      ["FFP", "Biaya Pembekuan Cepat & Freezer", 90000, "Penyimpanan suhu -18°C s.d. -30°C"],
      ["AHF", "Biaya Pengambilan & Uji Saring", 210000, "Skrining standar"],
      ["AHF", "Biaya Kriopresipitasi Faktor VIII", 140000, "Pemrosesan AHF khusus"],
      ["PRC_LD_TC", "Biaya Pengambilan, Filter Leukosit & Uji IMLTD", 340000, "Leukodepleted filter + IMLTD"],
      ["AFERESIS", "Biaya Kit Aferesis & Pemeriksaan Lengkap", 1450000, "Kit aferesis sekali pakai & pemantauan medis"],
    ];
    for (const [komp, nama, nom, ket] of tariffTemplates) {
      db.prepare(
        `INSERT INTO bppd_tariffs (pmi_unit_id, komponen_darah, nama_komponen_biaya, nominal, berlaku_mulai, is_active, keterangan, updated_by)
         VALUES (NULL, ?, ?, ?, '2026-01-01', 1, ?, ?)`
      ).run(komp, nama, nom, ket, adminId);
    }

    // 10. Multi-month Blood Requests, Distributions, Invoices & Payments (so charts & AI Demand Prediction have rich real history!)
    const historicalRequests = [
      { num: "REQ-2026-0001", rs: 1, pmi: 1, user: rsAwsId, urg: "biasa", status: "Completed", daysAgo: 90, gol: "O+", comp: "PRC", qty: 4 },
      { num: "REQ-2026-0002", rs: 2, pmi: 1, user: rsDrgId, urg: "mendesak", status: "Completed", daysAgo: 62, gol: "A+", comp: "PRC", qty: 3 },
      { num: "REQ-2026-0003", rs: 1, pmi: 1, user: rsAwsId, urg: "biasa", status: "Completed", daysAgo: 35, gol: "B+", comp: "PRC", qty: 5 },
      { num: "REQ-2026-0004", rs: 1, pmi: 1, user: rsAwsId, urg: "darurat", status: "In Transit", daysAgo: 1, gol: "A+", comp: "PRC", qty: 1 },
      { num: "REQ-2026-0005", rs: 2, pmi: 1, user: rsDrgId, urg: "mendesak", status: "Approved", daysAgo: 0, gol: "O+", comp: "PRC", qty: 2 },
      { num: "REQ-2026-0006", rs: 1, pmi: 1, user: rsAwsId, urg: "biasa", status: "Submitted", daysAgo: 0, gol: "B+", comp: "TC", qty: 2 },
    ];

    historicalRequests.forEach((hr, idx) => {
      const createdAt = daysAgoISO(hr.daysAgo);
      const { abo, rhesus } = splitBloodType(hr.gol);
      const reqRes = db
        .prepare(
          `INSERT INTO blood_requests (request_number, hospital_id, pmi_unit_id, requested_by, urgensi, status, catatan, catatan_petugas, handled_by, handled_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          hr.num,
          hr.rs,
          hr.pmi,
          hr.user,
          hr.urg,
          hr.status,
          `Kebutuhan pasien rawat inap / IGD (${hr.gol} ${hr.comp})`,
          hr.status === "Submitted" ? "" : "Diverifikasi petugas UTD",
          hr.status === "Submitted" ? null : staffSmrId,
          hr.status === "Submitted" ? null : createdAt,
          createdAt,
          createdAt
        );
      const reqId = Number(reqRes.lastInsertRowid);
      const fulfilled = hr.status === "Submitted" ? 0 : hr.qty;

      db.prepare(
        `INSERT INTO blood_request_items (request_id, golongan_darah, abo, rhesus, komponen_darah, jumlah_diminta, jumlah_dipenuhi)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(reqId, hr.gol, abo, rhesus, hr.comp, hr.qty, fulfilled);

      db.prepare(
        `INSERT INTO blood_request_status_histories (request_id, status_from, status_to, actor_id, notes, created_at)
         VALUES (?, NULL, ?, ?, 'Permintaan dicatat dalam sistem', ?)`
      ).run(reqId, hr.status, hr.user, createdAt);

      if (hr.status === "Completed" || hr.status === "In Transit" || hr.status === "Approved") {
        const unitTariff = hr.comp === "PRC" ? 360000 : hr.comp === "TC" ? 330000 : 280000;
        const subtotal = unitTariff * hr.qty;
        const invNum = `INV-BPPD-2026-000${idx + 1}`;
        const invStatus = hr.status === "Completed" ? "settlement" : hr.status === "In Transit" ? "unpaid" : "pending";
        const invRes = db
          .prepare(
            `INSERT INTO bppd_invoices (invoice_number, request_id, pmi_unit_id, hospital_id, subtotal, penyesuaian, biaya_admin, total_amount, status, due_date, paid_at, created_by, created_at)
             VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            invNum,
            reqId,
            hr.pmi,
            hr.rs,
            subtotal,
            subtotal,
            invStatus,
            daysAheadISO(7),
            invStatus === "settlement" ? createdAt : null,
            staffSmrId,
            createdAt
          );
        const invId = Number(invRes.lastInsertRowid);
        db.prepare(
          `INSERT INTO bppd_invoice_items (invoice_id, komponen_darah, golongan_darah, qty_kantong, tarif_satuan_snapshot, breakdown_json, line_total)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(
          invId,
          hr.comp,
          hr.gol,
          hr.qty,
          unitTariff,
          JSON.stringify([{ nama: `Tarif Paket Pengolahan ${hr.comp}`, nominal: unitTariff }]),
          subtotal
        );

        if (invStatus === "settlement") {
          db.prepare(
            `INSERT INTO payments (payment_ref, invoice_id, hospital_id, provider, payment_method, payment_channel, payment_instruction, amount, status, idempotency_key, is_simulation, settled_at, expires_at, created_by, created_at)
             VALUES (?, ?, ?, 'static', 'Virtual Account', 'Mandiri VA', '8809-0020-2600-001 (UTD PMI — BPPD SELARAS+)', ?, 'settlement', ?, 0, ?, ?, ?, ?)`
          ).run(`PAY-2026-000${idx + 1}`, invId, hr.rs, subtotal, `idem-seed-${idx + 1}`, createdAt, daysAheadISO(1), hr.user, createdAt);
        }
      }

      if (hr.status === "In Transit" || hr.status === "Completed") {
        const distStatus = hr.status === "In Transit" ? "In Transit" : "Completed";
        const distRes = db
          .prepare(
            `INSERT INTO blood_distributions (resi_number, request_id, pmi_unit_id, hospital_id, status, kurir_nama, suhu_berangkat, suhu_tiba, dispatched_at, estimated_arrival, dispatched_by, received_at, received_by, catatan_pengiriman)
             VALUES (?, ?, ?, ?, ?, 'Armada Cold Chain PMI-01', 3.9, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            `PMI-2026-0000${idx + 1}`,
            reqId,
            hr.pmi,
            hr.rs,
            distStatus,
            distStatus === "Completed" ? 4.2 : null,
            createdAt,
            daysAheadISO(0),
            staffSmrId,
            distStatus === "Completed" ? createdAt : null,
            distStatus === "Completed" ? hr.user : null,
            `Pengiriman rantai dingin ${hr.gol} ${hr.comp}`
          );
        const distId = Number(distRes.lastInsertRowid);
        const sampleBagId = hr.status === "In Transit" ? bagIds[21] : bagIds[22];
        if (sampleBagId) {
          db.prepare(`INSERT INTO blood_distribution_items (distribution_id, bag_id, verified_at_receipt) VALUES (?, ?, ?)`).run(
            distId,
            sampleBagId,
            distStatus === "Completed" ? 1 : 0
          );
          db.prepare(`UPDATE blood_bags SET blood_request_id = ?, distribution_id = ?, hospital_id = ? WHERE id = ?`).run(
            reqId,
            distId,
            hr.rs,
            sampleBagId
          );
        }
      }
    });

    // 11. Notifications & System Settings
    const notifs = [
      [null, "petugas", 1, null, "permintaan_baru", "Permintaan Darah Baru: REQ-2026-0006", "RSUD Abdul Wahab Sjahranie mengajukan 2 kantong TC (B+).", "/permintaan"],
      [null, "petugas", 1, null, "kedaluwarsa", "Peringatan Kedaluwarsa Dekat", "Terdapat 4 kantong darah di PMI Samarinda yang mendekati masa kedaluwarsa (<= 5 hari).", "/inventaris"],
      [null, "petugas", 1, null, "suhu", "Peringatan Suhu Cold Box Transport Unit 01", "Suhu tercatat 8.2°C melewati batas atas 6.0°C.", "/cold-chain"],
      [null, "rumah_sakit", null, 1, "distribusi_mulai", "Pengiriman Dalam Perjalanan: PMI-2026-00004", "1 kantong A+ PRC sedang dikirim menuju RSUD Abdul Wahab Sjahranie.", "/distribusi"],
      [null, "rumah_sakit", null, 1, "bppd_tagihan", "Tagihan BPPD Belum Dibayar: INV-BPPD-2026-0004", "Segera selesaikan pembayaran BPPD sebesar Rp 360.000.", "/bppd"],
      [donor1Id, "pendonor", null, null, "jadwal_donor", "Anda Sudah Memenuhi Jarak Donor Berikutnya", "Sudah lebih dari 12 minggu sejak donor terakhir Anda. Daftar kegiatan Balai Kota sekarang.", "/kegiatan"],
    ];
    for (const nf of notifs) {
      db.prepare(
        `INSERT INTO notifications (user_id, target_role, pmi_unit_id, hospital_id, category, title, message, link)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(...nf);
    }

    const settings = [
      ["cold_chain_rbc_min", "2.0", "Batas Bawah Suhu PRC/WB (°C)", "Cold Chain"],
      ["cold_chain_rbc_max", "6.0", "Batas Atas Suhu PRC/WB (°C)", "Cold Chain"],
      ["cold_chain_tc_min", "20.0", "Batas Bawah Suhu Trombosit (°C)", "Cold Chain"],
      ["cold_chain_tc_max", "24.0", "Batas Atas Suhu Trombosit (°C)", "Cold Chain"],
      ["cold_chain_ffp_min", "-30.0", "Batas Bawah Suhu FFP/AHF (°C)", "Cold Chain"],
      ["cold_chain_ffp_max", "-18.0", "Batas Atas Suhu FFP/AHF (°C)", "Cold Chain"],
      ["donor_interval_days", "84", "Jarak Minimal Antar Donor (Hari / 12 Minggu)", "Donor"],
      ["payment_mode", "static", "Mode Pembayaran BPPD (static / live)", "BPPD"],
    ];
    for (const st of settings) {
      db.prepare(`INSERT INTO system_settings (key, value, label, category, updated_by) VALUES (?, ?, ?, ?, ?)`).run(...st, adminId);
    }
  });
}

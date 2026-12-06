import Database from "better-sqlite3";
import fs from "fs";
import path from "path";

const DB_DIR = path.resolve(process.cwd(), "database");
if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

export const DB_PATH = path.join(DB_DIR, "database.sqlite");

export const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.pragma("busy_timeout = 5000");

export function withTransaction<T>(fn: () => T): T {
  const tx = db.transaction(fn);
  return tx();
}

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS permissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      module TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS role_permissions (
      role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
      permission_id INTEGER NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
      PRIMARY KEY (role_id, permission_id)
    );

    CREATE TABLE IF NOT EXISTS pmi_units (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kode TEXT NOT NULL UNIQUE,
      nama TEXT NOT NULL,
      kota TEXT NOT NULL,
      alamat TEXT DEFAULT '',
      telepon TEXT DEFAULT '',
      email TEXT DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS hospitals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kode TEXT NOT NULL UNIQUE,
      nama TEXT NOT NULL,
      kota TEXT NOT NULL,
      alamat TEXT DEFAULT '',
      telepon TEXT DEFAULT '',
      email TEXT DEFAULT '',
      tipe TEXT DEFAULT 'RS Umum',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      role TEXT NOT NULL CHECK(role IN ('admin', 'petugas', 'rumah_sakit', 'pendonor')),
      nama TEXT NOT NULL DEFAULT '',
      email TEXT UNIQUE,
      telepon TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      pmi_unit_id INTEGER REFERENCES pmi_units(id) ON DELETE SET NULL,
      jabatan TEXT DEFAULT NULL,
      hospital_id INTEGER REFERENCES hospitals(id) ON DELETE SET NULL,
      default_pmi_unit_id INTEGER REFERENCES pmi_units(id) ON DELETE SET NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      notif_prefs_json TEXT NOT NULL DEFAULT '{"email":true,"inApp":true,"urgent":true}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
    CREATE INDEX IF NOT EXISTS idx_users_pmi ON users(pmi_unit_id);
    CREATE INDEX IF NOT EXISTS idx_users_rs ON users(hospital_id);

    CREATE TABLE IF NOT EXISTS donor_profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      donor_code TEXT NOT NULL UNIQUE,
      nik TEXT UNIQUE,
      tanggal_lahir TEXT,
      jenis_kelamin TEXT CHECK(jenis_kelamin IN ('L', 'P')),
      golongan_darah TEXT,
      rhesus TEXT,
      alamat TEXT DEFAULT '',
      berat_badan REAL,
      last_donation_date TEXT,
      total_donations INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS login_activities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      identifier TEXT NOT NULL,
      role TEXT,
      status TEXT NOT NULL CHECK(status IN ('success', 'failed')),
      ip_address TEXT DEFAULT '',
      user_agent TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS donor_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pmi_unit_id INTEGER NOT NULL REFERENCES pmi_units(id) ON DELETE CASCADE,
      judul TEXT NOT NULL,
      deskripsi TEXT DEFAULT '',
      lokasi TEXT NOT NULL,
      kuota INTEGER NOT NULL DEFAULT 50,
      tanggal_mulai TEXT NOT NULL,
      tanggal_selesai TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'aktif', 'selesai', 'dibatalkan')),
      tipe TEXT NOT NULL DEFAULT 'umum' CHECK(tipe IN ('umum', 'internal')),
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_events_status ON donor_events(status, pmi_unit_id);

    CREATE TABLE IF NOT EXISTS donor_registrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      registration_code TEXT NOT NULL UNIQUE,
      donor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      event_id INTEGER NOT NULL REFERENCES donor_events(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'menunggu_checkin'
        CHECK(status IN ('menunggu_checkin', 'checked_in', 'lolos_donor', 'tidak_lolos', 'selesai', 'dibatalkan')),
      kuesioner_json TEXT NOT NULL DEFAULT '{}',
      kuesioner_lolos INTEGER NOT NULL DEFAULT 0,
      wawancara_json TEXT DEFAULT NULL,
      golongan_darah_saat_donor TEXT DEFAULT NULL,
      checked_in_at TEXT,
      checked_in_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      selesai_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(donor_id, event_id)
    );

    CREATE TABLE IF NOT EXISTS donor_histories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      donor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      pmi_unit_id INTEGER NOT NULL REFERENCES pmi_units(id) ON DELETE CASCADE,
      event_id INTEGER REFERENCES donor_events(id) ON DELETE SET NULL,
      bag_id_code TEXT NOT NULL,
      golongan_darah TEXT NOT NULL,
      volume_ml INTEGER NOT NULL DEFAULT 350,
      tanggal_donor TEXT NOT NULL,
      catatan TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS donor_educations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      kategori TEXT NOT NULL,
      judul TEXT NOT NULL,
      ringkasan TEXT NOT NULL,
      konten TEXT NOT NULL,
      waktu_baca TEXT DEFAULT '4 menit',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS donor_communities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nama TEXT NOT NULL,
      kota TEXT NOT NULL,
      fokus TEXT NOT NULL,
      anggota_count INTEGER NOT NULL DEFAULT 0,
      jadwal_rutin TEXT DEFAULT '',
      kontak TEXT DEFAULT '',
      deskripsi TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS news_articles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      judul TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      kategori TEXT NOT NULL DEFAULT 'Kegiatan',
      konten TEXT NOT NULL,
      cover_image TEXT DEFAULT '',
      author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('draft', 'published')),
      published_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS blood_storage_locations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pmi_unit_id INTEGER NOT NULL REFERENCES pmi_units(id) ON DELETE CASCADE,
      kode TEXT NOT NULL UNIQUE,
      nama TEXT NOT NULL,
      tipe TEXT NOT NULL CHECK(tipe IN ('refrigerator', 'agitator', 'freezer', 'cold_box')),
      min_temp REAL NOT NULL,
      max_temp REAL NOT NULL,
      kapasitas_kantong INTEGER NOT NULL DEFAULT 200,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS blood_donations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      donation_number TEXT NOT NULL UNIQUE,
      donor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      registration_id INTEGER REFERENCES donor_registrations(id) ON DELETE SET NULL,
      pmi_unit_id INTEGER NOT NULL REFERENCES pmi_units(id) ON DELETE CASCADE,
      collected_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      volume_ml INTEGER NOT NULL DEFAULT 350,
      tekanan_darah TEXT DEFAULT '',
      hemoglobin REAL,
      berat_badan REAL,
      collected_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS blood_bags (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bag_code TEXT NOT NULL UNIQUE,
      donation_id INTEGER REFERENCES blood_donations(id) ON DELETE SET NULL,
      donation_number TEXT NOT NULL,
      donor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      pmi_unit_id INTEGER NOT NULL REFERENCES pmi_units(id) ON DELETE CASCADE,
      storage_location_id INTEGER REFERENCES blood_storage_locations(id) ON DELETE SET NULL,
      qr_payload TEXT NOT NULL,
      golongan_darah TEXT NOT NULL,
      abo TEXT NOT NULL,
      rhesus TEXT NOT NULL,
      komponen_darah TEXT NOT NULL DEFAULT 'WB',
      status TEXT NOT NULL DEFAULT 'pengambilan_darah',
      current_stage INTEGER NOT NULL DEFAULT 2,
      tanggal_pengambilan TEXT NOT NULL,
      tanggal_pemeriksaan TEXT,
      tanggal_pengolahan TEXT,
      tanggal_kedaluwarsa TEXT NOT NULL,
      blood_request_id INTEGER,
      distribution_id INTEGER,
      hospital_id INTEGER REFERENCES hospitals(id) ON DELETE SET NULL,
      digunakan_at TEXT,
      catatan TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_bags_status_unit ON blood_bags(pmi_unit_id, status, golongan_darah, komponen_darah);
    CREATE INDEX IF NOT EXISTS idx_bags_expiry ON blood_bags(tanggal_kedaluwarsa, status);

    CREATE TABLE IF NOT EXISTS blood_tests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bag_id INTEGER NOT NULL REFERENCES blood_bags(id) ON DELETE CASCADE,
      tested_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      hiv TEXT NOT NULL DEFAULT 'non_reaktif' CHECK(hiv IN ('non_reaktif', 'reaktif')),
      hbv TEXT NOT NULL DEFAULT 'non_reaktif' CHECK(hbv IN ('non_reaktif', 'reaktif')),
      hcv TEXT NOT NULL DEFAULT 'non_reaktif' CHECK(hcv IN ('non_reaktif', 'reaktif')),
      sifilis TEXT NOT NULL DEFAULT 'non_reaktif' CHECK(sifilis IN ('non_reaktif', 'reaktif')),
      golongan_konfirmasi TEXT NOT NULL,
      hasil TEXT NOT NULL CHECK(hasil IN ('lolos', 'karantina')),
      catatan TEXT DEFAULT '',
      tested_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS blood_processing_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bag_id INTEGER NOT NULL REFERENCES blood_bags(id) ON DELETE CASCADE,
      processed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      komponen_asal TEXT NOT NULL DEFAULT 'WB',
      komponen_hasil TEXT NOT NULL,
      volume_ml INTEGER NOT NULL DEFAULT 250,
      storage_location_id INTEGER REFERENCES blood_storage_locations(id) ON DELETE SET NULL,
      catatan TEXT DEFAULT '',
      processed_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS minimum_stock_levels (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pmi_unit_id INTEGER NOT NULL REFERENCES pmi_units(id) ON DELETE CASCADE,
      golongan_darah TEXT NOT NULL,
      komponen_darah TEXT NOT NULL,
      min_qty INTEGER NOT NULL DEFAULT 3,
      UNIQUE(pmi_unit_id, golongan_darah, komponen_darah)
    );

    CREATE TABLE IF NOT EXISTS blood_inventory_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pmi_unit_id INTEGER NOT NULL REFERENCES pmi_units(id) ON DELETE CASCADE,
      bag_id INTEGER REFERENCES blood_bags(id) ON DELETE SET NULL,
      golongan_darah TEXT NOT NULL,
      komponen_darah TEXT NOT NULL,
      delta INTEGER NOT NULL,
      movement_type TEXT NOT NULL CHECK(movement_type IN ('masuk', 'keluar', 'karantina', 'kedaluwarsa', 'penyesuaian')),
      alasan TEXT NOT NULL,
      actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS blood_temperature_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pmi_unit_id INTEGER NOT NULL REFERENCES pmi_units(id) ON DELETE CASCADE,
      storage_location_id INTEGER REFERENCES blood_storage_locations(id) ON DELETE SET NULL,
      bag_id INTEGER REFERENCES blood_bags(id) ON DELETE SET NULL,
      distribution_id INTEGER,
      temperature_c REAL NOT NULL,
      min_threshold REAL NOT NULL,
      max_threshold REAL NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('normal', 'warning', 'critical')),
      source TEXT NOT NULL DEFAULT 'simulasi' CHECK(source IN ('manual', 'simulasi', 'iot_api')),
      location_label TEXT NOT NULL,
      measured_at TEXT NOT NULL,
      recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_temp_unit_time ON blood_temperature_logs(pmi_unit_id, measured_at DESC);

    CREATE TABLE IF NOT EXISTS blood_traceability_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bag_id INTEGER NOT NULL REFERENCES blood_bags(id) ON DELETE CASCADE,
      bag_code TEXT NOT NULL,
      stage_key TEXT NOT NULL,
      stage_step INTEGER NOT NULL,
      stage_label TEXT NOT NULL,
      status_before TEXT,
      status_after TEXT NOT NULL,
      location TEXT NOT NULL,
      actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      notes TEXT DEFAULT '',
      evidence_ref TEXT DEFAULT '',
      occurred_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_trace_bag ON blood_traceability_logs(bag_id, occurred_at ASC);

    CREATE TABLE IF NOT EXISTS blood_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_number TEXT NOT NULL UNIQUE,
      hospital_id INTEGER NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
      pmi_unit_id INTEGER NOT NULL REFERENCES pmi_units(id) ON DELETE RESTRICT,
      requested_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      urgensi TEXT NOT NULL DEFAULT 'biasa' CHECK(urgensi IN ('biasa', 'mendesak', 'darurat')),
      status TEXT NOT NULL DEFAULT 'Submitted'
        CHECK(status IN ('Draft', 'Submitted', 'Under Review', 'Approved', 'Rejected', 'Preparing', 'In Transit', 'Received', 'Completed', 'Cancelled')),
      catatan TEXT DEFAULT '',
      catatan_petugas TEXT DEFAULT '',
      handled_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      handled_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_req_hospital ON blood_requests(hospital_id, status);
    CREATE INDEX IF NOT EXISTS idx_req_pmi ON blood_requests(pmi_unit_id, status);

    CREATE TABLE IF NOT EXISTS blood_request_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL REFERENCES blood_requests(id) ON DELETE CASCADE,
      golongan_darah TEXT NOT NULL,
      abo TEXT NOT NULL,
      rhesus TEXT NOT NULL,
      komponen_darah TEXT NOT NULL,
      jumlah_diminta INTEGER NOT NULL,
      jumlah_dipenuhi INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS blood_request_status_histories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL REFERENCES blood_requests(id) ON DELETE CASCADE,
      status_from TEXT,
      status_to TEXT NOT NULL,
      actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS blood_distributions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      resi_number TEXT NOT NULL UNIQUE,
      request_id INTEGER NOT NULL REFERENCES blood_requests(id) ON DELETE RESTRICT,
      pmi_unit_id INTEGER NOT NULL REFERENCES pmi_units(id) ON DELETE RESTRICT,
      hospital_id INTEGER NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
      status TEXT NOT NULL DEFAULT 'Preparing' CHECK(status IN ('Preparing', 'In Transit', 'Received', 'Completed')),
      kurir_nama TEXT DEFAULT 'Kurir Cold Chain PMI',
      suhu_berangkat REAL DEFAULT 4.0,
      suhu_tiba REAL,
      dispatched_at TEXT,
      estimated_arrival TEXT,
      dispatched_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      received_at TEXT,
      received_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      catatan_pengiriman TEXT DEFAULT '',
      catatan_penerimaan TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS blood_distribution_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      distribution_id INTEGER NOT NULL REFERENCES blood_distributions(id) ON DELETE CASCADE,
      bag_id INTEGER NOT NULL REFERENCES blood_bags(id) ON DELETE RESTRICT,
      verified_at_receipt INTEGER NOT NULL DEFAULT 0,
      verified_at TEXT,
      UNIQUE(distribution_id, bag_id)
    );

    CREATE TABLE IF NOT EXISTS blood_receipts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      distribution_id INTEGER NOT NULL UNIQUE REFERENCES blood_distributions(id) ON DELETE CASCADE,
      receipt_number TEXT NOT NULL UNIQUE,
      hospital_id INTEGER NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
      received_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      total_bags INTEGER NOT NULL,
      condition_status TEXT NOT NULL DEFAULT 'baik',
      suhu_terima REAL,
      notes TEXT DEFAULT '',
      received_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bppd_tariffs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pmi_unit_id INTEGER REFERENCES pmi_units(id) ON DELETE CASCADE,
      komponen_darah TEXT NOT NULL,
      nama_komponen_biaya TEXT NOT NULL,
      nominal INTEGER NOT NULL,
      berlaku_mulai TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      keterangan TEXT DEFAULT '',
      updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS bppd_invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_number TEXT NOT NULL UNIQUE,
      request_id INTEGER NOT NULL REFERENCES blood_requests(id) ON DELETE RESTRICT,
      pmi_unit_id INTEGER NOT NULL REFERENCES pmi_units(id) ON DELETE RESTRICT,
      hospital_id INTEGER NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
      subtotal INTEGER NOT NULL,
      penyesuaian INTEGER NOT NULL DEFAULT 0,
      catatan_penyesuaian TEXT DEFAULT '',
      biaya_admin INTEGER NOT NULL DEFAULT 0,
      total_amount INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'unpaid' CHECK(status IN ('unpaid', 'pending', 'settlement', 'expired', 'failed')),
      due_date TEXT NOT NULL,
      paid_at TEXT,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS bppd_invoice_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER NOT NULL REFERENCES bppd_invoices(id) ON DELETE CASCADE,
      komponen_darah TEXT NOT NULL,
      golongan_darah TEXT NOT NULL,
      qty_kantong INTEGER NOT NULL,
      tarif_satuan_snapshot INTEGER NOT NULL,
      breakdown_json TEXT NOT NULL,
      line_total INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      payment_ref TEXT NOT NULL UNIQUE,
      invoice_id INTEGER NOT NULL REFERENCES bppd_invoices(id) ON DELETE CASCADE,
      hospital_id INTEGER NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
      provider TEXT NOT NULL DEFAULT 'simulation',
      payment_method TEXT NOT NULL CHECK(payment_method IN ('QRIS', 'Virtual Account', 'E-Wallet', 'Transfer Bank')),
      payment_channel TEXT NOT NULL,
      payment_instruction TEXT NOT NULL,
      amount INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'settlement', 'expire', 'failed')),
      idempotency_key TEXT NOT NULL UNIQUE,
      is_simulation INTEGER NOT NULL DEFAULT 1,
      settled_at TEXT,
      expires_at TEXT NOT NULL,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS payment_webhook_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      payment_ref TEXT NOT NULL,
      invoice_id INTEGER REFERENCES bppd_invoices(id) ON DELETE SET NULL,
      provider TEXT NOT NULL,
      event_type TEXT NOT NULL,
      signature_valid INTEGER NOT NULL,
      payload_json TEXT NOT NULL,
      processed_status TEXT NOT NULL,
      received_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      title TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
      sender TEXT NOT NULL CHECK(sender IN ('user', 'assistant')),
      content TEXT NOT NULL,
      model_name TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_analysis_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      role TEXT NOT NULL,
      analysis_type TEXT NOT NULL,
      summary TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_prediction_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pmi_unit_id INTEGER REFERENCES pmi_units(id) ON DELETE SET NULL,
      golongan_darah TEXT NOT NULL,
      periode TEXT NOT NULL,
      historical_avg REAL NOT NULL,
      predicted_demand REAL NOT NULL,
      confidence_label TEXT NOT NULL,
      factors_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      target_role TEXT,
      pmi_unit_id INTEGER REFERENCES pmi_units(id) ON DELETE CASCADE,
      hospital_id INTEGER REFERENCES hospitals(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      link TEXT DEFAULT '',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, is_read, created_at DESC);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      status_before TEXT,
      status_after TEXT,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);

    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      label TEXT NOT NULL,
      category TEXT NOT NULL,
      updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const ensureColumn = (table: string, column: string, definition: string) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    if (!cols.some((c) => c.name === column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  };

  // Halaman 1: Diisi oleh Donor
  ensureColumn("donor_profiles", "kelurahan", "TEXT DEFAULT ''");
  ensureColumn("donor_profiles", "kecamatan", "TEXT DEFAULT ''");
  ensureColumn("donor_profiles", "kota", "TEXT DEFAULT ''");
  ensureColumn("donor_profiles", "alamat_kantor", "TEXT DEFAULT ''");
  ensureColumn("donor_profiles", "telepon_kantor", "TEXT DEFAULT ''");
  ensureColumn("donor_profiles", "pekerjaan", "TEXT DEFAULT ''");
  ensureColumn("donor_profiles", "tempat_lahir", "TEXT DEFAULT ''");
  ensureColumn("donor_profiles", "penghargaan_json", "TEXT DEFAULT '[]'");
  ensureColumn("donor_profiles", "bersedia_puasa", "INTEGER DEFAULT 1");
  ensureColumn("donor_profiles", "bersedia_keperluan_tertentu", "INTEGER DEFAULT 1");

  // Halaman 1 & 2: Administrasi, Kuesioner Petugas, Dokter, Petugas HB, Petugas Aftap
  ensureColumn("donor_registrations", "kuesioner_detail_json", "TEXT DEFAULT '{}'");
  ensureColumn("donor_registrations", "kuesioner_petugas_json", "TEXT DEFAULT '{}'");
  ensureColumn("donor_registrations", "informed_consent_agreed", "INTEGER DEFAULT 1");
  ensureColumn("donor_registrations", "administrasi_json", "TEXT DEFAULT NULL");
  ensureColumn("donor_registrations", "petugas_hb_json", "TEXT DEFAULT NULL");
  ensureColumn("donor_registrations", "aftap_json", "TEXT DEFAULT NULL");

  // Rekam pengambilan darah lengkap oleh Dokter, HB & Petugas Aftap
  ensureColumn("blood_donations", "denyut_nadi", "INTEGER");
  ensureColumn("blood_donations", "tinggi_badan", "REAL");
  ensureColumn("blood_donations", "suhu_tubuh", "REAL");
  ensureColumn("blood_donations", "keadaan_umum", "TEXT DEFAULT ''");
  ensureColumn("blood_donations", "jenis_kantong", "TEXT DEFAULT 'S'");
  ensureColumn("blood_donations", "metode_pengambilan", "TEXT DEFAULT 'Biasa'");
  ensureColumn("blood_donations", "nama_dokter", "TEXT DEFAULT ''");
  ensureColumn("blood_donations", "nama_petugas_hb", "TEXT DEFAULT ''");
  ensureColumn("blood_donations", "nama_petugas_aftap", "TEXT DEFAULT ''");
  ensureColumn("blood_donations", "jam_penusukan", "TEXT DEFAULT ''");
  ensureColumn("blood_donations", "status_pengambilan", "TEXT DEFAULT 'Lancar'");
  ensureColumn("blood_donations", "stop_cc", "INTEGER");
  ensureColumn("blood_donations", "reaksi_pendonor_json", "TEXT DEFAULT '[]'");
  ensureColumn("blood_donations", "no_kantong_fisik", "TEXT DEFAULT ''");
}

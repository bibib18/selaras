# SELARAS+ — Sistem Layanan Donor Darah & Manajemen Darah Terintegrasi

Pengembangan **SELARAS+** ("Terintegrasi, Transparan, dan Cerdas dalam Pelayanan Darah") sebagai evolusi menyeluruh dari repository `HandyCodez/selaras` menuju platform layanan darah end-to-end berbasis **React, Express, dan SQLite** yang berjalan langsung secara live dengan dukungan Blood Traceability berbasis QR Code, Cold Chain Monitoring, BPPD Payment & Invoice PDF, serta **SELARAS AI Assistant**.

---

### User Review & Critical Decisions

> [!IMPORTANT]
> Keputusan arsitektur berikut mengintegrasikan hasil audit repository `HandyCodez/selaras`, jawaban klarifikasi pengguna, serta batasan runtime preview.

- **Platform & Database (Dikonfirmasi)**: Dibangun sebagai aplikasi full-stack **React + TypeScript + Express + SQLite** (`better-sqlite3` dengan `PRAGMA foreign_keys = ON`, WAL mode, dan transaksi ACID) sehingga seluruh fitur berjalan live di browser preview tanpa ketergantungan PHP/MongoDB eksternal.
- **Preservasi Repository Asli (`HandyCodez/selaras`)**: Seluruh fitur yang sudah berjalan pada repository asli dipertahankan dan ditingkatkan—mencakup 4 role (`admin`, `petugas`, `rumah_sakit`, `pendonor`), halaman publik (`/syarat-donor`, `/edukasi`, `/berita`, `/komunitas`), alur kegiatan donor, kuesioner 8 pertanyaan, QR check-in pendonor, wawancara medis, pencatatan kantong darah 8 golongan & 7 komponen, permintaan darah RS, dan pengiriman darah.
- **Pembayaran BPPD & Webhook (Default Rekomendasi)**: Menggunakan arsitektur adapter **Midtrans / Xendit** yang mendukung mode simulasi lokal berlabel jelas untuk QRIS, Virtual Account, E-Wallet, dan Transfer Bank, lengkap dengan verifikasi signature webhook (`HMAC`), *idempotency key*, pencegahan pembayaran ganda, snapshot tarif pada invoice, serta ekspor PDF/Excel.
- **Bahasa & AI Assistant (Dikonfirmasi)**: Antarmuka dan seluruh respons **SELARAS AI Assistant** menggunakan **Bahasa Indonesia** penuh melalui `@google/genai` (`gemini-4-hydrogen`) di server Express dengan *role-scoped context filtering* dan prinsip tegas *"AI assists, humans decide"*.

---

### 1. Overview & Core Concept

#### Hasil Audit Singkat Repository `HandyCodez/selaras`
- **Yang Sudah Tersedia**: Aplikasi Next.js 16 + MongoDB dengan 4 role (`admin`, `petugas`, `rumah_sakit`, `pendonor`), registrasi pendonor berbasis telepon, manajemen cabang PMI & petugas, kegiatan donor (`umum`/`internal`), kuesioner pra-donor, QR check-in, wawancara medis, pembentukan kantong darah (`SEL-YYYYMMDD-XXXXX`), manajemen stok & log koreksi, permintaan darah RS, pengiriman darah (`PMI-YYYYMMDD-XXXXX`), CMS berita, serta halaman edukasi/syarat/komunitas.
- **Kesenjangan yang Disempurnakan di SELARAS+**:
  1. `Tagihan BPPD` sebelumnya masih berupa prototipe statis tanpa tabel tarif dinamis, snapshot invoice, webhook terverifikasi, maupun PDF resmi.
  2. `Selaras.ai` sebelumnya hanya mengembalikan balasan statis (*canned reply*) dan belum memiliki analisis stok, prediksi kebutuhan, rekomendasi distribusi, deteksi anomali, maupun generator laporan.
  3. Pelacakan kantong darah belum memiliki timeline 11 tahap yang utuh, audit trail yang tidak dapat diubah, pemeriksaan laboratorium & pengolahan komponen, serta pemantauan suhu (*Cold Chain Monitoring*).
  4. Pusat notifikasi terintegrasi, laporan operasional/keuangan lintas periode dengan ekspor PDF & Excel, serta manajemen rumah sakit & role/permission oleh Super Admin perlu diperkuat di backend.

#### Target Pengguna & Nilai Utama
| Role | Fokus Operasional | Nilai Utama di SELARAS+ |
| :--- | :--- | :--- |
| **Super Admin** | Tata kelola nasional/lintas unit, manajemen user, PMI/UTD, RS, pendonor, audit log, pengaturan sistem | Visibilitas stok & distribusi seluruh UTD, pengawasan BPPD, analisis AI lintas unit |
| **PMI / UTD** | Kegiatan donor, check-in QR, wawancara, uji lab & pengolahan komponen, inventaris, QR traceability, distribusi, tarif & verifikasi BPPD | Alur kerja hulu-ke-hilir dari lengan pendonor ke rumah sakit dengan akurasi stok berbasis kantong valid |
| **Rumah Sakit** | Ketersediaan darah, pengajuan permintaan, pelacakan kantong & pengiriman, konfirmasi penerimaan, pembayaran BPPD & invoice | Transparansi status permintaan, verifikasi QR saat barang tiba, rincian BPPD & kwitansi sah |
| **Pendonor** | Profil & kartu donor digital, jadwal & pendaftaran kegiatan, kuesioner, riwayat donor, pengingat donor berikutnya, edukasi & komunitas | Kemudahan mendaftar donor dengan QR pribadi, riwayat donor terverifikasi, edukasi AI non-klinis |

---

### 2. User Experience & Visual Design

#### Arah Visual & Sistem Warna
Mengadopsi estetika **Sistem Informasi Kesehatan & Logistik Medis Modern** yang bersih, terstruktur, dan berwibawa—menghindari kesan template generik, gradien berlebihan, atau dekorasi pseudo-teknis.
- **Distribusi Warna (60-30-10)**:
  - **60% Kanvas Netral**: Pure White (`#FFFFFF`) dan Warm Gray (`#F5F5F3`) untuk latar kerja yang tenang dan mudah dipindai.
  - **30% Permukaan Struktural**: Border Gray (`#E5E5E2`), Charcoal (`#343A40`) untuk teks utama, dan Secondary Text (`#73777D`) untuk metadata.
  - **10% Aksen & Semantik**: Primary Red (`#B8202D`), Deep Crimson (`#8F1725`), dan Soft Red (`#FBEAEC`) sebagai identitas SELARAS+; Muted Green (`#527A63`) untuk status tersedia/lunas; Muted Amber (`#D6A34A`) untuk peringatan/stok menipis; Deep Crimson untuk status kritis/kedaluwarsa. Setiap indikator status selalu berpasangan dengan label teks eksplisit (tidak mengandalkan warna saja).
- **Tipografi & Disiplin Numerik**:
  - Heading & Navigasi: **Plus Jakarta Sans** (`text-wrap: balance` pada judul utama).
  - Konten & Formulir: **DM Sans** / **Public Sans** untuk keterbacaan tabel dan formulir berdensitas tinggi.
  - Angka, ID Kantong (`SLR-2026-000001`), Suhu, & Nominal Rupiah: **JetBrains Mono** dengan `tabular-nums` agar kolom angka sejajar vertikal.
- **Aturan Komponen & Anti-Clutter**:
  - Kedalaman tunggal (*single-elevation depth*) dengan batas hairline `1px` (`#E5E5E2`), tanpa kartu bersarang (*cards within cards*) atau garis aksen kiri tebal.
  - Metadata ditampilkan sebagai teks bersih dengan pemisah tipografis (`·` atau `/`), bukan tumpukan pil warna-warni.
  - Top bar landing page mengikuti kontrak 3 zona (`Brand Wordmark` — `4–5 Tautan Navigasi` — `1 CTA Utama`); workspace dashboard menggunakan sidebar yang dapat diciutkan (`260px` / `72px`) + top header berisi breadcrumb, bel notifikasi fungsional, dan profil pengguna aktif.

#### Alur Pengguna Utama (Zero-State ke Penyelesaian)
1. **Landing Page & Publik**: Pengunjung melihat hero SELARAS+, penjelasan platform, statistik layanan berbasis data aktual database (dengan label jelas), penjelasan Blood Traceability 11 tahap, transparansi BPPD (UU Kesehatan No. 17/2023 bahwa darah tidak diperjualbelikan), kemampuan SELARAS AI Assistant, alur layanan, informasi donor (`/syarat-donor`, `/edukasi`, `/berita`, `/komunitas`), FAQ interaktif, serta CTA Login dan Daftar Pendonor.
2. **Alur Donor → Kantong → Traceability (11 Tahap)**:
   - Pendonor mendaftar kegiatan & mengisi kuesioner → QR Pendaftaran terbit → Petugas PMI scan/check-in → Wawancara medis (TD, Hb, hasil lolos/tidak) → Pengambilan darah membentuk `blood_bags` (`SLR-2026-XXXXXX`) + QR Code unik → Pemeriksaan lab (HIV/HBV/HCV/Sifilis & konfirmasi golongan) → Pengolahan komponen (WB/PRC/TC/FFP/AHF) → Penyimpanan di lokasi kulkas/freezer terpantau suhu (*Cold Chain*) → Status `darah_tersedia`.
3. **Alur Permintaan RS → Distribusi → BPPD → Penerimaan**:
   - RS melihat stok agregat tersedia → Mengajukan permintaan darah (`Draft`/`Submitted`) → Petugas PMI meninjau (`Under Review` → `Approved`/`Rejected`) dan mengalokasikan kantong darah spesifik (FIFO/FEFO mendekati kedaluwarsa) → Sistem menerbitkan **Tagihan BPPD** otomatis dari snapshot tarif aktif komponen → RS memilih metode bayar (QRIS / VA / E-Wallet / Transfer Bank) → Payment Gateway/Simulator mengirim webhook bertanda tangan HMAC → Tagihan lunas & Invoice PDF resmi siap diunduh → Petugas mengirim (`Preparing` → `In Transit`) disertai log suhu pengiriman → RS scan QR kantong saat tiba untuk konfirmasi penerimaan (`Received` → `Completed`), memperbarui timeline traceability hingga tahap 11.

---

### 3. Key Product Decisions & Trade-Offs

- **Decision 1: Stack Runtime Node.js (React + Express + SQLite) vs Laravel 12**
  - *Chosen Approach*: Mengimplementasikan seluruh arsitektur modular ala MVC/Service Layer di atas **Express (TypeScript) + `better-sqlite3` + React + Vite + Tailwind CSS**.
  - *Why*: Environment runtime berjalan di Node.js tanpa PHP/Composer; pendekatan ini memastikan aplikasi 100% live, interaktif, dan persisten di SQLite dalam satu proses server port 3000.
  - *Trade-Off*: Pola Laravel Policy/Middleware/Service direplikasi secara bersih melalui Express Middleware RBAC, service classes, validasi skema `zod`, dan migrasi/seeder SQLite terstruktur.

- **Decision 2: BPPD Payment Gateway & Keamanan Transaksi**
  - *Chosen Approach*: Layer abstraksi `PaymentGatewayService` (mendukung konfigurasi Midtrans/Xendit via `.env`) + endpoint webhook terverifikasi HMAC (`X-Webhook-Signature`) + simulator webhook lokal berlabel *"Mode Simulasi Pengujian Lokal"*.
  - *Why*: Mematuhi prinsip bahwa status pembayaran tidak pernah diubah hanya karena pengguna membuka halaman sukses. Pembayaran ganda dicegah melalui *idempotency key* dan penguncian transaksi SQLite; perubahan tarif di masa depan tidak mengubah invoice lama karena rincian biaya disimpan sebagai snapshot item pada `bppd_invoice_items`.

- **Decision 3: SELARAS AI Assistant & Batasan Klinis/Otorisasi**
  - *Chosen Approach*: Service layer `AiProviderService` menggunakan `@google/genai` (`gemini-4-hydrogen`) di server Express dengan *system instruction* ketat, data agregat yang difilter berdasarkan role & organisasi pengguna, serta modul analitik terpadu (Chat, Inventory Analysis, Demand Prediction, Expiration Monitoring, Distribution Recommendation, Anomaly Detection, AI Report Generator).
  - *Why*: Menjaga `GEMINI_API_KEY` tetap di server, tidak mengirim PII pendonor (NIK/alamat/telepon) ke model AI, serta memastikan AI hanya memberi rekomendasi yang tetap memerlukan persetujuan manusia (*AI assists, humans decide*).

- **Decision 4: Cold Chain IoT-Ready & Pemindaian QR**
  - *Chosen Approach*: Pembuatan QR Code SVG/PNG otomatis per kantong darah & registrasi donor, halaman pemindai kamera/input manual (`html5-qrcode` + fallback input cepat), serta API ingest suhu `POST /api/cold-chain/readings` yang siap menerima data sensor IoT maupun pencatatan manual/simulasi berlabel jelas.
  - *Why*: Memastikan pelacakan bekerja lancar baik di perangkat berkamera maupun desktop operasional tanpa mengklaim data simulasi sebagai sensor IoT fisik.

---

### 4. Technical Architecture & Data Strategy *(Technical Reference)*

#### Diagram Arsitektur Sistem

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                          BROWSER CLIENT (React + Vite)                       │
│  ┌──────────────┐  ┌───────────────────┐  ┌───────────────┐  ┌────────────┐  │
│  │ Public Pages │  │ 4 Role Dashboards │  │ QR Scanner &  │  │ SELARAS AI │  │
│  │ Landing, FAQ │  │ Admin, PMI/UTD,   │  │ Traceability  │  │ Assistant  │  │
│  │ Edukasi,News │  │ RS, Pendonor      │  │ & Cold Chain  │  │ & Reports  │  │
│  └──────┬───────┘  └─────────┬─────────┘  └───────┬───────┘  └─────┬──────┘  │
└─────────┼────────────────────┼────────────────────┼────────────────┼─────────┘
          │                    │  HTTPS / REST JSON │ (Bearer Token in Memory)
          ▼                    ▼                    ▼                ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                     EXPRESS API SERVER (Port 3000)                           │
│  ┌────────────────────────────────────────────────────────────────────────┐  │
│  │ Auth & RBAC Middleware (Role Gates, Cross-Org Isolation, Zod Requests) │  │
│  └──────┬───────────────────────┬──────────────────────┬──────────────────┘  │
│         ▼                       ▼                      ▼                     │
│  ┌─────────────┐         ┌─────────────┐        ┌─────────────────────────┐  │
│  │ Domain      │         │ BPPD &      │        │ AI Service Layer        │  │
│  │ Services    │         │ Payment     │        │ (@google/genai)         │  │
│  │ - Donor     │         │ - Tariffs   │        │ - Role-Filtered Context │  │
│  │ - Bag & Lab │         │ - Snapshot  │        │ - Inventory & Expiry    │  │
│  │ - Trace 11  │         │ - HMAC Hook │        │ - Demand & Anomaly      │  │
│  │ - ColdChain │         │ - PDF/Excel │        │ - Report Generator      │  │
│  │ - Stock/Req │         └──────┬──────┘        └────────────┬────────────┘  │
│  └──────┬──────┘                │                            │               │
└─────────┼───────────────────────┼────────────────────────────┼───────────────┘
          ▼                       ▼                            ▼
┌──────────────────────────────────────────┐        ┌──────────────────────────┐
│       SQLite Database (WAL + FK ON)      │        │  External Services (.env)│
│  Users, Roles, PMI Units, Hospitals,     │        │  - GEMINI_API_KEY        │
│  Donor Profiles/Events/Histories,        │        │  - Midtrans/Xendit Keys  │
│  Blood Bags, Tests, Processing, ColdChain│        │    (or Local Simulator)  │
│  Requests, Distributions, BPPD, AI Logs, │        └──────────────────────────┘
│  Notifications, Audit Logs, Settings     │
└──────────────────────────────────────────┘
```

#### Strategi Model Data Relasional (SQLite)
Seluruh tabel memakai integer/UUID primary key, `FOREIGN KEY ... ON DELETE RESTRICT/CASCADE`, index komposit untuk pencarian cepat, dan timestamp ISO-8601:
1. **Pengguna, Role & Organisasi**: `users`, `roles`, `permissions`, `role_permissions`, `pmi_units`, `hospitals`, `donor_profiles`, `login_activities`.
2. **Donor & Konten Publik**: `donor_events`, `donor_registrations` (kuesioner + QR pendaftaran + wawancara medis), `donor_histories`, `donor_educations`, `donor_communities`, `news_articles`.
3. **Darah, Traceability & Cold Chain**: `blood_donations`, `blood_bags` (`SLR-2026-XXXXXX`, ABO, Rhesus, komponen, tanggal ambil/periksa/olah/kedaluwarsa, status siklus hidup, lokasi penyimpanan, `pmi_unit_id`), `blood_tests`, `blood_processing_records`, `blood_storage_locations`, `blood_inventory_movements`, `blood_temperature_logs`, `blood_traceability_logs` (immutable 11-stage timeline + audit trail).
4. **Permintaan & Distribusi**: `blood_requests` (`Draft` → `Submitted` → `Under Review` → `Approved`/`Rejected` → `Preparing` → `In Transit` → `Received` → `Completed`/`Cancelled`), `blood_request_items`, `blood_request_status_histories`, `blood_distributions`, `blood_distribution_items`, `blood_receipts`.
5. **BPPD & Keuangan**: `bppd_tariffs` (komponen biaya per tipe komponen darah & tanggal berlaku), `bppd_invoices`, `bppd_invoice_items` (snapshot tarif saat terbit), `payments` (QRIS, VA, E-Wallet, Transfer Bank, `idempotency_key`), `payment_webhook_logs`.
6. **AI, Notifikasi & Audit Sistem**: `ai_conversations`, `ai_messages`, `ai_analysis_logs`, `ai_prediction_records`, `notifications`, `audit_logs`, `system_settings`.

#### Pemetaan Interaksi & Keamanan Inti
- **Keamanan & Akses Data**: Password di-hash menggunakan `crypto.scrypt` dengan salt acak per pengguna; sesi menggunakan token Bearer bertanda tangan HMAC yang disimpan di memori React (bukan `localStorage`) dengan verifikasi RBAC & kepemilikan organisasi di setiap endpoint Express (`pmi_unit_id` untuk Petugas PMI, `hospital_id` untuk Rumah Sakit, `user_id` untuk Pendonor). Seluruh query SQLite menggunakan *prepared statements* berparameter, dan endpoint unggah/ekspor memvalidasi tipe dan ukuran file serta menghindari *HTML injection*.
- **Interaksi Real-Time & Ekspor**: Pusat notifikasi melakukan polling berkala dengan penandaan baca per item/semua item; tabel operasional dilengkapi pencarian, filter multi-kriteria, paginasi server/klien, dan ekspor ke **PDF** (Invoice BPPD & Laporan cetak/unduh) serta **Excel/CSV**; grafik menggunakan visualisasi responsif berbasis data SQLite aktual; dan halaman QR Scanner mendukung pemindaian kamera maupun simulasi input ID/QR untuk pengujian cepat di desktop.
- **Pengujian & Seeder Terintegrasi**: Seeder otomatis mengisi data realistis lintas 4 role (akun demo siap uji untuk Super Admin, PMI/UTD, Rumah Sakit, dan Pendonor), histori permintaan & distribusi multi-bulan (untuk grafik & prediksi AI), kantong darah di berbagai tahap traceability termasuk kantong mendekati kedaluwarsa, log suhu normal/warning/critical, serta tarif dan invoice BPPD.

# SELARAS+ — Terintegrasi, Transparan, dan Cerdas dalam Pelayanan Darah

SELARAS+ adalah platform manajemen pelayanan darah, donor darah, *blood traceability* 11 tahap, pemantauan *cold chain*, logistik rumah sakit, penagihan BPPD (*Biaya Pengganti Pengolahan Darah*), dan asisten analisis berbasis Gemini AI untuk ekosistem PMI/UTD, Rumah Sakit, dan Pendonor di Indonesia.

---

## Ringkasan Arsitektur & Stack

| Lapisan | Teknologi |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons, Chart.js |
| **QR & Scanner** | `qrcode` (generator QR kantong darah & registrasi), `html5-qrcode` (pemindai kamera & manual) |
| **Ekspor Dokumen** | `jspdf` + `jspdf-autotable` (PDF & Faktur BPPD resmi), `xlsx` (Excel `.xlsx`), Print-ready CSS |
| **Backend** | Express 4 (`server.ts`) dengan `tsx` |
| **Database** | SQLite (`better-sqlite3`, mode WAL, `PRAGMA foreign_keys = ON`) di `database/database.sqlite` |
| **Keamanan** | Hashing `scrypt` + HMAC-SHA256 Bearer token, RBAC 4 role, isolasi organisasi PMI/RS, verifikasi HMAC-SHA256 webhook, audit trail |
| **AI Assistant** | Server-side `@google/genai` (model `gemini-4-hydrogen`) dengan konteks non-PII terfilter per role |

---

## Persyaratan Sistem

- **Node.js** v20+ (diuji pada Node.js v22)
- **npm** v10+

---

## Instalasi & Konfigurasi

1. **Instal dependensi:**
   ```bash
   npm install
   ```

2. **Konfigurasi Environment Variables (`.env`):**
   Salin `.env.example` menjadi `.env` (atau atur di panel **Secrets** pada AI Studio):
   ```env
   GEMINI_API_KEY=isi_api_key_gemini_anda
   APP_URL=http://localhost:3000
   PAYMENT_PROVIDER=static
   MIDTRANS_SERVER_KEY=
   XENDIT_CALLBACK_TOKEN=
   PAYMENT_WEBHOOK_SECRET=
   COLD_CHAIN_IOT_API_KEY=
   ```
   - `GEMINI_API_KEY`: Diperlukan untuk fitur **SELARAS AI Assistant** (chat operasional, analisis stok, prediksi kebutuhan, rekomendasi FEFO/distribusi, deteksi anomali, dan ringkasan laporan AI). Key hanya diakses di sisi server.
   - `PAYMENT_PROVIDER`: Gunakan `static` untuk pembayaran statis langsung (QRIS Statis, Virtual Account, E-Wallet, Transfer Bank), atau atur `midtrans` / `xendit` beserta secret webhook masing-masing bila menghubungkan payment gateway live.
   - `COLD_CHAIN_IOT_API_KEY`: API key opsional pada header `x-iot-api-key` untuk pengiriman pembacaan sensor suhu IoT ke endpoint `POST /api/cold-chain/readings`.

3. **Inisialisasi Database & Seeding Otomatis:**
   Saat server dijalankan (`npm run dev` atau `npm start`), fungsi `initSchema()` dan `seedIfEmpty()` di `server.ts` otomatis membuat `database/database.sqlite` beserta seluruh tabel relasional, indeks, serta data contoh terintegrasi (3 Unit PMI/UTD, 3 Rumah Sakit, 30 kantong darah lintas tahap, data suhu *cold chain*, permintaan darah multi-bulan, tarif BPPD, faktur & pembayaran, kegiatan donor, edukasi, komunitas, dan berita).

4. **Menjalankan Aplikasi:**
   - **Mode Development (Port 3000):**
     ```bash
     npm run dev
     ```
   - **Mode Production:**
     ```bash
     npm run build
     npm start
     ```

---

## Akun Demo (Semua Password: `password123`)

| Role | Identifier (Email / Telepon) | Organisasi / Cakupan |
| :--- | :--- | :--- |
| **Super Admin** | `admin@selaras.test` | Akses penuh lintas Unit PMI/UTD, RS, Audit Trail & Pengaturan Sistem |
| **Petugas PMI/UTD** | `staff.samarinda@pmi.test` | UTD PMI Kota Samarinda (kegiatan, wawancara donor, lab IMLTD, pengolahan, stok, distribusi, BPPD) |
| **Dokter UTD PMI** | `dokter.samarinda@pmi.test` | UTD PMI Kota Samarinda (validasi medis & laboratorium) |
| **Rumah Sakit** | `rs.aws@selaras.test` | RSUD A.W. Sjahranie (permintaan darah, penerimaan QR, lacak kantong tanpa PII pendonor, pembayaran BPPD) |
| **Pendonor** | `081234567890` (atau `budi.pendonor@selaras.test`) | Portal Pendonor (kuesioner 26 pertanyaan PMI/AABB, tiket QR kegiatan, riwayat donor, pelacakan kantong sendiri) |

---

## Fitur Utama SELARAS+

1. **Pelacakan Darah End-to-End (11 Tahap) & Pemindai QR**
   - Setiap kantong memiliki kode unik `SLR-YYYY-XXXXXX`, kode QR otomatis, dan catatan kronologis permanen dari pendaftaran donor hingga penerimaan di rumah sakit.
   - Rumah sakit dapat memverifikasi asal dan hasil skrining aman kantong tanpa pernah menerima data pribadi (PII) pendonor.

2. **Pemantauan Cold Chain**
   - Mencatat suhu ruang penyimpanan & armada pengiriman (`normal`, `warning`, `critical`), lengkap dengan notifikasi otomatis saat terjadi penyimpangan suhu dan dukungan endpoint IoT.

3. **Manajemen Donor, Kuesioner PMI/AABB, Lab IMLTD & Pengolahan Komponen**
   - Kuesioner kesehatan standar 26 pertanyaan dipertahankan untuk validasi pra-donasi, check-in berbasis QR, wawancara medis yang menerbitkan kantong darah, skrining HIV/HBV/HCV/Sifilis, hingga pengolahan komponen (`WB`, `PRC`, `TC`, `FFP`, `AHF`, `PRC_LD_TC`, `AFERESIS`) dengan masa kedaluwarsa otomatis.

4. **Permintaan Darah RS & Alokasi FEFO**
   - Siklus permintaan lengkap dari `Draft` hingga `Completed`, alokasi otomatis kantong layak terdekat masa kedaluwarsanya (*First Expired First Out*), pelacakan pengiriman, dan konfirmasi penerimaan di RS.

5. **BPPD (Biaya Pengganti Pengolahan Darah)**
   - Komponen tarif dinamis per komponen darah dengan **snapshot tarif** pada setiap item faktur (`bppd_invoice_items`) sehingga perubahan tarif di masa mendatang tidak memengaruhi faktur lama.
   - Mendukung pembayaran statis `QRIS`, `Virtual Account`, `E-Wallet`, dan `Transfer Bank` dengan konfirmasi langsung, pencegahan pembayaran ganda berbasis `idempotency_key`, serta unduh faktur PDF resmi.

6. **SELARAS AI Assistant (*AI assists, humans decide*)**
   - Terintegrasi dengan Gemini API di backend menggunakan konteks operasional teragregasi sesuai hak akses pengguna. Menyediakan chat persisten dan 6 modul analisis terstruktur tanpa kewenangan mengambil keputusan medis maupun mengubah status transaksi/stok.

---

## Verifikasi & Pengujian

Jalankan pemeriksaan TypeScript dan build produksi:
```bash
npm run lint
npm run build
```

# Panduan Migrasi Backend SELARAS+ ke Laravel

Arsip ini berisi struktur backend **Laravel 11** lengkap yang memetakan seluruh endpoint `/api/*`, skema SQLite, autentikasi token, pelacakan QR 11-tahap, Cold Chain, BPPD, dan Gemini AI dari backend Express sebelumnya.

## Cara Pasang (Timpa ke Folder Proyek)

1. Ekstrak seluruh isi file ZIP ini ke folder utama proyek `selaras` Anda (timpa jika diminta, khususnya `vite.config.ts`).
2. Pastikan **PHP >= 8.2** (dengan ekstensi `pdo_sqlite`, `sqlite3`, `mbstring`, `openssl`, `curl`) dan **Composer** sudah terpasang di komputer Anda.
3. Jalankan perintah berikut di terminal dari folder proyek:
   ```bash
   composer install
   cp .env.example .env
   php artisan key:generate
   ```
4. *(Opsional / Disarankan untuk Reset Password Demo ke Bcrypt Laravel)*:
   Jika ingin membuat ulang tabel dan data demo dengan hash `bcrypt` Laravel (password semua akun demo: `password123`):
   ```bash
   php artisan migrate:fresh --seed --seeder=SelarasSeeder
   ```
   *(Catatan: `database/database.sqlite` bawaan Express menggunakan hash `scrypt` Node.js, sehingga untuk login dengan akun demo bawaan pada Laravel disarankan menjalankan `migrate:fresh --seed --seeder=SelarasSeeder` atau mendaftar akun pendonor baru).*
5. Jalankan backend Laravel dan frontend Vite secara bersamaan di dua terminal:
   - Terminal 1 (Backend Laravel):
     ```bash
     php artisan serve --port=8000
     ```
   - Terminal 2 (Frontend React + Vite):
     ```bash
     npm run dev
     ```
   `vite.config.ts` sudah dikonfigurasi untuk mem-proxy semua permintaan `/api/*` ke `http://127.0.0.1:8000`.

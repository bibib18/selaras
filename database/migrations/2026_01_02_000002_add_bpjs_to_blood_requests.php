<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration {
    public function up(): void
    {
        $cols = collect(DB::select("PRAGMA table_info('blood_requests')"))
            ->pluck('name')
            ->all();

        if (!in_array('penjamin', $cols, true)) {
            DB::statement("ALTER TABLE blood_requests ADD COLUMN penjamin TEXT NOT NULL DEFAULT 'umum'");
        }
        if (!in_array('no_sep_bpjs', $cols, true)) {
            DB::statement("ALTER TABLE blood_requests ADD COLUMN no_sep_bpjs TEXT DEFAULT ''");
        }
    }

    public function down(): void
    {
        // SQLite tidak mendukung DROP COLUMN langsung pada versi lama
    }
};
<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration {
    public function up(): void
    {
        $cols = DB::select("PRAGMA table_info('donor_registrations')");
        $hasCol = collect($cols)->contains(fn ($c) => ($c->name ?? '') === 'nomor_antrian');

        if (!$hasCol) {
            DB::statement('ALTER TABLE donor_registrations ADD COLUMN nomor_antrian INTEGER DEFAULT NULL');
        }

        // Isi nomor antrian untuk pendaftaran yang sudah ada
        $events = DB::select('SELECT DISTINCT event_id FROM donor_registrations');
        foreach ($events as $ev) {
            $regs = DB::select(
                'SELECT id FROM donor_registrations WHERE event_id = ? ORDER BY id ASC',
                [$ev->event_id]
            );
            $no = 1;
            foreach ($regs as $reg) {
                DB::update('UPDATE donor_registrations SET nomor_antrian = ? WHERE id = ?', [$no++, $reg->id]);
            }
        }
    }

    public function down(): void
    {
        // SQLite tidak mendukung DROP COLUMN secara langsung pada versi lama
    }
};
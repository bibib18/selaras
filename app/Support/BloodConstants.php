<?php

namespace App\Support;

class BloodConstants
{
    public const GOLONGAN_DARAH = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'];
    public const KOMPONEN_DARAH = ['WB', 'PRC', 'TC', 'FFP', 'AHF', 'PRC_LD_TC', 'AFERESIS'];

    public const EXPIRY_DAYS = [
        'WB' => 35,
        'PRC' => 35,
        'TC' => 5,
        'FFP' => 365,
        'AHF' => 365,
        'PRC_LD_TC' => 35,
        'AFERESIS' => 5,
    ];

    public const TRACEABILITY_STAGES = [
        ['key' => 'donor_terdaftar', 'step' => 1, 'label' => 'Donor Terdaftar'],
        ['key' => 'pengambilan_darah', 'step' => 2, 'label' => 'Pengambilan Darah'],
        ['key' => 'pemeriksaan_lab', 'step' => 3, 'label' => 'Pemeriksaan Laboratorium'],
        ['key' => 'pengolahan_komponen', 'step' => 4, 'label' => 'Pengolahan Komponen Darah'],
        ['key' => 'penyimpanan', 'step' => 5, 'label' => 'Penyimpanan Cold Chain'],
        ['key' => 'darah_tersedia', 'step' => 6, 'label' => 'Darah Tersedia'],
        ['key' => 'permintaan_rs', 'step' => 7, 'label' => 'Permintaan Rumah Sakit'],
        ['key' => 'persetujuan_permintaan', 'step' => 8, 'label' => 'Persetujuan Permintaan'],
        ['key' => 'persiapan_distribusi', 'step' => 9, 'label' => 'Persiapan Distribusi'],
        ['key' => 'pengiriman', 'step' => 10, 'label' => 'Pengiriman'],
        ['key' => 'penerimaan_rs', 'step' => 11, 'label' => 'Penerimaan Rumah Sakit'],
    ];

    public const KUESIONER_QUESTIONS = [
        ['num' => 1, 'id' => 'sehatHariIni', 'text' => 'Merasa sehat pada hari ini ?', 'safeAnswer' => 'ya'],
        ['num' => 2, 'id' => 'minumAntibiotik', 'text' => 'Sedang minum antibiotik ?'],
        ['num' => 3, 'id' => 'minumObatInfeksi', 'text' => 'Sedang minum obat lain untuk infeksi ?'],
        ['num' => 4, 'id' => 'minumAspirin', 'text' => 'Apakah anda sedang minum aspirin atau obat yang mengandung aspirin ?'],
        ['num' => 5, 'id' => 'sakitKepalaDemam', 'text' => 'Apakah anda mengalami sakit kepala dan demam berdarah ?'],
        ['num' => 6, 'id' => 'sedangHamil', 'text' => 'Untuk donor darah wanita : apakah anda saat ini sedang hamil/menstruasi/menyusui, Jika Ya, kehamilan keberapa ?', 'genderOnly' => 'P'],
        ['num' => 7, 'id' => 'donorDarahTrombositPlasma', 'text' => 'Apakah anda mendonorkan darah, trombosit atau plasma ?'],
        ['num' => 8, 'id' => 'vaksinasiSuntikan', 'text' => 'Apakah anda menerima vaksinasi atau suntikan lainnya ?'],
        ['num' => 9, 'id' => 'kontakVaksinSmallpox', 'text' => 'Apakah anda pernah kontak dengan orang yang menerima vaksinasi smallpox (cacar air) ?'],
        ['num' => 10, 'id' => 'donor2KantongAferesis', 'text' => 'Apakah anda mendonorkan 2 kantong sel darah merah melalui proses aferesis ?'],
        ['num' => 11, 'id' => 'transfusiDarah', 'text' => 'Apakah anda pernah menerima transfusi darah ?'],
        ['num' => 12, 'id' => 'transplantasiOrganJaringanSumsum', 'text' => 'Apakah anda pernah mendapat transplantasi organ, jaringan atau sumsum tulang ?'],
        ['num' => 13, 'id' => 'cangkokTulangKulit', 'text' => 'Apakah anda pernah cangkok tulang untuk kulit ?'],
        ['num' => 14, 'id' => 'tertusukJarumMedis', 'text' => 'Apakah anda pernah tertusuk jarum medis ?'],
        ['num' => 15, 'id' => 'seksHivAids', 'text' => 'Apakah anda pernah berhubungan seksual dengan HIV/AIDS ?'],
        ['num' => 16, 'id' => 'seksPekerjaSeks', 'text' => 'Apakah anda pernah berhubungan seksual dengan pekerja seks komersial ?'],
        ['num' => 17, 'id' => 'seksPenggunaNarkobaSuntik', 'text' => 'Apakah anda pernah berhubungan seksual dengan pengguna narkoba jarum suntik ?'],
        ['num' => 18, 'id' => 'seksKonsentratPembekuan', 'text' => 'Apakah anda pernah berhubungan seksual dengan pengguna konsentrat faktor pembekuan ?'],
        ['num' => 19, 'id' => 'seksLakiBiseksual', 'text' => 'Apakah anda pernah berhubungan seksual dengan laki-laki yang biseksual ?'],
        ['num' => 20, 'id' => 'seksPenderitaHepatitis', 'text' => 'Apakah anda pernah berhubungan seksual dengan penderita hepatitis ?'],
        ['num' => 21, 'id' => 'tinggalDenganPenderitaHepatitis', 'text' => 'Apakah anda tinggal bersama penderita hepatitis ?'],
        ['num' => 22, 'id' => 'memilikiTato', 'text' => 'Apakah anda memiliki tatto ?'],
        ['num' => 23, 'id' => 'memilikiTindik', 'text' => 'Apakah anda memiliki tindik telinga atau bagian tubuh lainnya ?'],
        ['num' => 24, 'id' => 'pengobatanSifilisGO', 'text' => 'Apakah anda sedang atau pernah mendapat pengobatan sifilis ?'],
        ['num' => 25, 'id' => 'ditahanPenjara', 'text' => 'Apakah anda pernah ditahan dipenjara untuk waktu lebih dari 72 jam ?'],
        ['num' => 26, 'id' => 'keluarIndonesia', 'text' => 'Apakah anda pernah berada di luar wilayah Indonesia ?'],
        ['num' => 27, 'id' => 'bayaranSeks', 'text' => 'Apakah anda menerima uang, obat atau pembayaran lainnya untuk seks ?'],
        ['num' => 28, 'id' => 'seksLakiDenganLaki', 'text' => 'Laki-laki : Apakah anda pernah berhubungan seksual dengan laki-laki ?', 'genderOnly' => 'L'],
        ['num' => 29, 'id' => 'tinggalEropa5Tahun', 'text' => 'Apakah anda tinggal selama 5 tahun atau lebih di Eropa ?'],
        ['num' => 30, 'id' => 'transfusiInggris1980', 'text' => 'Apakah anda menerima transfusi darah di Inggris ?'],
        ['num' => 31, 'id' => 'tinggalInggris3Bulan', 'text' => 'Apakah anda tinggal selama 3 bulan atau lebih di Inggris ?'],
        ['num' => 32, 'id' => 'tesHivPositif', 'text' => 'Mendapat hasil positif untuk tes HIV/AIDS ?'],
        ['num' => 33, 'id' => 'jarumSuntikObatTanpaResep', 'text' => 'Menggunakan jarum suntik untuk obat-obatan, steroid yang tidak diresepkan dokter ?'],
        ['num' => 34, 'id' => 'konsentratPembekuan', 'text' => 'Menggunakan konsentrat pembekuan ?'],
        ['num' => 35, 'id' => 'menderitaHepatitis', 'text' => 'Menderita hepatitis ?'],
        ['num' => 36, 'id' => 'menderitaMalaria', 'text' => 'Menderita malaria ?'],
        ['num' => 37, 'id' => 'menderitaKankerLeukemia', 'text' => 'Menderita kanker termasuk leukemia ?'],
        ['num' => 38, 'id' => 'masalahJantungParu', 'text' => 'Bermasalah dengan jantung dan paru-paru ?'],
        ['num' => 39, 'id' => 'pendarahanPenyakitDarah', 'text' => 'Menderita pendarahan atau penyakit berhubungan darah ?'],
        ['num' => 40, 'id' => 'seksTinggalAfrika', 'text' => 'Berhubungan seksual dengan orang yang tinggal di Afrika ?'],
        ['num' => 41, 'id' => 'tinggalAfrika', 'text' => 'Tinggal di Afrika ?'],
    ];

    private const TIDAK_BOLEH_IDS = [
        'tesHivPositif',
        'jarumSuntikObatTanpaResep',
        'konsentratPembekuan',
        'menderitaHepatitis',
        'menderitaKankerLeukemia',
        'pendarahanPenyakitDarah',
    ];

    private const TUNDA_HARI = [
        'sehatHariIni' => null,
        'minumAntibiotik' => null,
        'minumObatInfeksi' => null,
        'minumAspirin' => 3,
        'sakitKepalaDemam' => 7,
        'sedangHamil' => 42,
        'donorDarahTrombositPlasma' => 56,
        'vaksinasiSuntikan' => 56,
        'kontakVaksinSmallpox' => 56,
        'donor2KantongAferesis' => 112,
        'transfusiDarah' => 365,
        'transplantasiOrganJaringanSumsum' => 365,
        'cangkokTulangKulit' => 365,
        'tertusukJarumMedis' => 365,
        'seksHivAids' => 365,
        'seksPekerjaSeks' => 365,
        'seksPenggunaNarkobaSuntik' => 365,
        'seksKonsentratPembekuan' => 365,
        'seksLakiBiseksual' => 365,
        'seksPenderitaHepatitis' => 365,
        'tinggalDenganPenderitaHepatitis' => 365,
        'memilikiTato' => 365,
        'memilikiTindik' => 365,
        'pengobatanSifilisGO' => 365,
        'ditahanPenjara' => 365,
    ];

    public static function splitBloodType(string $gol): array
    {
        $rhesus = str_ends_with($gol, '-') ? '-' : '+';
        $abo = preg_replace('/[+-]$/', '', $gol);
        return ['abo' => $abo, 'rhesus' => $rhesus];
    }

    public static function getStageMeta(string $stageKey): array
    {
        foreach (self::TRACEABILITY_STAGES as $stage) {
            if ($stage['key'] === $stageKey) {
                return $stage;
            }
        }
        return self::TRACEABILITY_STAGES[0];
    }

    public static function evaluateKuesioner(array $jawaban, ?string $jenisKelamin = null): array
    {
        $applicable = array_filter(self::KUESIONER_QUESTIONS, function ($q) use ($jenisKelamin) {
            return empty($q['genderOnly']) || empty($jenisKelamin) || $q['genderOnly'] === $jenisKelamin;
        });

        $bermasalah = [];
        foreach ($applicable as $q) {
            $jawabYa = (bool) ($jawaban[$q['id']] ?? false);
            $safeAnswerIsYa = ($q['safeAnswer'] ?? null) === 'ya';
            if ($jawabYa !== $safeAnswerIsYa) {
                $bermasalah[] = $q;
            }
        }

        $tunda = array_filter($bermasalah, fn ($q) => array_key_exists($q['id'], self::TUNDA_HARI));
        $keputusan = 'lolos';
        $tundaSampai = null;

        $hasTidakBoleh = false;
        foreach ($bermasalah as $q) {
            if (in_array($q['id'], self::TIDAK_BOLEH_IDS, true)) {
                $hasTidakBoleh = true;
                break;
            }
        }

        if ($hasTidakBoleh) {
            $keputusan = 'tidak_boleh';
        } elseif (count($tunda) > 0) {
            $keputusan = 'tunda';
            $maxHari = max(array_map(fn ($q) => self::TUNDA_HARI[$q['id']] ?? 0, $tunda));
            if ($maxHari > 0) {
                $tundaSampai = now()->addDays($maxHari)->format('Y-m-d');
            }
        } elseif (count($bermasalah) > 0) {
            $keputusan = 'perlu_perhatian';
        }

        return [
            'lolos' => $keputusan === 'lolos',
            'keputusan' => $keputusan,
            'tunda_sampai' => $tundaSampai,
            'bermasalah' => array_values(array_map(fn ($q) => "{$q['num']}. {$q['text']}", $bermasalah)),
        ];
    }
}

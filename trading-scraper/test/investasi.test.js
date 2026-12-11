import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  lolosTahap1,
  hitungGrowthTahunan,
  konsistensiSupport,
  nilaiKatalisBerita,
  nilaiInvestasi,
  hitungSkorJurnalBisnis,
  REFERENSI_JURNAL_INVESTASI,
} from '../src/investasi.js';

test('lolosTahap1: menyaring saham untung, valuasi masuk akal, ROE dasar cukup, dan likuid', () => {
  // Lolos: EPS > 0, PER 10, PBV 1.2 (ROE dasar ~12%), nilai transaksi 10M
  assert.equal(
    lolosTahap1({
      regularMarketPrice: 1200,
      epsTrailingTwelveMonths: 120,
      bookValue: 1000,
      trailingPE: 10,
      priceToBook: 1.2,
      averageDailyVolume3Month: 10_000_000,
    }),
    true,
  );
  // Gagal karena rugi (EPS <= 0)
  assert.equal(
    lolosTahap1({
      regularMarketPrice: 1200,
      epsTrailingTwelveMonths: -10,
      bookValue: 1000,
      trailingPE: null,
      priceToBook: 1.2,
      averageDailyVolume3Month: 10_000_000,
    }),
    false,
  );
  // Gagal karena illikuid (< Rp2 miliar/hari)
  assert.equal(
    lolosTahap1({
      regularMarketPrice: 500,
      epsTrailingTwelveMonths: 80,
      bookValue: 600,
      trailingPE: 6.25,
      priceToBook: 0.83,
      averageDailyVolume3Month: 1_000_000, // Rp500 juta/hari
    }),
    false,
  );
  // Gagal karena valuasi terlalu mahal (PER > 22 dan PBV > 3)
  assert.equal(
    lolosTahap1({
      regularMarketPrice: 5000,
      epsTrailingTwelveMonths: 100,
      bookValue: 800,
      trailingPE: 50,
      priceToBook: 6.25,
      averageDailyVolume3Month: 10_000_000,
    }),
    false,
  );
});

test('hitungGrowthTahunan: menghitung CAGR laba/pendapatan, tahun naik, dan akselerasi growth', () => {
  const tahunan = [
    { tahun: 2022, pendapatan: 1000, laba: 100 },
    { tahun: 2023, pendapatan: 1150, laba: 120 },
    { tahun: 2024, pendapatan: 1350, laba: 150 },
    { tahun: 2025, pendapatan: 1650, laba: 200 },
  ];
  // Laba naik 3x berturut (100 -> 120 -> 150 -> 200), CAGR 3 thn = (200/100)^(1/3) - 1 = ~26%
  // Bila YoY kuartal terakhir +35%, maka akselerasi = true (35% > 26%)
  const g = hitungGrowthTahunan(tahunan, { labaYoy: 35, pendapatanYoy: 25 });
  assert.equal(g.tahunLabaNaik, 3);
  assert.ok(g.cagrLaba > 25 && g.cagrLaba < 27);
  assert.ok(g.cagrPendapatan > 17 && g.cagrPendapatan < 19);
  assert.equal(g.akselerasi, true);
  assert.equal(g.konsistenNaik, true);
});

test('konsistensiSupport: mendeteksi harga di dekat kanal support kuat yang tidak jebol 30 hari', () => {
  // 60 bar bertahan di 1000..1040 di atas support [980, 1010]
  const bar = Array.from({ length: 60 }, (_, i) => ({
    t: 1700000000 + i * 86400,
    o: 1010,
    h: 1030,
    l: 990,
    c: 1005 + (i % 5),
    v: 10_000_000,
  }));
  const kanal = [
    { bawah: 980, atas: 1010, pivot: 3, sentuhan: 18, kekuatan: 78 },
    { bawah: 1180, atas: 1220, pivot: 2, sentuhan: 8, kekuatan: 48 },
  ];
  const sup = konsistensiSupport(bar, kanal);
  assert.ok(sup.support);
  assert.equal(sup.diSupport, true);
  assert.equal(sup.tidakJebol30h, true);
  assert.ok(sup.rasioBertahan >= 0.9);
  assert.equal(sup.resisten?.bawah, 1180);
});

test('nilaiKatalisBerita: mengenali berita katalis growth vs risiko berat', () => {
  const positif = nilaiKatalisBerita([
    { judul: 'Laba Bersih Emiten Melonjak 45% Berkat Ekspansi Pabrik Baru dan Kontrak Baru', sumber: 'Kontan', waktu: 100, tautan: 'https://a' },
    { judul: 'Siap Bagikan Dividen Tunai dan Buyback Saham', sumber: 'Bisnis', waktu: 90, tautan: 'https://b' },
  ]);
  assert.ok(positif.bobot >= 8);
  assert.equal(positif.label, 'Katalis Growth Kuat');
  assert.ok(positif.katalis.includes('ekspansi'));
  assert.equal(positif.utama.length, 2);

  const buruk = nilaiKatalisBerita([
    { judul: 'Emiten Digugat PKPU dan Terancam Gagal Bayar Utang', sumber: 'CNBC', waktu: 100, tautan: 'https://c' },
  ]);
  assert.ok(buruk.bobot <= -10);
  assert.equal(buruk.risikoBerat, true);
});

test('nilaiInvestasi: menggabungkan 5 pilar + berita menjadi skor, status layak_akumulasi, dan target 1-2 tahun', () => {
  const hasil = nilaiInvestasi({
    harga: 1000,
    tinggi52: 1350,
    rendah52: 950,
    atr: 25,
    per: 8.5,
    pbv: 1.1,
    eps: 118,
    divYield: 5.2,
    nilaiTransaksi: 25e9,
    roe: 18.5,
    roa: 9.2,
    marginBersih: 16.0,
    marginOperasi: 21.0,
    kas: 500e9,
    utang: 200e9,
    der: 0.35,
    currentRatio: 1.8,
    growth: {
      labaYoy: 28,
      pendapatanYoy: 18,
      cagrLaba: 20,
      cagrPendapatan: 14,
      tahunLabaNaik: 3,
      konsistenNaik: true,
      akselerasi: true,
    },
    posisiSupport: {
      support: { bawah: 970, atas: 1010, pivot: 3, sentuhan: 16, kekuatan: 76 },
      resisten: { bawah: 1250, atas: 1300 },
      dalam: true,
      jarakPct: 0,
      diSupport: true,
      tidakJebol30h: true,
      rasioBertahan: 1,
    },
    berita: {
      bobot: 8,
      label: 'Katalis Growth Kuat',
      katalis: ['laba melonjak', 'ekspansi'],
      risikoBerat: false,
      utama: [{ judul: 'Laba melonjak, ekspansi pabrik baru', sumber: 'Kontan', tautan: 'https://a' }],
    },
  });

  assert.ok(hasil.skor >= 78, `skor=${hasil.skor}`);
  assert.equal(hasil.status, 'layak_akumulasi');
  assert.equal(hasil.pilar.murah, true);
  assert.equal(hasil.pilar.sehat, true);
  assert.equal(hasil.pilar.bisnisBagus, true);
  assert.equal(hasil.pilar.growthBesar, true);
  assert.equal(hasil.pilar.diSupport, true);
  assert.equal(hasil.jmlPilar, 5);
  assert.ok(hasil.rencana.areaCicil[0] <= 1000 && hasil.rencana.areaCicil[1] >= 1000);
  assert.ok(hasil.rencana.batasBatal < hasil.rencana.areaCicil[0]);
  assert.ok(hasil.rencana.target1Thn > 1150);
  assert.ok(hasil.rencana.target2Thn > hasil.rencana.target1Thn);
  assert.ok(hasil.rencana.upside1ThnPct > 15);
});

test('nilaiInvestasi & nilaiKatalisBerita: menyaring PBV janggal (emiten laporan USD) dan berita umum tanpa nama emiten', () => {
  // 2 judul berita IHSG umum + kata "buyback" tanpa menyebut kode/nama emiten tidak boleh dihitung
  const brUmum = nilaiKatalisBerita(
    [
      { judul: 'IHSG Dibuka Menguat ke 5.397, Banyak Emiten Siapkan Buyback', sumber: 'Media', waktu: 100, tautan: 'https://x' },
      { judul: 'IHSG Menguat 0,32 Persen ke Level 5.404 pada Awal Perdagangan', sumber: 'Media', waktu: 90, tautan: 'https://x2' },
    ],
    { kode: 'WIIM', nama: 'PT Wismilak Inti Makmur Tbk' },
  );
  assert.equal(brUmum.bobot, 0);
  assert.equal(brUmum.utama.length, 0);

  // Berita yang spesifik menyebut kode/nama emiten tetap dihitung
  const brSpesifik = nilaiKatalisBerita(
    [{ judul: 'Wismilak (WIIM) Siapkan Ekspansi Pabrik Baru, Laba Melonjak', sumber: 'Kontan', waktu: 100, tautan: 'https://y' }],
    { kode: 'WIIM', nama: 'PT Wismilak Inti Makmur Tbk' },
  );
  assert.ok(brSpesifik.bobot > 0);
  assert.equal(brSpesifik.utama.length, 1);
});

test('nilaiInvestasi: menyusun narasi tertulis (bisnis, apa yang menarik, growth, potensi) dan perhitunganLaba 1-2 tahun', () => {
  const hasil = nilaiInvestasi({
    kode: 'ADRO',
    nama: 'PT Alamtri Resources Indonesia Tbk',
    sektor: 'Energy',
    industri: 'Thermal Coal',
    karyawan: 14500,
    ringkasanBisnis: 'PT Alamtri Resources Indonesia Tbk engages in integrated coal mining and energy businesses in Indonesia.',
    harga: 2400,
    tinggi52: 3200,
    rendah52: 2250,
    atr: 60,
    mcap: 75e12,
    nilaiTransaksi: 85e9,
    per: 6.0,
    pbv: 0.95,
    eps: 400,
    bv: 2520,
    roe: 16.5,
    roa: 10.2,
    marginBersih: 22.4,
    marginOperasi: 28.0,
    divYield: 8.5,
    kas: 25e12,
    utang: 8e12,
    der: 0.25,
    currentRatio: 2.1,
    pendapatanTtm: 95e12,
    labaBersihTtm: 21e12,
    growth: {
      labaYoy: 24,
      pendapatanYoy: 15,
      cagrLaba: 18,
      cagrPendapatan: 12,
      tahunLabaNaik: 3,
      jumlahTahun: 4,
      konsistenNaik: true,
      akselerasi: true,
      riwayat: [
        { tahun: 2022, pendapatan: 68e12, laba: 12.8e12 },
        { tahun: 2023, pendapatan: 76e12, laba: 15.2e12 },
        { tahun: 2024, pendapatan: 85e12, laba: 17.8e12 },
        { tahun: 2025, pendapatan: 95e12, laba: 21.0e12 },
      ],
    },
    posisiSupport: {
      support: { bawah: 2320, atas: 2420, pivot: 3, sentuhan: 14, kekuatan: 74 },
      resisten: { bawah: 2950, atas: 3100 },
      dalam: true,
      jarakPct: 0,
      diSupport: true,
      tidakJebol30h: true,
      rasioBertahan: 1,
    },
    berita: {
      bobot: 8,
      label: 'Katalis Growth Kuat',
      katalis: ['ekspansi', 'dividen'],
      risikoBerat: false,
      utama: [{ judul: 'ADRO Ekspansi Smelter Aluminium dan Siapkan Dividen Tunai', sumber: 'Kontan', tautan: 'https://a' }],
    },
  });

  // Perhitungan laba & proyeksi EPS 1-2 tahun
  assert.ok(hasil.perhitunganLaba, 'perhitunganLaba harus tersedia');
  const pl = hasil.perhitunganLaba;
  assert.equal(pl.epsSaatIni, 400);
  assert.ok(pl.eps1Thn > 400);
  assert.ok(pl.eps2Thn > pl.eps1Thn);
  assert.equal(pl.riwayatTahunan.length, 4);
  assert.ok(pl.riwayatTahunan[3].naikLabaPct > 15);
  assert.ok(pl.totalReturn1ThnPct > hasil.rencana.upside1ThnPct);
  assert.ok(typeof pl.rumusTeks === 'string' && pl.rumusTeks.includes('EPS'));

  // Narasi tertulis dalam bahasa Indonesia
  assert.ok(hasil.narasi, 'narasi harus tersedia');
  assert.ok(hasil.narasi.bisnis.includes('Energi'), `narasi.bisnis=${hasil.narasi.bisnis}`);
  assert.ok(hasil.narasi.bisnis.includes('ROE'), 'narasi.bisnis harus menyebut profitabilitas ROE');
  assert.ok(Array.isArray(hasil.narasi.butirMenarik) && hasil.narasi.butirMenarik.length >= 3);
  assert.ok(hasil.narasi.menarik.length > 40);
  assert.ok(hasil.narasi.growthCerita.includes('CAGR') || hasil.narasi.growthCerita.includes('YoY'));
  assert.ok(hasil.narasi.potensiCerita.includes('Target'));

  // Penilaian berbasis 5 jurnal akademis (Piotroski 2000, Novy-Marx 2013, Asness QMJ 2019, Ohlson 1995, Fama-French 2015)
  assert.equal(REFERENSI_JURNAL_INVESTASI.length, 5);
  assert.ok(hasil.jurnal, 'objek jurnal harus tersedia');
  assert.ok(hasil.jurnal.fScore >= 7, `fScore=${hasil.jurnal.fScore}`);
  assert.ok(hasil.jurnal.qmjSkor >= 70, `qmjSkor=${hasil.jurnal.qmjSkor}`);
  assert.ok(pl.nilaiWajarOhlson1Thn > 2400, `nilaiWajarOhlson1Thn=${pl.nilaiWajarOhlson1Thn}`);
  assert.ok(pl.nilaiWajarOhlson2Thn > pl.nilaiWajarOhlson1Thn);
  assert.ok(pl.pbvWajarJurnal > 1.0);

  const burukJurnal = hitungSkorJurnalBisnis({
    roe: 3,
    roa: -1,
    eps: -10,
    marginBersih: 1,
    marginOperasi: 2,
    der: 2.5,
    currentRatio: 0.7,
    netCash: false,
    growth: { labaYoy: -25, pendapatanYoy: -10, tahunLabaNaik: 0 },
  });
  assert.ok(burukJurnal.fScore <= 2, `fScore buruk=${burukJurnal.fScore}`);
  assert.ok(burukJurnal.qmjSkor < 40, `qmjSkor buruk=${burukJurnal.qmjSkor}`);
});

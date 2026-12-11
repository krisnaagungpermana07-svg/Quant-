import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  fraksi, bulatFraksi, jalankanMinggu, rencanaDi, indikatorSaham, BIAYA_PP,
  langkahPosisi, evaluasiPosisi, ujiHarian, tambahHariBursa, jadwalTahan, GAYA_TAHAN, gayaUntuk,
} from '../src/mingguan.js';

const ATURAN_TAHAN = GAYA_TAHAN.tahan;
import { srChannel, srSeri } from '../src/srchannel.js';
import {
  uraiKode, uraiModal, lengkapiDaftar, pekanRencana, mingguUji, KOMPAS100, MODAL_KOMPAS100,
  infoKonstituen, validasiSahamLomba, hitungHariBursa, nilaiPortofolio,
} from '../src/lomba.js';

test('fraksi harga BEI dan pembulatannya', () => {
  assert.deepEqual([150, 300, 1500, 3000, 7000].map(fraksi), [1, 2, 5, 10, 25]);
  assert.equal(bulatFraksi(199.6), 199);
  assert.equal(bulatFraksi(1997), 1995);
  assert.equal(bulatFraksi(4999), 4990);
  assert.equal(bulatFraksi(5012), 5000);
  assert.equal(bulatFraksi(4991, 'atas'), 5000); // melewati batas fraksi 10 → 25
  assert.equal(bulatFraksi(499.9, 'atas'), 500);
  assert.equal(bulatFraksi(6250), 6250);
});

test('eksekusi seminggu: TP, SL, gap, dan urutan konservatif', () => {
  const r = { sl: 95, tp1: 110 };
  const hari = (o, h, l, c) => ({ o, h, l, c });
  const tp = jalankanMinggu([hari(100, 104, 99, 103), hari(103, 111, 102, 108)], r, { tp: true });
  assert.deepEqual([tp.keluar, tp.alasan], [110, 'tp']);
  assert.ok(Math.abs(tp.hasil - (0.1 - BIAYA_PP)) < 1e-12);
  assert.deepEqual(Object.values(jalankanMinggu([hari(100, 101, 94, 96)], r)).slice(1, 3), [95, 'sl']);
  assert.deepEqual(Object.values(jalankanMinggu([hari(100, 101, 99, 100), hari(92, 93, 90, 91)], r)).slice(1, 3), [92, 'sl']); // gap turun
  assert.deepEqual(Object.values(jalankanMinggu([hari(100, 112, 94, 100)], r, { tp: true })).slice(1, 3), [95, 'sl']); // dua-duanya kena: SL dulu
  // Bawaan tanpa TP: kenaikan melewati TP1 tetap ditahan sampai penutupan Jumat.
  assert.deepEqual(Object.values(jalankanMinggu([hari(100, 104, 99, 103), hari(103, 118, 102, 116)], r)).slice(1, 3), [116, 'tutup-minggu']);
  assert.deepEqual(Object.values(jalankanMinggu([hari(100, 105, 97, 101), hari(101, 106, 98, 104)], r)).slice(1, 3), [104, 'tutup-minggu']);
});

test('snapshot S/R di bar i sama dengan menghitung dari data sampai i saja (tanpa bocoran masa depan)', () => {
  const bar = Array.from({ length: 360 }, (_, t) => {
    const p = 1000 + 80 * Math.sin(t / 9) + 40 * Math.sin(t / 23) + t * 0.8;
    return { o: p, c: p + 3 * Math.sin(t), h: p + 12, l: p - 12 };
  });
  const titik = [120, 200, 287, 359];
  const seri = srSeri(bar, {}, titik);
  for (const i of titik) assert.deepEqual(seri.get(i), srChannel(bar.slice(0, i + 1)), `bar ${i}`);
});

function tren(n, awal, langkah) {
  return Array.from({ length: n }, (_, t) => {
    const p = awal + langkah * t + 15 * Math.sin(t / 4);
    return { t, o: p - 2, c: p, h: p + 8, l: p - 10, v: 5e6 };
  });
}

test('rencana: SL < harga < TP1 < TP2, semua di fraksi harga, risiko 1–3 ATR dan ≤ 10%', () => {
  const bar = tren(300, 1000, 3);
  const ind = indikatorSaham(bar);
  const i = bar.length - 1;
  const r = rencanaDi(bar, ind, i, srChannel(bar));
  const a = ind.atr14[i];
  assert.ok(r.sl < r.harga && r.harga < r.tp1 && r.tp1 < r.tp2);
  for (const h of [r.sl, r.tp1, r.tp2, r.areaBeli[0]]) assert.equal(h % fraksi(h), 0, `${h} bukan kelipatan fraksi`);
  const risiko = r.harga - r.sl;
  assert.ok(risiko >= a - fraksi(r.sl) && risiko <= Math.min(3 * a, 0.1 * r.harga) + fraksi(r.sl));
  assert.ok(r.rr > 0 && Number.isFinite(r.skor));
});

test('rencana: saham downtrend tidak pernah jadi pilihan', () => {
  const bar = tren(300, 3000, -4);
  const r = rencanaDi(bar, indikatorSaham(bar), bar.length - 1, srChannel(bar));
  assert.equal(r.status, 'hindari');
  assert.ok(r.sinyal.some((s) => s.kode === 'downtrend'));
});

test('pekan rencana: akhir pekan → Senin–Jumat berikutnya; hari bursa → pekan berjalan', () => {
  const minggu = pekanRencana(Date.parse('2026-09-27T10:00:00+07:00'));
  assert.deepEqual([minggu.senin, minggu.jumat, minggu.berjalan], ['2026-09-28', '2026-10-02', false]);
  const sabtu = pekanRencana(Date.parse('2026-09-26T20:00:00+07:00'));
  assert.equal(sabtu.senin, '2026-09-28');
  const rabu = pekanRencana(Date.parse('2026-09-30T10:00:00+07:00'));
  assert.deepEqual([rabu.senin, rabu.berjalan], ['2026-09-28', true]);
});

test('minggu uji mundur: keputusan di hari bursa terakhir pekan sebelumnya', () => {
  const tgl = ['2026-09-14', '2026-09-15', '2026-09-16', '2026-09-17', '2026-09-18', '2026-09-21', '2026-09-22', '2026-09-24', '2026-09-25'];
  const m = mingguUji(tgl, 5, Date.parse('2026-09-27T10:00:00+07:00'));
  assert.deepEqual(m, [{ akhir: '2026-09-18', hari: ['2026-09-21', '2026-09-22', '2026-09-24', '2026-09-25'] }]);
  // Hari Rabu pekan 21/9: pekan itu belum selesai, jadi tidak dipakai.
  assert.deepEqual(mingguUji(tgl, 5, Date.parse('2026-09-23T10:00:00+07:00')), []);
});

test('daftar kode dari tempelan bebas; Kompas100 berisi 100 kode unik', () => {
  assert.deepEqual(uraiKode('bbca, BBRI.JK tlkm\nGOTO;  bbca  X  ABCDE'), ['BBCA', 'BBRI', 'TLKM', 'GOTO']);
  assert.equal(KOMPAS100.kode.length, 100);
  assert.equal(new Set(KOMPAS100.kode).size, 100);
});

// --- aturan tahan & jual lomba ------------------------------------------------------------

const hariBar = (o, h, l, c) => ({ o, h, l, c });
const posisi = (masuk, stop, atr) => ({ masuk, stop, stopAwal: stop, atr, tertinggi: masuk, hariDitahan: 0, lolosCek: false, keluarBesok: null });

test('tahan: stop loss tersentuh di harga stop; gap di bawah stop dieksekusi di pembukaan', () => {
  const p = posisi(1000, 950, 20);
  assert.equal(langkahPosisi(p, hariBar(1000, 1010, 990, 1005), { hariMasuk: true }), null);
  assert.deepEqual(langkahPosisi(p, hariBar(1000, 1002, 940, 960)), { harga: 950, alasan: 'sl' });
  const q = posisi(1000, 950, 20);
  langkahPosisi(q, hariBar(1000, 1010, 990, 1005), { hariMasuk: true });
  assert.deepEqual(langkahPosisi(q, hariBar(920, 930, 900, 910)), { harga: 920, alasan: 'sl' });
});

test('tahan: stop ikut naik 3 ATR di bawah harga tertinggi dan tidak pernah turun', () => {
  const p = posisi(1000, 950, 20);
  langkahPosisi(p, hariBar(1000, 1100, 995, 1090), { hariMasuk: true });
  assert.equal(p.stop, 1100 - 3 * 20); // 1040 > stop awal 950
  langkahPosisi(p, hariBar(1080, 1085, 1050, 1060));
  assert.equal(p.stop, 1040, 'harga turun, stop tetap');
  assert.deepEqual(langkahPosisi(p, hariBar(1050, 1055, 1030, 1035)), { harga: 1040, alasan: 'trailing' });
});

test(`tahan: hari ke-${ATURAN_TAHAN.cekHari} masih di bawah harga beli → jual besok pagi`, () => {
  const p = posisi(1000, 900, 20);
  for (let d = 1; d <= ATURAN_TAHAN.cekHari; d++) assert.equal(langkahPosisi(p, hariBar(995, 1005, 985, 990), { hariMasuk: d === 1 }), null);
  assert.equal(p.keluarBesok, 'diam');
  assert.deepEqual(langkahPosisi(p, hariBar(993, 1000, 980, 985)), { harga: 993, alasan: 'diam' });
});

test('tahan: lolos cek hari ke-10 sekali → tidak dicek lagi; batas 30 hari tetap berlaku', () => {
  const p = posisi(1000, 900, 20);
  for (let d = 1; d <= ATURAN_TAHAN.cekHari; d++) langkahPosisi(p, hariBar(1005, 1012, 1001, 1010), { hariMasuk: d === 1 });
  assert.equal(p.lolosCek, true);
  for (let d = ATURAN_TAHAN.cekHari + 1; d < ATURAN_TAHAN.maksHari; d++) assert.equal(langkahPosisi(p, hariBar(995, 1000, 960, 990)), null);
  assert.equal(p.keluarBesok, null, 'di bawah harga beli setelah lolos cek tidak memicu jual');
  langkahPosisi(p, hariBar(995, 1000, 960, 990));
  assert.equal(p.keluarBesok, 'batas');
});

test('evaluasi posisi nyata: menghitung hari ditahan, stop kini, dan status jual bila stop tersentuh', () => {
  const bar = tren(300, 1000, 3);
  const ind = indikatorSaham(bar);
  const tanggal = bar.map((_, i) => tambahHariBursa('2025-01-01', i));
  const kanalDi = (i) => srChannel(bar.slice(0, i + 1));
  const iBeli = 280;
  const ev = evaluasiPosisi(bar, ind, tanggal, kanalDi, { tanggal: tanggal[iBeli], harga: bar[iBeli].o });
  assert.equal(ev.hariDitahan, bar.length - iBeli);
  assert.ok(ev.stop <= ev.hargaKini && ev.stop >= ev.slAwal);
  assert.ok(['tahan', 'jual'].includes(ev.status));
  // Stop loss manual di atas harga terendah berikutnya → jual.
  const turun = [...bar.slice(0, 290), ...Array.from({ length: 5 }, (_, k) => ({ ...bar[289], o: bar[289].c - 5 * k, h: bar[289].c, l: bar[289].c - 60 - 5 * k, c: bar[289].c - 40 - 5 * k, t: 290 + k }))];
  const tglTurun = turun.map((_, i) => tambahHariBursa('2025-01-01', i));
  const jual = evaluasiPosisi(turun, indikatorSaham(turun), tglTurun, (i) => srChannel(turun.slice(0, i + 1)), { tanggal: tglTurun[289], harga: turun[289].c, sl: turun[289].c - 30 });
  assert.equal(jual.status, 'jual');
  assert.equal(jual.alasan, 'sl');
  assert.equal(evaluasiPosisi(bar, ind, tanggal, kanalDi, { tanggal: '2099-01-01', harga: 1000 }).status, 'menunggu');
});

test('uji harian: tanpa pasar kuat tidak ada transaksi; slot tidak pernah terlampaui', () => {
  const hari = Array.from({ length: 300 }, (_, i) => tambahHariBursa('2025-01-01', i));
  const saham = ['AAAA', 'BBBB', 'CCCC', 'DDDD'].map((kode, j) => {
    const bar = tren(300, 1000 + 200 * j, 3 + j);
    return { kode, bar, ind: indikatorSaham(bar), kanalDi: srSeri(bar, {}, bar.map((_, i) => i)), indeksTanggal: new Map(hari.map((t, i) => [t, i])) };
  });
  const lemah = ujiHarian(saham, hari.slice(-120), new Map(hari.map((t) => [t, false])), { slot: 2 });
  assert.equal(lemah.jumlahTransaksi, 0);
  assert.equal(lemah.hasil, 0);
  const kuat = ujiHarian(saham, hari.slice(-120), new Map(hari.map((t) => [t, true])), { slot: 2 });
  assert.ok(Number.isFinite(kuat.hasil) && kuat.kurva.length === 119);
  // tiap hari paling banyak 2 posisi terbuka
  const terbuka = hari.slice(-119).map((t) => kuat.transaksi.filter((x) => x.masuk <= t && x.keluar > t).length);
  assert.ok(Math.max(0, ...terbuka) <= 2);
});

test('ketentuan lomba: modal Kompas100 Rp1 miliar (ICLUB 2026); migrasi modal lama & isian bebas format', () => {
  assert.equal(KOMPAS100.modal, 1_000_000_000);
  assert.equal(MODAL_KOMPAS100, 1_000_000_000);
  assert.equal(KOMPAS100.mulai, '2026-11-04');
  assert.equal(KOMPAS100.selesai, '2026-11-18');
  assert.equal(KOMPAS100.penilaian, 'realized');
  assert.deepEqual(KOMPAS100.leaderboard, ['2026-11-09', '2026-11-16']);
  assert.equal(uraiModal('1.000.000.000'), 1_000_000_000);
  assert.equal(uraiModal('Rp 250000000'), 250_000_000);
  assert.equal(uraiModal(5e7), 50_000_000);
  assert.equal(uraiModal(''), null);
  assert.equal(uraiModal('abc'), null);
  // Daftar tersimpan versi lama (kosong atau masih default lama Rp100 juta): otomatis diperbarui ke Rp1 miliar & jadwal ICLUB.
  const migrasiKosong = lengkapiDaftar({ id: 'kompas100', kode: [] });
  assert.equal(migrasiKosong.modal, 1_000_000_000);
  assert.equal(migrasiKosong.mulai, '2026-11-04');
  assert.equal(migrasiKosong.selesai, '2026-11-18');
  assert.equal(lengkapiDaftar({ id: 'kompas100', kode: [], modal: 100_000_000 }).modal, 1_000_000_000);
  assert.deepEqual(lengkapiDaftar({ id: 'x1', kode: [] }), { id: 'x1', kode: [], modal: null, posisi: [], riwayat: [] });
  assert.equal(lengkapiDaftar({ id: 'kompas100', kode: [], modal: 50_000_000 }).modal, 50_000_000, 'modal khusus yang diubah pengguna tidak ditimpa');
});

test('konstituen BEI Peng-00204/BEI.POP/10-2026: 100 saham lengkap dengan free float & bobot indeks', () => {
  for (const kode of KOMPAS100.kode) {
    const info = infoKonstituen(kode);
    assert.ok(info, `metadata BEI untuk ${kode} harus ada`);
    assert.ok(info.freeFloat > 0 && info.freeFloat <= 1, `freeFloat ${kode}`);
    assert.ok(info.bobot > 0 && info.bobot <= 0.09, `bobot ${kode}`);
  }
  assert.deepEqual(infoKonstituen('BBCA'), { freeFloat: 0.4246, bobot: 0.09, statusSaham: 'Turun', statusBobot: 'Naik' });
  assert.deepEqual(infoKonstituen('BBRI'), { freeFloat: 0.4249, bobot: 0.09, statusSaham: 'Turun', statusBobot: 'Turun' });
  assert.deepEqual(infoKonstituen('WIRG'), { freeFloat: 0.9278, bobot: 0.00037929313258841844, statusSaham: 'Naik', statusBobot: 'Tetap' });
  assert.equal(infoKonstituen('XXXX'), null);
});

test('validasi saham lomba: tolak saham di luar Kompas100 dan waran/right untuk cegah penalti poin', () => {
  assert.equal(validasiSahamLomba(KOMPAS100, 'BBCA'), 'BBCA');
  assert.equal(validasiSahamLomba(KOMPAS100, 'tlkm.jk'), 'TLKM');
  assert.throws(() => validasiSahamLomba(KOMPAS100, 'BBCA-W'), /waran|right|tidak valid/i);
  assert.throws(() => validasiSahamLomba(KOMPAS100, 'BBCA-R'), /waran|right|tidak valid/i);
  assert.throws(() => validasiSahamLomba(KOMPAS100, 'ZZZZ'), /di luar daftar|penalti/i);
});

test('batas akhir lomba (Realized Value 18 Nov 2026): hitung hari bursa, pangkas jadwal tahan, dan wajib jual di hari terakhir', async () => {
  assert.equal(hitungHariBursa('2026-11-04', '2026-11-18'), 11);
  assert.equal(hitungHariBursa('2026-11-18', '2026-11-18'), 1);
  assert.equal(hitungHariBursa('2026-11-19', '2026-11-18'), 0);

  const r = { harga: 1000, atrPct: 2 };
  const j = jadwalTahan('2026-11-03', r, GAYA_TAHAN.tahan, '2026-11-18');
  assert.equal(j.masuk, '2026-11-04');
  assert.equal(j.hariBatas, '2026-11-18');
  assert.equal(j.wajibJualAkhirLomba, true);

  // Evaluasi posisi yang masih dipegang saat tanggal selesai lomba (2026-11-18) → otomatis berstatus jual (akhir-lomba)
  const bar = tren(290, 1000, 2);
  const ind = indikatorSaham(bar);
  const tanggal = bar.map((_, i) => tambahHariBursa('2025-10-01', i));
  const tglBeli = tanggal.at(-5);
  const tglSelesai = tanggal.at(-1);
  const ev = evaluasiPosisi(bar, ind, tanggal, (i) => srChannel(bar.slice(0, i + 1)), { tanggal: tglBeli, harga: bar.at(-5).o }, GAYA_TAHAN.tahan, tglSelesai);
  assert.equal(ev.status, 'jual');
  assert.equal(ev.alasan, 'akhir-lomba');
  assert.equal(ev.tanggalKeluar, tglSelesai);

  // Portofolio menghitung Realized Value (saldo kas setelah realisasi) vs ekuitas
  const s = { kode: 'BBCA', bar, ind, kanalDi: new Map(), indeksTanggal: new Map(tanggal.map((t, i) => [t, i])), tanggalBar: tanggal };
  const pf = await nilaiPortofolio(
    {
      ...KOMPAS100,
      posisi: [{ id: 'p1', kode: 'BBCA', tanggal: tglBeli, harga: 1000, lot: 100, sl: 950 }],
      riwayat: [{ id: 'r1', kode: 'TLKM', tanggal: tglBeli, harga: 2000, lot: 100, hargaJual: 2200, tanggalJual: tglSelesai }],
    },
    [s],
    GAYA_TAHAN.tahan,
  );
  assert.ok(pf.terealisasi > 0);
  assert.equal(pf.realizedValue, KOMPAS100.modal + pf.terealisasi);
  assert.ok(pf.danaTertahan > 0);
  assert.equal(pf.kas, pf.realizedValue - pf.danaTertahan);
});

test('gaya mingguan: jual di penutupan akhir pekan; tanpa trailing, cek diam, atau batas', () => {
  const m = GAYA_TAHAN.mingguan;
  const p = posisi(1000, 950, 20);
  assert.equal(langkahPosisi(p, hariBar(1000, 1100, 995, 1090), { hariMasuk: true, aturan: m }), null);
  assert.equal(p.stop, 950, 'stop tidak ikut naik pada gaya mingguan');
  assert.deepEqual(langkahPosisi(p, hariBar(1090, 1095, 1070, 1080), { akhirPekan: true, aturan: m }), { harga: 1080, alasan: 'jumat' });
  const q = posisi(1000, 950, 20);
  langkahPosisi(q, hariBar(1000, 1005, 990, 1000), { hariMasuk: true, aturan: m });
  assert.deepEqual(langkahPosisi(q, hariBar(1000, 1001, 940, 945), { akhirPekan: true, aturan: m }), { harga: 950, alasan: 'sl' }, 'stop loss tetap didahulukan');
});

test('gaya otomatis: ≤ 5 posisi → tahan, ≥ 6 posisi → mingguan; jadwal sesuai gaya', () => {
  assert.deepEqual([1, 3, 5, 6, 10].map(gayaUntuk), ['tahan', 'tahan', 'tahan', 'mingguan', 'mingguan']);
  const r = { harga: 1000, atrPct: 2 };
  assert.deepEqual(jadwalTahan('2026-09-25', r, GAYA_TAHAN.tahan), { masuk: '2026-09-28', hariCek: '2026-10-09', hariBatas: '2026-11-06', jarakTrailing: 60 });
  assert.deepEqual(jadwalTahan('2026-09-29', r, GAYA_TAHAN.mingguan), { masuk: '2026-09-30', hariJual: '2026-10-02' });
});

test('tambah hari bursa melompati Sabtu–Minggu', () => {
  assert.equal(tambahHariBursa('2026-09-25', 1), '2026-09-28'); // Jumat → Senin
  assert.equal(tambahHariBursa('2026-09-28', 9), '2026-10-09');
});

test('nilaiPortofolio: posisi yang baru dibeli hari ini langsung dinilai (tidak tertahan di Menunggu data)', async () => {
  const barSelesaiKemarin = tren(290, 4500, 1.5);
  const ind = indikatorSaham(barSelesaiKemarin);
  const hariIni = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  // Simulasikan s.tanggalBar yang berhenti di hari kemarin (karena barSelesai membuang bar intraday hari ini)
  const tanggalKemarin = barSelesaiKemarin.map((_, i) => {
    const d = new Date(hariIni + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() - (barSelesaiKemarin.length - i));
    return d.toISOString().slice(0, 10);
  });
  const s = {
    kode: 'ASII',
    bar: barSelesaiKemarin,
    barPenuh: barSelesaiKemarin,
    ind,
    kanalDi: new Map(),
    indeksTanggal: new Map(tanggalKemarin.map((t, i) => [t, i])),
    tanggalBar: tanggalKemarin,
    tanggalPenuh: tanggalKemarin,
    hargaKutipan: 4930,
  };
  const pf = await nilaiPortofolio(
    {
      ...KOMPAS100,
      selesai: tambahHariBursa(hariIni, 10),
      posisi: [{ id: 'p-asii', kode: 'ASII', tanggal: hariIni, harga: 4910, lot: 1010, sl: null }],
    },
    [s],
    GAYA_TAHAN.tahan,
  );
  assert.equal(pf.posisi.length, 1);
  const posAsii = pf.posisi[0];
  assert.notEqual(posAsii.status, 'menunggu', 'posisi hari ini tidak boleh tertahan di menunggu');
  assert.equal(posAsii.status, 'tahan');
  assert.equal(posAsii.hargaKini, 4930);
  assert.equal(posAsii.hariDitahan, 1);
  assert.ok(posAsii.stop != null && posAsii.stop < 4910);
});

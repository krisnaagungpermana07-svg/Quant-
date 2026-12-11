import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tanggalWib, barSelesai, simulasiRencana, perbaruiTerkunci, ringkasRiwayat } from '../src/rencanaTerkunci.js';

// Bar harian dengan t = 09:00 WIB (02:00 UTC) pada tanggal tertentu.
const t = (tgl) => Date.parse(`${tgl}T02:00:00Z`) / 1000;
const bar = (tgl, o, h, l, c) => ({ t: t(tgl), o, h, l, c, v: 1e7 });
// Waktu "sekarang" dalam WIB.
const wib = (tgl, jam) => Date.parse(`${tgl}T${jam}:00+07:00`);

const RENCANA = {
  kode: 'PTBA',
  tanggalKeputusan: '2026-11-02',
  harga: 1000,
  areaBeli: [980, 1000],
  sl: 940,
  tp1ScaleOut: 1040,
  hargaBe: 1010,
  tp2: 1120,
  atrPct: 3,
};

test('tanggalWib memakai zona waktu Jakarta', () => {
  assert.equal(tanggalWib(Date.parse('2026-11-02T18:00:00Z') / 1000), '2026-11-03');
});

test('barSelesai membuang candle hari ini selama bursa belum tutup', () => {
  const b = [bar('2026-11-03', 1, 1, 1, 1), bar('2026-11-04', 1, 1, 1, 1)];
  assert.equal(barSelesai(b, wib('2026-11-04', '10:30')).length, 1);
  assert.equal(barSelesai(b, wib('2026-11-04', '16:30')).length, 2);
  assert.equal(barSelesai(b, wib('2026-11-05', '10:30')).length, 2); // bar terakhir = kemarin
});

test('rencana menunggu, lalu aktif saat menyentuh area beli, TP1 tersentuh → stop ke harga modal, keluar di BEP = selesai', () => {
  const b = [
    bar('2026-11-02', 990, 1005, 985, 1000), // hari keputusan (tidak dihitung)
    bar('2026-11-03', 1010, 1015, 998, 1012), // menyentuh area atas 1000 → masuk 1000
    bar('2026-11-04', 1015, 1050, 1012, 1045), // TP1 1040 tersentuh
    bar('2026-11-05', 1040, 1042, 1000, 1005), // turun ke stop modal
  ];
  const awal = simulasiRencana(RENCANA, b.slice(0, 1));
  assert.equal(awal.status, 'menunggu');
  assert.equal(awal.sisaHari, 2);

  const aktif = simulasiRencana(RENCANA, b.slice(0, 3));
  assert.equal(aktif.status, 'aktif');
  assert.equal(aktif.hargaMasuk, 1000);
  assert.equal(aktif.tanggalMasuk, '2026-11-03');
  assert.equal(aktif.sudahTp1, true);
  assert.ok(aktif.stopKini >= 1005);

  const akhir = simulasiRencana(RENCANA, b);
  assert.equal(akhir.status, 'selesai');
  assert.equal(akhir.alasan, 'be-trail');
  assert.ok(akhir.hasilPct > 0, `hasil ${akhir.hasilPct}`); // separuh dijual di TP1, separuh di harga modal
});

test('rencana kedaluwarsa bila 2 hari bursa tidak menyentuh area beli, dan batal bila dibuka di bawah SL', () => {
  const naikTerus = [bar('2026-11-02', 990, 1005, 985, 1000), bar('2026-11-03', 1040, 1060, 1030, 1050), bar('2026-11-04', 1060, 1080, 1050, 1070)];
  assert.equal(simulasiRencana(RENCANA, naikTerus).status, 'kedaluwarsa');

  const gapTurun = [bar('2026-11-02', 990, 1005, 985, 1000), bar('2026-11-03', 930, 950, 920, 945)];
  assert.equal(simulasiRencana(RENCANA, gapTurun).status, 'batal');
});

test('perbaruiTerkunci mempertahankan rencana lama walau kandidat hari ini berubah, dan hanya mengisi slot kosong', () => {
  const lama = { aktif: [{ ...RENCANA }], riwayat: [] };
  const barPerKode = new Map([['PTBA', [bar('2026-11-02', 990, 1005, 985, 1000), bar('2026-11-03', 1010, 1015, 998, 1012)]]]);
  const kandidat = [
    { ...RENCANA, kode: 'BBCA', tanggalKeputusan: undefined },
    { ...RENCANA, kode: 'PTBA', tanggalKeputusan: undefined },
    { ...RENCANA, kode: 'TLKM', tanggalKeputusan: undefined },
  ];
  const h = perbaruiTerkunci(lama, { kandidat, tanggalKeputusan: '2026-11-03', barPerKode, maks: 2, kini: wib('2026-11-03', '17:00') });
  assert.deepEqual(h.topPick.map((x) => x.kode), ['PTBA', 'BBCA']);
  assert.equal(h.topPick[0].evaluasi.status, 'aktif');
  assert.equal(h.topPick[0].tanggalKeputusan, '2026-11-02'); // level lama tidak dihitung ulang
  assert.equal(h.topPick[1].tanggalKeputusan, '2026-11-03');
  assert.equal(h.simpanan.aktif.length, 2);

  // Dipanggil lagi dengan kandidat yang sama sekali berbeda: rencana tetap sama.
  const h2 = perbaruiTerkunci(h.simpanan, { kandidat: [{ ...RENCANA, kode: 'GOTO' }], tanggalKeputusan: '2026-11-03', barPerKode, maks: 2, kini: wib('2026-11-03', '17:00') });
  assert.deepEqual(h2.topPick.map((x) => x.kode), ['PTBA', 'BBCA']);
});

test('rencana yang selesai pindah ke riwayat dan slotnya diisi pilihan baru', () => {
  const lama = { aktif: [{ ...RENCANA }], riwayat: [] };
  const barPerKode = new Map([['PTBA', [bar('2026-11-02', 990, 1005, 985, 1000), bar('2026-11-03', 960, 970, 930, 935)]]]);
  const h = perbaruiTerkunci(lama, { kandidat: [{ ...RENCANA, kode: 'BBCA' }], tanggalKeputusan: '2026-11-03', barPerKode, maks: 1, kini: wib('2026-11-03', '17:00') });
  assert.deepEqual(h.topPick.map((x) => x.kode), ['BBCA']);
  assert.equal(h.simpanan.riwayat[0].kode, 'PTBA');
  assert.equal(h.simpanan.riwayat[0].hasilAkhir.status, 'selesai');
  assert.equal(h.simpanan.riwayat[0].hasilAkhir.alasan, 'sl');
  const r = ringkasRiwayat(h.simpanan.riwayat);
  assert.equal(r.selesai, 1);
  assert.equal(r.winRate, 0);
});

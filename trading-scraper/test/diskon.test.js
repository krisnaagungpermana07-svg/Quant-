import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analisisDiskon, lolos, hasilMaju, ujiHistoris } from '../src/diskon.js';
import { indikatorSaham, fraksi } from '../src/mingguan.js';
import { srChannel, srSeri } from '../src/srchannel.js';

const HARI = 86400;

// Turun 300 → 200 selama 200 hari, lalu bolak-balik 200–220 (periode 40 hari) sampai hari ke-399.
function jatuhLaluMendatar(n = 400, akhirHarga = null) {
  return Array.from({ length: n }, (_, i) => {
    let p;
    if (i < 200) p = 300 - i * 0.5;
    else {
      const f = (i - 200) % 40;
      p = f <= 20 ? 200 + f : 240 - f;
    }
    if (akhirHarga != null && i === n - 1) p = akhirHarga;
    return { t: i * HARI, o: p, c: p, h: p + 1, l: p - 1, v: 1e8 };
  });
}

test('saham yang jatuh 52 minggu lalu mendatar di 200: support kuat di dasar, lolos kriteria', () => {
  const bar = jatuhLaluMendatar(400, 201);
  const ind = indikatorSaham(bar);
  const x = analisisDiskon(bar, ind, bar.length - 1, srChannel(bar));
  assert.ok(x.r52 < -20, `r52 ${x.r52}`); // 365 hari lalu harga ± 283
  assert.ok(x.support && x.support.bawah <= 201 && x.support.atas >= 199, JSON.stringify(x.support));
  assert.ok(x.support.pivot >= 2 && x.support.sentuhan > 0);
  assert.ok(x.support.jarakPct <= 3);
  assert.ok(x.sl < x.support.bawah && x.sl % fraksi(x.sl) === 0);
  assert.ok(x.target > x.harga && x.rr > 0);
  assert.equal(lolos(x), true);
});

test('tidak lolos bila belum turun cukup atau jauh dari support', () => {
  const bar = jatuhLaluMendatar(400, 219);
  const x = analisisDiskon(bar, indikatorSaham(bar), bar.length - 1, srChannel(bar));
  assert.equal(lolos({ ...x, r52: -5 }), false);
  assert.equal(lolos({ ...x, support: { ...x.support, jarakPct: 8 } }), false);
  assert.equal(lolos({ ...x, support: null }), false);
  assert.equal(lolos({ ...x, nilai20: 1e9 }), false); // kurang likuid
});

test('hasil 20 hari: keluar di SL bila tersentuh, gap turun di pembukaan', () => {
  const bar = Array.from({ length: 30 }, (_, i) => ({ o: 100, h: 101, l: 99, c: 100 }));
  bar[25] = { o: 100, h: 130, l: 99, c: 120 }; // hari ke-20 setelah i=5
  const naik = hasilMaju(bar, 5, 90);
  assert.ok(Math.abs(naik.r20 - 0.2) < 1e-12 && Math.abs(naik.r20sl - (0.2 - 0.004)) < 1e-12);
  const turun = bar.map((b) => ({ ...b }));
  turun[10] = { o: 100, h: 100, l: 88, c: 95 };
  assert.ok(Math.abs(hasilMaju(turun, 5, 90).r20sl - (-0.1 - 0.004)) < 1e-12);
  const gap = bar.map((b) => ({ ...b }));
  gap[8] = { o: 80, h: 82, l: 79, c: 81 };
  assert.ok(Math.abs(hasilMaju(gap, 5, 90).r20sl - (-0.2 - 0.004)) < 1e-12);
});

test('uji historis menghitung semua varian tanpa galat', () => {
  const bar = jatuhLaluMendatar(460);
  const ind = indikatorSaham(bar);
  const titik = [];
  for (let i = 430; i >= 300; i -= 5) titik.push(i);
  const u = ujiHistoris([{ bar, ind, eps: 10, kanalDi: srSeri(bar, {}, titik) }]);
  assert.equal(u.semua.n, titik.length);
  assert.ok(u.varian.find((v) => v.kode === 'dasar').n > 0);
  for (const v of u.varian) assert.ok(v.n <= u.varian[0].n);
});

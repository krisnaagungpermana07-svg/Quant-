import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sma, rsi, ema, macd, frogInThePan } from '../src/indikator.js';

test('SMA sederhana', () => {
  assert.deepEqual(sma([1, 2, 3, 4, 5], 3), [null, null, 2, 3, 4]);
  assert.deepEqual(sma([1, 2], 3), [null, null]);
});

// Contoh baku RSI 14 dari StockCharts ("RSI — calculation"), penutupan harian.
const TUTUP = [
  44.3389, 44.0902, 44.1497, 43.6124, 44.3278, 44.8264, 45.0955, 45.4245, 45.8433, 46.0826, 45.8931,
  46.0328, 45.614, 46.282, 46.282, 46.0028, 46.0328, 46.4116, 46.2222, 45.6439, 46.2122, 46.2521,
  45.7137, 46.4515, 45.7835, 45.3548, 44.0288, 44.1783, 44.2181, 44.5672, 43.4205, 42.6628, 43.1314,
];
const RSI_STOCKCHARTS = [70.53, 66.32, 66.55, 69.41, 66.36, 57.97, 62.93, 63.26, 56.06, 62.38, 54.71, 50.42, 39.99, 41.46, 41.87, 45.46, 37.3, 33.08, 37.77];

test('RSI Wilder cocok dengan contoh StockCharts', () => {
  const r = rsi(TUTUP, 14);
  assert.equal(r[13], null);
  const hasil = r.slice(14).map((v) => +v.toFixed(2));
  hasil.forEach((v, i) => assert.ok(Math.abs(v - RSI_STOCKCHARTS[i]) <= 0.01, `bar ${i + 14}: ${v} ≠ ${RSI_STOCKCHARTS[i]}`));
});

test('RSI = 100 kalau tidak pernah turun', () => {
  assert.equal(rsi([1, 2, 3, 4, 5, 6], 3).at(-1), 100);
});

test('ema dan macd menghitung garis, signal, dan histogram dengan benar', () => {
  const deret = Array.from({ length: 40 }, (_, i) => 100 + i * 2);
  const e10 = ema(deret, 10);
  assert.equal(e10[8], null);
  assert.ok(e10[9] > 100 && e10[39] > e10[20]);
  const m = macd(deret);
  assert.ok(m.garis[39] > 0);
  assert.ok(Number.isFinite(m.hist[39]));
});

test('frogInThePan mendeteksi tren kontinu vs lonjakan ekstrem', () => {
  const rapi = Array.from({ length: 21 }, (_, i) => 1000 + i * 10);
  const f1 = frogInThePan(rapi);
  assert.equal(f1.kontinu, true);
  assert.equal(f1.rasioHijau, 1);

  const pompom = [...Array.from({ length: 19 }, () => 1000), 1200, 1210];
  const f2 = frogInThePan(pompom);
  assert.equal(f2.kontinu, false);
  assert.ok(f2.lonjakanMaks >= 0.19);
});

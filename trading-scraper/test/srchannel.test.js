import { test } from 'node:test';
import assert from 'node:assert/strict';
import { srChannel, pivotTinggi, pivotRendah } from '../src/srchannel.js';

// Gelombang segitiga periode 40 bar: 105 → 110 (fase 10) → 100 (fase 30) → 105.
// puncak(k) memberi tinggi puncak ke-k, supaya bisa dibuat kanal yang lebarnya > 0.
function gelombang(n, puncak = () => 110) {
  const bar = [];
  for (let t = 0; t < n; t++) {
    const f = t % 40;
    const top = puncak(Math.floor(t / 40));
    let p;
    if (f <= 10) p = 105 + ((top - 105) / 10) * f;
    else if (f <= 30) p = top - ((top - 100) / 20) * (f - 10);
    else p = 100 + 0.5 * (f - 30);
    bar.push({ o: p, c: p, h: p + 0.2, l: p - 0.2 });
  }
  return bar;
}

test('pivot: puncak/lembah jelas, dan nilai kembar diambil sekali (yang paling kiri)', () => {
  const s = [1, 2, 3, 5, 3, 2, 1];
  assert.equal(pivotTinggi(s, 6, 3), 5);
  assert.ok(Number.isNaN(pivotTinggi(s, 5, 3)));
  const datar = [1, 2, 5, 5, 2, 1, 0];
  assert.equal(pivotTinggi(datar, 4, 2), 5); // tengah indeks 2: > kiri, ≥ kanan
  assert.ok(Number.isNaN(pivotTinggi(datar, 5, 2))); // indeks 3 kalah dari kembarannya di kiri
  assert.equal(pivotRendah([5, 4, 1, 4, 5], 4, 2), 1);
});

test('gelombang 100–110: resisten di puncak, support di lembah', () => {
  const kanal = srChannel(gelombang(400)); // tutup terakhir 104,5
  assert.equal(kanal.length, 2);
  const r = kanal.find((k) => k.jenis === 'resisten');
  const s = kanal.find((k) => k.jenis === 'support');
  assert.deepEqual([+r.atas.toFixed(2), +r.bawah.toFixed(2)], [110.2, 110.2]);
  assert.deepEqual([+s.atas.toFixed(2), +s.bawah.toFixed(2)], [99.8, 99.8]);
});

test('puncak bergantian 110 / 110,4 menyatu jadi satu kanal selebar ≤ 5% rentang', () => {
  const bar = gelombang(400, (k) => (k % 2 ? 110.4 : 110));
  const kanal = srChannel(bar);
  const r = kanal.find((k) => k.atas > 110);
  assert.deepEqual([+r.atas.toFixed(2), +r.bawah.toFixed(2)], [110.6, 110.2]);
  // lebar maksimum = (110,6 − 99,8) × 5% = 0,54 → 0,4 muat
  assert.ok(r.atas - r.bawah <= (110.6 - 99.8) * 0.05);

  // Tutup di dalam kanal → warna "di dalam kanal"
  const di = [...bar.slice(0, -1), { o: 110.4, c: 110.4, h: 110.5, l: 110.3 }];
  assert.equal(srChannel(di).find((k) => k.atas > 110).jenis, 'di-kanal');
});

test('lebar maksimum lebih kecil memecah kanal; jumlah kanal dibatasi', () => {
  const bar = gelombang(400, (k) => (k % 2 ? 110.4 : 110));
  const sempit = srChannel(bar, { lebarMaksPct: 1 }); // 0,108 < 0,4 → puncak 110 dan 110,4 terpisah
  assert.ok(sempit.filter((k) => k.atas > 110).length >= 2);
  assert.equal(srChannel(bar, { lebarMaksPct: 1, jumlahMaks: 1 }).length, 1);
});

test('data terlalu pendek untuk pivot → tidak ada kanal', () => {
  assert.deepEqual(srChannel(gelombang(15)), []);
});

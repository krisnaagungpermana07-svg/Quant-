import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gabungKutipan } from '../src/kutipan.js';
import { evaluasi } from '../src/alert.js';

test('harga gagal: simpan harga terakhir dengan penanda basi, tanpa memicu alert', () => {
  const lama = { 'idx:BBCA': { harga: 6500, nama: 'BBCA', waktu: 100, diambil: 200, basi: false } };
  const baru = gabungKutipan(lama, { 'idx:BBCA': { galat: 'Yahoo putus' } }, 300);
  assert.equal(baru['idx:BBCA'].harga, 6500);
  assert.equal(baru['idx:BBCA'].waktu, 100);
  assert.equal(baru['idx:BBCA'].diambil, 200);
  assert.equal(baru['idx:BBCA'].basi, true);
  const aturan = [{ aid: 'a', id: 'idx:BBCA', kondisi: 'di_atas', nilai: 6400, status: 'aktif' }];
  assert.equal(evaluasi(aturan, baru).length, 0);
  assert.equal(aturan[0].status, 'aktif');
  assert.equal(lama['idx:BBCA'].basi, false, 'kutipan lama tidak dimutasi');
  const pulih = gabungKutipan(baru, { 'idx:BBCA': { harga: 6600, waktu: 400 } }, 500);
  assert.equal(pulih['idx:BBCA'].basi, false);
  assert.equal(pulih['idx:BBCA'].galat, undefined);
  assert.equal(pulih['idx:BBCA'].diambil, 500);
  assert.equal(evaluasi(aturan, pulih).length, 1);
});

test('harga gagal tanpa riwayat atau harga tidak valid tidak menjadi sinyal', () => {
  const baru = gabungKutipan({}, { 'idx:BBCA': { galat: 'gagal' }, 'idx:BBRI': { harga: NaN } });
  assert.equal(baru['idx:BBCA'].harga, undefined);
  assert.equal(baru['idx:BBCA'].basi, true);
  assert.equal(baru['idx:BBRI'].basi, true);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { periksaAturan, terpenuhi, evaluasi } from '../src/alert.js';

test('validasi aturan', () => {
  assert.equal(periksaAturan({ id: 'idx:BBCA', kondisi: 'di_atas', nilai: '6500' }), null);
  assert.equal(periksaAturan({ id: 'global:HYPE', kondisi: 'di_bawah', nilai: 80 }), null);
  assert.match(periksaAturan({ id: 'BBCA', kondisi: 'di_atas', nilai: 1 }), /Simbol/);
  assert.match(periksaAturan({ id: 'idx:BBCA', kondisi: 'silang', nilai: 1 }), /Kondisi/);
  assert.match(periksaAturan({ id: 'idx:BBCA', kondisi: 'di_atas', nilai: 'abc' }), /Nilai/);
  assert.match(periksaAturan({ id: 'idx:BBCA', kondisi: 'di_atas', nilai: -5 }), /Nilai/);
});

test('kondisi harga dan persen', () => {
  const k = { harga: 6250, perubahanPct: -3.2 };
  assert.equal(terpenuhi({ kondisi: 'di_atas', nilai: 6250 }, k), true);
  assert.equal(terpenuhi({ kondisi: 'di_atas', nilai: 6300 }, k), false);
  assert.equal(terpenuhi({ kondisi: 'di_bawah', nilai: 6300 }, k), true);
  assert.equal(terpenuhi({ kondisi: 'turun_pct', nilai: 3 }, k), true);
  assert.equal(terpenuhi({ kondisi: 'turun_pct', nilai: 5 }, k), false);
  assert.equal(terpenuhi({ kondisi: 'naik_pct', nilai: 3 }, k), false);
  assert.equal(terpenuhi({ kondisi: 'naik_pct', nilai: 1 }, { harga: 1, perubahanPct: null }), false);
  assert.equal(terpenuhi({ kondisi: 'di_atas', nilai: 1 }, { galat: 'gagal' }), false);
  assert.equal(terpenuhi({ kondisi: 'di_atas', nilai: 6000 }, { ...k, basi: true }), false);
  assert.equal(terpenuhi({ kondisi: 'turun_pct', nilai: 3 }, { ...k, galat: 'sumber putus' }), false);
});

test('evaluasi sekali picu', () => {
  const aturan = [
    { aid: 'a', id: 'kripto:btcidr', kondisi: 'di_atas', nilai: 1_000_000_000, status: 'aktif' },
    { aid: 'b', id: 'idx:BBCA', kondisi: 'di_bawah', nilai: 5000, status: 'aktif' },
  ];
  const kutipan = { 'kripto:btcidr': { harga: 1_500_000_000, perubahanPct: 1 }, 'idx:BBCA': { harga: 6250 } };
  const baru = evaluasi(aturan, kutipan, 123);
  assert.deepEqual(baru.map((a) => a.aid), ['a']);
  assert.equal(aturan[0].status, 'terpicu');
  assert.deepEqual(aturan[0].terpicu, { waktu: 123, harga: 1_500_000_000, perubahanPct: 1 });
  assert.equal(evaluasi(aturan, kutipan).length, 0, 'tidak terpicu dua kali');
});

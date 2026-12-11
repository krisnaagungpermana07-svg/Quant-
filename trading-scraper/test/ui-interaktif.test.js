import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { saringWatchlist, saringBerita } from '../public/util.js';

test('saringWatchlist: saring berdasarkan pasar (semua, idx, kripto) dan kata kunci kode/nama', () => {
  const wl = ['idx:BBCA', 'idx:BMRI', 'global:BTC', 'kripto:ethusdt'];
  const kutipan = {
    'idx:BBCA': { nama: 'Bank Central Asia Tbk' },
    'idx:BMRI': { nama: 'Bank Mandiri Tbk' },
    'global:BTC': { nama: 'Bitcoin' },
    'kripto:ethusdt': { nama: 'Ethereum' },
  };

  assert.deepEqual(saringWatchlist(wl, kutipan, { pasar: 'semua', cari: '' }), wl);
  assert.deepEqual(saringWatchlist(wl, kutipan, { pasar: 'idx', cari: '' }), ['idx:BBCA', 'idx:BMRI']);
  assert.deepEqual(saringWatchlist(wl, kutipan, { pasar: 'kripto', cari: '' }), ['global:BTC', 'kripto:ethusdt']);
  assert.deepEqual(saringWatchlist(wl, kutipan, { pasar: 'semua', cari: '  mandiri ' }), ['idx:BMRI']);
  assert.deepEqual(saringWatchlist(wl, kutipan, { pasar: 'kripto', cari: 'btc' }), ['global:BTC']);
  assert.deepEqual(saringWatchlist(wl, kutipan, { pasar: 'idx', cari: 'bitcoin' }), []);
});

test('saringBerita: saring daftar berita berdasarkan label sentimen', () => {
  const berita = [
    { judul: 'Laba bersih naik', sentimen: { label: 'positif' } },
    { judul: 'Harga anjlok', sentimen: { label: 'negatif' } },
    { judul: 'Rapat umum pemegang saham', sentimen: { label: 'netral' } },
  ];

  assert.equal(saringBerita(berita, 'semua').length, 3);
  assert.equal(saringBerita(berita, 'positif').length, 1);
  assert.equal(saringBerita(berita, 'positif')[0].judul, 'Laba bersih naik');
  assert.equal(saringBerita(berita, 'negatif')[0].judul, 'Harga anjlok');
  assert.equal(saringBerita(berita, 'netral')[0].judul, 'Rapat umum pemegang saham');
});

test('index.html memuat kontrol filter watchlist, tombol lipat form, dan tab panel bawah', () => {
  const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="wl-cari"/);
  assert.match(html, /data-wl-pasar="semua"/);
  assert.match(html, /id="toggle-tambah"/);
  assert.match(html, /id="toggle-alert"/);
  assert.match(html, /data-tab-bawah="fundamental"/);
  assert.match(html, /data-tab-bawah="berita"/);
  assert.match(html, /data-tab-bawah="split"/);
});

test('app.js mengimpor saringWatchlist dan saringBerita serta menangani tab bawah dan shortcut', () => {
  const js = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(js, /saringWatchlist/);
  assert.match(js, /saringBerita/);
  assert.match(js, /toggle-tambah/);
  assert.match(js, /toggle-alert/);
  assert.match(js, /data-tab-bawah/);
});

test('app.css memiliki gaya interactive pill indikator, filter watchlist, dan mode tab bawah', () => {
  const css = fs.readFileSync(new URL('../public/app.css', import.meta.url), 'utf8');
  assert.match(css, /\.kontrol \.centang:has\(input:checked\)/);
  assert.doesNotMatch(css, /\.kontrol \.centang\s*\{\s*padding:\s*5px 6px;\s*border-radius:\s*6px;\s*\}/);
  assert.match(css, /\.samping \.kartu-kepala/);
  assert.match(css, /\.wl-saring/);
  assert.match(css, /\.bawah-kepala/);
  assert.match(css, /\.br-chip/);
});





# Interactive & Simple UI Upgrade Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menyederhanakan kepadatan tampilan Dasbor **Pantau Pasar** sekaligus membuat kontrol grafik, watchlist, fundamental, dan berita lebih interaktif dan responsif.

**Architecture:** Menambahkan fungsi murni penyaringan UI (`saringWatchlist`, `saringBerita`) di `public/util.js` agar teruji secara unit di Node.js, memperbarui kerangka HTML di `public/index.html` untuk fitur *progressive disclosure* (form lipat, filter watchlist, tab panel bawah), mengimplementasikan interaksi DOM & shortcut keyboard di `public/app.js`, serta memperbarui gaya *pill* indikator dan *micro-interactions* di `public/app.css`.

**Tech Stack:** Vanilla JavaScript (ES Modules), HTML5, CSS3 Custom Properties, Node.js built-in test runner (`node:test`).

**Spec:** `docs/superpowers/specs/2026-10-26-interactive-simple-ui-design.md`

## Global Constraints

- Semua data eksternal wajib dimasukkan menggunakan `textContent` / helper `el()`, tidak pernah `innerHTML`.
- Mendukung tema Terang, Gelap, dan Otomatis (`prefers-color-scheme`) serta menghormati `prefers-reduced-motion`.
- Tidak mengubah endpoint backend (`server.js`, `src/`) atau menambah dependensi npm.
- Seluruh pengujian (`node --test "test/*.test.js"`) harus tetap lulus.

## Review Focus

- Pencarian Watchlist dengan huruf kecil/besar campuran atau spasi ekstra (`" bbca "`) tetap harus mencocokkan kode maupun nama emiten/koin (`Bank Central Asia`).
- Filter pasar Watchlist `"kripto"` harus mencakup baik prefix `global:` maupun `kripto:` tanpa menghilangkan simbol yang cocok.
- Saat filter Watchlist menghasilkan 0 aset yang cocok, tampilkan pesan kosong yang ramah (`"Tidak ada aset yang cocok."`) tanpa menghapus data asli di `keadaan.watchlist`.
- Saat pengguna menekan tombol `/` di dalam elemen `<input>`, `<select>`, atau `<textarea>`, shortcut keyboard tidak boleh membajak fokus ketikan pengguna.
- Saat pengguna mengganti simbol aktif di Watchlist, pilihan filter sentimen berita direset ke `"semua"` atau tetap menyaring daftar berita baru secara konsisten beserta hitungan per sentimen.

---

### Task 1: Fungsi Penyaringan Watchlist & Berita di `public/util.js`

**Files:**
- Modify: `public/util.js:175-181`
- Create: `test/ui-interaktif.test.js`

**Interfaces:**
- Produces:
  - `saringWatchlist(watchlist: string[], kutipan: Record<string, { nama?: string }>, filter?: { pasar?: 'semua' | 'idx' | 'kripto', cari?: string }) -> string[]`
  - `saringBerita(item: Array<{ judul: string, sentimen: { label: 'positif' | 'negatif' | 'netral' } }>, sentimen?: 'semua' | 'positif' | 'negatif' | 'netral') -> Array`

- [ ] **Step 1: Write the failing test in `test/ui-interaktif.test.js`**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test test/ui-interaktif.test.js`
Expected: FAIL with `SyntaxError: The requested module '../public/util.js' does not provide an export named 'saringWatchlist'`

- [ ] **Step 3: Implement `saringWatchlist` and `saringBerita` in `public/util.js`**

Tambahkan kedua fungsi ekspor di akhir `public/util.js` menggunakan `uraiId(id)` untuk mencocokkan label/kode serta `kutipan[id]?.nama`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test test/ui-interaktif.test.js`
Expected: PASS (2 tests passing)

---

### Task 2: Struktur HTML Progressive Disclosure & Tab Panel Bawah di `public/index.html`

**Files:**
- Modify: `public/index.html:36-112`
- Modify: `test/ui-interaktif.test.js`

**Interfaces:**
- Consumes: Elemen DOM lama di `public/index.html` (`#watchlist`, `#form-tambah`, `#daftar-alert`, `#form-alert`, `#fundamental`, `#berita`)
- Produces:
  - Tombol lipat `#toggle-tambah` (`aria-expanded="false"`) dan `#toggle-alert` (`aria-expanded="false"`), dengan `#form-tambah` dan `#form-alert` memiliki atribut `hidden` secara bawaan.
  - Bar filter Watchlist `#wl-filter-pasar` (`data-wl-pasar="semua" | "idx" | "kripto"`) dan input pencarian `#wl-cari` (`placeholder="Cari aset… (/)"`).
  - Panel bawah `.bawah-panel` dengan tombol tab `[data-tab-bawah="fundamental" | "berita" | "split"]`, badge `#berita-badge`, serta pembungkus `#panel-fundamental` dan `#panel-berita`.

- [ ] **Step 1: Tambahkan pengujian struktur `public/index.html` di `test/ui-interaktif.test.js`**

```js
import fs from 'node:fs';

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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test test/ui-interaktif.test.js`
Expected: FAIL on `id="wl-cari"`

- [ ] **Step 3: Perbarui markup `public/index.html` untuk Watchlist, Alert, dan Panel Bawah**

Perbarui `<aside class="samping">` dan `<div class="bawah">` di `public/index.html` tanpa menghapus ID elemen yang sudah dipakai oleh `public/app.js`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test test/ui-interaktif.test.js`
Expected: PASS (3 tests passing)

---

### Task 3: Interaksi Watchlist, Form Lipat, Tab Bawah, Filter Sentimen Berita & Shortcut di `public/app.js`

**Files:**
- Modify: `public/app.js:4-26, 47-141, 475-523, 560-577`
- Modify: `test/ui-interaktif.test.js`

**Interfaces:**
- Consumes: `saringWatchlist`, `saringBerita` dari `public/util.js`, serta elemen baru di `public/index.html`.
- Produces:
  - State baru di `keadaan`: `wlFilter: { pasar: 'semua', cari: '' }`, `tabBawah: simpanLokal.baca('pp:tab-bawah', 'fundamental')`, `sentimenBerita: 'semua'`, `beritaTerakhir: null`.
  - Interaksi klik chip sentimen berita (`Semua`, `▲ Positif`, `▼ Negatif`, `• Netral`) yang memfilter daftar berita tanpa memanggil ulang API.
  - Shortcut keyboard `/` untuk memfokuskan `#wl-cari` (atau input pencarian di tab aktif) ketika fokus tidak sedang berada di elemen input/form.

- [ ] **Step 1: Tambahkan pengujian integrasi perilaku UI di `test/ui-interaktif.test.js`**

```js
test('app.js mengimpor saringWatchlist dan saringBerita serta menangani tab bawah dan shortcut', () => {
  const js = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(js, /saringWatchlist/);
  assert.match(js, /saringBerita/);
  assert.match(js, /toggle-tambah/);
  assert.match(js, /toggle-alert/);
  assert.match(js, /data-tab-bawah/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test test/ui-interaktif.test.js`
Expected: FAIL on `saringWatchlist` in `public/app.js`

- [ ] **Step 3: Implementasikan logika interaktif di `public/app.js`**

1. Impor `saringWatchlist` dan `saringBerita` dari `./util.js`.
2. Gunakan `saringWatchlist` di `renderWatchlist()`, tampilkan pesan `.kosong` jika hasil saringan kosong, dan hubungkan event `#wl-cari` serta `[data-wl-pasar]`.
3. Hubungkan `#toggle-tambah` dan `#toggle-alert` untuk membuka/menutup `#form-tambah` dan `#form-alert` (serta otomatis fokus ke input saat dibuka).
4. Hubungkan `[data-tab-bawah]` (`fundamental`, `berita`, `split`) dan simpan preferensi ke `simpanLokal` (`pp:tab-bawah`).
5. Perbarui `muatBerita(id)` agar menyimpan `{ kueri, item }` ke `keadaan.beritaTerakhir`, memperbarui `#berita-badge`, dan merender chip filter sentimen interaktif (`Semua`, `▲ positif`, `▼ negatif`, `• netral`) yang memanggil `renderIsiBerita()`.
6. Tambahkan pendengar `keydown` untuk tombol `/` (fokus ke input cari yang terlihat) dan `Escape` (mengosongkan/melepas fokus input cari atau menutup form lipat).

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test test/ui-interaktif.test.js`
Expected: PASS (4 tests passing)

---

### Task 4: Gaya Interactive Pills, Micro-Interactions, dan Panel Tab di `public/app.css`

**Files:**
- Modify: `public/app.css:190-375`
- Modify: `test/ui-interaktif.test.js`

**Interfaces:**
- Consumes: Kelas-kelas baru dari `public/index.html` dan `public/app.js` (`.kartu-kepala`, `.tombol-lipat`, `.wl-saring`, `.centang`, `.bawah-tab`, `.br-chip`).
- Produces: Gaya visual lengkap untuk tema terang & gelap, termasuk *interactive indicator pills* menggunakan `:has(input:checked)`, *hover lift* halus, dan tata letak `.bawah[data-mode="tab"]` vs `.bawah[data-mode="split"]`.

- [ ] **Step 1: Tambahkan pengujian aturan CSS utama di `test/ui-interaktif.test.js`**

```js
test('app.css memiliki gaya interactive pill indikator, filter watchlist, dan mode tab bawah', () => {
  const css = fs.readFileSync(new URL('../public/app.css', import.meta.url), 'utf8');
  assert.match(css, /\.centang:has\(input:checked\)/);
  assert.match(css, /\.wl-saring/);
  assert.match(css, /\.bawah-kepala/);
  assert.match(css, /\.br-chip/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test test/ui-interaktif.test.js`
Expected: FAIL on `\.centang:has\(input:checked\)`

- [ ] **Step 3: Implementasikan gaya baru di `public/app.css`**

1. Ubah `.centang` menjadi tombol *pill* tanpa kotak checkbox mentah (`input` disembunyikan secara aksesibel, `:has(input:checked)` memberi latar `var(--aksen-lembut)`, border `var(--aksen)`, dan teks tebal).
2. Tambahkan gaya `.kartu-kepala`, `.tombol-lipat`, dan `.wl-saring` (chip pasar + input cari ringkas).
3. Tambahkan gaya `.bawah-kepala`, `.bawah-tab`, `.badge-hitung`, dan atur `.bawah:not([data-mode="split"])` menjadi 1 kolom penuh yang berganti tab secara mulus, sedangkan `.bawah[data-mode="split"]` menampilkan 2 kolom berdampingan.
4. Tambahkan gaya `.br-chip` untuk tombol filter sentimen berita dan perluas *micro-interaction* hover pada baris Watchlist & tabel.

- [ ] **Step 4: Run full test suite to verify everything passes**

Run: `npm.cmd test`
Expected: PASS (all test files pass with 0 failures)

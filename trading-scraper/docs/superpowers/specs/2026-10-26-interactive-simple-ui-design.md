# Desain UI Interaktif & Sederhana — Pantau Pasar

**Tanggal:** 2026-10-26  
**Ukuran Pekerjaan:** Perubahan terfokus (*small change*) pada antarmuka klien (`public/index.html`, `public/app.css`, `public/app.js`).

## 1. Tujuan & Alasan (*Intent & Why*)
Membuat tampilan **Pantau Pasar** terasa lebih bersih, tidak penuh sesak, namun lebih responsif dan interaktif saat digunakan sehari-hari mengikuti prinsip *Financial Dashboard + Swiss Minimalism + Micro-interactions* dari UI/UX Pro Max.

## 2. Target, Non-Target, dan Anti-Target
- **Goals (Target):**
  - Menyederhanakan kepadatan visual di Dasbor dengan *progressive disclosure* (melipat form sekunder dan menggabungkan panel bawah menjadi tab).
  - Mengubah kontrol indikator grafik menjadi *interactive pills* yang intuitif.
  - Menambahkan filter cepat & pencarian instan pada Watchlist serta filter sentimen pada Berita.
  - Memperhalus *micro-interactions* (transisi *hover*, *active state*, animasi halus, dan *shortcut* keyboard `/`).
- **Non-Goals (Bukan Target):**
  - Tidak mengubah endpoint backend (`server.js`, `src/`) atau logika perhitungan indikator/screener.
  - Tidak menambah framework frontend eksternal (tetap vanilla JS + CSS murni).
- **Anti-Goals (Hindari):**
  - Jangan sampai mengurangi keterbacaan angka/tabel atau menyembunyikan informasi penting terlalu dalam (maksimal 1 klik).
  - Jangan menggunakan animasi berlebihan yang memperlambat respons atau mengganggu pembacaan grafik.

## 3. Batasan (*Constraints*)
- Tetap mematuhi keamanan DOM yang ada: semua data eksternal wajib dimasukkan menggunakan `textContent` / helper `el()`, tidak pernah `innerHTML`.
- Mendukung tema Terang, Gelap, dan Otomatis (`prefers-color-scheme`) serta menghormati `prefers-reduced-motion`.
- Seluruh pengujian yang ada (`npm test`) harus tetap lulus.

## 4. Pendekatan yang Dipertimbangkan (*Approaches*)
1. **Pendekatan 1 (Dipilih): Progressive Disclosure & Kontrol Pill Interaktif** — Mengubah kontrol indikator menjadi *pill*, menggabungkan Fundamental & Berita ke dalam sistem tab interaktif dengan filter sentimen, menambahkan filter/pencarian cepat serta form lipat (`+`) di Watchlist & Alert, dan memperhalus *micro-interactions*. Dipilih karena memberikan keseimbangan terbaik antara kesederhanaan visual dan interaksi yang kaya.
2. **Pendekatan 2: Poles Visual & Animasi Saja** — Hanya mengubah CSS tanpa merapikan struktur panel. Ditolak karena layar Dasbor tetap penuh sesak.
3. **Pendekatan 3: Mode Fokus Grafik + Laci Samping (*Drawer*)** — Memindahkan semua panel ke dalam *drawer*. Ditolak karena membutuhkan terlalu banyak klik untuk melihat data pendamping grafik.

## 5. Rincian Desain yang Diputuskan
- **Watchlist & Alert (`public/index.html`, `public/app.js`, `public/app.css`):**
  - Filter tab mini di Watchlist (`Semua`, `IDX`, `Kripto`) + input cari cepat (bisa difokuskan dengan tombol `/`).
  - Tombol lipat (`+ Tambah` / `+ Alert`) untuk membuka/menutup form tambah simbol dan form pasang alert agar sidebar tetap ringkas.
- **Kontrol Grafik (`public/index.html`, `public/app.css`):**
  - Mengubah label checkbox `.centang` (`SMA 20`, `SMA 50`, `SMA 100`, `SMA 200`, `S/R channel`, `RSI 14`) menjadi tombol *pill* dengan indikator titik/garis warna yang menyala tegas saat aktif (`:has(input:checked)`).
- **Panel Bawah Berbasis Tab (`public/index.html`, `public/app.js`, `public/app.css`):**
  - Menggabungkan seksi `Fundamental` dan `Berita` di `.bawah` menjadi satu kartu ber-tab (`Fundamental` | `Berita` dengan *badge* jumlah berita) + opsi tombol tampilan berdampingan (*Split View*) bagi layar lebar.
  - Pada tab `Berita`, bar ringkasan sentimen (`Semua`, `▲ Positif`, `▼ Negatif`, `• Netral`) menjadi chip filter interaktif yang bisa diklik untuk menyaring daftar berita secara instan.
- **Poles Interaksi & Visual Global (`public/app.css`):**
  - Efek *hover* dan *press* halus pada kartu, baris Watchlist, dan baris tabel Screener/Investasi/Lomba.

## 6. Keputusan Teknis untuk Implementer (*Left to the Builder*)
- Penataan CSS variabel tambahan untuk *pill* aktif dan transisi tab dengan tetap mempertahankan palet warna hijau zamrud/mint yang sudah menjadi identitas **Pantau Pasar**.
- Penyimpanan preferensi tab bawah (`Fundamental` / `Berita` / `Split`) di `simpanLokal` agar pilihan pengguna diingat.

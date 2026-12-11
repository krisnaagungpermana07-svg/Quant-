# Pantau Pasar

Dasbor lokal untuk saham IDX dan kripto: harga yang diperbarui berkala, grafik candle + SMA/RSI,
fundamental, berita dengan penanda sentimen, dan alert harga. Tanpa dependensi — cukup Node.js ≥ 20.

```
npm start          # buka http://localhost:8787
npm test
```

## Fitur

- **Daftar pantau** — tambah kode saham (`BBCA`, `IHSG`, `LQ45`), atau
  **kripto** dalam USDT (`HYPE`, `PEPE` — hampir semua koin: Binance, cadangan Gate.io). Harga
  didorong ke dasbor lewat SSE tiap 30 detik.
  Saat sumber gagal, harga terakhir ditandai **data lama**, waktu pasar tetap terlihat, dan alert menunggu
  pengambilan berhasil. Cache kedaluwarsa tidak dipakai untuk menghitung sinyal baru.
- **Grafik** — 15 menit, 1 jam, harian, mingguan; SMA 20/50/100/200, RSI 14 (Wilder), dan **Support Resistance
  Channels** (pita amber = resisten, violet = support, abu-abu = harga di dalam kanal — sengaja bukan merah/hijau agar tidak tertukar dengan candle). Tiap indikator bisa dimatikan.
  Waktu dalam WIB. Tombol **Unduh CSV** mengekspor OHLCV + indikator. Grafik harga di laci detail screener memakai
  indikator yang sama (candle 1 jam, SMA 100/200, S/R).
- **Fundamental** — saham: PER, PBV, EPS, ROE, ROA, DER, margin, dividen, pertumbuhan; kripto: kapitalisasi,
  FDV, pasokan, jarak dari ATH. Arahkan kursor ke nama rasio untuk rumusnya.
- **Berita** — Google News 30 hari terakhir. Sentimen ditebak dari kata kunci judul (`src/berita.js`),
  perkiraan kasar untuk memindai, bukan analisis.
- **Alert** — harga ≥ / ≤ nilai, atau naik/turun harian ≥ X%. Sekali picu, lalu bisa diaktifkan lagi.
  Diperiksa server walau dasbor tertutup (tercatat di konsol + `data/alert.json`); notifikasi desktop
  dan bunyi muncul selama tab dasbor terbuka.

## Screener (tab kedua)

**Kripto** — ringkasan pasar (kapitalisasi, dominasi BTC, Fear & Greed, OI & funding BTC), aliran bersih ETF spot
BTC/ETH/SOL 30 hari + rincian per ETF, dan tabel ± 210 koin teratas (stablecoin & token pembungkus dibuang) dengan
skor 0–100 (± 420 koin: 500 teratas CoinGecko dikurangi stablecoin & token pembungkus) dan kolom bursa Indonesia
tempat koin itu bisa dibeli. Klik baris untuk laci detail: OI, rasio long/short, likuidasi nyata per jam, funding & OI per bursa,
**peta likuidasi**, dan posisi whale Hyperliquid di koin itu.

**Saham IDX** — hingga 500 emiten terbesar, diambil per halaman 250 dari Yahoo: tren MA50/MA200, RSI, return 1 minggu–3 bulan, lonjakan volume, PER/PBV,
dividen, likuiditas. Klik baris untuk membuka grafik, fundamental, dan berita di Dasbor.

**Saham di support** — saham yang sudah turun dalam 52 minggu (ambang 10–50%) dan harganya sekarang berada di dalam
kanal support **Support Resistance Channels**, atau ≤ 3% di atasnya. Kekuatan kanal ditampilkan seperti yang dihitung
indikator aslinya (20 per pivot + jumlah bar yang menyentuh kanal, peringkat di saham itu). Tiap saham diberi stop loss
sedikit di bawah kanal, target di resisten terdekat, dan R/R. Semesta: 500 emiten terbesar atau salah satu daftar lomba.
Kartu **uji historis** menghitung ulang, hanya dengan data sampai tiap titik uji, hasil 20 hari kemudian untuk kriteria
dasar dan beberapa syarat tambahan (EPS > 0, ≥ 3 pivot, di dalam kanal, R/R ≥ 2, RSI < 35, sudah memantul),
dibandingkan semua saham, termasuk berapa kali supportnya jebol (`src/diskon.js`).

**Whale & Dompet** — "Whale lagi pegang apa": posisi perpetual 60 akun terbesar Hyperliquid per koin (arah bersih,
nilai, harga masuk rata-rata vs harga sekarang, leverage, PnL), daftar posisi terbesar, transfer besar on-chain
(BTC ≥ 100, USDT/USDC ≥ $1 jt) dengan label bursa, dan dompet pilihan Anda (BTC, ETH/ERC-20, Hyperliquid) lengkap
dengan **isi dompet** (token bernilai ≥ $1.000, nilai USD & porsi) dan riwayat transaksi; token tanpa harga pasar dan
transaksi < $10 (debu/address poisoning) disembunyikan. Saldo spot Hyperliquid tidak dihitung karena harga token spot
yang sepi tidak bisa diandalkan.

### Cara skor dihitung

Skor = 50 + jumlah bobot sinyal, dipotong ke 0–100. Semua aturan ada di `src/skor.js`. Status:
**★ Kandidat beli** = skor ≥ 70 *dan* tidak ada sinyal risiko besar (bobot ≤ −8); **Layak dipantau** = 62–69;
**Berisiko** = ≤ 40. Arahkan kursor ke chip sinyal untuk alasannya.

| Kripto | bobot | Saham | bobot |
|---|---|---|---|
| Tren naik 7 & 30 hari, di atas rata-rata 7 hari | +12 | Uptrend (harga > MA50 > MA200) | +12 |
| Tembus puncak 7 hari | +10 | Dekat puncak 52 minggu | +8 |
| Funding negatif saat harga naik (short squeeze) | +10 | Volume ≥ 2× rata-rata, harga naik | +8 |
| Volume ≥ 25% / ≥ 10% kapitalisasi | +8 / +4 | Oversold (RSI < 30) | +8 |
| Oversold (RSI 4 jam < 30) | +8 | Valuasi murah (PER < 10, PBV < 1,5) | +6 |
| OI & harga naik bersama | +8 | Baru golden cross | +6 |
| Whale Hyperliquid net long | +8 | Dividen ≥ 6% | +5 |
| Overbought (RSI > 75) | −10 | Downtrend | −12 |
| Funding > 0,03%/8 jam (long kepenuhan) | −10 | Kurang likuid (< Rp5 M/hari) | −10 |
| Whale net short / tren turun | −8 | Rugi (EPS ≤ 0) / overbought | −8 |

### Peta likuidasi itu perkiraan

Tidak ada bursa yang membuka posisi tiap trader, jadi peta ini model (seperti situs peta likuidasi lain): setiap
kenaikan OI per jam di Gate.io dianggap posisi baru di harga rata-rata jam itu, dibagi long/short menurut rasio taker,
disebar ke leverage 5–100×, dan dianggap hilang kalau harga likuidasinya sudah tersentuh. Hasilnya diskalakan ke OI
semua bursa besar. Yang *bukan* perkiraan: likuidasi nyata per jam (Gate.io) dan harga likuidasi posisi whale Hyperliquid.

## Lomba (tab keempat)

Daftar saham per lomba trading (tempel kode bebas: koma/spasi/baris baru; bisa lebih dari satu lomba). Bawaan:
**ICLUB Trading Competition 2026 (Kompas100)** berdasarkan **Lampiran Pengumuman BEI No. Peng-00204/BEI.POP/10-2026**
(Evaluasi Minor KOMPAS100 periode efektif **2 Nov 2026 – 29 Jan 2027**, 100 saham lengkap dengan bobot indeks dan rasio
*free float*).

**Ketentuan lomba** disimpan per daftar:
- **Preliminary Round:** 4–18 November 2026 (11 hari bursa) menggunakan akun virtual Phintraco Sekuritas.
- **Modal awal virtual:** **Rp1.000.000.000** (Rp1 miliar).
- **Saham yang diperbolehkan:** khusus 100 saham konstituen Indeks KOMPAS100 (tanpa waran dan *right*; transaksi di luar indeks dikenai pengurangan poin per transaksi).
- **Kriteria penilaian (*Scoring*):** **Realized Value (saldo kas akhir)** pada akhir tahap (18 Nov 2026). Seluruh posisi terbuka wajib dijual (*cash out*) paling lambat pada penutupan 18 Nov 2026 agar terhitung dalam saldo kas akhir.
- **Jadwal penting:** Update *leaderboard* sementara pada **9 & 16 Nov 2026** (via IG Story `@iclubmss`), pengumuman Top 10 finalis **20 Nov 2026**, dan **Final Round 23–27 Nov 2026** (indeks & aturan diumumkan 21 Nov 2026).

Untuk pekan bursa berikutnya (Senin–Jumat; pada hari bursa = pekan berjalan) tiap saham diberi setup
(pocket pivot / breakout / pullback / MACD turn / momentum / pantulan), skor, **area beli, stop loss, target 1–2, risk/reward**, saran
jumlah lot (nilai portofolio ÷ jumlah posisi, dibatasi kas), dan blok **"Kapan jual"** berisi harga dan tanggal
konkret menurut gaya tahan yang dipakai (dipangkas otomatis ke tanggal selesai lomba `18 Nov 2026` bila melewati batas akhir lomba). Ukuran lot memperhitungkan biaya beli dan kas; estimasi risiko di SL
termasuk biaya jual. Bila IHSG tidak di atas SMA 50, kandidat teknis berubah menjadi **Pantau**, tanpa pilihan
untuk posisi baru. Harga dibulatkan ke fraksi BEI. Tombol **Alert SL/TP** memasang dua alert
sekaligus. Aturannya ada di `src/mingguan.js`.

**Portofolio lomba** — catat tiap pembelian (tombol "+ Catat beli" di kartu pilihan mengisi form otomatis; form menolak saham di luar daftar lomba serta waran/right agar terhindar dari penalti poin) dan
penjualannya. Tiap posisi dinilai ulang dari data harian sejak tanggal beli dengan aturan yang sama persis dengan
uji mundur (`langkahPosisi`): stop kini, hari ke-berapa, batas wajib *cash out* akhir lomba, dan status **Tahan / Jual** beserta alasannya. Ringkasan
menampilkan **Realized Value (Skor Akhir)**, **Nilai Portofolio (Leaderboard)**, kas bebas, serta dana yang masih tertahan di saham terbuka (biaya perkiraan beli 0,15%,
jual 0,25%). Tersimpan di `data/lomba.json`.

### Aturan tahan & jual — dua gaya

| | Tahan & kunci untung (≤ 5 posisi) | Putar mingguan (≥ 6 posisi) |
|---|---|---|
| Masuk | hanya saat IHSG > SMA 50; slot kosong diisi hari apa saja | hanya saat IHSG > SMA 50; Senin |
| Stop | stop loss rencana, lalu **ikut naik: harga tertinggi sejak beli − 3 ATR** (tidak pernah turun) | stop loss rencana |
| Diam | hari bursa ke-10 masih di bawah harga beli → jual besok pagi | – |
| Batas | 30 hari bursa → jual, putar modal | jual penutupan Jumat |

Gaya **otomatis** dipilih dari jumlah posisi; bisa diganti manual. Dasarnya riset simulasi portofolio harian
(Sep 2026, data 5 tahun Kompas100, 4 × 52 minggu Jul 2022 – Sep 2026, masuk hanya saat IHSG > SMA 50, biaya 0,4%):

| Posisi | 3 | 4 | 5 | 6 | 7 | 8 | 10 |
|---|---|---|---|---|---|---|---|
| Tahan & kunci untung | +55,5% | +18,9% | 0,0% | +2,1% | −25,4% | −32,2% | −26,7% |
| Putar mingguan | +0,2% | −17,1% | −6,2% | +2,7% | +23,5% | +26,7% | +40,0% |

Temuan lain dari riset yang sama:

- **Jual karena harga "diam" 2–5 hari selalu memperburuk hasil** (semua jumlah posisi), begitu pula masuk tiap hari
  dengan batas tahan 5 hari: memotong saham yang belum sempat bergerak dan menambah biaya. Cek diam hari ke-10
  paling stabil; hari ke-8 dan trailing yang lebih rapat (2–2,5 ATR) lebih buruk.
- Jual di target 1 menurunkan hasil pada kedua gaya.
- Pada 2022–2024 (IHSG lemah) **semua** varian rugi, dan hasil per tahun berayun lebar. Aturan keluar tidak
  menciptakan keunggulan; filter IHSG > SMA 50 untuk posisi baru tetap faktor terbesar. Daftar Kompas100 sekarang
  dipakai untuk semua tahun (bias survivorship).

Kartu "Aturan tahan & jual" juga menjalankan kedua gaya pada 52 minggu terakhir dengan jumlah posisi Anda
(`ujiHarian`), supaya perbandingannya setara.

**Uji mundur 52 minggu** menjalankan aturan yang sama tiap Jumat hanya dengan data sampai Jumat itu: maks. 10
pilihan dibeli di pembukaan Senin, dijual di stop loss atau penutupan Jumat, biaya 0,4%. Ditampilkan dua versi —
selalu masuk, dan hanya masuk saat IHSG di atas SMA 50 — beserta penurunan terdalam. Temuan saat dibuat (Sep 2026):
memotong untung di target menurunkan hasil (karena itu target hanya acuan), dan filter IHSG > SMA 50 adalah faktor
terbesar; tanpa filter, aturan ini merugi sejak Februari 2026 ketika IHSG turun. Keterbatasan: daftar saham sekarang
dipakai untuk semua minggu (bias survivorship), dan hasil lampau tidak menjamin pekan depan.

## Support Resistance Channels

`src/srchannel.js` adalah port JavaScript dari indikator TradingView "Support Resistance Channels" © LonesomeTheBlue
dengan pengaturan bawaannya (pivot 10 bar, lebar kanal maks. 5% dari rentang 300 bar, maks. 6 kanal, loopback 290).
Berkas itu berlisensi **Mozilla Public License 2.0** mengikuti aslinya; sisa proyek tidak terpengaruh (MPL berlaku per berkas).
Dua perbedaan yang disengaja, ditandai di kode:

- Bila riwayat kurang dari 300 bar, lebar kanal dihitung dari bar yang ada (Pine memberi `na`).
- Untuk puncak/lembah bernilai kembar (sering di saham IDX), pivot jatuh ke bar paling kiri.

Belum dicocokkan langsung dengan TradingView (Desktop tidak sedang berjalan saat dibuat); uji `test/srchannel.test.js`
memakai data sintetis yang kanalnya bisa dihitung tangan.

## Sumber data

| Data | Saham IDX | Kripto |
|---|---|---|
| Harga & candle | Yahoo Finance (`BBCA.JK`) | Indodax (IDR); kripto global USDT: Binance lewat mirror `data-api.binance.vision`, cadangan Gate.io |
| Bisa dibeli di mana | – | Indodax, Tokocrypto, Pintu, Reku (daftar koin publik masing-masing) |
| Fundamental | Yahoo Finance quoteSummary | CoinGecko |
| Berita | Google News RSS | Google News RSS |
| Screener | Yahoo screener + spark | CoinGecko (pasar & derivatif agregat), Gate.io (OI, long/short, likuidasi) |
| ETF, sentimen | – | CoinMarketCap & The Block (ETF), alternative.me (Fear & Greed) |
| Whale & dompet | – | Hyperliquid, blockchain.info + mempool.space (BTC), RPC publik Ethereum, Blockscout |

Batasan yang perlu diketahui:

- API Yahoo tidak resmi dan data IDX-nya bisa tertunda beberapa menit — cukup untuk memantau, bukan untuk scalping.
- Indodax membatasi ± 700 bar per permintaan; riwayat diambil mundur per potongan (maks. 8):
  15 menit ≈ 30 hari, 1 jam ≈ 1–2 bulan, harian 5 tahun, mingguan 10 tahun.
- CoinGecko publik dibatasi ± 30 permintaan/menit; fundamental di-cache 3–6 jam.
- `api.binance.com`, Bybit, OKX, Bitget, MEXC, KuCoin, dan Deribit diblokir di Indonesia; data derivatifnya masuk lewat
  agregat CoinGecko, dan data spot Binance lewat mirror publik resminya. Koin yang baru listing di Binance tetapi sudah
  lama di Gate.io otomatis memakai riwayat Gate.io yang lebih panjang.
- Ketersediaan di Tokocrypto/Pintu/Reku dicocokkan menurut kode koin (dua koin berbeda dengan kode sama bisa tertukar);
  Indodax dicocokkan lewat id CoinGecko sehingga pasti. Situs IDX memakai Cloudflare, jadi aliran dana asing (net buy/sell) tidak tersedia.
- Leaderboard Hyperliquid ± 40 MB diunduh saat server mulai (latar, diperbarui tiap 6 jam). Pemindai transfer
  on-chain hanya berjalan selama tab Whale terbuka (blok BTC ± 8 MB per blok).
- Label bursa di feed transfer hanya untuk alamat yang umum dikenal (`src/whale.js`); nama dompet yang Anda pantau ikut jadi label.
- Ini alat bantu pribadi, bukan saran investasi.

## Pengaturan

Variabel lingkungan (PowerShell: `$env:INTERVAL_DETIK=15; npm start`):

- `PORT` — bawaan `8787`
- `INTERVAL_DETIK` — jeda pembaruan harga & pemeriksaan alert, minimal 10, bawaan `30`
- `HOST` — bawaan `127.0.0.1` (hanya komputer ini). `0.0.0.0` membuka dasbor ke HP di Wi-Fi yang sama;
  tidak ada login, jadi jangan dipakai di jaringan publik.

Daftar pantau dan alert disimpan di `data/` (dibuat otomatis, tidak ikut git). Hapus folder itu untuk kembali ke awal.

## Struktur

- `server.js` — server HTTP, API, SSE, putaran harga + alert
- `src/pasar.js` — satu pintu ke semua sumber (memilih sumber menurut id `idx:BBCA` / `kripto:btcidr`) + cache
- `src/yahoo.js`, `src/indodax.js`, `src/coingecko.js`, `src/berita.js` — pengambil per sumber
- `src/kripto.js` (screener & detail derivatif), `src/saham.js` (screener IDX), `src/whale.js` (whale, on-chain, dompet),
  `src/skor.js` (aturan skor), `src/likuidasi.js` (model peta likuidasi)
- `src/lomba.js` (daftar & ketentuan lomba, portofolio), `src/mingguan.js` (rencana, aturan tahan & jual, uji mundur
  mingguan & harian)
- `src/indikator.js` (SMA, RSI), `src/alert.js`, `src/simbol.js`, `src/csv.js`, `src/simpan.js`, `src/http.js`
- `public/` — dasbor (`app.js`), screener (`screener.js`, dimuat saat tab dibuka), fungsi bersama (`util.js`);
  grafik memakai TradingView lightweight-charts 5.2.1 (`public/vendor/`, lisensi Apache-2.0)
- `test/` — uji `node:test`; RSI dicocokkan dengan contoh baku StockCharts

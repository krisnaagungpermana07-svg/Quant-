// Rencana trading mingguan untuk daftar saham lomba: setup, area beli, stop loss, target, skor,
// dan uji mundur (backtest) aturan yang sama ke minggu-minggu sebelumnya.
//
// Semua aturan ada di sini dan sengaja sederhana. Ini aturan praktis swing trading, bukan model
// yang dijamin; uji mundur di bawah dipakai untuk melihat apakah aturan ini pernah bekerja.

import { sma, ema, rsi, atr, macd, frogInThePan } from './indikator.js';

// --- fraksi harga BEI --------------------------------------------------------------

export function fraksi(h) {
  return h < 200 ? 1 : h < 500 ? 2 : h < 2000 ? 5 : h < 5000 ? 10 : 25;
}

// Bulatkan ke kelipatan fraksi yang berlaku di harga itu.
export function bulatFraksi(h, arah = 'bawah') {
  const f = fraksi(h);
  const r = arah === 'atas' ? Math.ceil(h / f - 1e-9) * f : Math.floor(h / f + 1e-9) * f;
  return fraksi(r) === f ? r : bulatFraksi(r, arah); // melewati batas fraksi → hitung ulang
}

// --- indikator per saham ------------------------------------------------------------

export function indikatorSaham(bar) {
  const tutup = bar.map((b) => b.c);
  return {
    sma5: sma(tutup, 5),
    sma10: sma(tutup, 10),
    ema5: ema(tutup, 5),
    ema10: ema(tutup, 10),
    sma20: sma(tutup, 20),
    sma50: sma(tutup, 50),
    sma100: sma(tutup, 100),
    sma200: sma(tutup, 200),
    rsi14: rsi(tutup, 14),
    rsi5: rsi(tutup, 5),
    atr14: atr(bar, 14),
    atr5: atr(bar, 5),
    atr20: atr(bar, 20),
    macd: macd(tutup, 12, 26, 9),
  };
}

const rata = (arr) => (arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : null);

export function srTerdekat(kanal, harga) {
  const resisten = kanal.filter((k) => k.bawah > harga).sort((a, b) => a.bawah - b.bawah);
  const support = kanal.filter((k) => k.atas < harga).sort((a, b) => b.atas - a.atas);
  return { resisten, support, di: kanal.find((k) => k.bawah <= harga && harga <= k.atas) ?? null };
}

export const SETUP = {
  pocket_pivot: 'Pocket Pivot',
  breakout: 'Breakout',
  pullback: 'Pullback ke support',
  macd_turn: 'MACD Bullish Turn',
  momentum: 'Momentum',
  pantulan: 'Pantulan oversold',
  bottom_reversal: 'Bottom Reversal',
};

export const STATUS_MINGGUAN = {
  beli: 'Pilihan minggu ini',
  pantau: 'Pantau',
  netral: 'Netral',
  hindari: 'Hindari',
};

// Rencana untuk bar i (keputusan diambil setelah penutupan bar i, eksekusi mulai bar berikutnya).
export function rencanaDi(bar, ind, i, kanal, konteksPasar = {}) {
  const b = bar[i];
  const c = b.c;
  const a = ind.atr14[i];
  const a5 = ind.atr5?.[i];
  const a20 = ind.atr20?.[i];
  const s5 = ind.sma5?.[i];
  const s5Prev = i > 0 ? ind.sma5?.[i - 1] : null;
  const s10 = ind.sma10?.[i];
  const s10Prev = i > 0 ? ind.sma10?.[i - 1] : null;
  const e5 = ind.ema5?.[i];
  const e5Prev = i > 0 ? ind.ema5?.[i - 1] : null;
  const e10 = ind.ema10?.[i];
  const e10Prev = i > 0 ? ind.ema10?.[i - 1] : null;
  const s20 = ind.sma20[i];
  const s50 = ind.sma50[i];
  const s100 = ind.sma100[i];
  const s200 = ind.sma200[i];
  const r = ind.rsi14[i];
  const mGaris = ind.macd?.garis?.[i];
  const mHist = ind.macd?.hist?.[i];
  const mHistPrev = i > 0 ? ind.macd?.hist?.[i - 1] : null;
  const mHistPrev2 = i > 1 ? ind.macd?.hist?.[i - 2] : null;
  const mHistPrev3 = i > 2 ? ind.macd?.hist?.[i - 3] : null;
  if (!a || s50 == null || r == null || i < 25) return null;

  const ret = (n) => (i >= n ? ((c - bar[i - n].c) / bar[i - n].c) * 100 : null);
  const r5 = ret(5);
  const r20 = ret(20);
  const r60 = ret(60);
  const vol5 = rata(bar.slice(i - 4, i + 1).map((x) => x.v));
  const vol20 = rata(bar.slice(i - 24, i - 4).map((x) => x.v));
  const volRasio = vol20 ? vol5 / vol20 : null;
  const nilai20 = rata(bar.slice(i - 19, i + 1).map((x) => x.v * x.c));
  const tinggi52 = Math.max(...bar.slice(Math.max(0, i - 249), i + 1).map((x) => x.h));
  const tinggi20 = Math.max(...bar.slice(Math.max(0, i - 19), i + 1).map((x) => x.h));

  const { resisten, support, di } = srTerdekat(kanal, c);
  const naikTren = s200 != null ? c > s50 && s50 > s200 : c > s50 && s20 > s50;
  const turunTren = s200 != null && c < s50 && s50 < s200;
  const tutupSebelum = bar.slice(Math.max(0, i - 5), i).map((x) => x.c);
  // Kanal yang baru ditembus ke atas dalam 5 bar terakhir dan harga masih dekat (≤ 6%) di atasnya.
  const ditembus = kanal.find((k) => k.atas < c && c <= k.atas * 1.06 && Math.min(...tutupSebelum) < k.bawah) ?? null;
  const lantai = di ? di.bawah : support[0]?.bawah ?? null; // struktur terdekat di bawah harga
  const jarakLantai = lantai != null ? (c - lantai) / a : Infinity;

  // --- Evaluasi 5 Filter Jurnal Internasional ---
  const fip = frogInThePan(bar.slice(Math.max(0, i - 21), i + 1).map((x) => x.c), 20);
  let adaDistribusi = false;
  for (let k = Math.max(1, i - 2); k <= i; k++) {
    const retHarian = (bar[k].c - bar[k - 1].c) / bar[k - 1].c;
    if (retHarian < -0.015 && vol20 && bar[k].v >= 1.8 * vol20) adaDistribusi = true;
  }
  let volTurunMaks10 = 0;
  for (let k = Math.max(1, i - 10); k < i; k++) {
    if (bar[k].c < bar[k - 1].c && bar[k].v > volTurunMaks10) volTurunMaks10 = bar[k].v;
  }
  const posisiCandle = b.h > b.l ? (b.c - b.l) / (b.h - b.l) : 1;
  const isPocketPivot =
    naikTren &&
    b.c > b.o &&
    posisiCandle >= 0.55 &&
    c >= 0.95 * tinggi20 &&
    ((volTurunMaks10 > 0 && b.v > volTurunMaks10) || (vol20 && b.v >= 1.25 * vol20)) &&
    r >= 48 &&
    r <= 76;
  const isMacdTurn =
    naikTren &&
    c > s20 &&
    mGaris != null &&
    mHist != null &&
    mHistPrev != null &&
    (mGaris >= 0 || mHist > 0) &&
    mHist > mHistPrev &&
    b.c >= b.o &&
    r >= 45 &&
    r <= 68;

  const dualMomentum =
    naikTren &&
    (konteksPasar.ihsgR20 != null
      ? (r20 != null && r20 - konteksPasar.ihsgR20 > 0) || (r60 != null && konteksPasar.ihsgR60 != null && r60 - konteksPasar.ihsgR60 > 3)
      : (r20 != null && r20 > 0) || (r60 != null && r60 > 3));
  const fipKontinu = fip.kontinu && !adaDistribusi;
  const dekat52w = c >= 0.84 * tinggi52;
  const volTerkendali = (a5 == null || a20 == null || a5 <= 1.15 * a20) && a / c <= 0.055;
  const jmlFilter = [dualMomentum, fipKontinu, dekat52w, volTerkendali].filter(Boolean).length;

  const low15 = Math.min(...bar.slice(Math.max(0, i - 14), i + 1).map((x) => x.l));
  const ruangMa50 = s50 != null && c > 0 ? (s50 - c) / c : null;
  const isBottomReversal = Boolean(
    i >= 35 &&
      s50 != null &&
      c < s50 &&
      ruangMa50 >= 0.08 &&
      c >= low15 * 1.03 &&
      s5 != null &&
      s10 != null &&
      s5 > s10 &&
      ((s5Prev != null && s10Prev != null && s5Prev <= s10Prev) ||
        (i > 1 && ind.sma5?.[i - 2] != null && ind.sma10?.[i - 2] != null && ind.sma5[i - 2] <= ind.sma10[i - 2]) ||
        (e5 != null &&
          e10 != null &&
          e5 >= e10 * 0.98 &&
          ((e5Prev != null && e10Prev != null && e5Prev < e10Prev) ||
            (i > 1 && ind.ema5?.[i - 2] != null && ind.ema10?.[i - 2] != null && ind.ema5[i - 2] < ind.ema10[i - 2])))) &&
      s20 != null &&
      c >= s20 * 0.945 &&
      c <= s20 * 1.2 &&
      bar.slice(Math.max(0, i - 6), i).some((x) => x.c < s20) &&
      mGaris != null &&
      mGaris < 0 &&
      mHist != null &&
      mHistPrev != null &&
      mHistPrev2 != null &&
      mHistPrev3 != null &&
      mHist > 0 &&
      mHist > mHistPrev &&
      mHistPrev > mHistPrev2 &&
      mHistPrev2 > mHistPrev3 &&
      r >= 38 &&
      r <= 55 &&
      c > bar[i - 1].c &&
      bar[i - 1].c > bar[i - 2].c &&
      !adaDistribusi,
  );

  let setup = null;
  if (isPocketPivot && (ditembus || c >= 0.96 * tinggi20)) setup = 'pocket_pivot';
  else if ((ditembus || (c >= 0.98 * tinggi52 && volRasio >= 1.2)) && r < 78) setup = 'breakout';
  else if (naikTren && r >= 38 && r <= 62 && (jarakLantai <= 1.5 || Math.abs(c - s20) <= a || Math.abs(c - s50) <= a)) setup = 'pullback';
  else if (isMacdTurn) setup = 'macd_turn';
  else if (isBottomReversal) setup = 'bottom_reversal';
  else if (r <= 35 && (s200 == null || c > s200 * 0.92) && jarakLantai <= 2) setup = 'pantulan';
  else if (s100 != null && c > s20 && s20 > s50 && s50 > s100 && r20 > 5 && r >= 55 && r <= 72) setup = 'momentum';

  // Stop loss: sedikit di bawah struktur terdekat; risiko antara 1 ATR dan min(3 ATR, 10%).
  let sl = lantai != null && jarakLantai <= 3 ? lantai - 0.3 * a : c - 2 * a;
  if (ditembus) sl = Math.min(sl, ditembus.bawah - 0.3 * a);
  sl = Math.max(Math.min(sl, c - a), c - 3 * a, c * 0.9);

  // Target: resisten terdekat bila jaraknya wajar; kalau tidak ada, pakai kelipatan ATR.
  const atap = resisten[0]?.bawah ?? (di && di.atas > c ? di.atas : null);
  let ruangSempit = false;
  let tp1;
  if (atap != null && atap - c < a) {
    ruangSempit = true;
    tp1 = c + 1.5 * a; // harus menembus resisten dulu
  } else if (atap != null && atap - c <= 4 * a) tp1 = atap;
  else tp1 = c + 2.5 * a;
  const berikut = resisten.find((k) => k.bawah > tp1 + 0.5 * a)?.bawah;
  let tp2 = berikut != null && berikut - c <= 6 * a ? berikut : c + 4 * a;
  if (tp2 <= tp1) tp2 = tp1 + a;

  const hSl = bulatFraksi(sl, 'bawah');
  const hTp1ScaleOut = Math.max(bulatFraksi(c + 1.2 * a, 'bawah'), c + fraksi(c));
  const hBe = Math.max(bulatFraksi(c * 1.006, 'atas'), c + fraksi(c));
  const hTp1 = Math.max(bulatFraksi(tp1, 'bawah'), c + fraksi(c));
  const batasAtasTp1 = Math.max(hTp1, hTp1ScaleOut);
  const hTp2 = Math.max(bulatFraksi(tp2, 'bawah'), batasAtasTp1 + fraksi(batasAtasTp1));
  const areaBawah = bulatFraksi(Math.max(hSl + 0.5 * a, c - 0.7 * a), 'atas');
  const rr = (hTp1 - c) / (c - hSl);

  // --- skor ---
  const sinyal = [];
  const tambah = (kode, bobot, label, ket) => sinyal.push({ kode, bobot, label, ket });
  if (setup === 'pocket_pivot') tambah('setup', 14, 'Pocket Pivot', 'Akumulasi volume di atas volume turun 10 hari dekat puncak 20 hari');
  if (setup === 'breakout') tambah('setup', 12, 'Breakout', ditembus ? `Menembus kanal ${ditembus.bawah}–${ditembus.atas}` : 'Di dekat puncak 52 minggu dengan volume naik');
  if (setup === 'pullback') tambah('setup', 12, 'Pullback dalam uptrend', 'Tren naik, harga turun ke support/MA dengan RSI netral');
  if (setup === 'macd_turn') tambah('setup', 11, 'MACD Bullish Turn', 'Histogram MACD berbalik naik di atas SMA 20 dalam uptrend');
  if (setup === 'momentum') tambah('setup', 10, 'Momentum', 'SMA 20 > 50 > 100, naik >5% sebulan, RSI 55–72');
  if (setup === 'pantulan') tambah('setup', 6, 'Pantulan oversold', 'RSI ≤ 35 di dekat support');
  if (setup === 'bottom_reversal') tambah('setup', 16, 'Bottom Reversal (MA5/10 & MACD)', 'Golden Cross MA5/10 + Reclaim/Uji MA20 + Histogram MACD naik 4 hari dari dasar');
  if (jmlFilter === 4) tambah('jurnal-5', 8, 'Lolos 4 Filter Jurnal', 'Dual Momentum + FIP Kontinu + ≥84% Puncak 52W + Volatilitas Terkendali');
  else if (jmlFilter === 3) tambah('jurnal-5', 4, 'Lolos 3/4 Filter Jurnal', 'Memenuhi mayoritas kriteria jurnal internasional');
  if (adaDistribusi) tambah('distribusi', -10, 'Distribusi volume besar', 'Ada hari merah >1,5% dengan lonjakan volume ≥1,8× rata-rata');
  if (s200 != null) {
    if (c > s200) tambah('di-atas-200', 6, 'Di atas SMA 200', 'Tren jangka panjang naik');
    else tambah('di-bawah-200', -8, 'Di bawah SMA 200', 'Tren jangka panjang turun');
    if (s50 > s200) tambah('50-di-atas-200', 4, 'SMA 50 > SMA 200', 'Golden cross masih berlaku');
  }
  if (turunTren && !isBottomReversal) tambah('downtrend', -12, 'Downtrend', 'Harga < SMA 50 < SMA 200');
  else if (isBottomReversal) tambah('reclaim-ma20', 6, 'Ruang Rebound ke MA50', `Potensi mean-reversion +${Math.round(ruangMa50 * 100)}% menuju SMA 50`);
  if (r > 75) tambah('overbought', -10, 'Overbought', `RSI ${r.toFixed(0)} > 75`);
  else if (r >= 45 && r <= 65) tambah('rsi-sehat', 4, 'RSI sehat', `RSI ${r.toFixed(0)}`);
  if (rr >= 2) tambah('rr', 10, 'Risk/reward ≥ 2', `R/R ${rr.toFixed(1)}`);
  else if (rr >= 1.5) tambah('rr', 5, 'Risk/reward ≥ 1,5', `R/R ${rr.toFixed(1)}`);
  else if (rr < 1) tambah('rr', -10, 'Risk/reward < 1', `R/R ${rr.toFixed(1)}`);
  if (ruangSempit) tambah('sempit', -10, 'Mentok resisten', 'Resisten kurang dari 1 ATR di atas harga');
  if (volRasio >= 1.5 && r5 > 0) tambah('volume', 6, 'Volume naik', `Volume 5 hari ${volRasio.toFixed(1)}× rata-rata sebelumnya`);
  if (r5 > 10) tambah('lari', -6, 'Sudah naik >10% sepekan', 'Rawan ambil untung');
  if (nilai20 < 10e9) tambah('likuid', -15, 'Kurang likuid', 'Nilai transaksi < Rp10 miliar/hari: sulit keluar cepat');

  const skor = Math.max(0, Math.min(100, Math.round(50 + sinyal.reduce((s, x) => s + x.bobot, 0))));
  let status = 'netral';
  if ((turunTren && !isBottomReversal) || r > 78 || nilai20 < 5e9 || adaDistribusi) status = 'hindari';
  else if (setup && setup !== 'bottom_reversal' && skor >= 70 && rr >= 1.5 && !ruangSempit && nilai20 >= 10e9) status = 'beli';
  else if (setup && skor >= 58) status = 'pantau';

  const pendekatan = [];
  if (jmlFilter >= 3 && ['pocket_pivot', 'breakout', 'macd_turn'].includes(setup) && !adaDistribusi) pendekatan.push('sniper');
  if (jmlFilter === 4 && setup && !adaDistribusi && status !== 'hindari') pendekatan.push('trend_rider');
  if (jmlFilter >= 3 && ['pullback', 'macd_turn'].includes(setup) && !adaDistribusi) pendekatan.push('macd_pullback');
  if (isBottomReversal && !adaDistribusi) pendekatan.push('bottom_reversal');

  return {
    harga: c,
    setup,
    status,
    skor,
    sinyal: sinyal.sort((x, y) => Math.abs(y.bobot) - Math.abs(x.bobot)),
    areaBeli: [Math.min(areaBawah, c), c],
    sl: hSl,
    tp1ScaleOut: hTp1ScaleOut,
    hargaBe: hBe,
    tp1: hTp1,
    tp2: hTp2,
    rr,
    risikoPct: ((c - hSl) / c) * 100,
    potensiPct: ((hTp1 - c) / c) * 100,
    atrPct: (a / c) * 100,
    rsi: r,
    r5,
    r20,
    volRasio,
    nilai20,
    vsSma50: ((c - s50) / s50) * 100,
    vsSma200: s200 != null ? ((c - s200) / s200) * 100 : null,
    resisten: resisten[0] ?? null,
    support: support[0] ?? di ?? null,
    ruangAtr: atap != null ? (atap - c) / a : null,
    pendekatan,
    jurnal: {
      dualMomentum,
      fipKontinu,
      dekat52w,
      volTerkendali,
      adaDistribusi,
      rasioHijau: fip.rasioHijau,
      jmlFilter,
      pendekatan,
    },
  };
}

// Urutan pilihan: status "beli" dulu, lalu skor, lalu R/R.
export function urutPilihan(daftar) {
  const bobot = { beli: 3, pantau: 2, netral: 1, hindari: 0 };
  return [...daftar].sort((x, y) => bobot[y.status] - bobot[x.status] || y.skor - x.skor || (y.rr ?? 0) - (x.rr ?? 0));
}

// Statistik uji mundur Top Pick (2 pilihan/hari, beli open besok, hanya saat IHSG > SMA 50, dikelola gaya
// \"tahan\": SL rencana → trailing 3 ATR, cek hari ke-10, maks 30 hari; biaya 0,4% pulang-pergi). Data harian
// Yahoo Kompas100, entri 23 Agu 2022 – 23 Okt 2026 (riset 24 Okt 2026). Win rate rendah tapi pemenang besar:
// itu sifat trailing stop. Pembanding lama (urutan Sniper + scale-out 50/50): screener PF 0,82, lomba PF 0,91.
// Batasan: daftar Kompas100 sekarang dipakai untuk semua tahun (bias survivorship); fundamental screener
// tidak ikut diuji; 2022–2024 (IHSG lemah) tetap rugi tipis.
export const UJI_TOP_PICK = {
  screener: { winRateHistoris: '33,6%', pfHistoris: '1,35', rataHistoris: '+1,0%', transaksi: 1051, periode: 'Agu 2022 – Okt 2026' },
  lomba: { winRateHistoris: '28,1%', pfHistoris: '1,18', rataHistoris: '+0,6%', transaksi: 1052, periode: 'Agu 2022 – Okt 2026' },
};

// Peringkat Top Pick: saham \"hindari\" selalu paling bawah, lalu skor + 20 bila lolos 4 filter jurnal + 15 bila
// dekat puncak 52 minggu. Tanpa bonus pendekatan Sniper (uji mundur: pendekatan dengan hasil terburuk) dan tanpa
// bonus status (status sudah tercermin di skor; menambah bonus status menurunkan PF screener 1,35 → 1,27).
export function nilaiTopPick(b) {
  const bukanHindari = b.status !== 'hindari' ? 1000 : 0;
  return bukanHindari + (b.skor ?? 50) + (b.jurnal?.jmlFilter === 4 ? 20 : 0) + (b.jurnal?.dekat52w ? 15 : 0);
}

// Pilih N kandidat terbaik lengkap dengan panduan eksekusi gaya \"tahan\" (lihat GAYA_TAHAN.tahan).
// uji: statistik yang ditampilkan (UJI_TOP_PICK.screener / UJI_TOP_PICK.lomba).
export function pilihTopPick(baris, jumlah = 2, uji = UJI_TOP_PICK.screener, { selesai = null } = {}) {
  if (!Array.isArray(baris) || !baris.length) return [];
  const aturan = GAYA_TAHAN.tahan;
  const kandidat = [...baris]
    .filter((b) => Number.isFinite(b.harga) && b.harga > 0)
    .sort((x, y) => nilaiTopPick(y) - nilaiTopPick(x) || (y.skor ?? 0) - (x.skor ?? 0) || (y.rr ?? 0) - (x.rr ?? 0));

  return kandidat.slice(0, jumlah).map((b, idx) => {
    const infoPendekatan = { kode: 'tahan', nama: 'Tahan & Trailing 3 ATR', ...uji };
    const rp = (x) => `Rp${x.toLocaleString('id-ID')}`;
    const h = b.harga;
    const atr = Number.isFinite(b.atrPct) ? (b.atrPct / 100) * h : h * 0.03;
    const areaBeli = Array.isArray(b.areaBeli) && b.areaBeli.length === 2 ? b.areaBeli : [bulatFraksi(h * 0.99, 'atas'), h];
    const sl = b.sl ?? bulatFraksi(h * 0.94, 'bawah');
    const tp1ScaleOut = b.tp1ScaleOut ?? Math.max(bulatFraksi(h + 1.2 * atr, 'bawah'), h + fraksi(h));
    const hargaBe = b.hargaBe ?? Math.max(bulatFraksi(h * 1.006, 'atas'), h + fraksi(h));
    const tp1 = b.tp1 ?? Math.max(bulatFraksi(h + 2 * atr, 'bawah'), h + fraksi(h));
    const tp2 = b.tp2 ?? Math.max(bulatFraksi(h + 4 * atr, 'bawah'), tp1 + fraksi(tp1));
    const jarakTrailing = Math.round(aturan.jarakTrailingAtr * atr);
    const jadwal = b.tanggalData ? jadwalTahan(b.tanggalData, b, aturan, selesai) : null;
    const pctSl = (((sl - h) / h) * 100).toFixed(1);
    const pctTp1 = (((tp1 - h) / h) * 100).toFixed(1);
    const pctTp2 = (((tp2 - h) / h) * 100).toFixed(1);
    const tglId = (t) => new Date(t + 'T00:00:00Z').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' });

    const langkahBatas = jadwal?.wajibJualAkhirLomba
      ? `Batas akhir lomba (${tglId(jadwal.hariBatas)}): WAJIB jual seluruh posisi (cash out) sebelum penutupan karena penilaian akhir menggunakan Realized Value (saldo kas). Target ${rp(tp1)} (+${pctTp1}%) / ${rp(tp2)} (+${pctTp2}%) hanya acuan.`
      : `Batas ${aturan.maksHari} hari bursa${jadwal ? ` (±${tglId(jadwal.hariBatas)})` : ''}: jual dan putar modal. Target ${rp(tp1)} (+${pctTp1}%) / ${rp(tp2)} (+${pctTp2}%) hanya acuan, bukan perintah jual.`;

    return {
      ...b,
      peringkat: idx + 1,
      pendekatanUtama: infoPendekatan,
      areaBeli,
      sl,
      tp1ScaleOut,
      hargaBe,
      tp1,
      tp2,
      strategiEksekusi: {
        gaya: infoPendekatan.nama,
        winRateHistoris: uji.winRateHistoris,
        pfHistoris: uji.pfHistoris,
        rataHistoris: uji.rataHistoris,
        periodeUji: uji.periode,
        areaBeli,
        sl,
        tp1,
        tp2,
        jarakTrailing,
        hariCek: jadwal?.hariCek ?? null,
        hariBatas: jadwal?.hariBatas ?? null,
        wajibJualAkhirLomba: Boolean(jadwal?.wajibJualAkhirLomba),
        catatanPasar: b.ditundaPasar
          ? 'IHSG sedang di bawah SMA 50: uji mundur hanya masuk saat IHSG > SMA 50. Bila tetap masuk, maksimal 50% porsi normal.'
          : 'IHSG mendukung (> SMA 50): boleh porsi penuh (maksimal 20–25% modal per saham).',
        langkah: [
          `Area beli: antre di ${rp(areaBeli[0])}–${rp(areaBeli[1])}. Batal bila pembukaan loncat >3% di atas ${rp(areaBeli[1])} atau dibuka ≤ SL ${rp(sl)}.`,
          `Stop loss awal: ${rp(sl)} (${pctSl}%). Jual seluruh posisi bila tersentuh.`,
          `Stop ikut naik: jaga stop ${aturan.jarakTrailingAtr} ATR (≈ ${rp(jarakTrailing)}) di bawah harga tertinggi sejak beli, dan jangan pernah diturunkan. Jangan jual sebagian di target.`,
          `Hari bursa ke-${aturan.cekHari}${jadwal ? ` (±${tglId(jadwal.hariCek)})` : ''}: bila penutupan masih di bawah harga beli → jual besok pagi.`,
          langkahBatas,
        ],
      },
    };
  });
}

// --- uji mundur ------------------------------------------------------------------------

export const BIAYA_PP = 0.004; // biaya beli ± 0,15% + jual ± 0,25% (termasuk pajak) — perkiraan umum broker

// Eksekusi satu posisi selama satu minggu: beli di pembukaan hari pertama, keluar di SL begitu
// tersentuh, atau di penutupan hari terakhir. Dengan { tp: true } juga keluar di TP1 (SL dianggap
// lebih dulu bila keduanya kena di hari yang sama). Gap melewati SL/TP dieksekusi di harga pembukaan.
// Bawaan tanpa TP: pada uji 52 minggu Kompas100, memotong untung di TP1 justru menurunkan hasil
// (−12,8% vs +6,1% majemuk), jadi TP ditampilkan sebagai acuan, bukan keluar paksa.
export function jalankanMinggu(barMinggu, rencana, { tp = false } = {}) {
  if (!barMinggu.length) return null;
  const masuk = barMinggu[0].o;
  let keluar = null;
  let alasan = 'tutup-minggu';
  const tp1 = tp ? rencana.tp1 : Infinity;
  for (const d of barMinggu) {
    if (d.o <= rencana.sl) [keluar, alasan] = [d.o, 'sl'];
    else if (d.o >= tp1) [keluar, alasan] = [d.o, 'tp'];
    else if (d.l <= rencana.sl) [keluar, alasan] = [rencana.sl, 'sl'];
    else if (d.h >= tp1) [keluar, alasan] = [tp1, 'tp'];
    if (keluar != null) break;
  }
  if (keluar == null) keluar = barMinggu.at(-1).c;
  return { masuk, keluar, alasan, hasil: keluar / masuk - 1 - BIAYA_PP };
}

// saham: [{ kode, bar, ind, kanalDi: Map(i → kanal), indeksTanggal: Map(tanggal → i) }]
// minggu: [{ akhir: 'YYYY-MM-DD' (hari keputusan), hari: ['YYYY-MM-DD', ...], pasarKuat?: boolean }]
// Ringkasan dihitung dua kali: selalu masuk pasar, dan hanya masuk bila pasarKuat (selain itu kas, 0%).
export function ujiMundur(saham, minggu, { maksPilihan = 10 } = {}) {
  const hasilMinggu = [];
  for (const m of minggu) {
    const pilihan = [];
    const semua = [];
    for (const s of saham) {
      const i = s.indeksTanggal.get(m.akhir);
      if (i == null) continue;
      const barMinggu = m.hari.map((t) => s.indeksTanggal.get(t)).filter((j) => j != null).map((j) => s.bar[j]);
      if (!barMinggu.length) continue;
      semua.push(barMinggu.at(-1).c / barMinggu[0].o - 1 - BIAYA_PP);
      const r = rencanaDi(s.bar, s.ind, i, s.kanalDi.get(i) ?? []);
      if (r?.status === 'beli') pilihan.push({ kode: s.kode, rencana: r, barMinggu });
    }
    const dipilih = urutPilihan(pilihan.map((p) => ({ ...p.rencana, _p: p }))).slice(0, maksPilihan).map((r) => r._p);
    const transaksi = dipilih.map((p) => ({ kode: p.kode, ...jalankanMinggu(p.barMinggu, p.rencana) }));
    hasilMinggu.push({
      mulai: m.hari[0],
      pasarKuat: m.pasarKuat ?? null,
      jumlahPilihan: transaksi.length,
      rataPilihan: transaksi.length ? rata(transaksi.map((t) => t.hasil)) : 0, // tanpa pilihan = tidak masuk pasar
      rataSemua: rata(semua),
      transaksi,
    });
  }
  return { minggu: hasilMinggu, ringkasan: ringkas(hasilMinggu), ringkasanFilter: ringkas(hasilMinggu, true) };
}

// --- aturan tahan & jual untuk lomba --------------------------------------------------------
//
// Dipilih dari simulasi portofolio harian 5 tahun Kompas100 (riset Sep 2026, lihat README):
// - Jual cepat saat harga "diam" 2–5 hari selalu memperburuk hasil (memotong saham yang belum sempat
//   bergerak dan menambah biaya transaksi), berapa pun jumlah posisinya.
// - Gaya terbaik bergantung jumlah posisi: modal dipusatkan (≤ 5 posisi) → biarkan pemenang lari dengan
//   trailing 3 ATR; modal disebar (≥ 6 posisi) → putar tiap minggu ke pilihan paling segar.
// - Tidak ada aturan keluar yang menyelamatkan tahun pasar lemah; filter IHSG > SMA 50 untuk posisi
//   BARU tetap faktor terbesar.
export const GAYA_TAHAN = {
  scaleout: {
    nama: 'Scale-Out & kunci modal (50/50)',
    tp1ScaleOutAtr: 1.2, // jual 50% posisi di +1,2 ATR lalu naikkan stop sisa 50% ke harga modal (+0,5% biaya)
    jarakTrailingAtr: 2.8, // sisa 50% posisi dikawal trailing 2,8 ATR
    cekHari: 8, // evaluasi hari ke-8 bila belum pernah sentuh TP1 dan penutupan < harga beli
    maksHari: 25, // batas tahan 25 hari bursa (± 5 minggu)
    jualAkhirPekan: false,
    masukAwalPekan: false,
  },
  tahan: {
    nama: 'Tahan & kunci untung',
    jarakTrailingAtr: 3, // stop = maks(stop awal, harga tertinggi sejak beli − 3 ATR); tidak pernah turun
    cekHari: 10, // pada hari bursa ke-10 (termasuk hari beli): penutupan < harga beli → jual besok pagi
    maksHari: 30, // setelah 30 hari bursa (± 6 minggu) → jual, putar modal ke pilihan baru
    jualAkhirPekan: false,
    masukAwalPekan: false, // slot kosong boleh diisi hari apa saja
  },
  mingguan: {
    nama: 'Putar mingguan',
    jarakTrailingAtr: null,
    cekHari: null,
    maksHari: null,
    jualAkhirPekan: true, // jual di penutupan hari bursa terakhir pekan, beli pilihan baru Senin
    masukAwalPekan: true,
  },
};
export const BATAS_POSISI_TAHAN = 5;
export const gayaUntuk = (slot) => (slot <= BATAS_POSISI_TAHAN ? 'tahan' : 'mingguan');

export const BIAYA_BELI = 0.0015;
export const BIAYA_JUAL = 0.0025;

// Satu hari bursa untuk posisi terbuka p = { masuk, stop, stopAwal, atr, tertinggi, hariDitahan, lolosCek, keluarBesok }.
// Mengubah p. Hasil: null bila tetap ditahan, atau { harga, alasan } bila keluar hari itu.
// Urutan konservatif: keputusan kemarin dieksekusi di pembukaan; gap di bawah stop dieksekusi di harga
// pembukaan; stop tersentuh di harga stop; akhir pekan (gaya mingguan) di penutupan; evaluasi "diam" dan
// batas waktu di penutupan (jual besok pagi).
export function langkahPosisi(p, b, { hariMasuk = false, akhirPekan = false, aturan = GAYA_TAHAN.tahan } = {}) {
  if (p.keluarBesok && !hariMasuk) return { harga: b.o, alasan: p.keluarBesok };
  const jenisStop = () => (p.sudahTp1 ? 'be-trail' : p.stop > p.stopAwal ? 'trailing' : 'sl');
  if (!hariMasuk && b.o <= p.stop) return { harga: b.o, alasan: jenisStop() };
  if (b.l <= p.stop) return { harga: p.stop, alasan: jenisStop() };
  p.hariDitahan++;
  p.tertinggi = Math.max(p.tertinggi, b.h);
  if (aturan.tp1ScaleOutAtr && !p.sudahTp1) {
    const targetTp1 = p.tp1ScaleOut ?? p.masuk + aturan.tp1ScaleOutAtr * p.atr;
    if (b.h >= targetTp1) {
      p.sudahTp1 = true;
      p.hargaTp1 = Math.max(b.o, targetTp1);
      p.lolosCek = true;
      p.stop = Math.max(p.stop, bulatFraksi(p.masuk * 1.005, 'atas'));
    }
  }
  if (aturan.jualAkhirPekan && akhirPekan) return { harga: b.c, alasan: 'jumat' };
  if (aturan.jarakTrailingAtr) p.stop = Math.max(p.stop, p.tertinggi - aturan.jarakTrailingAtr * p.atr);
  if (aturan.cekHari && !p.lolosCek && p.hariDitahan >= aturan.cekHari) {
    if (b.c < p.masuk) p.keluarBesok = 'diam';
    else p.lolosCek = true;
  }
  if (aturan.maksHari && !p.keluarBesok && p.hariDitahan >= aturan.maksHari) p.keluarBesok = 'batas';
  return null;
}

// Posisi baru dari rencana hari keputusan: stop awal = stop loss rencana, ATR dari hari keputusan.
export function posisiBaru(masuk, rencana) {
  const atr = (rencana.atrPct / 100) * rencana.harga;
  const tp1ScaleOut = rencana.tp1ScaleOut ?? bulatFraksi(masuk + 1.2 * atr, 'bawah');
  return {
    masuk,
    stop: rencana.sl,
    stopAwal: rencana.sl,
    atr,
    tp1ScaleOut,
    sudahTp1: false,
    hargaTp1: null,
    tertinggi: masuk,
    hariDitahan: 0,
    lolosCek: false,
    keluarBesok: null,
  };
}

// Senin dari pekan tanggal itu ('YYYY-MM-DD').
export function seninDari(tgl) {
  const d = new Date(tgl + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

// Hari bursa terakhir pekannya: bila ada hari bursa berikutnya, bandingkan pekannya; bila tidak (hari
// terakhir data), anggap akhir pekan bila Jumat. Libur di hari Jumat tidak terdeteksi untuk hari terakhir.
function akhirPekanDi(tanggal, i) {
  if (i < tanggal.length - 1) return seninDari(tanggal[i + 1]) !== seninDari(tanggal[i]);
  return new Date(tanggal[i] + 'T00:00:00Z').getUTCDay() === 5;
}

// Uji mundur harian dengan slot: slot kosong diisi pilihan "beli" terbaik dari penutupan kemarin (hanya bila
// IHSG > SMA 50 kemarin; gaya mingguan hanya di awal pekan), tiap posisi dikelola dengan aturan gayanya.
// saham: [{ kode, bar, ind, kanalDi, indeksTanggal }], hari: ['YYYY-MM-DD'] urut naik (kalender IHSG),
// pasarKuat: Map tanggal → boolean. Hari pertama hanya dipakai sebagai hari keputusan.
export function ujiHarian(saham, hari, pasarKuat, { slot = 5, gaya = 'tahan' } = {}) {
  const aturan = GAYA_TAHAN[gaya];
  let kas = 1;
  let posisi = [];
  const transaksi = [];
  const kurva = [];
  let ekuitasKemarin = 1;
  let puncak = 1;
  let terdalam = 0;
  const rencanaCache = new Map();
  const rencanaDari = (s, i) => {
    const kunci = `${s.kode}:${i}`;
    if (!rencanaCache.has(kunci)) rencanaCache.set(kunci, rencanaDi(s.bar, s.ind, i, s.kanalDi.get(i) ?? []));
    return rencanaCache.get(kunci);
  };
  const keluar = (q, harga, alasan, tanggal) => {
    kas += q.lembar * harga * (1 - BIAYA_JUAL);
    const hasilSisa = (harga * (1 - BIAYA_JUAL)) / (q.p.masuk * (1 + BIAYA_BELI)) - 1;
    const hasil = q.sudahScaleOut && q.p.hargaTp1
      ? 0.5 * ((q.p.hargaTp1 * (1 - BIAYA_JUAL)) / (q.p.masuk * (1 + BIAYA_BELI)) - 1) + 0.5 * hasilSisa
      : hasilSisa;
    transaksi.push({ kode: q.s.kode, masuk: q.tanggal, keluar: tanggal, hasil, hari: q.p.hariDitahan, alasan });
  };
  const nilaiKini = (q, t) => {
    let i = q.s.indeksTanggal.get(t);
    if (i == null) i = q.iTerakhir;
    q.iTerakhir = i;
    return q.lembar * q.s.bar[i].c;
  };

  for (let k = 1; k < hari.length; k++) {
    const t = hari[k];
    const kemarin = hari[k - 1];
    const akhirPekan = akhirPekanDi(hari, k);
    const awalPekan = seninDari(kemarin) !== seninDari(t);
    // 1. keputusan kemarin dieksekusi di pembukaan
    posisi = posisi.filter((q) => {
      const i = q.s.indeksTanggal.get(t);
      if (i == null || !q.p.keluarBesok) return true;
      keluar(q, q.s.bar[i].o, q.p.keluarBesok, t);
      return false;
    });
    // 2. isi slot kosong
    if (posisi.length < slot && pasarKuat.get(kemarin) && (!aturan.masukAwalPekan || awalPekan)) {
      const dipegang = new Set(posisi.map((q) => q.s.kode));
      const kandidat = [];
      for (const s of saham) {
        const iK = s.indeksTanggal.get(kemarin);
        const i = s.indeksTanggal.get(t);
        if (iK == null || i == null || dipegang.has(s.kode)) continue;
        const r = rencanaDari(s, iK);
        if (r?.status === 'beli') kandidat.push({ ...r, _s: s, _i: i });
      }
      const jatah = ekuitasKemarin / slot;
      for (const r of urutPilihan(kandidat)) {
        if (posisi.length >= slot) break;
        const b = r._s.bar[r._i];
        if (b.o <= r.sl) continue; // dibuka di bawah stop loss: batal
        const dana = Math.min(jatah, kas);
        if (dana < jatah * 0.5) break;
        const lembar = dana / (b.o * (1 + BIAYA_BELI));
        kas -= lembar * b.o * (1 + BIAYA_BELI);
        posisi.push({ s: r._s, p: posisiBaru(b.o, r), lembar, tanggal: t, masukHariIni: true, iTerakhir: r._i });
      }
    }
    // 3. jalani hari itu
    posisi = posisi.filter((q) => {
      const i = q.s.indeksTanggal.get(t);
      if (i == null) return true;
      const h = langkahPosisi(q.p, q.s.bar[i], { hariMasuk: q.masukHariIni, akhirPekan, aturan });
      q.masukHariIni = false;
      if (!q.sudahScaleOut && q.p.sudahTp1 && q.p.hargaTp1) {
        const lembarTp1 = q.lembar * 0.5;
        kas += lembarTp1 * q.p.hargaTp1 * (1 - BIAYA_JUAL);
        q.lembar -= lembarTp1;
        q.sudahScaleOut = true;
      }
      if (!h) return true;
      keluar(q, h.harga, h.alasan, t);
      return false;
    });
    // 4. nilai pasar di penutupan
    const ekuitas = kas + posisi.reduce((s, q) => s + nilaiKini(q, t), 0);
    ekuitasKemarin = ekuitas;
    puncak = Math.max(puncak, ekuitas);
    terdalam = Math.min(terdalam, ekuitas / puncak - 1);
    kurva.push({ tanggal: t, nilai: ekuitas - 1 });
  }
  const tAkhir = hari.at(-1);
  for (const q of posisi) keluar(q, q.s.bar[q.s.indeksTanggal.get(tAkhir) ?? q.iTerakhir].c, 'akhir', tAkhir);

  const n = transaksi.length;
  const rata = (arr) => (arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : null);
  const alasan = {};
  for (const x of transaksi) alasan[x.alasan] = (alasan[x.alasan] ?? 0) + 1;
  return {
    slot,
    gaya,
    hasil: kas - 1,
    turunTerdalam: terdalam,
    jumlahTransaksi: n,
    winRate: n ? transaksi.filter((x) => x.hasil > 0).length / n : null,
    rataHasil: rata(transaksi.map((x) => x.hasil)),
    rataHari: rata(transaksi.map((x) => x.hari)),
    alasan,
    kurva,
    transaksi: transaksi.slice(-40),
  };
}

// Jadwal aturan tahan bila dibeli di sesi bursa berikutnya setelah hari keputusan (tanggal perkiraan).
// Bila tanggal selesai lomba diisi dan batas tahan melewati tanggal selesai, batas dipangkas ke tanggal selesai
// agar posisi dilikuidasi menjadi Realized Value (kas) sebelum lomba berakhir.
export function jadwalTahan(tanggalKeputusan, r, aturan = GAYA_TAHAN.tahan, selesai = null) {
  const masuk = tambahHariBursa(tanggalKeputusan, 1);
  if (aturan.jualAkhirPekan) {
    const hariJualNormal = tambahHariBursa(seninDari(masuk), 4);
    if (selesai && hariJualNormal > selesai) return { masuk, hariJual: selesai, wajibJualAkhirLomba: true };
    return { masuk, hariJual: hariJualNormal };
  }
  const hariCek = tambahHariBursa(masuk, aturan.cekHari - 1);
  const hariBatasNormal = tambahHariBursa(masuk, aturan.maksHari - 1);
  const jarakTrailing = r ? (r.atrPct / 100) * r.harga * aturan.jarakTrailingAtr : null;
  if (selesai && hariBatasNormal > selesai) {
    return { masuk, hariCek, hariBatas: selesai, jarakTrailing, wajibJualAkhirLomba: true };
  }
  return { masuk, hariCek, hariBatas: hariBatasNormal, jarakTrailing };
}

// Tambah n hari bursa (Senin–Jumat; libur bursa tidak diketahui, jadi hasilnya perkiraan).
export function tambahHariBursa(tanggal, n) {
  const d = new Date(tanggal + 'T00:00:00Z');
  let sisa = n;
  while (sisa > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const w = d.getUTCDay();
    if (w !== 0 && w !== 6) sisa--;
  }
  return d.toISOString().slice(0, 10);
}

// Nilai satu posisi nyata dengan aturan gayanya. bar/ind: data harian saham; tanggalBar: ['YYYY-MM-DD'] sejajar
// dengan bar; kanalDi(i): kanal S/R di bar i. posisi: { tanggal, harga, sl? }.
// Hasil: { status: 'tahan' | 'jual' | 'menunggu', ... } — "jual" berarti aturan sudah menyuruh keluar.
export function evaluasiPosisi(bar, ind, tanggalBar, kanalDi, posisi, aturan = GAYA_TAHAN.tahan, selesai = null) {
  const iMasuk = tanggalBar.findIndex((t) => t >= posisi.tanggal);
  if (iMasuk < 0) return { status: 'menunggu', ket: 'Belum ada data harga sejak tanggal beli' };
  const iPutus = Math.max(0, iMasuk - 1);
  const r = iMasuk > 0 ? rencanaDi(bar, ind, iPutus, kanalDi(iPutus)) : null;
  const atr = ind.atr14[iPutus] ?? ind.atr14[iMasuk] ?? posisi.harga * 0.03;
  let slAwal = posisi.sl ?? r?.sl ?? Math.max(posisi.harga - 2 * atr, posisi.harga * 0.9);
  if (slAwal >= posisi.harga) slAwal = bulatFraksi(posisi.harga - atr); // beli jauh di bawah rencana
  const tp1ScaleOut = Math.max(bulatFraksi(posisi.harga + 1.2 * atr, 'bawah'), posisi.harga + fraksi(posisi.harga));
  const p = { masuk: posisi.harga, stop: slAwal, stopAwal: slAwal, atr, tp1ScaleOut, sudahTp1: false, hargaTp1: null, tertinggi: posisi.harga, hariDitahan: 0, lolosCek: false, keluarBesok: null };
  let keluar = null;
  for (let i = iMasuk; i < bar.length; i++) {
    const h = langkahPosisi(p, bar[i], { hariMasuk: i === iMasuk, akhirPekan: akhirPekanDi(tanggalBar, i), aturan });
    if (h) {
      keluar = { ...h, tanggal: tanggalBar[i] };
      break;
    }
    if (selesai && tanggalBar[i] >= selesai) {
      keluar = { harga: bar[i].c, alasan: 'akhir-lomba', tanggal: tanggalBar[i] };
      break;
    }
  }
  const akhir = bar.length - 1;
  const hariJualNormal = aturan.jualAkhirPekan ? tambahHariBursa(seninDari(tanggalBar[iMasuk]), 4) : null;
  const hariBatasNormal = !aturan.jualAkhirPekan ? tambahHariBursa(tanggalBar[iMasuk], aturan.maksHari - 1) : null;
  const dasar = {
    hargaKini: bar[akhir].c,
    tanggalKini: tanggalBar[akhir],
    hasilPct: ((bar[akhir].c - posisi.harga) / posisi.harga) * 100,
    slAwal: bulatFraksi(slAwal),
    stop: bulatFraksi(p.stop),
    stopNaik: p.stop > slAwal,
    tp1ScaleOut,
    sudahTp1: p.sudahTp1,
    tertinggi: p.tertinggi,
    hariDitahan: p.hariDitahan,
    atr,
    lolosCek: p.lolosCek,
    ...(aturan.jualAkhirPekan
      ? { hariJual: selesai && hariJualNormal > selesai ? selesai : hariJualNormal }
      : {
          hariCek: tambahHariBursa(tanggalBar[iMasuk], aturan.cekHari - 1),
          hariBatas: selesai && hariBatasNormal > selesai ? selesai : hariBatasNormal,
          wajibJualAkhirLomba: Boolean(selesai && hariBatasNormal > selesai),
        }),
  };
  if (keluar) return { ...dasar, status: 'jual', alasan: keluar.alasan, hargaKeluar: bulatFraksi(keluar.harga), tanggalKeluar: keluar.tanggal };
  if (p.keluarBesok) return { ...dasar, status: 'jual', alasan: p.keluarBesok, hargaKeluar: null, tanggalKeluar: null, besok: true };
  return { ...dasar, status: 'tahan' };
}

function ringkas(mingguHasil, filter = false) {
  const dipakai = mingguHasil.map((m) => (filter && m.pasarKuat === false ? { ...m, rataPilihan: 0, transaksi: [] } : m));
  const semuaTransaksi = dipakai.flatMap((m) => m.transaksi);
  const majemuk = (k) => dipakai.reduce((x, m) => x * (1 + (m[k] ?? 0)), 1) - 1;
  // Penurunan terdalam dari puncak (max drawdown) dan jarak kurva hasil saat ini dari puncaknya.
  let modal = 1;
  let puncak = 1;
  let terdalam = 0;
  for (const m of dipakai) {
    modal *= 1 + m.rataPilihan;
    puncak = Math.max(puncak, modal);
    terdalam = Math.min(terdalam, modal / puncak - 1);
  }
  return {
    turunTerdalam: terdalam,
    dariPuncak: modal / puncak - 1,
    jumlahMinggu: dipakai.length,
    mingguMasuk: dipakai.filter((m) => m.transaksi.length).length,
    rataPilihan: rata(dipakai.map((m) => m.rataPilihan)),
    rataSemua: rata(dipakai.map((m) => m.rataSemua ?? 0)),
    mingguUnggul: dipakai.filter((m) => m.rataPilihan > (m.rataSemua ?? 0)).length,
    jumlahTransaksi: semuaTransaksi.length,
    winRate: semuaTransaksi.length ? semuaTransaksi.filter((t) => t.hasil > 0).length / semuaTransaksi.length : null,
    kenaSl: semuaTransaksi.filter((t) => t.alasan === 'sl').length,
    majemukPilihan: majemuk('rataPilihan'),
    majemukSemua: majemuk('rataSemua'),
  };
}

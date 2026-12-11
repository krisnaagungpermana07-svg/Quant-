// Aturan screener: tiap sinyal punya bobot; skor = 50 + Σ bobot, dipotong ke 0–100.
// Semua aturan terlihat di sini supaya pengguna tahu persis kenapa sebuah aset naik ke atas daftar.

import { sma, ema, macd, frogInThePan } from './indikator.js';
import { fraksi, bulatFraksi } from './mingguan.js';

const potong = (v) => Math.max(0, Math.min(100, Math.round(v)));
const ada = (v) => typeof v === 'number' && Number.isFinite(v);

function rangkum(sinyal, { veto = (x) => x.bobot <= -8 } = {}) {
  const skor = potong(50 + sinyal.reduce((s, x) => s + x.bobot, 0));
  const risikoBesar = sinyal.some(veto);
  let status = 'netral';
  if (skor >= 70 && !risikoBesar) status = 'kandidat';
  else if (skor >= 62) status = 'pantau';
  else if (skor <= 40) status = 'berisiko';
  return { skor, status, sinyal: sinyal.sort((a, b) => Math.abs(b.bobot) - Math.abs(a.bobot)) };
}

export const STATUS = {
  kandidat: 'Kandidat beli',
  pantau: 'Layak dipantau',
  netral: 'Netral',
  berisiko: 'Berisiko',
};

// k: { p24h, p7d, p30d, volMcap, rsi4j, posisi7h, diAtasRata7h, funding, oiUbah24, whaleLong, whaleShort }
// funding dalam persen per 8 jam; oiUbah24 dalam persen; whale dalam USD.
export function nilaiKripto(k) {
  const s = [];
  const tambah = (kode, bobot, label, ket) => s.push({ kode, bobot, label, ket });

  if (k.p7d > 5 && k.p30d > 0 && k.diAtasRata7h) tambah('tren', 12, 'Tren naik', 'Naik 7 & 30 hari, harga di atas rata-rata 7 hari');
  else if (k.p7d < -10 && k.p30d < -10) tambah('turun', -8, 'Tren turun', 'Turun >10% dalam 7 dan 30 hari');
  if (k.posisi7h >= 0.97 && k.p24h > 0) tambah('breakout', 10, 'Tembus puncak 7 hari', 'Harga di 3% teratas rentang 7 hari dan naik hari ini');

  if (k.volMcap >= 0.25) tambah('vol', 8, 'Volume sangat aktif', 'Volume 24 jam ≥ 25% kapitalisasi pasar');
  else if (k.volMcap >= 0.1) tambah('vol', 4, 'Volume aktif', 'Volume 24 jam ≥ 10% kapitalisasi pasar');
  else if (ada(k.volMcap) && k.volMcap < 0.02) tambah('sepi', -4, 'Sepi transaksi', 'Volume 24 jam < 2% kapitalisasi pasar');

  // ada(): null < 30 bernilai true di JavaScript, jadi koin tanpa cukup data harus disaring dulu.
  if (ada(k.rsi4j) && k.rsi4j < 30) tambah('oversold', 8, 'Oversold', `RSI 4 jam ${k.rsi4j.toFixed(0)} (< 30): sering jadi titik pantul`);
  else if (ada(k.rsi4j) && k.rsi4j > 75) tambah('overbought', -10, 'Overbought', `RSI 4 jam ${k.rsi4j.toFixed(0)} (> 75): rawan koreksi`);

  if (ada(k.funding)) {
    if (k.funding < -0.005 && k.p7d > 0) tambah('squeeze', 10, 'Potensi short squeeze', 'Funding negatif (short membayar long) padahal harga naik');
    else if (k.funding > 0.03) tambah('funding', -10, 'Funding panas', 'Funding > 0,03%/8 jam: posisi long terlalu ramai');
  }
  if (ada(k.oiUbah24)) {
    if (k.oiUbah24 > 5 && k.p24h > 0) tambah('oi', 8, 'OI & harga naik', 'Open interest naik bersama harga: posisi baru masuk searah tren');
    else if (k.oiUbah24 > 5 && k.p24h < 0) tambah('oi', -6, 'Short menumpuk', 'Open interest naik saat harga turun');
    else if (k.oiUbah24 < -5 && k.p24h > 0) tambah('oi', 3, 'Short covering', 'Open interest turun saat harga naik: short menutup posisi');
  }
  const wl = k.whaleLong ?? 0;
  const ws = k.whaleShort ?? 0;
  if (wl >= 1e6 && wl >= 2 * ws) tambah('whale', 8, 'Whale net long', 'Posisi whale Hyperliquid mayoritas long');
  else if (ws >= 1e6 && ws >= 2 * wl) tambah('whale', -8, 'Whale net short', 'Posisi whale Hyperliquid mayoritas short');

  if (k.p30d < -30) tambah('diskon', 0, 'Turun >30% sebulan', 'Info: sudah jatuh dalam, pantau tanda pembalikan');
  return rangkum(s);
}

// s: { harga, ma50, ma200, tinggi52, ubah1h, volRasio, rsi, r1mg, r1b, r3b, per, pbv, eps, divYield, nilaiTransaksi, tutup?, ihsgR1b?, ihsgR3b? }
// divYield dalam persen; nilaiTransaksi = rata-rata nilai transaksi harian (Rp).
export function nilaiIdx(x) {
  const s = [];
  const tambah = (kode, bobot, label, ket) => s.push({ kode, bobot, label, ket });

  const tutup = Array.isArray(x.tutup) ? x.tutup.filter((v) => ada(v) && v > 0) : [];
  const s5 = tutup.length >= 10 ? sma(tutup, 5) : [];
  const s10 = tutup.length >= 10 ? sma(tutup, 10) : [];
  const e5 = tutup.length >= 10 ? ema(tutup, 5) : [];
  const e10 = tutup.length >= 10 ? ema(tutup, 10) : [];
  const ma20 = tutup.length >= 20 ? sma(tutup, 20).at(-1) : x.ma50;
  const fip = frogInThePan(tutup, 20);
  const m = tutup.length >= 35 ? macd(tutup, 12, 26, 9) : null;
  const mGaris = m ? m.garis.at(-1) : null;
  const mHist = m ? m.hist.at(-1) : null;
  const mHistPrev = m && m.hist.length >= 2 ? m.hist.at(-2) : null;
  const mHistPrev2 = m && m.hist.length >= 3 ? m.hist.at(-3) : null;
  const mHistPrev3 = m && m.hist.length >= 4 ? m.hist.at(-4) : null;
  const low15 = tutup.length >= 15 ? Math.min(...tutup.slice(-15)) : null;

  let vol20 = 0.022;
  let vol5 = 0.022;
  if (tutup.length >= 21) {
    const rets = [];
    for (let i = tutup.length - 20; i < tutup.length; i++) {
      rets.push(Math.abs(tutup[i] - tutup[i - 1]) / tutup[i - 1]);
    }
    vol20 = rets.reduce((a, b) => a + b, 0) / rets.length;
    vol5 = rets.slice(-5).reduce((a, b) => a + b, 0) / 5;
  }
  const estAtrPct = Math.max(1.2, Math.min(6.5, vol20 * 1.35 * 100));
  const c = ada(x.harga) && x.harga > 0 ? x.harga : 100;
  const a = (estAtrPct / 100) * c;

  const naikTren = Boolean(
    ada(x.harga) &&
      ada(x.ma50) &&
      x.harga > x.ma50 &&
      (!ada(x.ma200) || x.ma50 > x.ma200 || (x.harga > x.ma200 && ma20 > x.ma50)),
  );
  const dualMomentum = Boolean(
    naikTren &&
      ((ada(x.r1b) && x.r1b > (ada(x.ihsgR1b) ? x.ihsgR1b : 0)) ||
        (ada(x.r3b) && x.r3b > (ada(x.ihsgR3b) ? x.ihsgR3b + 3 : 3))),
  );
  const adaDistribusi = Boolean(ada(x.volRasio) && x.volRasio >= 1.8 && ada(x.ubah1h) && x.ubah1h < -1.5);
  const fipKontinu = Boolean(
    (tutup.length >= 6 ? fip.kontinu : ada(x.r1b) && x.r1b > 0 && (!ada(x.r1mg) || x.r1mg <= 12)) && !adaDistribusi,
  );
  const dekat52w = Boolean(ada(x.tinggi52) && x.tinggi52 > 0 && x.harga >= 0.84 * x.tinggi52);
  const volTerkendali = Boolean(vol5 <= 1.2 * vol20 && estAtrPct <= 5.5);
  const jmlFilter = [dualMomentum, fipKontinu, dekat52w, volTerkendali].filter(Boolean).length;

  const ruangMa50 = ada(x.ma50) && c > 0 ? (x.ma50 - c) / c : null;
  const isBottomReversal = Boolean(
    tutup.length >= 35 &&
      ada(x.ma50) &&
      c < x.ma50 &&
      ruangMa50 >= 0.08 &&
      low15 != null &&
      c >= low15 * 1.03 &&
      s5.at(-1) != null &&
      s10.at(-1) != null &&
      s5.at(-1) > s10.at(-1) &&
      (s5.at(-2) <= s10.at(-2) ||
        s5.at(-3) <= s10.at(-3) ||
        (e5.at(-1) >= e10.at(-1) * 0.98 && (e5.at(-2) < e10.at(-2) || e5.at(-3) < e10.at(-3)))) &&
      ma20 &&
      c >= ma20 * 0.945 &&
      c <= ma20 * 1.2 &&
      tutup.slice(-7, -1).some((v) => v < ma20) &&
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
      ada(x.rsi) &&
      x.rsi >= 38 &&
      x.rsi <= 55 &&
      tutup.at(-1) > tutup.at(-2) &&
      tutup.at(-2) > tutup.at(-3) &&
      !adaDistribusi,
  );

  const tinggi20 = tutup.length >= 10 ? Math.max(...tutup.slice(-20)) : x.tinggi52;
  const isPocketPivot = Boolean(
    naikTren &&
      ada(x.ubah1h) &&
      x.ubah1h > 0 &&
      ada(x.volRasio) &&
      x.volRasio >= 1.25 &&
      (!tinggi20 || x.harga >= 0.95 * tinggi20) &&
      (!ada(x.rsi) || (x.rsi >= 48 && x.rsi <= 75)),
  );
  const isMacdTurn = Boolean(
    naikTren &&
      (!ma20 || x.harga >= ma20 * 0.99) &&
      ((mGaris != null && mHist != null && mHistPrev != null && (mGaris >= 0 || mHist > 0) && mHist > mHistPrev) ||
        (ada(x.ubah1h) && x.ubah1h > 0 && ada(x.rsi) && x.rsi >= 48 && x.rsi <= 65)),
  );
  const isPullback = Boolean(
    naikTren &&
      ada(x.rsi) &&
      x.rsi >= 38 &&
      x.rsi <= 62 &&
      ((ma20 && Math.abs(x.harga - ma20) / x.harga <= 0.03) ||
        (ada(x.ma50) && Math.abs(x.harga - x.ma50) / x.harga <= 0.035)),
  );

  if (x.harga > x.ma50 && x.ma50 > x.ma200) tambah('uptrend', 12, 'Uptrend', 'Harga > MA50 > MA200');
  else if (isBottomReversal) {
    tambah('bottom-reversal', 18, 'Bottom Reversal (MA5/10 & MACD)', 'Golden Cross MA5/10 + Reclaim/Uji MA20 + Histogram MACD naik 4 hari dari dasar');
    tambah('reclaim-ma20', 6, 'Ruang Rebound ke MA50', `Potensi mean-reversion +${Math.round(ruangMa50 * 100)}% menuju MA50`);
    if (c >= ma20) tambah('tembus-ma20', 4, 'Reclaim MA20', 'Penutupan kembali menembus ke atas SMA 20 (Middle Bollinger)');
    if (x.ma50 < x.ma200) tambah('turnaround-bawah', -4, 'Fase Turnaround (< MA50)', 'Pembalikan awal dari bawah MA50: wajib disiplin Stop Loss di bawah MA10/Swing Low');
  } else if (x.harga < x.ma50 && x.ma50 < x.ma200) tambah('downtrend', -12, 'Downtrend', 'Harga < MA50 < MA200');
  if (x.ma50 > x.ma200 && x.ma50 / x.ma200 < 1.03 && x.harga > x.ma50) tambah('golden', 6, 'Baru golden cross', 'MA50 baru saja melewati MA200');
  if (x.tinggi52 && x.harga >= 0.97 * x.tinggi52) tambah('breakout', 8, 'Dekat puncak 52 minggu', 'Harga dalam 3% dari tertinggi setahun');

  if (isPocketPivot && jmlFilter >= 3) tambah('pocket-pivot', 10, 'Pocket Pivot Jurnal', 'Akumulasi volume di dekat puncak 20 hari dalam tren sehat');
  else if (isPullback && jmlFilter >= 3) tambah('pullback-ma', 8, 'Pullback Uptrend', 'Pantulan di dekat MA20/MA50 dengan RSI sehat');
  else if (isMacdTurn && jmlFilter >= 3) tambah('macd-turn', 6, 'MACD Bullish Turn', 'Momentum MACD menguat di atas MA20');

  if (dualMomentum && fipKontinu) {
    tambah('fip-kontinu', 8, 'Tren Kontinu (FIP)', `Naik bertahap mengalahkan indeks (${Math.round((fip.rasioHijau || 0.6) * 100)}% hari terjaga)`);
  } else if (dualMomentum) {
    tambah('dual-momentum', 5, 'Dual Momentum RS+', 'Kinerja bulanan/kuartalan mengungguli IHSG');
  }
  if (jmlFilter === 4) tambah('jurnal-5', 6, 'Lolos 4 Filter Jurnal', 'Dual Momentum + FIP + ≥84% Puncak 52W + Volatilitas Tenang');

  if (x.volRasio >= 2 && x.ubah1h > 0) tambah('akumulasi', 8, 'Volume melonjak, harga naik', `Volume ${x.volRasio.toFixed(1)}× rata-rata 3 bulan`);
  else if (x.volRasio >= 2 && x.ubah1h < 0) tambah('distribusi', -6, 'Volume melonjak, harga turun', 'Tanda distribusi/aksi jual besar');

  if (ada(x.rsi) && x.rsi < 30) tambah('oversold', 8, 'Oversold', `RSI 14 harian ${x.rsi.toFixed(0)} (< 30)`);
  else if (ada(x.rsi) && x.rsi > 75) tambah('overbought', -8, 'Overbought', `RSI 14 harian ${x.rsi.toFixed(0)} (> 75)`);
  if (x.r3b > 20) tambah('momentum', 4, 'Momentum 3 bulan', 'Naik >20% dalam 3 bulan');
  if (ada(x.r1mg) && x.r1mg > 10) tambah('lari', -6, 'Sudah naik >10% sepekan', 'Rawan ambil untung jangka pendek');

  if (ada(x.eps) && x.eps <= 0) tambah('rugi', -8, 'Rugi', 'EPS 12 bulan terakhir negatif');
  else if (x.per > 0 && x.per < 10 && x.pbv > 0 && x.pbv < 1.5) tambah('murah', 6, 'Valuasi murah', `PER ${x.per.toFixed(1)}× dan PBV ${x.pbv.toFixed(2)}×`);
  else if (x.per > 40) tambah('mahal', -4, 'PER tinggi', `PER ${x.per.toFixed(0)}×`);
  if (x.divYield >= 6) tambah('dividen', 5, 'Dividen tinggi', `Imbal hasil dividen ${x.divYield.toFixed(1)}%`);

  if (ada(x.nilaiTransaksi) && x.nilaiTransaksi < 5e9) tambah('illikuid', -10, 'Kurang likuid', 'Rata-rata transaksi < Rp5 miliar/hari: rawan digoreng dan sulit keluar');

  const hasilRangkum = rangkum(s, { veto: (x) => ['downtrend', 'illikuid', 'rugi'].includes(x.kode) });
  const slRaw = isBottomReversal && low15 != null ? Math.max(low15, c - 1.6 * a, c * 0.9) : Math.max(c - 2 * a, c * 0.92);
  const sl = Math.min(bulatFraksi(slRaw, 'bawah'), c - fraksi(c));
  const tp1ScaleOut = Math.max(bulatFraksi(c + (isBottomReversal ? 1.0 : 1.2) * a, 'bawah'), c + fraksi(c));
  const hargaBe = Math.max(bulatFraksi(c * 1.006, 'atas'), c + fraksi(c));
  const tp1Target = isBottomReversal && ada(x.ma50) ? Math.min(x.ma50, c + 2.5 * a) : c + 2.2 * a;
  const tp1 = Math.max(bulatFraksi(tp1Target, 'bawah'), tp1ScaleOut + fraksi(tp1ScaleOut));
  const tp2Target = isBottomReversal && ada(x.ma50) ? Math.max(x.ma50, c + 3.6 * a) : c + 3.6 * a;
  const tp2 = Math.max(bulatFraksi(tp2Target, 'bawah'), tp1 + fraksi(tp1));
  const maMid = isBottomReversal && s5.at(-1) && s10.at(-1) ? (s5.at(-1) + s10.at(-1)) / 2 : c - 0.6 * a;
  const areaBawah = bulatFraksi(Math.max(sl + 0.4 * a, isBottomReversal ? Math.max(maMid, c - 0.8 * a) : c - 0.6 * a), 'atas');
  const areaBeli = [Math.min(areaBawah, c), c];
  const rr = +((tp1 - c) / Math.max(1, c - sl)).toFixed(2);
  const risikoPct = +(((c - sl) / c) * 100).toFixed(2);
  const potensiPct = +(((tp1 - c) / c) * 100).toFixed(2);

  const likuid = !ada(x.nilaiTransaksi) || x.nilaiTransaksi >= 5e9;
  const tidakLari = !ada(x.r1mg) || x.r1mg <= 10;
  const pendekatan = [];
  if (likuid && tidakLari && !adaDistribusi && jmlFilter >= 3 && (isPocketPivot || (x.tinggi52 && x.harga >= 0.96 * x.tinggi52 && x.ubah1h > 0))) {
    pendekatan.push('sniper');
  }
  if (likuid && tidakLari && !adaDistribusi && jmlFilter === 4 && hasilRangkum.skor >= 65) {
    pendekatan.push('trend_rider');
  }
  if (likuid && tidakLari && !adaDistribusi && jmlFilter >= 3 && (isPullback || isMacdTurn)) {
    pendekatan.push('macd_pullback');
  }
  if ((!ada(x.nilaiTransaksi) || x.nilaiTransaksi >= 8e8) && isBottomReversal) {
    pendekatan.push('bottom_reversal');
  }

  return {
    ...hasilRangkum,
    pendekatan,
    jurnal: {
      dualMomentum,
      fipKontinu,
      dekat52w,
      volTerkendali,
      jmlFilter,
      rasioHijau: fip.rasioHijau,
      pendekatan,
      bottomReversal: isBottomReversal,
    },
    areaBeli,
    sl,
    tp1ScaleOut,
    hargaBe,
    tp1,
    tp2,
    rr,
    risikoPct,
    potensiPct,
    atrPct: +estAtrPct.toFixed(2),
  };
}

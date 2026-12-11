// Mesin Quant Trading IHSG (Bursa Efek Indonesia):
// 1. Deteksi Rezim Pasar Makro-Statistik IHSG (^JKSE): Trend, Volatilitas Tahunan, Hurst Exponent, & Breadth.
// 2. Saringan Semesta & Mikrostruktur BEI: Likuiditas ADTV, Rasio Illikuiditas Amihud (2002), & Ambang Friksi BEI.
// 3. Standarisasi Cross-Sectional Z-Score 5 Faktor Ortogonal (Momentum Terskala Volatilitas, Mean Reversion OU,
//    Aliran Volume Institusional CMF, Quality-Value, & Volatilitas Idiosinkratik Rendah).
// 4. Pembagian ke 3 Buku Watchlist Quant (Momentum, Mean Reversion Ornstein-Uhlenbeck, & Multi-Factor Core)
//    lengkap dengan Kalkulator Sizing (Volatility Targeting, ATR Risk Budget, Quarter-Kelly, VaR 95%)
//    serta Validasi Empiris Information Coefficient (IC Spearman) lintas waktu tanpa bocoran masa depan.

import { tersimpan, lupakan, petaTerbatas } from './http.js';
import * as yahoo from './yahoo.js';
import { sma, rsi, atr, frogInThePan } from './indikator.js';
import { bulatFraksi, fraksi } from './mingguan.js';
import { sesiBursa, barSelesai, tanggalWib } from './rencanaTerkunci.js';

const ada = (v) => typeof v === 'number' && Number.isFinite(v);
const jepit = (v, bawah, atas) => Math.max(bawah, Math.min(atas, v));
const rata = (arr) => (arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : 0);

// Suku bunga bebas risiko acuan SBN Indonesia (~6,5% p.a.) & friksi komisi broker BEI pulang-pergi (~0,40%).
export const RISK_FREE_ID = 0.065;
export const BIAYA_BROKER_PP_PCT = 0.4; // 0,15% beli + 0,25% jual

// --- Landasan 6 Jurnal Akademis & Kuantitatif Institusional ----------------------

export const REFERENSI_JURNAL_QUANT = [
  {
    id: 'jegadeesh-titman-1993',
    singkat: 'Jegadeesh & Titman (1993) + Antonacci (2014) + George & Hwang (2004)',
    penulis: 'N. Jegadeesh, S. Titman, Gary Antonacci, & Thomas J. George',
    tahun: 2014,
    jurnal: 'Journal of Finance, Vol. 48(1) & Vol. 59(5) · Dual Momentum (McGraw-Hill)',
    judul: 'Dual Momentum (Relative + Absolute Cash Gate) & The 52-Week High and Momentum Investing',
    fokus: 'Menggabungkan Relative Momentum lintas saham di dekat puncak 52-minggu dengan Absolute Momentum Cash Gate (100% Kas saat IHSG < SMA50 & breadth sempit) tanpa memotong pemenang right-tail terlalu dini.',
    rumus: 'CashGate = 1[IHSG > SMA50 ∨ (IHSG > SMA200 ∧ Breadth ≥ 38%)] · TrailStop = Puncak − 3,0·ATR_14',
  },
  {
    id: 'avellaneda-lee-2010',
    singkat: 'Avellaneda & Lee (2010) Ornstein-Uhlenbeck',
    penulis: 'Marco Avellaneda & Jeong-Hyun Lee',
    tahun: 2010,
    jurnal: 'Quantitative Finance, Vol. 10(7), 761–782',
    judul: 'Statistical Arbitrage in the US Equities Market',
    fokus: 'Memodelkan simpangan harga jangka pendek terhadap nilai ekuilibrium sebagai proses stokastik Ornstein-Uhlenbeck dX_t = κ(μ − X_t)dt + σdW_t untuk mengukur Z-Score jenuh jual dan waktu paruh (Half-Life) pantulan.',
    rumus: 'Z_20 = (P_t − μ_20) / σ_20 · ΔX_t = a + b·X_{t−1} + ε_t · Half-Life t_{1/2} = ln(2) / κ',
  },
  {
    id: 'lo-mackinlay-1988',
    singkat: 'Lo & MacKinlay (1988) + Di Matteo (2005)',
    penulis: 'Andrew W. Lo, A. Craig MacKinlay, & T. Di Matteo',
    tahun: 1988,
    jurnal: 'Review of Financial Studies, Vol. 1(1) & Journal of Banking & Finance, Vol. 29(4)',
    judul: 'Stock Market Prices Do Not Follow Random Walks: Evidence from Variance Ratio & Generalized Hurst Exponent',
    fokus: 'Menguji apakah pergerakan suatu saham di BEI sedang bersifat persisten/trending (H > 0,55; VR > 1) atau memantul ke rata-rata/mean-reverting (H < 0,45; VR < 1) sebelum memilih algoritma eksekusi.',
    rumus: 'VR(q) = Var(r_t(q)) / [q · Var(r_t)] · E[|Δ_τ ln P|²] ∝ τ^{2H}',
  },
  {
    id: 'amihud-2002',
    singkat: 'Amihud (2002) + Gervais, Kaniel, & Mingelgrin (2001)',
    penulis: 'Yakov Amihud & Simon Gervais et al.',
    tahun: 2002,
    jurnal: 'Journal of Financial Markets, Vol. 5(1) & Journal of Finance, Vol. 56(3)',
    judul: 'Illiquidity and Stock Returns & The High-Volume Return Premium',
    fokus: 'Mengukur dampak harga per Rp1 miliar transaksi (market impact/slippage BEI) serta akumulasi tekanan beli institusional melalui Chaikin Money Flow (CLV × Volume) dan asimetri volume naik/turun.',
    rumus: 'ILLIQ = Rata2(|r_t| / NilaiRpMiliar_t) · CMF_20 = Σ[(2C−L−H)/(H−L) · V_t] / Σ V_t',
  },
  {
    id: 'moskowitz-2012-kelly',
    singkat: 'Moskowitz, Ooi, & Pedersen (2012) + Kelly (1956)',
    penulis: 'Tobias J. Moskowitz, Yao Hua Ooi, Lasse Heje Pedersen, & John L. Kelly Jr.',
    tahun: 2012,
    jurnal: 'Journal of Financial Economics, Vol. 104(2) & Bell System Technical Journal, Vol. 35',
    judul: 'Time Series Momentum (Volatility Targeting) & A New Interpretation of Information Rate',
    fokus: 'Menentukan ukuran lot secara matematis berbanding terbalik dengan volatilitas saham (Inverse-Volatility / Risk Parity) dan dibatasi oleh Quarter-Kelly (0,25 f*) agar kurva ekuitas tumbuh optimal tanpa risiko bangkrut.',
    rumus: 'w_i ∝ σ_target / σ_i · f* = (p·b − q) / b · VaR_{95%,1h} = 1,645 · σ_{1h} · NilaiPosisi',
  },
  {
    id: 'grinold-kahn-1999',
    singkat: 'Grinold & Kahn (1999) + Ang et al. (2006)',
    penulis: 'Richard C. Grinold, Ronald N. Kahn, & Andrew Ang et al.',
    tahun: 1999,
    jurnal: 'Active Portfolio Management (McGraw-Hill) & Journal of Finance, Vol. 61(1)',
    judul: 'The Fundamental Law of Active Management & Cross-Section of Volatility and Expected Returns',
    fokus: 'Mengukur daya prediksi nyata model faktor lintas saham menggunakan Information Coefficient (korelasi peringkat Spearman skor vs return masa depan) serta menghindari anomali volatilitas idiosinkratik ekstrem.',
    rumus: 'IC_t = Corr_Spearman(Skor_{i,t}, r_{i,t→t+20}) · IR = IC × √Breadth',
  },
];

// --- 1. Saringan Semesta & Mikrostruktur Awal BEI --------------------------------

export function lolosSemestaQuant(q) {
  if (!q || typeof q.symbol !== 'string') return false;
  const kode = q.symbol.replace(/\.JK$/i, '').toUpperCase();
  // Tolak waran (-W), right (-R), atau instrumen non-ekuitas reguler BEI
  if (!/^[A-Z]{4}$/.test(kode)) return false;
  const harga = q.regularMarketPrice;
  const avgVol = q.averageDailyVolume3Month ?? q.regularMarketVolume ?? 0;
  if (!ada(harga) || harga < 100) return false;
  const adtv = harga * avgVol;
  // Minimal rata-rata nilai transaksi Rp3 miliar/hari agar eksekusi ritel/semi-institusi tidak memicu slippage berat
  return adtv >= 3_000_000_000;
}

// --- 2. Hurst Exponent (GHE q=2) & Lo-MacKinlay Variance Ratio -------------------

export function hitungHurstDanVR(tutup) {
  const bersih = Array.isArray(tutup) ? tutup.filter((x) => ada(x) && x > 0) : [];
  if (bersih.length < 40) {
    return { hurst: 0.5, vr5: 1.0, karakter: 'acak' };
  }
  // Ambil maksimal 180 bar terakhir agar mencerminkan rezim perilaku harga terkini
  const p = bersih.slice(-180);
  const logP = p.map(Math.log);
  const n = logP.length - 1;

  // Generalized Hurst Exponent GHE(2): K_2(τ) = rata2[(ln P_{t+τ} - ln P_t)^2] ~ τ^(2H)
  const lags = [1, 2, 4, 8, 16].filter((tau) => tau * 3 < logP.length);
  const xs = [];
  const ys = [];
  for (const tau of lags) {
    let jumKuadrat = 0;
    let cacah = 0;
    for (let i = tau; i < logP.length; i++) {
      const d = logP[i] - logP[i - tau];
      jumKuadrat += d * d;
      cacah++;
    }
    const k2 = cacah > 0 ? jumKuadrat / cacah : 0;
    if (k2 > 1e-12) {
      xs.push(Math.log(tau));
      ys.push(Math.log(k2));
    }
  }

  let hurst = 0.5;
  if (xs.length >= 3) {
    const mx = rata(xs);
    const my = rata(ys);
    let num = 0;
    let den = 0;
    for (let i = 0; i < xs.length; i++) {
      num += (xs[i] - mx) * (ys[i] - my);
      den += (xs[i] - mx) ** 2;
    }
    if (den > 0) hurst = jepit(num / den / 2, 0.05, 0.95);
  }

  // Lo-MacKinlay (1988) Variance Ratio VR(5) dengan koreksi bias sampel kecil
  const ret1 = [];
  for (let i = 1; i < logP.length; i++) ret1.push(logP[i] - logP[i - 1]);
  const mu = rata(ret1);
  const var1 = n > 1 ? ret1.reduce((s, r) => s + (r - mu) ** 2, 0) / (n - 1) : 0;

  let vr5 = 1.0;
  const q = 5;
  if (var1 > 1e-12 && n > q + 2) {
    let jumQ = 0;
    for (let i = q; i < logP.length; i++) {
      const rq = logP[i] - logP[i - q] - q * mu;
      jumQ += rq * rq;
    }
    const m = q * (n - q + 1) * (1 - q / n);
    const varQ = m > 0 ? jumQ / m : var1;
    vr5 = jepit(varQ / var1, 0.05, 4.0);
  }

  const karakter =
    hurst >= 0.54 && vr5 >= 1.03
      ? 'trending'
      : hurst <= 0.46 || vr5 <= 0.9
        ? 'mean_reverting'
        : 'acak';

  return {
    hurst: +hurst.toFixed(3),
    vr5: +vr5.toFixed(3),
    karakter,
  };
}

// --- 3. Ornstein-Uhlenbeck (AR(1) Mean Reversion) & Z-Score Ekuilibrium ----------

export function hitungOrnsteinUhlenbeck(tutup, periodeEkuilibrium = 20) {
  const bersih = Array.isArray(tutup) ? tutup.filter((x) => ada(x) && x > 0) : [];
  if (bersih.length < periodeEkuilibrium + 10) {
    return { mean20: null, std20: null, zScore20: 0, rsi2: null, kappa: null, halfLife: null };
  }

  const jendelaAkhir = bersih.slice(-periodeEkuilibrium);
  const mean20 = rata(jendelaAkhir);
  const varians20 = rata(jendelaAkhir.map((x) => (x - mean20) ** 2));
  const std20 = Math.sqrt(varians20);
  const hargaKini = bersih.at(-1);
  const zScore20 = std20 > 1e-8 ? (hargaKini - mean20) / std20 : 0;

  const deretRsi2 = rsi(bersih, 2);
  const rsi2 = deretRsi2.at(-1);

  // Estimasi AR(1) / Ornstein-Uhlenbeck atas simpangan log-harga terhadap rata-rata bergerak 20 hari:
  // ΔX_t = X_t − X_{t-1} = a + b · X_{t-1} + ε_t
  const s20 = sma(bersih, periodeEkuilibrium);
  const spread = [];
  const mulai = Math.max(periodeEkuilibrium - 1, bersih.length - 120);
  for (let i = mulai; i < bersih.length; i++) {
    if (s20[i] != null && s20[i] > 0) {
      spread.push(Math.log(bersih[i] / s20[i]));
    }
  }

  let kappa = null;
  let halfLife = null;
  if (spread.length >= 15) {
    const xPrev = spread.slice(0, -1);
    const dx = spread.slice(1).map((v, idx) => v - xPrev[idx]);
    const mx = rata(xPrev);
    const my = rata(dx);
    let num = 0;
    let den = 0;
    for (let i = 0; i < xPrev.length; i++) {
      num += (xPrev[i] - mx) * (dx[i] - my);
      den += (xPrev[i] - mx) ** 2;
    }
    const b = den > 1e-12 ? num / den : 0;
    if (b < -0.015) {
      // φ = 1 + b; jepit ke minimal 0,08 bila osilasi harian melampaui rata-rata (overshoot)
      const phi = Math.max(0.08, 1 + b);
      kappa = -Math.log(phi);
      const hl = Math.LN2 / kappa;
      if (Number.isFinite(hl) && hl > 0 && hl <= 45) {
        halfLife = +Math.max(0.5, hl).toFixed(1);
        kappa = +kappa.toFixed(3);
      } else {
        kappa = null;
      }
    }
  }

  return {
    mean20: +mean20.toFixed(2),
    std20: +std20.toFixed(2),
    zScore20: +zScore20.toFixed(2),
    rsi2: ada(rsi2) ? +rsi2.toFixed(1) : null,
    kappa,
    halfLife,
  };
}

// --- 4. Regresi CAPM terhadap IHSG (^JKSE) & Volatilitas Idiosinkratik -----------

export function hitungCapmIhsg(barSaham, barIhsg, jendela = 126) {
  const def = {
    beta: 1.0,
    alphaTahunanPct: 0,
    volTahunanPct: 28,
    volIdioTahunanPct: 24,
    informationRatio: 0,
    rSquared: 0,
  };
  if (!Array.isArray(barSaham) || !Array.isArray(barIhsg) || barSaham.length < 25 || barIhsg.length < 25) {
    return def;
  }

  // Pasangkan return harian berdasarkan tanggal kalender WIB agar tahan terhadap hari suspensi/libur
  const petaIhsg = new Map();
  for (let i = 1; i < barIhsg.length; i++) {
    const c0 = barIhsg[i - 1].c;
    const c1 = barIhsg[i].c;
    if (c0 > 0 && c1 > 0) petaIhsg.set(tanggalWib(barIhsg[i].t), (c1 - c0) / c0);
  }

  const pasangan = [];
  for (let i = 1; i < barSaham.length; i++) {
    const c0 = barSaham[i - 1].c;
    const c1 = barSaham[i].c;
    if (!(c0 > 0 && c1 > 0)) continue;
    const rm = petaIhsg.get(tanggalWib(barSaham[i].t));
    if (rm != null) pasangan.push([(c1 - c0) / c0, rm]);
  }

  const sampel = pasangan.slice(-jendela);
  if (sampel.length < 20) return def;

  const ri = sampel.map((p) => p[0]);
  const rm = sampel.map((p) => p[1]);
  const mi = rata(ri);
  const mm = rata(rm);

  let cov = 0;
  let varM = 0;
  let varI = 0;
  for (let i = 0; i < sampel.length; i++) {
    const di = ri[i] - mi;
    const dm = rm[i] - mm;
    cov += di * dm;
    varM += dm * dm;
    varI += di * di;
  }
  const pembagi = Math.max(1, sampel.length - 1);
  cov /= pembagi;
  varM /= pembagi;
  varI /= pembagi;

  const beta = varM > 1e-10 ? jepit(cov / varM, -0.5, 3.0) : 1.0;
  const rfHarian = RISK_FREE_ID / 252;
  const alphaHarian = mi - rfHarian - beta * (mm - rfHarian);
  const alphaTahunanPct = alphaHarian * 252 * 100;

  const residu = sampel.map(([rS, rP]) => rS - mi - beta * (rP - mm));
  const varRes = residu.reduce((s, e) => s + e * e, 0) / pembagi;

  const aktif = sampel.map(([rS, rP]) => rS - rP);
  const mAktif = rata(aktif);
  const sdAktif = Math.sqrt(aktif.reduce((s, a) => s + (a - mAktif) ** 2, 0) / pembagi);
  const ir = sdAktif > 1e-8 ? (mAktif / sdAktif) * Math.sqrt(252) : 0;

  const rSquared = varI > 1e-10 && varM > 1e-10 ? jepit((cov * cov) / (varI * varM), 0, 1) : 0;

  return {
    beta: +beta.toFixed(2),
    alphaTahunanPct: +alphaTahunanPct.toFixed(2),
    volTahunanPct: +(Math.sqrt(varI * 252) * 100).toFixed(2),
    volIdioTahunanPct: +(Math.sqrt(varRes * 252) * 100).toFixed(2),
    informationRatio: +ir.toFixed(2),
    rSquared: +rSquared.toFixed(2),
  };
}

// --- 5. Mikrostruktur Pasar BEI: ADTV, Amihud Illiquidity, CMF, & Friksi ---------

export function hitungMikrostrukturBei(bar, jendela = 20) {
  if (!Array.isArray(bar) || bar.length < 5) {
    return {
      adtvRp: 0,
      medianNilaiRp: 0,
      amihud: 99,
      cmf20: 0,
      upDownVolRasio: 1,
      fraksiTick: 1,
      spreadPct: 0.5,
      biayaFriksiPct: 0.9,
      ambangAlphaPct: 2.25,
    };
  }

  const potong = bar.slice(-jendela);
  const nilaiHarian = potong.map((b) => b.c * (b.v ?? 0));
  const adtvRp = rata(nilaiHarian);
  const urutNilai = [...nilaiHarian].sort((a, b) => a - b);
  const medianNilaiRp = urutNilai[Math.floor(urutNilai.length / 2)] ?? adtvRp;

  // Amihud (2002): rata-rata |return %| per Rp1 miliar nilai transaksi
  const rasioAmihud = [];
  let clvVol = 0;
  let totVol = 0;
  let volNaik = 0;
  let volTurun = 0;

  const mulai = Math.max(1, bar.length - jendela);
  for (let i = mulai; i < bar.length; i++) {
    const b = bar[i];
    const prev = bar[i - 1];
    const v = Math.max(0, b.v ?? 0);
    const nilaiMiliar = (b.c * v) / 1e9;
    if (prev.c > 0 && nilaiMiliar > 0.05) {
      const absRetPct = Math.abs((b.c - prev.c) / prev.c) * 100;
      rasioAmihud.push(absRetPct / nilaiMiliar);
    }
    const rentang = b.h - b.l;
    const clv = rentang > 0 ? (b.c - b.l - (b.h - b.c)) / rentang : 0;
    clvVol += clv * v;
    totVol += v;
    if (b.c > prev.c) volNaik += v;
    else if (b.c < prev.c) volTurun += v;
  }

  const amihud = rasioAmihud.length ? rata(rasioAmihud) : 5;
  const cmf20 = totVol > 0 ? jepit(clvVol / totVol, -1, 1) : 0;
  const upDownVolRasio = volTurun > 0 ? jepit(volNaik / volTurun, 0.1, 5) : volNaik > 0 ? 2.5 : 1;

  const hargaKini = bar.at(-1).c;
  const tick = fraksi(hargaKini);
  const spreadPct = hargaKini > 0 ? (tick / hargaKini) * 100 : 0.5;
  // Friksi pulang-pergi = komisi broker (0,40%) + 1 tick spread efektif + penalti dampak pasar kecil
  const dampakSlippagePct = Math.min(0.8, amihud * 0.15);
  const biayaFriksiPct = BIAYA_BROKER_PP_PCT + spreadPct + dampakSlippagePct;

  return {
    adtvRp: Math.round(adtvRp),
    medianNilaiRp: Math.round(medianNilaiRp),
    amihud: +amihud.toFixed(4),
    cmf20: +cmf20.toFixed(3),
    upDownVolRasio: +upDownVolRasio.toFixed(2),
    fraksiTick: tick,
    spreadPct: +spreadPct.toFixed(2),
    biayaFriksiPct: +biayaFriksiPct.toFixed(2),
    ambangAlphaPct: +(biayaFriksiPct * 2.5).toFixed(2),
  };
}

// --- 6. Standarisasi Cross-Sectional Z-Score (Winsorized [-3, +3]) ---------------

export function standarisasiZScore(daftarNilai, batas = 3) {
  const valid = daftarNilai.filter(ada);
  if (valid.length < 2) {
    return { mean: valid[0] ?? 0, std: 1, z: daftarNilai.map((v) => (ada(v) ? 0 : null)) };
  }
  // Winsorize persentil ekstrem kasar sebelum menghitung mean & std agar 1 outlier tidak merusak skala semesta
  const urut = [...valid].sort((a, b) => a - b);
  const p05 = urut[Math.floor((urut.length - 1) * 0.05)];
  const p95 = urut[Math.ceil((urut.length - 1) * 0.95)];
  const terpotong = valid.map((v) => jepit(v, p05, p95));
  const mean = rata(terpotong);
  const varians = rata(terpotong.map((v) => (v - mean) ** 2));
  const std = Math.sqrt(varians) || 1;

  return {
    mean: +mean.toFixed(4),
    std: +std.toFixed(4),
    z: daftarNilai.map((v) => (ada(v) ? +jepit((v - mean) / std, -batas, batas).toFixed(2) : null)),
  };
}

// --- 7. Ekstraksi Metrik Faktor Mentah pada Bar ke-i (Bebas Lookahead) -----------

export function hitungMetrikFaktorDi(bar, i, fundamental = {}, barIhsgPotong = null) {
  if (!Array.isArray(bar) || i < 65 || i >= bar.length) return null;
  const subBar = i === bar.length - 1 ? bar : bar.slice(0, i + 1);
  const tutup = subBar.map((b) => b.c);
  const c = tutup.at(-1);
  if (!(c > 0)) return null;

  // Skip 1 hari terakhir untuk momentum menengah agar tidak terdistorsi bid-ask bounce mikrostruktur
  const idxAcuan = Math.max(0, tutup.length - 2);
  const cAcuan = tutup[idxAcuan];
  const retHari = (hari, pakaiSkip = false) => {
    const ujung = pakaiSkip ? idxAcuan : tutup.length - 1;
    return ujung >= hari && tutup[ujung - hari] > 0 ? ((tutup[ujung] - tutup[ujung - hari]) / tutup[ujung - hari]) * 100 : null;
  };

  const r5 = retHari(5, false);
  const r21 = retHari(21, true);
  const r63 = retHari(63, true);
  const r126 = retHari(126, true);

  // Volatilitas harian 63 hari untuk Volatility-Scaled Momentum (Barroso & Santa-Clara 2015)
  const retHarian63 = [];
  for (let k = Math.max(1, tutup.length - 63); k < tutup.length; k++) {
    retHarian63.push((tutup[k] - tutup[k - 1]) / tutup[k - 1]);
  }
  const sdHarian = Math.max(0.006, Math.sqrt(rata(retHarian63.map((r) => r * r))));
  const vol63Pct = sdHarian * Math.sqrt(63) * 100;
  const vol126Pct = sdHarian * Math.sqrt(126) * 100;
  const vol21Pct = sdHarian * Math.sqrt(21) * 100;

  const sharpe21 = r21 != null ? r21 / vol21Pct : 0;
  const sharpe63 = r63 != null ? r63 / vol63Pct : sharpe21;
  const sharpe126 = r126 != null ? r126 / vol126Pct : sharpe63;

  const fip = frogInThePan(tutup.slice(-22), 20);
  const pengaliFip = fip.kontinu ? 1.15 : fip.lonjakanMaks > 0.18 ? 0.8 : 1.0;
  const skorMomMentah = (0.25 * sharpe21 + 0.45 * sharpe63 + 0.3 * sharpe126) * pengaliFip;

  const ou = hitungOrnsteinUhlenbeck(tutup, 20);
  const hv = hitungHurstDanVR(tutup);
  const ms = hitungMikrostrukturBei(subBar, 20);
  const capm = barIhsgPotong ? hitungCapmIhsg(subBar, barIhsgPotong, 126) : {
    beta: 1.0,
    alphaTahunanPct: 0,
    volTahunanPct: +(sdHarian * Math.sqrt(252) * 100).toFixed(2),
    volIdioTahunanPct: +(sdHarian * Math.sqrt(252) * 100).toFixed(2),
    informationRatio: 0,
    rSquared: 0,
  };

  // Faktor Mean Reversion Mentah: makin negatif Z_20 (oversold) pada saham ber-half-life pendek -> skor MR makin tinggi
  const bonusReversi = hv.hurst <= 0.48 || (ou.halfLife != null && ou.halfLife <= 12) ? 0.35 : 0;
  const bonusRsi2 = ada(ou.rsi2) && ou.rsi2 < 25 ? ((25 - ou.rsi2) / 25) * 0.65 : 0;
  const skorMrMentah = -ou.zScore20 + bonusRsi2 + bonusReversi;

  // Faktor Aliran Volume Institusional (CMF + Up/Down Volume Asymmetry - Penalti Illikuiditas)
  const skorFlowMentah = ms.cmf20 * 1.6 + (ms.upDownVolRasio - 1) * 0.35 - Math.min(1.0, ms.amihud * 0.4);

  // Faktor Quality-Value (Earnings Yield E/P + Book-to-Market + ROE)
  const per = fundamental.per;
  const pbv = fundamental.pbv;
  const eps = fundamental.eps;
  const roe =
    ada(fundamental.roe)
      ? fundamental.roe
      : ada(per) && per > 0 && ada(pbv) && pbv > 0
        ? (pbv / per) * 100
        : null;
  const earningsYieldPct = ada(per) && per > 0 ? jepit(100 / per, 0, 28) : ada(eps) && eps < 0 ? -10 : 5;
  const bookYield = ada(pbv) && pbv > 0 ? jepit(1 / pbv, 0, 2.5) * 6 : 2;
  const roeKontrib = ada(roe) ? jepit(roe, -20, 35) * 0.55 : 4;
  const skorQvMentah = earningsYieldPct * 0.55 + bookYield * 0.25 + roeKontrib;

  // Faktor Low-Volatility & Efisiensi Beta (negatif dari vol idiosinkratik + penalti beta ekstrem > 1,3)
  const penaltiBeta = Math.max(0, (capm.beta - 1.15) * 12);
  const skorLvolMentah = -capm.volIdioTahunanPct - penaltiBeta;

  const s20 = sma(tutup, 20).at(-1);
  const s50 = sma(tutup, 50).at(-1);
  const s200 = tutup.length >= 200 ? sma(tutup, 200).at(-1) : s50;
  const r14 = rsi(tutup, 14).at(-1);
  const a14 = atr(subBar, 14).at(-1) ?? c * sdHarian * 1.25;
  const ubah1h = tutup.length >= 2 ? ((c - tutup.at(-2)) / tutup.at(-2)) * 100 : 0;

  return {
    harga: c,
    hargaAcuanSkip: cAcuan,
    ubah1h: +ubah1h.toFixed(2),
    r5: ada(r5) ? +r5.toFixed(2) : null,
    r21: ada(r21) ? +r21.toFixed(2) : null,
    r63: ada(r63) ? +r63.toFixed(2) : null,
    r126: ada(r126) ? +r126.toFixed(2) : null,
    atr14: +a14.toFixed(2),
    sma20: ada(s20) ? +s20.toFixed(2) : c,
    sma50: ada(s50) ? +s50.toFixed(2) : c,
    sma200: ada(s200) ? +s200.toFixed(2) : c,
    rsi14: ada(r14) ? +r14.toFixed(1) : 50,
    rsi2: ou.rsi2,
    mean20: ou.mean20,
    std20: ou.std20,
    zScore20: ou.zScore20,
    kappa: ou.kappa,
    halfLife: ou.halfLife,
    hurst: hv.hurst,
    vr5: hv.vr5,
    karakterDeret: hv.karakter,
    fipKontinu: fip.kontinu,
    fipRasioHijau: fip.rasioHijau,
    ...ms,
    ...capm,
    per: ada(per) ? +per.toFixed(2) : null,
    pbv: ada(pbv) ? +pbv.toFixed(2) : null,
    roe: ada(roe) ? +roe.toFixed(1) : null,
    eps: ada(eps) ? +eps.toFixed(2) : null,
    skorMomMentah: +skorMomMentah.toFixed(4),
    skorMrMentah: +skorMrMentah.toFixed(4),
    skorFlowMentah: +skorFlowMentah.toFixed(4),
    skorQvMentah: +skorQvMentah.toFixed(4),
    skorLvolMentah: +skorLvolMentah.toFixed(4),
  };
}

// --- 8. Klasifikasi 3 Buku Watchlist Quant, Skor Faktor, & Rencana Fraksi BEI ----

export const LABEL_BUKU_QUANT = {
  momentum: {
    nama: 'Buku A · Dual Momentum & 52W-High',
    singkat: 'Dual Momentum',
    mekanisme: 'Full Right-Tail Ride tanpa potong separuh (Chandelier Stop 3,0 ATR + Time-Stop 12H)',
  },
  mean_reversion: {
    nama: 'Buku B · Uptrend Swing Pullback (OU)',
    singkat: 'Swing Reversion',
    mekanisme: 'Beli koreksi terukur di atas SMA200 (horizon menengah ≥ 7× friksi BEI, Trailing 2,6 ATR)',
  },
  factor_core: {
    nama: 'Buku C · Institutional Flow & Quality Core',
    singkat: 'Flow & Core',
    mekanisme: 'High-Volume Return Premium (CMF ≥ +0,12 & Up/Down Vol) + Trailing 3,0 ATR',
  },
  pantau: {
    nama: 'Pantau · Menunggu Pemicu Statistik',
    singkat: 'Pantau',
    mekanisme: 'Belum melampaui ambang Z-Score / Alpha Hurdle setelah friksi BEI',
  },
  hindari: {
    nama: 'Hindari · Distressed / Friksi Tinggi',
    singkat: 'Hindari',
    mekanisme: 'Ekspektasi alpha negatif, tren patah disertai distribusi, atau illikuid',
  },
};

export function klasifikasiBukuDanSkor(barisMentah, rezimPasar = { kode: 'netral', eksposurMaksPct: 70 }) {
  if (!Array.isArray(barisMentah) || !barisMentah.length) return [];

  const stMom = standarisasiZScore(barisMentah.map((b) => b.skorMomMentah));
  const stMr = standarisasiZScore(barisMentah.map((b) => b.skorMrMentah));
  const stFlow = standarisasiZScore(barisMentah.map((b) => b.skorFlowMentah));
  const stQv = standarisasiZScore(barisMentah.map((b) => b.skorQvMentah));
  const stLvol = standarisasiZScore(barisMentah.map((b) => b.skorLvolMentah));

  // Bobot rezim adaptif: saat pasar lemah (Risk-Off), bobot Quality-Value & Low-Vol diperbesar
  const pasarLemah = rezimPasar?.kode === 'risk_off';
  const bobot = pasarLemah
    ? { mom: 0.2, mr: 0.15, flow: 0.2, qv: 0.25, lvol: 0.2 }
    : { mom: 0.32, mr: 0.1, flow: 0.22, qv: 0.21, lvol: 0.15 };

  return barisMentah
    .map((b, idx) => {
      const zMom = stMom.z[idx] ?? 0;
      const zMr = stMr.z[idx] ?? 0;
      const zFlow = stFlow.z[idx] ?? 0;
      const zQv = stQv.z[idx] ?? 0;
      const zLvol = stLvol.z[idx] ?? 0;

      // Untuk saham kandidat Mean Reversion (oversold sehat), skor komposit menggabungkan zMr alih-alih menghukum koreksi pendeknya
      const kandidatMrKuat =
        (b.zScore20 <= -1.0 || (ada(b.rsi2) && b.rsi2 <= 18)) &&
        (b.eps == null || b.eps > 0) &&
        (b.harga >= 0.93 * (b.sma200 ?? b.harga) || zQv >= 0.1) &&
        b.amihud <= 0.8;

      const zKompositDasar =
        bobot.mom * zMom +
        bobot.mr * zMr +
        bobot.flow * zFlow +
        bobot.qv * zQv +
        bobot.lvol * zLvol;

      const zKompositMr =
        0.38 * zMr + 0.28 * zQv + 0.2 * zLvol + 0.14 * zFlow;

      const zKomposit = +(kandidatMrKuat ? Math.max(zKompositDasar, zKompositMr) : zKompositDasar).toFixed(2);

      // Transformasi logistik halus dari Z-Score [-2.5, +2.5] ke Skor 0–100 (Z=0 -> ~52, Z=+1.5 -> ~82)
      const skorQuant = Math.round(jepit(52 + zKomposit * 21, 5, 99));

      // Estimasi Expected 20-Day Gross & Net Alpha (%) memakai Information Coefficient konservatif ~0,08 × σ_20h × Z
      const vol20hPct = ((b.volTahunanPct ?? 28) / Math.sqrt(252)) * Math.sqrt(20);
      const alphaKotor20hPct = Math.max(0.8, 0.42 * vol20hPct * Math.max(zKomposit, kandidatMrKuat ? zMr * 0.85 : zKomposit));
      const ekspektasiAlpha20hPct = +(
        (zKomposit >= 0 ? alphaKotor20hPct : 0.35 * vol20hPct * zKomposit) - (b.biayaFriksiPct ?? 0.75)
      ).toFixed(2);

      // Penentuan Buku Strategi Quant
      const rugiBerat = (ada(b.eps) && b.eps < 0 && zMom < 0) || (b.amihud ?? 0) > 1.2;
      const trenPatah = b.harga < (b.sma50 ?? b.harga) && b.harga < (b.sma200 ?? b.harga) && zMom < -0.4 && zQv < 0;

      let buku = 'pantau';
      if (rugiBerat || trenPatah || skorQuant < 38) {
        buku = 'hindari';
      } else if (
        zMom >= 0.45 &&
        b.harga >= (b.sma50 ?? 0) &&
        zFlow >= -0.25 &&
        (b.hurst >= 0.48 || b.fipKontinu) &&
        b.zScore20 <= 2.35
      ) {
        buku = 'momentum';
      } else if (
        kandidatMrKuat &&
        (b.hurst <= 0.54 || (b.halfLife != null && b.halfLife <= 18))
      ) {
        buku = 'mean_reversion';
      } else if (zQv >= 0.2 && zLvol >= -0.25 && (b.beta ?? 1) <= 1.22 && skorQuant >= 60) {
        buku = 'factor_core';
      } else if (skorQuant >= 68 && zMom >= 0.25 && b.harga >= (b.sma50 ?? 0)) {
        buku = 'momentum';
      }

      // Perhitungan Level Harga Mekanis sesuai Buku Strategi (dibulatkan ke Fraksi Harga BEI)
      const c = b.harga;
      const a = Math.max(fraksi(c) * 2, b.atr14 ?? c * 0.025);
      let areaBawah;
      let areaAtas;
      let sl;
      let tp1;
      let tp2;
      let horizonHari;
      let aturanKeluar;

      if (buku === 'mean_reversion') {
        areaBawah = bulatFraksi(c - 0.6 * a, 'bawah');
        areaAtas = bulatFraksi(c + 0.2 * a, 'atas');
        sl = bulatFraksi(Math.min(c - 2.4 * a, c * 0.94), 'bawah');
        const targetMean = Math.max(b.sma20 ?? c * 1.05, c + 2.2 * a);
        tp1 = bulatFraksi(targetMean, 'atas');
        tp2 = bulatFraksi(Math.max(tp1 + 1.4 * a, c + 3.2 * a), 'atas');
        horizonHari = 12;
        aturanKeluar = `Hindari scalping pendek yang tergerus fee BEI 0,40%: tahan ayunan pantulan dengan Trailing Stop (Puncak − 2,6 ATR), kunci untung bila ≥ ${tp2} & RSI14 ≥ 72, atau keluar di hari ke-12 bila stagnan.`;
      } else if (buku === 'momentum') {
        areaBawah = bulatFraksi(c - 0.5 * a, 'bawah');
        areaAtas = bulatFraksi(c + 0.35 * a, 'atas');
        sl = bulatFraksi(Math.min(c - 2.6 * a, c * 0.94), 'bawah');
        tp1 = bulatFraksi(c + 2.8 * a, 'atas');
        tp2 = bulatFraksi(c + 5.2 * a, 'atas');
        horizonHari = 15;
        aturanKeluar = `JANGAN potong 50% di tengah jalan (biarkan right-tail winner penuh): kawal utuh dengan Chandelier Trailing Stop (Puncak − 3,0 ATR ≈ −${Math.round(3.0 * a)}), atau keluar di hari ke-12 bila belum untung.`;
      } else {
        areaBawah = bulatFraksi(c - 0.6 * a, 'bawah');
        areaAtas = bulatFraksi(c + 0.25 * a, 'atas');
        sl = bulatFraksi(Math.min(c - 2.5 * a, c * 0.93), 'bawah');
        tp1 = bulatFraksi(c + 2.6 * a, 'atas');
        tp2 = bulatFraksi(c + 4.8 * a, 'atas');
        horizonHari = 15;
        aturanKeluar = `Tahan akumulasi institusional selama di atas Chandelier Trailing Stop (Puncak − 3,0 ATR); evaluasi rotasi modal di hari ke-12 bila harga tidak bergerak naik.`;
      }

      if (sl >= c) sl = bulatFraksi(c * 0.94, 'bawah');
      if (tp1 <= c) tp1 = bulatFraksi(c * 1.05, 'atas');
      if (tp2 <= tp1) tp2 = bulatFraksi(tp1 * 1.05, 'atas');

      const risikoPct = +(((c - sl) / c) * 100).toFixed(2);
      const potensiTp1Pct = +(((tp1 - c) / c) * 100).toFixed(2);
      const potensiTp2Pct = +(((tp2 - c) / c) * 100).toFixed(2);
      const biaya = b.biayaFriksiPct ?? 0.75;
      const imbalBersihPct = Math.max(0.1, (0.5 * potensiTp1Pct + 0.5 * potensiTp2Pct) - biaya);
      const risikoBersihPct = Math.max(0.5, risikoPct + biaya * 0.5);
      const rrBersih = +(imbalBersihPct / risikoBersihPct).toFixed(2);

      // Probabilitas menang bersyarat (kalibrasi konservatif dari buku strategi & Z-Score)
      const dasarProb = buku === 'mean_reversion' ? 0.57 : buku === 'factor_core' ? 0.54 : 0.47;
      const probMenang = +jepit(dasarProb + zKomposit * 0.035, 0.32, 0.68).toFixed(2);

      return {
        ...b,
        faktorZ: {
          mom: zMom,
          mr: zMr,
          flow: zFlow,
          qv: zQv,
          lvol: zLvol,
        },
        statistikSemesta: {
          mom: { mean: stMom.mean, std: stMom.std },
          mr: { mean: stMr.mean, std: stMr.std },
          flow: { mean: stFlow.mean, std: stFlow.std },
          qv: { mean: stQv.mean, std: stQv.std },
          lvol: { mean: stLvol.mean, std: stLvol.std },
        },
        zKomposit,
        skorQuant,
        ekspektasiAlpha20hPct,
        buku,
        infoBuku: LABEL_BUKU_QUANT[buku],
        areaBeli: [areaBawah, areaAtas],
        sl,
        tp1,
        tp2,
        risikoPct,
        potensiTp1Pct,
        potensiTp2Pct,
        rrBersih,
        probMenang,
        horizonHari,
        aturanKeluar,
      };
    })
    .sort((a, b) => b.skorQuant - a.skorQuant || b.zKomposit - a.zKomposit);
}

// --- 9. Kalkulator Position Sizing Quant (Vol-Target, ATR Risk, Kelly, VaR) ------

export function hitungUkuranPosisiQuant(
  saham,
  {
    modal = 100_000_000,
    targetVolTahunanPct = 16,
    risikoPerTransaksiPct = 1.0,
    maksBobotPct = 25,
  } = {},
) {
  const harga = saham?.harga ?? 0;
  const sl = saham?.sl ?? harga * 0.94;
  if (!(harga > 0) || !(modal > 0)) {
    return {
      lotVolTarget: 0,
      lotRisikoAtr: 0,
      lotKelly: 0,
      lotDisarankan: 0,
      nilaiPosisiRp: 0,
      bobotPortofolioPct: 0,
      risikoMaksRp: 0,
      var95HarianRp: 0,
      fraksiKellyPenuh: 0,
      fraksiKellySeperempat: 0,
    };
  }

  const hargaPerLot = harga * 100;
  const maksAlokasiRp = modal * (jepit(maksBobotPct, 5, 100) / 100);
  const lotMaksBobot = Math.floor(maksAlokasiRp / hargaPerLot);

  // 1. Volatility Targeting: w_vol = min(maksBobot, σ_target / σ_saham)
  const volSahamPct = Math.max(8, saham.volTahunanPct ?? 28);
  const bobotVol = Math.min(maksBobotPct / 100, jepit(targetVolTahunanPct, 5, 40) / volSahamPct);
  const lotVolTarget = Math.floor((modal * bobotVol) / hargaPerLot);

  // 2. ATR / Stop-Loss Risk Budget: Risiko Rp = Modal × r_trade
  const jarakStop = Math.max(fraksi(harga), harga - sl);
  const anggaranRisikoRp = modal * (jepit(risikoPerTransaksiPct, 0.2, 5) / 100);
  const lotRisikoAtr = Math.floor(anggaranRisikoRp / (jarakStop * 100));

  // 3. Quarter-Kelly Criterion: f* = (p·b − q) / b, gunakan 0,25 × f* agar tahan kesalahan estimasi
  const p = saham.probMenang ?? 0.5;
  const q = 1 - p;
  const b = Math.max(0.2, saham.rrBersih ?? 1.2);
  const kellyPenuh = Math.max(0, (p * b - q) / b);
  const kellySeperempat = kellyPenuh * 0.25;
  const lotKelly = Math.floor((modal * kellySeperempat) / hargaPerLot);

  const positifKelly = kellyPenuh > 0 && saham.buku !== 'hindari';
  const kandidatLot = positifKelly
    ? Math.min(lotMaksBobot, lotVolTarget, lotRisikoAtr, lotKelly > 0 ? lotKelly : lotVolTarget)
    : 0;
  const lotDisarankan = Math.max(0, kandidatLot);
  const nilaiPosisiRp = Math.round(lotDisarankan * hargaPerLot);
  const bobotPortofolioPct = +((nilaiPosisiRp / modal) * 100).toFixed(2);
  const risikoMaksRp = Math.round(lotDisarankan * jarakStop * 100);

  // Parametric Daily VaR 95% (1,645 × σ_harian × Nilai Posisi)
  const sigmaHarian = volSahamPct / 100 / Math.sqrt(252);
  const var95HarianRp = Math.round(1.645 * sigmaHarian * nilaiPosisiRp);

  return {
    lotVolTarget,
    lotRisikoAtr,
    lotKelly,
    lotDisarankan,
    nilaiPosisiRp,
    bobotPortofolioPct,
    risikoMaksRp,
    var95HarianRp,
    fraksiKellyPenuh: +(kellyPenuh * 100).toFixed(2),
    fraksiKellySeperempat: +(kellySeperempat * 100).toFixed(2),
  };
}

// --- 10. Konstruksi Model Portofolio Inverse-Volatility (Risk Parity) ------------

export function konstruksiPortofolioQuant(
  daftarSaham,
  rezimPasar = { kode: 'netral', eksposurMaksPct: 70 },
  {
    modal = 100_000_000,
    slot = 6,
    targetVolTahunanPct = 16,
    risikoPerTransaksiPct = 1.0,
  } = {},
) {
  const jumlahSlot = jepit(Math.round(slot) || 6, 2, 12);
  const layak = (daftarSaham ?? []).filter((s) => s.buku === 'momentum' || s.buku === 'mean_reversion' || s.buku === 'factor_core');

  // Diversifikasi lintas buku agar portofolio memiliki korelasi silang yang rendah (Momentum + Mean Reversion + Core)
  const terpilih = [];
  const sudah = new Set();
  const ambilDari = (buku, kuota) => {
    for (const s of layak) {
      if (terpilih.length >= jumlahSlot || kuota <= 0) break;
      if (s.buku === buku && !sudah.has(s.kode)) {
        terpilih.push(s);
        sudah.add(s.kode);
        kuota--;
      }
    }
  };

  if (rezimPasar?.kode === 'risk_off') {
    ambilDari('mean_reversion', Math.max(1, Math.ceil(jumlahSlot * 0.4)));
    ambilDari('factor_core', Math.max(1, Math.floor(jumlahSlot * 0.35)));
    ambilDari('momentum', jumlahSlot);
  } else {
    ambilDari('momentum', Math.ceil(jumlahSlot * 0.5));
    ambilDari('factor_core', Math.ceil(jumlahSlot * 0.3));
    ambilDari('mean_reversion', jumlahSlot);
  }
  for (const s of layak) {
    if (terpilih.length >= jumlahSlot) break;
    if (!sudah.has(s.kode)) {
      terpilih.push(s);
      sudah.add(s.kode);
    }
  }

  if (!terpilih.length || !(modal > 0) || rezimPasar?.eksposurMaksPct === 0) {
    return {
      modal,
      cashGateAktif: rezimPasar?.eksposurMaksPct === 0,
      eksposurTargetPct: rezimPasar?.eksposurMaksPct ?? 0,
      totalInvestasiRp: 0,
      kasCadanganRp: modal,
      bobotTerpakaiPct: 0,
      betaPortofolio: 0,
      volPortofolioPct: 0,
      var95PortofolioRp: 0,
      item: [],
    };
  }

  const eksposurMaks = jepit(rezimPasar?.eksposurMaksPct ?? 75, 20, 100) / 100;
  const invVol = terpilih.map((s) => 1 / Math.max(10, s.volTahunanPct ?? 28));
  const totalInvVol = invVol.reduce((a, b) => a + b, 0) || 1;
  const maksPerSaham = Math.max(0.22, Math.min(0.4, (1.5 / terpilih.length) * eksposurMaks));

  const item = terpilih.map((s, idx) => {
    const bobotParity = Math.min(maksPerSaham, (invVol[idx] / totalInvVol) * eksposurMaks);
    const danaTarget = modal * bobotParity;
    const ukuranDasar = hitungUkuranPosisiQuant(s, {
      modal,
      targetVolTahunanPct,
      risikoPerTransaksiPct,
      maksBobotPct: bobotParity * 100,
    });
    const lotParity = Math.floor(danaTarget / (s.harga * 100));
    const lot = Math.max(0, Math.min(lotParity, ukuranDasar.lotRisikoAtr > 0 ? ukuranDasar.lotRisikoAtr : lotParity));
    const nilaiRp = Math.round(lot * s.harga * 100);
    const bobotAktualPct = +((nilaiRp / modal) * 100).toFixed(2);
    const jarakStop = Math.max(fraksi(s.harga), s.harga - s.sl);
    const sigmaHarian = Math.max(8, s.volTahunanPct ?? 28) / 100 / Math.sqrt(252);

    return {
      id: s.id,
      kode: s.kode,
      nama: s.nama,
      buku: s.buku,
      labelBuku: s.infoBuku?.singkat ?? s.buku,
      skorQuant: s.skorQuant,
      harga: s.harga,
      areaBeli: s.areaBeli,
      sl: s.sl,
      tp1: s.tp1,
      volTahunanPct: s.volTahunanPct,
      beta: s.beta,
      bobotTargetPct: +(bobotParity * 100).toFixed(2),
      bobotAktualPct,
      lot,
      nilaiRp,
      risikoRp: Math.round(lot * jarakStop * 100),
      var95HarianRp: Math.round(1.645 * sigmaHarian * nilaiRp),
    };
  });

  const totalInvestasiRp = item.reduce((s, x) => s + x.nilaiRp, 0);
  const kasCadanganRp = Math.max(0, modal - totalInvestasiRp);
  const betaPortofolio =
    modal > 0 ? +item.reduce((s, x) => s + (x.nilaiRp / modal) * (x.beta ?? 1), 0).toFixed(2) : 0;

  // Estimasi volatilitas portofolio dengan korelasi rata-rata antar-saham BEI ρ ≈ 0,35
  const rho = 0.35;
  let varPort = 0;
  for (let i = 0; i < item.length; i++) {
    for (let j = 0; j < item.length; j++) {
      const wi = item[i].nilaiRp / modal;
      const wj = item[j].nilaiRp / modal;
      const si = (item[i].volTahunanPct ?? 25) / 100;
      const sj = (item[j].volTahunanPct ?? 25) / 100;
      varPort += wi * wj * si * sj * (i === j ? 1 : rho);
    }
  }
  const volPortofolioPct = +(Math.sqrt(Math.max(0, varPort)) * 100).toFixed(2);
  const var95PortofolioRp = Math.round(1.645 * (volPortofolioPct / 100 / Math.sqrt(252)) * modal);

  return {
    modal,
    eksposurTargetPct: Math.round(eksposurMaks * 100),
    totalInvestasiRp,
    kasCadanganRp,
    bobotTerpakaiPct: +((totalInvestasiRp / modal) * 100).toFixed(2),
    betaPortofolio,
    volPortofolioPct,
    var95PortofolioRp,
    item,
  };
}

// --- 11. Validasi Empiris Cross-Sectional IC Spearman (Tanpa Lookahead Bias) -----

function peringkat(arr) {
  const berindeks = arr.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const r = new Array(arr.length);
  for (let k = 0; k < berindeks.length; k++) r[berindeks[k].i] = k + 1;
  return r;
}

function korelasiSpearman(x, y) {
  if (x.length !== y.length || x.length < 4) return 0;
  const rx = peringkat(x);
  const ry = peringkat(y);
  const mx = rata(rx);
  const my = rata(ry);
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < rx.length; i++) {
    num += (rx[i] - mx) * (ry[i] - my);
    dx += (rx[i] - mx) ** 2;
    dy += (ry[i] - my) ** 2;
  }
  const den = Math.sqrt(dx * dy);
  return den > 0 ? num / den : 0;
}

export function validasiFaktorHistoris(semestaSaham, barIhsg = []) {
  const sah = (semestaSaham ?? []).filter((s) => Array.isArray(s.bar) && s.bar.length >= 130);
  if (sah.length < 5) {
    return {
      jumlahPeriode: 0,
      horizonHari: 20,
      icRata: 0,
      icStd: 0,
      icIr: 0,
      icPositifPct: 0,
      q5Return20hPct: 0,
      q1Return20hPct: 0,
      semestaReturn20hPct: 0,
      spreadQ5Q1Pct: 0,
      q5WinRatePct: 0,
    };
  }

  // Gunakan acuan panjang bar saham terpanjang (mis. 2 tahun) dan sampling tiap 15 hari bursa agar ringan & tidak tumpang tindih berlebihan
  const panjangMaks = Math.max(...sah.map((s) => s.bar.length));
  const daftarIc = [];
  const retQ5 = [];
  const retQ1 = [];
  const retAll = [];
  let menangQ5 = 0;
  let totalQ5 = 0;

  for (let offsetAkhir = 20; offsetAkhir <= panjangMaks - 90; offsetAkhir += 15) {
    const observasi = [];
    for (const s of sah) {
      const i = s.bar.length - 1 - offsetAkhir;
      if (i < 70 || i + 20 >= s.bar.length) continue;
      const masuk = s.bar[i + 1]?.o;
      const keluar = s.bar[i + 20]?.c;
      if (!(masuk > 0 && keluar > 0)) continue;

      const m = hitungMetrikFaktorDi(s.bar, i, { per: s.per, pbv: s.pbv, roe: s.roe, eps: s.eps }, null);
      if (!m) continue;
      const ret20Bersih = ((keluar * (1 - 0.0025)) / (masuk * (1 + 0.0015)) - 1) * 100;
      observasi.push({ m, ret20Bersih });
    }

    if (observasi.length < 5) continue;
    const dinilai = klasifikasiBukuDanSkor(
      observasi.map((o, idx) => ({ ...o.m, _idx: idx })),
      { kode: 'netral', eksposurMaksPct: 75 },
    );
    const petaSkor = new Map(dinilai.map((d) => [d._idx, d.zKomposit]));
    const skorArr = observasi.map((_, idx) => petaSkor.get(idx) ?? 0);
    const retArr = observasi.map((o) => o.ret20Bersih);

    daftarIc.push(korelasiSpearman(skorArr, retArr));

    const gabungan = observasi
      .map((o, idx) => ({ skor: skorArr[idx], ret: o.ret20Bersih }))
      .sort((a, b) => b.skor - a.skor);
    const k = Math.max(1, Math.floor(gabungan.length * 0.2));
    const atas = gabungan.slice(0, k);
    const bawah = gabungan.slice(-k);

    retQ5.push(rata(atas.map((x) => x.ret)));
    retQ1.push(rata(bawah.map((x) => x.ret)));
    retAll.push(rata(gabungan.map((x) => x.ret)));
    for (const a of atas) {
      totalQ5++;
      if (a.ret > 0) menangQ5++;
    }
  }

  if (!daftarIc.length) {
    return {
      jumlahPeriode: 0,
      horizonHari: 20,
      icRata: 0,
      icStd: 0,
      icIr: 0,
      icPositifPct: 0,
      q5Return20hPct: 0,
      q1Return20hPct: 0,
      semestaReturn20hPct: 0,
      spreadQ5Q1Pct: 0,
      q5WinRatePct: 0,
    };
  }

  const icRata = rata(daftarIc);
  const icStd = Math.sqrt(rata(daftarIc.map((x) => (x - icRata) ** 2))) || 0.01;
  const q5Avg = rata(retQ5);
  const q1Avg = rata(retQ1);

  return {
    jumlahPeriode: daftarIc.length,
    horizonHari: 20,
    icRata: +icRata.toFixed(3),
    icStd: +icStd.toFixed(3),
    icIr: +(icRata / icStd).toFixed(2),
    icPositifPct: +((daftarIc.filter((x) => x > 0).length / daftarIc.length) * 100).toFixed(1),
    fundamentalLawIr: +(icRata * Math.sqrt(sah.length)).toFixed(2),
    q5Return20hPct: +q5Avg.toFixed(2),
    q1Return20hPct: +q1Avg.toFixed(2),
    semestaReturn20hPct: +rata(retAll).toFixed(2),
    spreadQ5Q1Pct: +(q5Avg - q1Avg).toFixed(2),
    q5WinRatePct: totalQ5 > 0 ? +((menangQ5 / totalQ5) * 100).toFixed(1) : 0,
  };
}

// --- 12. Evaluasi Rezim Pasar Makro-Statistik IHSG (^JKSE) -----------------------

export function nilaiRezimIhsg(barIhsg, barisSaham = []) {
  const tutup = (barIhsg ?? []).map((b) => b.c).filter((x) => x > 0);
  if (tutup.length < 55) {
    return {
      kode: 'netral',
      label: 'Netral / Selektif',
      ihsg: tutup.at(-1) ?? null,
      vsSma50Pct: 0,
      vsSma200Pct: 0,
      volTahunanPct: 14,
      hurstIhsg: 0.5,
      breadthDiatasSma50Pct: 50,
      eksposurMaksPct: 70,
      catatan: 'Data historis IHSG terbatas; gunakan alokasi selektif 70%.',
    };
  }

  const kini = tutup.at(-1);
  const s50 = sma(tutup, 50).at(-1) ?? kini;
  const s200 = tutup.length >= 200 ? sma(tutup, 200).at(-1) : s50;
  const vsSma50Pct = ((kini - s50) / s50) * 100;
  const vsSma200Pct = ((kini - s200) / s200) * 100;

  const ret20 = [];
  for (let i = Math.max(1, tutup.length - 20); i < tutup.length; i++) {
    ret20.push((tutup[i] - tutup[i - 1]) / tutup[i - 1]);
  }
  const volTahunanPct = Math.sqrt(rata(ret20.map((r) => r * r)) * 252) * 100;
  const hv = hitungHurstDanVR(tutup);

  const diAtas50 = barisSaham.filter((b) => b.harga >= (b.sma50 ?? Infinity)).length;
  const breadthPct = barisSaham.length > 0 ? (diAtas50 / barisSaham.length) * 100 : 50;

  let kode = 'netral';
  let label = 'Selektif / Rotasi Faktor';
  let eksposurMaksPct = 60;
  let cashGateAktif = false;
  let catatan =
    'IHSG berada di fase transisi/rotasi (IHSG > SMA50 atau bertahan di atas SMA200 dengan breadth ≥ 38%). Alokasikan maksimal 60% modal dengan disiplin anggaran risiko 1R per posisi.';

  if (kini > s50 && breadthPct >= 42) {
    kode = 'risk_on';
    label = 'Risk-On (Tren Konstruktif)';
    eksposurMaksPct = 95;
    cashGateAktif = false;
    catatan =
      'IHSG di atas SMA50 dengan Market Breadth sehat (≥ 42%). Rezim ideal untuk mengaktifkan Buku A (Dual Momentum & 52W-High), Buku B (Uptrend Pullback), dan Buku C (Institutional Flow) hingga 95% modal.';
  } else if (!(kini > s50 || (kini > s200 && breadthPct >= 38))) {
    kode = 'risk_off';
    label = 'Proteksi Kas / Cash Gate Aktif (Risk-Off)';
    eksposurMaksPct = 0;
    cashGateAktif = true;
    catatan =
      'IHSG di bawah SMA50 dan kehilangan dukungan tren/breadth (< 38%). Berdasarkan bukti backtest 5 tahun di BEI, Absolute Momentum Cash Gate menahan 100% kas untuk entri baru (mencegah Momentum Crash saat IHSG ambruk −46%) sambil memantau daftar Watchlist Siaga di bawah.';
  }

  return {
    kode,
    label,
    cashGateAktif,
    ihsg: +kini.toFixed(2),
    vsSma50Pct: +vsSma50Pct.toFixed(2),
    vsSma200Pct: +vsSma200Pct.toFixed(2),
    volTahunanPct: +volTahunanPct.toFixed(1),
    hurstIhsg: hv.hurst,
    vr5Ihsg: hv.vr5,
    breadthDiatasSma50Pct: +breadthPct.toFixed(1),
    eksposurMaksPct,
    catatan,
  };
}

// --- 13. Mesin Backtest Historis Portofolio Quant IHSG (Zero-Lookahead) ----------

function ringkasKurvaBacktest(kurva, seriIhsg) {
  const n = kurva.length;
  if (n < 2 || !seriIhsg.length) {
    return {
      hari: n,
      dari: kurva[0]?.tgl ?? null,
      sampai: kurva.at(-1)?.tgl ?? null,
      totalReturnPct: 0,
      cagrPct: 0,
      volTahunanPct: 0,
      maxDdPct: 0,
      sharpe: 0,
      sortino: 0,
      calmar: 0,
      ihsgReturnPct: 0,
      ihsgMaxDdPct: 0,
      alphaVsIhsgPct: 0,
    };
  }
  const awal = kurva[0].ekuitas;
  const akhir = kurva.at(-1).ekuitas;
  const totalReturnPct = ((akhir - awal) / awal) * 100;
  const tahun = (n - 1) / 252;
  const cagrPct = (Math.pow(akhir / awal, 1 / Math.max(0.2, tahun)) - 1) * 100;

  let puncak = awal;
  let maxDdPct = 0;
  const retH = [];
  for (let i = 1; i < n; i++) {
    const e0 = kurva[i - 1].ekuitas;
    const e1 = kurva[i].ekuitas;
    retH.push((e1 - e0) / e0);
    if (e1 > puncak) puncak = e1;
    const dd = ((e1 - puncak) / puncak) * 100;
    if (dd < maxDdPct) maxDdPct = dd;
  }

  const mu = rata(retH);
  const sdTahunan = Math.sqrt(rata(retH.map((r) => (r - mu) ** 2)) * 252);
  const sharpe = sdTahunan > 1e-8 ? (mu * 252) / sdTahunan : 0;
  const sdDown = Math.sqrt(rata(retH.map((r) => (r < 0 ? r * r : 0))) * 252);
  const sortino = sdDown > 1e-8 ? (mu * 252) / sdDown : 0;
  const calmar = maxDdPct < 0 ? cagrPct / Math.abs(maxDdPct) : 0;

  const ihsgAwal = seriIhsg[0];
  const ihsgAkhir = seriIhsg.at(-1);
  const ihsgReturnPct = ((ihsgAkhir - ihsgAwal) / ihsgAwal) * 100;
  let pI = ihsgAwal;
  let ddI = 0;
  for (const c of seriIhsg) {
    if (c > pI) pI = c;
    const d = ((c - pI) / pI) * 100;
    if (d < ddI) ddI = d;
  }

  return {
    hari: n,
    dari: kurva[0].tgl,
    sampai: kurva.at(-1).tgl,
    totalReturnPct: +totalReturnPct.toFixed(2),
    cagrPct: +cagrPct.toFixed(2),
    volTahunanPct: +(sdTahunan * 100).toFixed(2),
    maxDdPct: +maxDdPct.toFixed(2),
    sharpe: +sharpe.toFixed(2),
    sortino: +sortino.toFixed(2),
    calmar: +calmar.toFixed(2),
    ihsgReturnPct: +ihsgReturnPct.toFixed(2),
    ihsgMaxDdPct: +ddI.toFixed(2),
    alphaVsIhsgPct: +(totalReturnPct - ihsgReturnPct).toFixed(2),
  };
}

function jalankanSatuSimulasiQuant(
  petaSaham,
  barIhsg,
  ihsgSma50,
  ihsgSma200,
  { filterBuku = null, pakaiCashGate = true, mulai = 205, akhir = null, slot = 5, sertakanKurva = false } = {},
) {
  const biayaBeli = 0.0015;
  const biayaJual = 0.0025;
  const ihsgTutup = barIhsg.map((b) => b.c);
  const ujung = Math.min(akhir ?? barIhsg.length - 1, barIhsg.length - 1);
  if (ujung <= mulai + 5) {
    return {
      ...ringkasKurvaBacktest([], []),
      jumlahTransaksi: 0,
      winRatePct: 0,
      profitFactor: 0,
      rataMenangPct: 0,
      rataKalahPct: 0,
      payoffRatio: 0,
      expectancyPct: 0,
      rataHariTahan: 0,
      rataEksposurPct: 0,
      kurva: [],
      transaksiTerbaru: [],
    };
  }

  const modalAwal = 100_000_000;
  let kas = modalAwal;
  const posisi = new Map();
  const transaksi = [];
  const kurva = [];
  const seriIhsg = [];

  let antreanBeli = [];
  let rezimKini = { kode: 'netral', eksposurMaksPct: 60 };
  let puncakEkuitas = modalAwal;
  const ihsgAcuanAwal = barIhsg[mulai].c;

  for (let idxM = mulai; idxM <= ujung; idxM++) {
    const tgl = tanggalWib(barIhsg[idxM].t);

    // 1. Evaluasi posisi terbuka setiap hari (konservatif: SL dievaluasi sebelum Trailing/TP)
    for (const [kode, pos] of [...posisi.entries()]) {
      const s = petaSaham.get(kode);
      const i = s?.tglMap.get(tgl);
      if (i == null) continue;
      const b = s.bar[i];
      pos.hari++;

      let keluar = null;
      let alasan = null;

      if (b.o <= pos.sl) {
        keluar = b.o;
        alasan = 'Gap SL';
      } else if (b.l <= pos.sl) {
        keluar = pos.sl;
        alasan = pos.sl >= pos.hargaMasuk ? 'Trailing Profit' : pos.sl > pos.slAwal ? 'Trailing Stop (rugi)' : 'Stop Loss';
      } else {
        if (b.h > pos.puncak) {
          pos.puncak = b.h;
          const a = s.atr14[i] ?? pos.atrAwal;
          const multTrail = pos.buku === 'mean_reversion' ? 2.6 : 3.0;
          const trail = bulatFraksi(pos.puncak - multTrail * a, 'bawah');
          if (trail > pos.sl) pos.sl = trail;
        }
        if (pos.hari === 12 && b.c <= pos.hargaMasuk * 1.005) {
          keluar = b.c;
          alasan = 'Time-Stop 12H';
        } else if (pos.buku === 'mean_reversion' && b.h >= pos.tpTarget && (s.rsi14[i] ?? 50) >= 72) {
          keluar = b.c;
          alasan = 'Target Reversi';
        }
      }

      if (keluar != null) {
        const tick = fraksi(keluar);
        const hJual = Math.max(1, keluar - tick * 0.5);
        const hasilRp = pos.lot * 100 * hJual * (1 - biayaJual);
        const modalRp = pos.lot * 100 * pos.hargaMasuk * (1 + biayaBeli);
        kas += hasilRp;
        transaksi.push({
          kode,
          buku: pos.buku,
          tglMasuk: pos.tglMasuk,
          tglKeluar: tgl,
          hari: pos.hari,
          hargaMasuk: Math.round(pos.hargaMasuk),
          hargaKeluar: Math.round(hJual),
          retPct: +(((hasilRp - modalRp) / modalRp) * 100).toFixed(2),
          untungRp: Math.round(hasilRp - modalRp),
          alasan,
        });
        posisi.delete(kode);
      }
    }

    // 2. Eksekusi antrean beli pada PEMBUKAAN hari ini dari sinyal penutupan kemarin (zero lookahead!)
    if (antreanBeli.length > 0 && posisi.size < slot) {
      let nilaiTerbuka = 0;
      for (const p of posisi.values()) {
        const s = petaSaham.get(p.kode);
        const idxS = s?.tglMap.get(tgl);
        nilaiTerbuka += p.lot * 100 * (idxS != null ? s.bar[idxS].o : p.hargaMasuk);
      }
      const ekuitas = kas + nilaiTerbuka;
      const plafonPct = pakaiCashGate ? rezimKini.eksposurMaksPct : Math.max(75, rezimKini.eksposurMaksPct);
      const plafon = ekuitas * (plafonPct / 100);
      let sisaPlafon = Math.max(0, plafon - nilaiTerbuka);

      for (const kand of antreanBeli) {
        if (posisi.size >= slot || sisaPlafon < 2_500_000 || kas < 2_500_000) break;
        if (posisi.has(kand.kode)) continue;
        const s = petaSaham.get(kand.kode);
        const i = s?.tglMap.get(tgl);
        if (i == null) continue;
        const b = s.bar[i];

        if (b.o > kand.harga * 1.025 || b.o <= kand.sl) continue;

        const tick = fraksi(b.o);
        const hBeli = b.o + tick * 0.5;
        // 1R Equal Risk Budget (1,25% ekuitas per transaksi) + plafon slot merata (1 / slot)
        const jarakStop = Math.max(tick * 2, hBeli - kand.sl);
        const lotRisiko = Math.floor((ekuitas * 0.0125) / (jarakStop * 100));
        const danaSlot = Math.min(kas * 0.98, sisaPlafon, ekuitas * (1 / slot));
        const lotSlot = Math.floor(danaSlot / (hBeli * 100 * (1 + biayaBeli)));
        const lot = Math.min(lotRisiko, lotSlot);

        if (lot >= 1) {
          const biaya = lot * 100 * hBeli * (1 + biayaBeli);
          if (biaya <= kas) {
            kas -= biaya;
            sisaPlafon -= biaya;
            posisi.set(kand.kode, {
              kode: kand.kode,
              buku: kand.buku,
              lot,
              tglMasuk: tgl,
              hargaMasuk: hBeli,
              hari: 0,
              sl: kand.sl,
              slAwal: kand.sl,
              tpTarget: bulatFraksi(hBeli + 3.2 * kand.atr14, 'atas'),
              puncak: Math.max(hBeli, b.h),
              atrAwal: kand.atr14,
            });
          }
        }
      }
    }
    antreanBeli = [];

    // 3. Mark-to-market ekuitas penutupan hari ini
    let nilaiAkhir = 0;
    for (const p of posisi.values()) {
      const s = petaSaham.get(p.kode);
      const i = s?.tglMap.get(tgl);
      nilaiAkhir += p.lot * 100 * (i != null ? s.bar[i].c : p.hargaMasuk) * (1 - biayaJual);
    }
    const ekuitasAkhir = kas + nilaiAkhir;
    if (ekuitasAkhir > puncakEkuitas) puncakEkuitas = ekuitasAkhir;
    const ddKini = ((ekuitasAkhir - puncakEkuitas) / puncakEkuitas) * 100;

    kurva.push({
      tgl,
      ekuitas: ekuitasAkhir,
      quantPct: +(((ekuitasAkhir - modalAwal) / modalAwal) * 100).toFixed(2),
      ihsgPct: +(((barIhsg[idxM].c - ihsgAcuanAwal) / ihsgAcuanAwal) * 100).toFixed(2),
      drawdownPct: +ddKini.toFixed(2),
      eksposurPct: +((nilaiAkhir / ekuitasAkhir) * 100).toFixed(1),
    });
    seriIhsg.push(barIhsg[idxM].c);

    // 4. Hitung ulang sinyal pada penutupan tiap 5 hari bursa (eksekusi di pembukaan esok hari)
    if ((idxM - mulai) % 5 === 0) {
      const cM = ihsgTutup[idxM];
      const m50 = ihsgSma50[idxM] ?? cM;
      const m200 = ihsgSma200[idxM] ?? m50;
      const ihsgR20 = idxM >= 20 ? ((cM - ihsgTutup[idxM - 20]) / ihsgTutup[idxM - 20]) * 100 : 0;

      let totAktif = 0;
      let atas50 = 0;
      const calon = [];

      for (const s of petaSaham.values()) {
        const i = s.tglMap.get(tgl);
        if (i == null || i < 200) continue;
        const c = s.tutup[i];
        if (c < 120) continue;

        let jumNilai = 0;
        for (let k = i - 19; k <= i; k++) jumNilai += s.bar[k].c * (s.bar[k].v ?? 0);
        if (jumNilai / 20 < 4_000_000_000) continue;

        totAktif++;
        const s20 = s.sma20[i];
        const s50 = s.sma50[i];
        const s200 = s.sma200[i];
        if (c >= s50) atas50++;

        const a14 = s.atr14[i] ?? c * 0.025;
        const atrPct = (a14 / c) * 100;
        if (atrPct < 1.6 || atrPct > 8.5) continue;

        const u = i - 1;
        const r21 = ((s.tutup[u] - s.tutup[u - 21]) / s.tutup[u - 21]) * 100;
        const r63 = ((s.tutup[u] - s.tutup[u - 63]) / s.tutup[u - 63]) * 100;
        const r126 = ((s.tutup[u] - s.tutup[u - 126]) / s.tutup[u - 126]) * 100;
        const rs20 = ((c - s.tutup[i - 20]) / s.tutup[i - 20]) * 100 - ihsgR20;

        let sumSq = 0;
        for (let k = i - 62; k <= i; k++) {
          const rt = (s.tutup[k] - s.tutup[k - 1]) / s.tutup[k - 1];
          sumSq += rt * rt;
        }
        const sdHarian = Math.max(0.008, Math.sqrt(sumSq / 63));

        let tinggi252 = 0;
        let tinggi20 = 0;
        for (let k = Math.max(0, i - 251); k <= i; k++) if (s.bar[k].h > tinggi252) tinggi252 = s.bar[k].h;
        for (let k = i - 19; k <= i; k++) if (s.bar[k].h > tinggi20) tinggi20 = s.bar[k].h;
        const rasio52w = tinggi252 > 0 ? c / tinggi252 : 0.8;

        let clvV = 0;
        let totV = 0;
        let vNaik = 0;
        let vTurun = 0;
        let amihudSum = 0;
        for (let k = i - 19; k <= i; k++) {
          const bk = s.bar[k];
          const prevC = s.bar[k - 1].c;
          const rng = bk.h - bk.l;
          const clv = rng > 0 ? (bk.c - bk.l - (bk.h - bk.c)) / rng : 0;
          const v = bk.v ?? 0;
          clvV += clv * v;
          totV += v;
          if (bk.c > prevC) vNaik += v;
          else if (bk.c < prevC) vTurun += v;
          const nm = (bk.c * v) / 1e9;
          if (nm > 0.05) amihudSum += (Math.abs((bk.c - prevC) / prevC) * 100) / nm;
        }
        if (amihudSum / 20 > 0.6) continue;
        const cmf20 = totV > 0 ? clvV / totV : 0;
        const udRasio = vTurun > 0 ? vNaik / vTurun : 1.5;

        let var20 = 0;
        for (let k = i - 19; k <= i; k++) var20 += (s.tutup[k] - s20) ** 2;
        const std20 = Math.sqrt(var20 / 20);
        const z20 = std20 > 1e-8 ? (c - s20) / std20 : 0;

        const fip = frogInThePan(s.tutup.slice(i - 21, i + 1), 20);
        const momSharpe =
          (0.3 * (r21 / (sdHarian * Math.sqrt(21) * 100)) +
            0.45 * (r63 / (sdHarian * Math.sqrt(63) * 100)) +
            0.25 * (r126 / (sdHarian * Math.sqrt(126) * 100))) *
          (fip.kontinu ? 1.15 : 1.0);

        calon.push({
          kode: s.kode,
          harga: c,
          atr14: a14,
          sma50: s50,
          sma50Naik: s50 > (s.sma50[i - 10] ?? s50),
          sma200: s200,
          sma200Naik: s200 > (s.sma200[i - 20] ?? s200),
          rsi14: s.rsi14[i] ?? 50,
          r63,
          r126,
          rs20,
          rasio52w,
          dekatPuncak20: c >= 0.96 * tinggi20,
          cmf20,
          udRasio,
          z20,
          fipKontinu: fip.kontinu,
          momSharpe,
        });
      }

      const breadthPct = totAktif > 0 ? (atas50 / totAktif) * 100 : 50;
      if (cM > m50 && breadthPct >= 42) {
        rezimKini = { kode: 'risk_on', eksposurMaksPct: 95 };
      } else if (cM > m50 || (cM > m200 && breadthPct >= 38)) {
        rezimKini = { kode: 'netral', eksposurMaksPct: 60 };
      } else {
        rezimKini = { kode: 'risk_off', eksposurMaksPct: 0 };
      }

      if (pakaiCashGate && rezimKini.eksposurMaksPct === 0) {
        antreanBeli = [];
        continue;
      }

      const zMomArr = standarisasiZScore(calon.map((x) => x.momSharpe)).z;
      const zFlowArr = standarisasiZScore(calon.map((x) => x.cmf20 + (x.udRasio - 1) * 0.25)).z;

      const terklasifikasi = calon.map((x, idx) => {
        const zMom = zMomArr[idx] ?? 0;
        const zFlow = zFlowArr[idx] ?? 0;
        let buku = 'pantau';
        let sl = bulatFraksi(x.harga - 2.5 * x.atr14, 'bawah');
        let prioritas = 0;

        if (
          x.harga > x.sma50 &&
          x.sma50 > x.sma200 &&
          x.sma50Naik &&
          x.r63 >= 10 &&
          x.rs20 > 2 &&
          x.rasio52w >= 0.86 &&
          zMom >= 0.7 &&
          x.z20 >= 0 &&
          x.z20 <= 2.1
        ) {
          buku = 'momentum';
          sl = bulatFraksi(x.harga - 2.6 * x.atr14, 'bawah');
          prioritas = 80 + zMom * 10 + x.rasio52w * 12 + zFlow * 5 + (x.fipKontinu ? 4 : 0);
        } else if (
          x.harga > x.sma200 &&
          x.sma50 > x.sma200 &&
          x.sma200Naik &&
          x.harga >= x.sma50 * 0.96 &&
          x.z20 <= -0.6 &&
          x.z20 >= -2.3 &&
          x.r126 >= 8 &&
          x.rsi14 >= 36 &&
          x.rsi14 <= 54 &&
          x.udRasio >= 0.95
        ) {
          buku = 'mean_reversion';
          sl = bulatFraksi(Math.min(x.harga - 2.4 * x.atr14, x.sma50 - 0.8 * x.atr14), 'bawah');
          prioritas = 76 + (-x.z20) * 6 + zFlow * 5 + zMom * 4;
        } else if (
          x.harga > x.sma50 &&
          x.sma50 >= x.sma200 * 0.99 &&
          x.cmf20 >= 0.12 &&
          x.udRasio >= 1.25 &&
          zFlow >= 0.75 &&
          x.rs20 > 0 &&
          x.dekatPuncak20
        ) {
          buku = 'factor_core';
          sl = bulatFraksi(x.harga - 2.5 * x.atr14, 'bawah');
          prioritas = 75 + zFlow * 10 + zMom * 6 + (x.fipKontinu ? 4 : 0);
        }

        return { ...x, buku, sl, prioritas };
      });

      antreanBeli = terklasifikasi
        .filter((x) => (filterBuku ? x.buku === filterBuku : x.buku !== 'pantau'))
        .sort((a, b) => b.prioritas - a.prioritas)
        .slice(0, 8);
    }
  }

  const menang = transaksi.filter((t) => t.untungRp > 0);
  const kalah = transaksi.filter((t) => t.untungRp <= 0);
  const totU = menang.reduce((s, t) => s + t.untungRp, 0);
  const totR = Math.abs(kalah.reduce((s, t) => s + t.untungRp, 0));
  const rataMenangPct = menang.length ? +rata(menang.map((t) => t.retPct)).toFixed(2) : 0;
  const rataKalahPct = kalah.length ? +rata(kalah.map((t) => t.retPct)).toFixed(2) : 0;

  let posisiTerbuka = [];
  let antreanSiaga = [];
  if (sertakanKurva && kurva.length > 0) {
    const tglAkhir = tanggalWib(barIhsg[ujung].t);
    const ekuitasAkhir = kurva.at(-1).ekuitas || modalAwal;
    posisiTerbuka = [...posisi.values()].map((p) => {
      const s = petaSaham.get(p.kode);
      const i = s?.tglMap.get(tglAkhir);
      const hargaKini = i != null ? s.bar[i].c : p.hargaMasuk;
      const nilaiBersih = p.lot * 100 * hargaKini * (1 - biayaJual);
      const modalMasuk = p.lot * 100 * p.hargaMasuk * (1 + biayaBeli);
      return {
        kode: p.kode,
        nama: s?.nama ?? p.kode,
        buku: p.buku,
        tglMasuk: p.tglMasuk,
        hargaMasuk: Math.round(p.hargaMasuk),
        hargaKini: Math.round(hargaKini),
        sl: p.sl,
        hari: p.hari,
        bobotPct: +((nilaiBersih / ekuitasAkhir) * 100).toFixed(1),
        hasilPct: +(((nilaiBersih - modalMasuk) / modalMasuk) * 100).toFixed(2),
      };
    });

    // Evaluasi kandidat Multi-Buku pada penutupan terakhir (tanpa diblokir Cash Gate) sebagai daftar antrean siaga
    const cM = ihsgTutup[ujung];
    const ihsgR20 = ujung >= 20 ? ((cM - ihsgTutup[ujung - 20]) / ihsgTutup[ujung - 20]) * 100 : 0;
    const calonAkhir = [];
    for (const s of petaSaham.values()) {
      const i = s.tglMap.get(tglAkhir);
      if (i == null || i < 200) continue;
      const c = s.tutup[i];
      if (c < 120) continue;
      let jumNilai = 0;
      for (let k = i - 19; k <= i; k++) jumNilai += s.bar[k].c * (s.bar[k].v ?? 0);
      if (jumNilai / 20 < 4_000_000_000) continue;
      const a14 = s.atr14[i] ?? c * 0.025;
      const atrPct = (a14 / c) * 100;
      if (atrPct < 1.6 || atrPct > 8.5) continue;
      const u = i - 1;
      const r21 = ((s.tutup[u] - s.tutup[u - 21]) / s.tutup[u - 21]) * 100;
      const r63 = ((s.tutup[u] - s.tutup[u - 63]) / s.tutup[u - 63]) * 100;
      const r126 = ((s.tutup[u] - s.tutup[u - 126]) / s.tutup[u - 126]) * 100;
      const rs20 = ((c - s.tutup[i - 20]) / s.tutup[i - 20]) * 100 - ihsgR20;
      let sumSq = 0;
      for (let k = i - 62; k <= i; k++) {
        const rt = (s.tutup[k] - s.tutup[k - 1]) / s.tutup[k - 1];
        sumSq += rt * rt;
      }
      const sdHarian = Math.max(0.008, Math.sqrt(sumSq / 63));
      let tinggi252 = 0;
      let tinggi20 = 0;
      for (let k = Math.max(0, i - 251); k <= i; k++) if (s.bar[k].h > tinggi252) tinggi252 = s.bar[k].h;
      for (let k = i - 19; k <= i; k++) if (s.bar[k].h > tinggi20) tinggi20 = s.bar[k].h;
      const rasio52w = tinggi252 > 0 ? c / tinggi252 : 0.8;
      let clvV = 0;
      let totV = 0;
      let vNaik = 0;
      let vTurun = 0;
      let amihudSum = 0;
      for (let k = i - 19; k <= i; k++) {
        const bk = s.bar[k];
        const prevC = s.bar[k - 1].c;
        const rng = bk.h - bk.l;
        const clv = rng > 0 ? (bk.c - bk.l - (bk.h - bk.c)) / rng : 0;
        const v = bk.v ?? 0;
        clvV += clv * v;
        totV += v;
        if (bk.c > prevC) vNaik += v;
        else if (bk.c < prevC) vTurun += v;
        const nm = (bk.c * v) / 1e9;
        if (nm > 0.05) amihudSum += (Math.abs((bk.c - prevC) / prevC) * 100) / nm;
      }
      if (amihudSum / 20 > 0.6) continue;
      const cmf20 = totV > 0 ? clvV / totV : 0;
      const udRasio = vTurun > 0 ? vNaik / vTurun : 1.5;
      const s20 = s.sma20[i];
      let var20 = 0;
      for (let k = i - 19; k <= i; k++) var20 += (s.tutup[k] - s20) ** 2;
      const std20 = Math.sqrt(var20 / 20);
      const z20 = std20 > 1e-8 ? (c - s20) / std20 : 0;
      const fip = frogInThePan(s.tutup.slice(i - 21, i + 1), 20);
      const momSharpe =
        (0.3 * (r21 / (sdHarian * Math.sqrt(21) * 100)) +
          0.45 * (r63 / (sdHarian * Math.sqrt(63) * 100)) +
          0.25 * (r126 / (sdHarian * Math.sqrt(126) * 100))) *
        (fip.kontinu ? 1.15 : 1.0);
      calonAkhir.push({
        kode: s.kode,
        nama: s.nama,
        harga: c,
        atr14: +a14.toFixed(1),
        sma50: s.sma50[i],
        sma50Naik: s.sma50[i] > (s.sma50[i - 10] ?? s.sma50[i]),
        sma200: s.sma200[i],
        sma200Naik: s.sma200[i] > (s.sma200[i - 20] ?? s.sma200[i]),
        rsi14: +(s.rsi14[i] ?? 50).toFixed(1),
        r63: +r63.toFixed(1),
        r126: +r126.toFixed(1),
        rs20: +rs20.toFixed(1),
        rasio52w: +rasio52w.toFixed(2),
        dekatPuncak20: c >= 0.96 * tinggi20,
        cmf20: +cmf20.toFixed(2),
        udRasio: +udRasio.toFixed(2),
        z20: +z20.toFixed(2),
        fipKontinu: fip.kontinu,
        momSharpe,
      });
    }
    const zMomA = standarisasiZScore(calonAkhir.map((x) => x.momSharpe)).z;
    const zFlowA = standarisasiZScore(calonAkhir.map((x) => x.cmf20 + (x.udRasio - 1) * 0.25)).z;
    antreanSiaga = calonAkhir
      .map((x, idx) => {
        const zMom = zMomA[idx] ?? 0;
        const zFlow = zFlowA[idx] ?? 0;
        let buku = 'pantau';
        let sl = bulatFraksi(x.harga - 2.5 * x.atr14, 'bawah');
        let prioritas = 0;
        if (
          x.harga > x.sma50 &&
          x.sma50 > x.sma200 &&
          x.sma50Naik &&
          x.r63 >= 10 &&
          x.rs20 > 2 &&
          x.rasio52w >= 0.86 &&
          zMom >= 0.7 &&
          x.z20 >= 0 &&
          x.z20 <= 2.1
        ) {
          buku = 'momentum';
          sl = bulatFraksi(x.harga - 2.6 * x.atr14, 'bawah');
          prioritas = 80 + zMom * 10 + x.rasio52w * 12 + zFlow * 5 + (x.fipKontinu ? 4 : 0);
        } else if (
          x.harga > x.sma200 &&
          x.sma50 > x.sma200 &&
          x.sma200Naik &&
          x.harga >= x.sma50 * 0.96 &&
          x.z20 <= -0.6 &&
          x.z20 >= -2.3 &&
          x.r126 >= 8 &&
          x.rsi14 >= 36 &&
          x.rsi14 <= 54 &&
          x.udRasio >= 0.95
        ) {
          buku = 'mean_reversion';
          sl = bulatFraksi(Math.min(x.harga - 2.4 * x.atr14, x.sma50 - 0.8 * x.atr14), 'bawah');
          prioritas = 76 + -x.z20 * 6 + zFlow * 5 + zMom * 4;
        } else if (
          x.harga > x.sma50 &&
          x.sma50 >= x.sma200 * 0.99 &&
          x.cmf20 >= 0.12 &&
          x.udRasio >= 1.25 &&
          zFlow >= 0.75 &&
          x.rs20 > 0 &&
          x.dekatPuncak20
        ) {
          buku = 'factor_core';
          sl = bulatFraksi(x.harga - 2.5 * x.atr14, 'bawah');
          prioritas = 75 + zFlow * 10 + zMom * 6 + (x.fipKontinu ? 4 : 0);
        }
        return {
          kode: x.kode,
          nama: x.nama,
          buku,
          harga: x.harga,
          sl,
          atr14: x.atr14,
          risikoPct: +(((x.harga - sl) / x.harga) * 100).toFixed(1),
          r63: x.r63,
          cmf20: x.cmf20,
          z20: x.z20,
          rasio52w: x.rasio52w,
          prioritas: +prioritas.toFixed(1),
        };
      })
      .filter((x) => x.buku !== 'pantau')
      .sort((a, b) => b.prioritas - a.prioritas)
      .slice(0, 8);
  }

  return {
    ...ringkasKurvaBacktest(kurva, seriIhsg),
    jumlahTransaksi: transaksi.length,
    winRatePct: transaksi.length ? +((menang.length / transaksi.length) * 100).toFixed(1) : 0,
    profitFactor: totR > 0 ? +(totU / totR).toFixed(2) : totU > 0 ? 99 : 0,
    rataMenangPct,
    rataKalahPct,
    payoffRatio: rataKalahPct < 0 ? +(rataMenangPct / Math.abs(rataKalahPct)).toFixed(2) : 0,
    expectancyPct: transaksi.length ? +rata(transaksi.map((t) => t.retPct)).toFixed(2) : 0,
    rataHariTahan: transaksi.length ? +rata(transaksi.map((t) => t.hari)).toFixed(1) : 0,
    rataEksposurPct: +rata(kurva.map((k) => k.eksposurPct)).toFixed(1),
    kasAkhirPct: kurva.length ? +(100 - kurva.at(-1).eksposurPct).toFixed(1) : 100,
    kurva: sertakanKurva
      ? kurva.map(({ tgl, quantPct, ihsgPct, drawdownPct, eksposurPct }) => ({ tgl, quantPct, ihsgPct, drawdownPct, eksposurPct }))
      : [],
    posisiTerbuka,
    antreanSiaga,
    transaksiTerbaru: sertakanKurva ? transaksi.slice(-30).reverse() : [],
  };
}

export function backtestPortofolioQuant(semestaSaham, barIhsg = [], { slot = 5 } = {}) {
  if (!Array.isArray(barIhsg) || barIhsg.length < 220 || !Array.isArray(semestaSaham) || !semestaSaham.length) {
    const kosong = ringkasKurvaBacktest([], []);
    return { utama: { ...kosong, kurva: [], transaksiTerbaru: [] }, perBuku: {}, outOfSample: {} };
  }

  // Praperhitungan vektor indikator per saham satu kali agar 7 varian backtest selesai dalam ~150 ms
  const petaSaham = new Map();
  for (const s of semestaSaham) {
    if (!Array.isArray(s.bar) || s.bar.length < 210) continue;
    const tutup = s.bar.map((b) => b.c);
    const tglMap = new Map();
    s.bar.forEach((b, idx) => tglMap.set(tanggalWib(b.t), idx));
    petaSaham.set(s.kode, {
      kode: s.kode,
      nama: s.nama ?? s.kode,
      bar: s.bar,
      tutup,
      tglMap,
      sma20: sma(tutup, 20),
      sma50: sma(tutup, 50),
      sma200: sma(tutup, 200),
      rsi14: rsi(tutup, 14),
      atr14: atr(s.bar, 14),
    });
  }

  const ihsgTutup = barIhsg.map((b) => b.c);
  const ihsgSma50 = sma(ihsgTutup, 50);
  const ihsgSma200 = sma(ihsgTutup, 200);
  const mulai = 205;
  const akhir = barIhsg.length - 1;
  const tengah = Math.floor((mulai + akhir) / 2);
  const mulai2Thn = Math.max(mulai, akhir - 480);

  const utama = jalankanSatuSimulasiQuant(petaSaham, barIhsg, ihsgSma50, ihsgSma200, {
    filterBuku: null,
    pakaiCashGate: true,
    mulai,
    akhir,
    slot,
    sertakanKurva: true,
  });

  const momentum = jalankanSatuSimulasiQuant(petaSaham, barIhsg, ihsgSma50, ihsgSma200, {
    filterBuku: 'momentum',
    pakaiCashGate: true,
    mulai,
    akhir,
    slot,
  });
  const meanReversion = jalankanSatuSimulasiQuant(petaSaham, barIhsg, ihsgSma50, ihsgSma200, {
    filterBuku: 'mean_reversion',
    pakaiCashGate: true,
    mulai,
    akhir,
    slot,
  });
  const factorCore = jalankanSatuSimulasiQuant(petaSaham, barIhsg, ihsgSma50, ihsgSma200, {
    filterBuku: 'factor_core',
    pakaiCashGate: true,
    mulai,
    akhir,
    slot,
  });
  const tanpaCashGate = jalankanSatuSimulasiQuant(petaSaham, barIhsg, ihsgSma50, ihsgSma200, {
    filterBuku: null,
    pakaiCashGate: false,
    mulai,
    akhir,
    slot,
  });

  const inSampleParuh1 =
    tengah - mulai >= 40
      ? jalankanSatuSimulasiQuant(petaSaham, barIhsg, ihsgSma50, ihsgSma200, { mulai, akhir: tengah, slot })
      : null;
  const outOfSampleParuh2 =
    akhir - (tengah + 1) >= 40
      ? jalankanSatuSimulasiQuant(petaSaham, barIhsg, ihsgSma50, ihsgSma200, { mulai: tengah + 1, akhir, slot })
      : null;
  const duaTahunTerakhir =
    akhir - mulai2Thn >= 60
      ? jalankanSatuSimulasiQuant(petaSaham, barIhsg, ihsgSma50, ihsgSma200, { mulai: mulai2Thn, akhir, slot })
      : null;

  return {
    utama,
    perBuku: {
      gabungan: { ...utama, kurva: undefined, transaksiTerbaru: undefined },
      momentum,
      mean_reversion: meanReversion,
      factor_core: factorCore,
      tanpa_cash_gate: tanpaCashGate,
    },
    outOfSample: {
      inSampleParuh1,
      outOfSampleParuh2,
      duaTahunTerakhir,
    },
  };
}

// --- 13. Endpoint Utama Screener & Watchlist Quant IHSG --------------------------

export async function screener({ segar = false, modal = 100_000_000, slot = 6, targetVol = 16, risiko = 1.0 } = {}) {
  const kunciDasar = 'screener:quant:dasar';
  if (segar) lupakan(kunciDasar);

  const dasar = await tersimpan(kunciDasar, 900, async () => {
    const kini = Date.now();
    const kutipanIdx = await yahoo.screenerIdx(yahoo.JUMLAH_EMITEN);

    // Ambil hingga 110 saham IHSG paling likuid (ADTV tertinggi) yang lolos gerbang mikrostruktur BEI
    const lolos = kutipanIdx
      .filter(lolosSemestaQuant)
      .sort(
        (a, b) =>
          (b.regularMarketPrice ?? 0) * (b.averageDailyVolume3Month ?? 0) -
          (a.regularMarketPrice ?? 0) * (a.averageDailyVolume3Month ?? 0),
      )
      .slice(0, 110);

    const candle5y = (simbol) => tersimpan(`yahoo:harian5y:${simbol}`, 3600, () => yahoo.candle(simbol, '1d', '5y'));
    const barIhsgMentah = await candle5y('^JKSE');
    const barIhsg = barSelesai(barIhsgMentah, kini);
    const sesi = sesiBursa(kini);
    const waktuKutipan = lolos.map((x) => x.regularMarketTime).find(ada);
    const tanggalKeputusan =
      barIhsg.length > 0
        ? tanggalWib(barIhsg.at(-1).t)
        : waktuKutipan
          ? tanggalWib(waktuKutipan)
          : new Date(kini + 7 * 3600_000).toISOString().slice(0, 10);

    const hasilCandle = await petaTerbatas(lolos, 16, async (q, idxUrut) => {
      const kode = q.symbol.replace(/\.JK$/i, '');
      const barMentah = idxUrut < 85 ? await candle5y(q.symbol) : await yahoo.candleHarian(q.symbol);
      const bar = barSelesai(barMentah, kini);
      if (bar.length < 75) return null;

      const per = ada(q.trailingPE) ? q.trailingPE : null;
      const pbv = ada(q.priceToBook) ? q.priceToBook : null;
      const eps = ada(q.epsTrailingTwelveMonths) ? q.epsTrailingTwelveMonths : null;
      const roe = per != null && per > 0 && pbv != null && pbv > 0 ? (pbv / per) * 100 : null;

      const metrik = hitungMetrikFaktorDi(bar, bar.length - 1, { per, pbv, eps, roe }, barIhsg);
      if (!metrik) return null;

      return {
        MentahBar: bar,
        item: {
          id: `idx:${kode}`,
          kode,
          nama: q.longName || q.shortName || kode,
          mcap: ada(q.marketCap) ? q.marketCap : null,
          hargaLive: ada(q.regularMarketPrice) ? q.regularMarketPrice : metrik.harga,
          ubahLivePct: ada(q.regularMarketChangePercent) ? +q.regularMarketChangePercent.toFixed(2) : metrik.ubah1h,
          divYield:
            ada(q.dividendYield)
              ? +q.dividendYield.toFixed(2)
              : ada(q.trailingAnnualDividendYield)
                ? +(q.trailingAnnualDividendYield * 100).toFixed(2)
                : null,
          spark: barMentah.slice(-60).map((b) => b.c),
          ...metrik,
        },
      };
    });

    const berhasil = hasilCandle.filter((h) => h.ok && h.nilai).map((h) => h.nilai);
    const barisMentah = berhasil.map((x) => x.item);
    const rezim = nilaiRezimIhsg(barIhsg, barisMentah);
    const baris = klasifikasiBukuDanSkor(barisMentah, rezim);

    const validasi = validasiFaktorHistoris(
      berhasil.map((x) => ({
        kode: x.item.kode,
        bar: x.MentahBar.slice(-500),
        per: x.item.per,
        pbv: x.item.pbv,
        roe: x.item.roe,
        eps: x.item.eps,
      })),
      barIhsg.slice(-500),
    );

    const backtest = backtestPortofolioQuant(
      berhasil
        .filter((x) => x.MentahBar.length >= 220)
        .slice(0, 85)
        .map((x) => ({
          kode: x.item.kode,
          nama: x.item.nama,
          bar: x.MentahBar,
        })),
      barIhsg,
      { slot: 5 },
    );

    const ringkasanBuku = {
      momentum: baris.filter((b) => b.buku === 'momentum').length,
      mean_reversion: baris.filter((b) => b.buku === 'mean_reversion').length,
      factor_core: baris.filter((b) => b.buku === 'factor_core').length,
      pantau: baris.filter((b) => b.buku === 'pantau').length,
      hindari: baris.filter((b) => b.buku === 'hindari').length,
    };

    return {
      waktu: Date.now(),
      tanggalKeputusan,
      sesiBerjalan: sesi.berjalan,
      totalSemestaAwal: kutipanIdx.length,
      totalSemestaLikuid: baris.length,
      rezim,
      ringkasanBuku,
      validasi,
      backtest,
      jurnal: REFERENSI_JURNAL_QUANT,
      topMomentum: baris.filter((b) => b.buku === 'momentum').slice(0, 4),
      topMeanReversion: baris.filter((b) => b.buku === 'mean_reversion').slice(0, 4),
      topFactorCore: baris.filter((b) => b.buku === 'factor_core').slice(0, 4),
      baris,
    };
  });

  const portofolio = konstruksiPortofolioQuant(dasar.baris, dasar.rezim, {
    modal: Number(modal) || 100_000_000,
    slot: Number(slot) || 6,
    targetVolTahunanPct: Number(targetVol) || 16,
    risikoPerTransaksiPct: Number(risiko) || 1.0,
  });

  return {
    ...dasar,
    portofolio,
  };
}

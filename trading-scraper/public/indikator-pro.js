// Pustaka Indikator Pro setara TradingView & Arthara (Isomorfik Browser + Node.js, Tanpa Dependensi):
// Mencakup Smart Money Concepts (Struktur Pasar BOS/CHoCH, Order Block Supply/Demand, Tabel MTF),
// Siklus Wyckoff (Akumulasi/Distribusi, Fase A/B, SOS/SOW/Sapuan/LPS), QVWAP ±1σ/±2σ Kuartalan,
// Volume Profile (VPVR + POC + Value Area 70%), Aliran Slipstream (Smart-Money Order Flow),
// Bollinger Bands, Ichimoku Kumo, Supertrend, Parabolic SAR, Heikin Ashi, EMA, MACD, StochRSI, CMF, OBV, & ADX/DMI.

export const KATALOG_INDIKATOR = [
  // --- Kelompok 1: Smart Money, Wyckoff & Volume Institusional (Gaya Arthara) ---
  {
    kunci: 'strukturPasar',
    nama: 'Struktur Pasar (SMC · BOS/CHoCH & Supply/Demand)',
    singkat: 'Struktur pasar',
    kategori: 'smart_money',
    panel: 'utama',
    ket: 'Mendeteksi Break of Structure (BOS), Change of Character (CHoCH), Sapuan Likuiditas, Order Block Supply/Demand, zona Premium/Diskon, & tabel Multi-Timeframe.',
  },
  {
    kunci: 'wyckoff',
    nama: 'Siklus Fase Wyckoff (Akumulasi / Distribusi)',
    singkat: 'Wyckoff',
    kategori: 'smart_money',
    panel: 'utama',
    ket: 'Memetakan kotak konsolidasi Smart Money (Akumulasi vs Distribusi), pembagian Fase A/B, serta sinyal SOS, SOW, LPS, dan Sapuan/Spring.',
  },
  {
    kunci: 'qvwap',
    nama: 'QVWAP (Quarterly / Anchored VWAP ±1σ & ±2σ)',
    singkat: 'QVWAP',
    kategori: 'smart_money',
    panel: 'utama',
    ket: 'Harga rata-rata tertimbang volume kuartalan (reset tiap awal kuartal pada grafik harian) lengkap dengan pita deviasi standar ±1σ dan ±2σ.',
  },
  {
    kunci: 'volumeProfile',
    nama: 'Volume Profile (VPVR · POC & Value Area 70%)',
    singkat: 'Volume profile',
    kategori: 'smart_money',
    panel: 'utama',
    ket: 'Histogram distribusi volume beli vs jual berdasarkan level harga di sisi kanan grafik, garis Point of Control (POC), dan Value Area 70%.',
  },
  {
    kunci: 'sr',
    nama: 'Support & Resistance Channels (Pivot Multi-Kanal)',
    singkat: 'S/R Channel',
    kategori: 'smart_money',
    panel: 'utama',
    ket: 'Pita zona support & resisten terkuat berdasarkan pengelompokan pivot historis.',
  },
  {
    kunci: 'slipstream',
    nama: 'Aliran Slipstream (Smart-Money Order Flow %)',
    singkat: 'Aliran Slipstream',
    kategori: 'smart_money',
    panel: 'bawah',
    ket: 'Sub-panel tekanan aliran dana bersih (Beli vs Jual), garis tren akumulasi kumulatif, dan jejak partisipasi volume pemain besar.',
  },

  // --- Kelompok 2: Overlay Tren, Moving Average & Volatilitas (TradingView) ---
  {
    kunci: 'sma20',
    nama: 'SMA 20 (Simple Moving Average)',
    singkat: 'SMA 20',
    kategori: 'overlay',
    panel: 'utama',
    ket: 'Rata-rata bergerak sederhana 20 bar (tren jangka pendek) + MA 20 pada histogram volume.',
  },
  {
    kunci: 'sma50',
    nama: 'SMA 50 (Simple Moving Average)',
    singkat: 'SMA 50',
    kategori: 'overlay',
    panel: 'utama',
    ket: 'Rata-rata bergerak sederhana 50 bar (acuan tren menengah institusional).',
  },
  {
    kunci: 'sma100',
    nama: 'SMA 100 (Simple Moving Average)',
    singkat: 'SMA 100',
    kategori: 'overlay',
    panel: 'utama',
    ket: 'Rata-rata bergerak sederhana 100 bar.',
  },
  {
    kunci: 'sma200',
    nama: 'SMA 200 (Garis Jangkar Tren Panjang)',
    singkat: 'SMA 200',
    kategori: 'overlay',
    panel: 'utama',
    ket: 'Batas pemisah utama fase Bullish vs Bearish jangka panjang.',
  },
  {
    kunci: 'emaRibbon',
    nama: 'EMA Ribbon (EMA 9 · 21 · 55)',
    singkat: 'EMA 9/21/55',
    kategori: 'overlay',
    panel: 'utama',
    ket: 'Tiga garis Exponential Moving Average responsif untuk membaca akselerasi dan pullback momentum.',
  },
  {
    kunci: 'bollinger',
    nama: 'Bollinger Bands (20, 2σ)',
    singkat: 'BB (20, 2)',
    kategori: 'overlay',
    panel: 'utama',
    ket: 'Pita volatilitas 2 standar deviasi di sekitar SMA 20 untuk mendeteksi penyempitan (squeeze) dan jenuh harga.',
  },
  {
    kunci: 'supertrend',
    nama: 'Supertrend (ATR 10 × 3)',
    singkat: 'Supertrend',
    kategori: 'overlay',
    panel: 'utama',
    ket: 'Garis trailing stop dinamis berbasis ATR yang berubah warna hijau (Bullish) dan merah (Bearish).',
  },
  {
    kunci: 'ichimoku',
    nama: 'Ichimoku Cloud (9, 26, 52 · Kumo)',
    singkat: 'Ichimoku',
    kategori: 'overlay',
    panel: 'utama',
    ket: 'Sistem keseimbangan grafik Jepang lengkap dengan Tenkan-sen, Kijun-sen, dan awan Kumo (Senkou Span A & B).',
  },
  {
    kunci: 'psar',
    nama: 'Parabolic SAR (0,02 / 0,20)',
    singkat: 'Parabolic SAR',
    kategori: 'overlay',
    panel: 'utama',
    ket: 'Titik-titik pengawal percepatan tren dan pembalikan arah (Stop and Reverse).',
  },

  // --- Kelompok 3: Osilator Momentum, Arus Dana & Kekuatan Tren (Sub-Panel) ---
  {
    kunci: 'rsi',
    nama: 'RSI 14 + Garis Sinyal SMA 14',
    singkat: 'RSI 14',
    kategori: 'osilator',
    panel: 'bawah',
    ket: 'Relative Strength Index Wilder (14) lengkap dengan batas jenuh beli 70 / jenuh jual 30 dan rata-rata sinyal.',
  },
  {
    kunci: 'macd',
    nama: 'MACD (12, 26, 9 · Histogram 4-Warna)',
    singkat: 'MACD',
    kategori: 'osilator',
    panel: 'bawah',
    ket: 'Moving Average Convergence Divergence dengan histogram momentum membesar/mengecil khas TradingView.',
  },
  {
    kunci: 'stochRsi',
    nama: 'Stochastic RSI (14, 14, 3, 3)',
    singkat: 'Stoch RSI',
    kategori: 'osilator',
    panel: 'bawah',
    ket: 'Osilator sensitif %K dan %D atas RSI untuk menangkap titik balik ayunan jangka pendek.',
  },
  {
    kunci: 'cmf',
    nama: 'Chaikin Money Flow (CMF 20)',
    singkat: 'CMF 20',
    kategori: 'osilator',
    panel: 'bawah',
    ket: 'Mengukur tekanan akumulasi (> 0) vs distribusi (< 0) berbasis posisi penutupan candle dan volume 20 bar.',
  },
  {
    kunci: 'obv',
    nama: 'On-Balance Volume (OBV + EMA 20)',
    singkat: 'OBV',
    kategori: 'osilator',
    panel: 'bawah',
    ket: 'Kumulatif aliran volume naik dikurangi volume turun beserta garis tren EMA 20.',
  },
  {
    kunci: 'adx',
    nama: 'ADX & DMI (14 · +DI / −DI / Kekuatan Tren)',
    singkat: 'ADX 14',
    kategori: 'osilator',
    panel: 'bawah',
    ket: 'Average Directional Index (> 25 menandakan tren kuat) beserta garis arah +DI (hijau) dan −DI (merah).',
  },
];

const semuaMati = Object.fromEntries(KATALOG_INDIKATOR.map((k) => [k.kunci, false]));

export const PRESET_INDIKATOR = {
  arthara: {
    label: '✨ Smart Money (Gaya Arthara)',
    opsi: {
      ...semuaMati,
      strukturPasar: true,
      wyckoff: true,
      qvwap: true,
      volumeProfile: true,
      slipstream: true,
    },
  },
  tradingview: {
    label: '📊 Swing Pro TradingView',
    opsi: {
      ...semuaMati,
      emaRibbon: true,
      sma200: true,
      bollinger: true,
      volumeProfile: true,
      rsi: true,
      macd: true,
    },
  },
  klasik: {
    label: '📈 Standar Pantau Pasar',
    opsi: {
      ...semuaMati,
      sma20: true,
      sma50: true,
      sma100: true,
      sma200: true,
      sr: true,
      rsi: true,
    },
  },
  bersih: {
    label: '🧹 Grafik Bersih (Price Action)',
    opsi: { ...semuaMati },
  },
};

// --- Fungsi Matematika Dasar -----------------------------------------------------

const jepit = (v, min, max) => Math.max(min, Math.min(max, v));
const WIB = 7 * 3600;

export function sma(nilai, periode) {
  const n = nilai.length;
  const hasil = new Array(n).fill(null);
  if (periode <= 0 || n < periode) return hasil;
  let jum = 0;
  let cacahNull = 0;
  for (let i = 0; i < n; i++) {
    const v = nilai[i];
    if (v == null || !Number.isFinite(v)) cacahNull++;
    else jum += v;
    if (i >= periode) {
      const lama = nilai[i - periode];
      if (lama == null || !Number.isFinite(lama)) cacahNull--;
      else jum -= lama;
    }
    if (i >= periode - 1 && cacahNull === 0) hasil[i] = jum / periode;
  }
  return hasil;
}

export function ema(nilai, periode) {
  const n = Array.isArray(nilai) ? nilai.length : 0;
  const hasil = new Array(n).fill(null);
  if (n < periode || periode <= 0) return hasil;
  const k = 2 / (periode + 1);
  let jum = 0;
  let valid = 0;
  let e = null;
  for (let i = 0; i < n; i++) {
    const v = nilai[i];
    if (v == null || !Number.isFinite(v)) continue;
    if (e === null) {
      jum += v;
      valid++;
      if (valid === periode) {
        e = jum / periode;
        hasil[i] = e;
      }
    } else {
      e = v * k + e * (1 - k);
      hasil[i] = e;
    }
  }
  return hasil;
}

export function rsi(nilai, periode = 14) {
  const n = nilai.length;
  const hasil = new Array(n).fill(null);
  if (n <= periode) return hasil;
  let naik = 0;
  let turun = 0;
  for (let i = 1; i <= periode; i++) {
    const d = nilai[i] - nilai[i - 1];
    if (d > 0) naik += d;
    else turun -= d;
  }
  naik /= periode;
  turun /= periode;
  const hitung = () => (turun === 0 ? 100 : 100 - 100 / (1 + naik / turun));
  hasil[periode] = hitung();
  for (let i = periode + 1; i < n; i++) {
    const d = nilai[i] - nilai[i - 1];
    naik = (naik * (periode - 1) + Math.max(d, 0)) / periode;
    turun = (turun * (periode - 1) + Math.max(-d, 0)) / periode;
    hasil[i] = hitung();
  }
  return hasil;
}

export function atr(bar, periode = 14) {
  const n = bar.length;
  const hasil = new Array(n).fill(null);
  if (n <= periode) return hasil;
  const tr = bar.map((b, i) =>
    i === 0 ? b.h - b.l : Math.max(b.h - b.l, Math.abs(b.h - bar[i - 1].c), Math.abs(b.l - bar[i - 1].c)),
  );
  let a = tr.slice(1, periode + 1).reduce((s, x) => s + x, 0) / periode;
  hasil[periode] = a;
  for (let i = periode + 1; i < n; i++) {
    a = (a * (periode - 1) + tr[i]) / periode;
    hasil[i] = a;
  }
  return hasil;
}

export function macd(nilai, cepat = 12, lambat = 26, sinyal = 9) {
  const n = nilai.length;
  const ec = ema(nilai, cepat);
  const el = ema(nilai, lambat);
  const garis = new Array(n).fill(null);
  for (let i = 0; i < n; i++) if (ec[i] != null && el[i] != null) garis[i] = ec[i] - el[i];
  const sig = ema(garis, sinyal);
  const hist = new Array(n).fill(null);
  for (let i = 0; i < n; i++) if (garis[i] != null && sig[i] != null) hist[i] = garis[i] - sig[i];
  return { garis, signal: sig, hist };
}

// --- 1. Heikin Ashi & Overlay Tren / Volatilitas ---------------------------------

export function heikinAshi(bar) {
  const hasil = [];
  for (let i = 0; i < bar.length; i++) {
    const b = bar[i];
    const haC = (b.o + b.h + b.l + b.c) / 4;
    const haO = i === 0 ? (b.o + b.c) / 2 : (hasil[i - 1].o + hasil[i - 1].c) / 2;
    const haH = Math.max(b.h, haO, haC);
    const haL = Math.min(b.l, haO, haC);
    hasil.push({ t: b.t, o: haO, h: haH, l: haL, c: haC, v: b.v });
  }
  return hasil;
}

export function bollingerBands(tutup, periode = 20, mult = 2) {
  const n = tutup.length;
  const tengah = sma(tutup, periode);
  const atas = new Array(n).fill(null);
  const bawah = new Array(n).fill(null);
  for (let i = periode - 1; i < n; i++) {
    const m = tengah[i];
    if (m == null) continue;
    let jumSq = 0;
    for (let j = i - periode + 1; j <= i; j++) jumSq += (tutup[j] - m) ** 2;
    const sd = Math.sqrt(jumSq / periode);
    atas[i] = m + mult * sd;
    bawah[i] = m - mult * sd;
  }
  return { atas, tengah, bawah };
}

// QVWAP (Quarterly VWAP pada timeframe harian/mingguan; Daily/Weekly VWAP pada intraday) + pita ±1σ & ±2σ
export function qvwapBands(bar, intraday = false) {
  const n = bar.length;
  const vwap = new Array(n).fill(null);
  const atas1 = new Array(n).fill(null);
  const bawah1 = new Array(n).fill(null);
  const atas2 = new Array(n).fill(null);
  const bawah2 = new Array(n).fill(null);
  const batasReset = [];

  let kunciPeriode = null;
  let jumPV = 0;
  let jumPV2 = 0;
  let jumV = 0;

  for (let i = 0; i < n; i++) {
    const b = bar[i];
    const d = new Date((b.t + WIB) * 1000);
    const kunci = intraday
      ? `${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}`
      : `${d.getUTCFullYear()}-Q${Math.floor(d.getUTCMonth() / 3)}`;

    if (kunci !== kunciPeriode) {
      kunciPeriode = kunci;
      jumPV = 0;
      jumPV2 = 0;
      jumV = 0;
      if (i > 0) batasReset.push(b.t);
    }

    const tp = (b.h + b.l + b.c) / 3;
    const vol = Math.max(1, b.v || 1);
    jumPV += tp * vol;
    jumPV2 += tp * tp * vol;
    jumV += vol;

    const vw = jumPV / jumV;
    const varians = Math.max(0, jumPV2 / jumV - vw * vw);
    const sd = Math.sqrt(varians);

    vwap[i] = vw;
    atas1[i] = vw + sd;
    bawah1[i] = Math.max(0, vw - sd);
    atas2[i] = vw + 2 * sd;
    bawah2[i] = Math.max(0, vw - 2 * sd);
  }

  return { vwap, atas1, bawah1, atas2, bawah2, batasReset };
}

export function supertrend(bar, periode = 10, mult = 3) {
  const n = bar.length;
  const a = atr(bar, periode);
  const nilai = new Array(n).fill(null);
  const arah = new Array(n).fill(null);
  let atasFinal = 0;
  let bawahFinal = 0;
  let dir = 1;

  for (let i = periode; i < n; i++) {
    if (a[i] == null) continue;
    const hl2 = (bar[i].h + bar[i].l) / 2;
    const atasDasar = hl2 + mult * a[i];
    const bawahDasar = hl2 - mult * a[i];

    if (i === periode) {
      atasFinal = atasDasar;
      bawahFinal = bawahDasar;
      dir = bar[i].c >= hl2 ? 1 : -1;
    } else {
      const cPrev = bar[i - 1].c;
      atasFinal = atasDasar < atasFinal || cPrev > atasFinal ? atasDasar : atasFinal;
      bawahFinal = bawahDasar > bawahFinal || cPrev < bawahFinal ? bawahDasar : bawahFinal;
      if (dir === -1 && bar[i].c > atasFinal) dir = 1;
      else if (dir === 1 && bar[i].c < bawahFinal) dir = -1;
    }
    arah[i] = dir;
    nilai[i] = dir === 1 ? bawahFinal : atasFinal;
  }
  return { nilai, arah };
}

export function parabolicSar(bar, langkah = 0.02, maks = 0.2) {
  const n = bar.length;
  const nilai = new Array(n).fill(null);
  const arah = new Array(n).fill(null);
  if (n < 3) return { nilai, arah };

  let naik = bar[1].c >= bar[0].c;
  let sar = naik ? bar[0].l : bar[0].h;
  let ep = naik ? bar[1].h : bar[1].l;
  let af = langkah;

  for (let i = 1; i < n; i++) {
    const b = bar[i];
    nilai[i] = sar;
    arah[i] = naik ? 1 : -1;

    let sarBerikut = sar + af * (ep - sar);
    if (naik) {
      if (i >= 2) sarBerikut = Math.min(sarBerikut, bar[i - 1].l, bar[i - 2].l);
      if (b.l < sarBerikut) {
        naik = false;
        sarBerikut = ep;
        ep = b.l;
        af = langkah;
      } else if (b.h > ep) {
        ep = b.h;
        af = Math.min(maks, af + langkah);
      }
    } else {
      if (i >= 2) sarBerikut = Math.max(sarBerikut, bar[i - 1].h, bar[i - 2].h);
      if (b.h > sarBerikut) {
        naik = true;
        sarBerikut = ep;
        ep = b.h;
        af = langkah;
      } else if (b.l < ep) {
        ep = b.l;
        af = Math.min(maks, af + langkah);
      }
    }
    sar = sarBerikut;
  }
  return { nilai, arah };
}

export function ichimoku(bar, pTenkan = 9, pKijun = 26, pSenkouB = 52) {
  const n = bar.length;
  const titikTengah = (akhir, p) => {
    if (akhir < p - 1) return null;
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = akhir - p + 1; j <= akhir; j++) {
      if (bar[j].h > hi) hi = bar[j].h;
      if (bar[j].l < lo) lo = bar[j].l;
    }
    return (hi + lo) / 2;
  };

  const tenkan = new Array(n).fill(null);
  const kijun = new Array(n).fill(null);
  const spanA = new Array(n).fill(null);
  const spanB = new Array(n).fill(null);

  for (let i = 0; i < n; i++) {
    tenkan[i] = titikTengah(i, pTenkan);
    kijun[i] = titikTengah(i, pKijun);
    // Geser Senkou Span ke posisi bar saat ini dari 26 bar sebelumnya (tanpa melampaui batas kanan array)
    const asal = Math.max(0, i - pKijun);
    const tAsal = titikTengah(asal, pTenkan);
    const kAsal = titikTengah(asal, pKijun);
    const bAsal = titikTengah(asal, pSenkouB);
    if (tAsal != null && kAsal != null) spanA[i] = (tAsal + kAsal) / 2;
    if (bAsal != null) spanB[i] = bAsal;
  }
  return { tenkan, kijun, spanA, spanB };
}

// --- 2. Smart Money Concepts (Struktur Pasar BOS/CHoCH, Supply/Demand, Tabel MTF) -

function cariPivotAyunan(bar, kiri, kanan) {
  const highs = [];
  const lows = [];
  for (let i = kiri; i < bar.length - kanan; i++) {
    let puncak = true;
    let lembah = true;
    for (let j = i - kiri; j <= i + kanan; j++) {
      if (j === i) continue;
      if (bar[j].h >= bar[i].h) puncak = false;
      if (bar[j].l <= bar[i].l) lembah = false;
      if (!puncak && !lembah) break;
    }
    if (puncak) highs.push({ idx: i, t: bar[i].t, harga: bar[i].h });
    if (lembah) lows.push({ idx: i, t: bar[i].t, harga: bar[i].l });
  }
  return { highs, lows };
}

function analisisSatuKerangkaSmc(bar, internal = false) {
  if (bar.length < 20) {
    return {
      garis: [],
      sapuan: [],
      zona: [],
      labelStruktur: 'Data pendek',
      arahAkhir: 0,
      rentang: null,
    };
  }
  const kiri = internal ? 2 : 5;
  const kanan = internal ? 2 : 3;
  const { highs, lows } = cariPivotAyunan(bar, kiri, kanan);
  const garis = [];
  const sapuan = [];
  const zonaMentah = [];

  let ptrH = 0;
  let ptrL = 0;
  let aktifH = null;
  let aktifL = null;
  let arah = 0;
  let idxSapuanTerakhir = -99;

  for (let i = kiri + kanan; i < bar.length; i++) {
    // Pivot baru baru terkonfirmasi pada bar (pivot.idx + kanan) -> bebas lookahead!
    while (ptrH < highs.length && highs[ptrH].idx + kanan <= i) {
      aktifH = { ...highs[ptrH], ditembus: false, disapu: false };
      ptrH++;
    }
    while (ptrL < lows.length && lows[ptrL].idx + kanan <= i) {
      aktifL = { ...lows[ptrL], ditembus: false, disapu: false };
      ptrL++;
    }

    const b = bar[i];

    // Cek tembusan atas (Bullish BOS / CHoCH) atau Sapuan Likuiditas Atas
    if (aktifH && !aktifH.ditembus) {
      if (b.c > aktifH.harga) {
        const label = arah === -1 ? (internal ? 'i-CHoCH' : 'CHoCH') : internal ? 'i-BOS' : 'BOS';
        garis.push({
          label,
          arah: 1,
          internal,
          harga: aktifH.harga,
          idxAwal: aktifH.idx,
          tAwal: aktifH.t,
          idxAkhir: i,
          tAkhir: b.t,
        });
        if (!internal) {
          // Order Block Demand = candle titik terendah di antara pivot high dan bar penembus
          let idxMin = aktifH.idx;
          for (let k = aktifH.idx; k <= i; k++) if (bar[k].l <= bar[idxMin].l) idxMin = k;
          const ob = bar[idxMin];
          const rentangMaks = (b.h - ob.l) * 0.28;
          zonaMentah.push({
            jenis: 'demand',
            bawah: ob.l,
            atas: Math.min(Math.max(ob.o, ob.c, ob.l + (ob.h - ob.l) * 0.6), ob.l + Math.max(1, rentangMaks)),
            idxAwal: idxMin,
            tAwal: ob.t,
            termitigasi: false,
          });
        }
        arah = 1;
        aktifH.ditembus = true;
      } else if (!internal && !aktifH.disapu && i - idxSapuanTerakhir >= 10 && b.h > aktifH.harga && b.c < aktifH.harga) {
        sapuan.push({ jenis: 'atas', label: 'Sapuan', idx: i, t: b.t, harga: b.h });
        aktifH.disapu = true;
        idxSapuanTerakhir = i;
      }
    }

    // Cek tembusan bawah (Bearish BOS / CHoCH) atau Sapuan Likuiditas Bawah
    if (aktifL && !aktifL.ditembus) {
      if (b.c < aktifL.harga) {
        const label = arah === 1 ? (internal ? 'i-CHoCH' : 'CHoCH') : internal ? 'i-BOS' : 'BOS';
        garis.push({
          label,
          arah: -1,
          internal,
          harga: aktifL.harga,
          idxAwal: aktifL.idx,
          tAwal: aktifL.t,
          idxAkhir: i,
          tAkhir: b.t,
        });
        if (!internal) {
          let idxMax = aktifL.idx;
          for (let k = aktifL.idx; k <= i; k++) if (bar[k].h >= bar[idxMax].h) idxMax = k;
          const ob = bar[idxMax];
          const rentangMaks = (ob.h - b.l) * 0.28;
          zonaMentah.push({
            jenis: 'supply',
            atas: ob.h,
            bawah: Math.max(Math.min(ob.o, ob.c, ob.h - (ob.h - ob.l) * 0.6), ob.h - Math.max(1, rentangMaks)),
            idxAwal: idxMax,
            tAwal: ob.t,
            termitigasi: false,
          });
        }
        arah = -1;
        aktifL.ditembus = true;
      } else if (!internal && !aktifL.disapu && i - idxSapuanTerakhir >= 10 && b.l < aktifL.harga && b.c > aktifL.harga) {
        sapuan.push({ jenis: 'bawah', label: 'Sapuan', idx: i, t: b.t, harga: b.l });
        aktifL.disapu = true;
        idxSapuanTerakhir = i;
      }
    }

    // Periksa apakah Order Block lama sudah ditembus penuh (mitigasi/hangus)
    if (!internal) {
      for (const z of zonaMentah) {
        if (z.termitigasi || i <= z.idxAwal + 2) continue;
        if (z.jenis === 'demand' && b.c < z.bawah) z.termitigasi = true;
        if (z.jenis === 'supply' && b.c > z.atas) z.termitigasi = true;
      }
    }
  }

  // Rangkai label urutan ayunan terakhir (mis. "HL HH LL Sideways" atau "LL LH LL Bearish")
  const ayunanGabung = [];
  for (let k = 1; k < highs.length; k++) {
    ayunanGabung.push({ idx: highs[k].idx, kode: highs[k].harga >= highs[k - 1].harga ? 'HH' : 'LH' });
  }
  for (let k = 1; k < lows.length; k++) {
    ayunanGabung.push({ idx: lows[k].idx, kode: lows[k].harga >= lows[k - 1].harga ? 'HL' : 'LL' });
  }
  ayunanGabung.sort((a, b) => a.idx - b.idx);
  const tigaAkhir = ayunanGabung.slice(-3).map((x) => x.kode).join(' ') || 'Netral';
  const teksArah = arah > 0 ? 'Bullish' : arah < 0 ? 'Bearish' : 'Sideways';
  const labelStruktur = `${tigaAkhir} ${teksArah}`.trim();

  // Dealing Range (High kuat vs Low lemah pada ~95 candle terakhir)
  const potong = bar.slice(-Math.min(95, bar.length));
  const atas = Math.max(...potong.map((x) => x.h));
  const bawah = Math.min(...potong.map((x) => x.l));
  const ekuilibrium = (atas + bawah) / 2;
  const cKini = bar.at(-1).c;
  const pctRentang = atas > bawah ? Math.round(((cKini - bawah) / (atas - bawah)) * 100) : 50;
  const labelRentang =
    pctRentang >= 55 ? `Premium ${pctRentang}%` : pctRentang <= 45 ? `Diskon ${100 - pctRentang}%` : `Ekuilibrium ${pctRentang}%`;

  const zonaAktif = zonaMentah.filter((z) => !z.termitigasi);
  // Pastikan selalu ada minimal 1 zona referensi terdekat bila semua OB lama sudah termitigasi
  if (!zonaAktif.length && zonaMentah.length) zonaAktif.push(zonaMentah.at(-1));

  const saringZonaTerpisah = (daftar, maks = 2) => {
    const dipilih = [];
    for (const z of daftar) {
      if (dipilih.length >= maks) break;
      const midZ = (z.atas + z.bawah) / 2;
      const tabrakan = dipilih.some((ada) => {
        const midAda = (ada.atas + ada.bawah) / 2;
        const tumpang = !(z.atas < ada.bawah || z.bawah > ada.atas);
        const terlaluDekat = Math.abs(midZ - midAda) / Math.max(1, cKini) < 0.022;
        return tumpang || terlaluDekat;
      });
      if (!tabrakan) dipilih.push(z);
    }
    return dipilih;
  };

  const supplyAtas = saringZonaTerpisah(
    zonaAktif
      .filter((z) => z.jenis === 'supply' && z.atas >= cKini * 0.99)
      .sort((a, b) => a.bawah - b.bawah),
    2,
  );
  const demandBawah = saringZonaTerpisah(
    zonaAktif
      .filter((z) => z.jenis === 'demand' && z.bawah <= cKini * 1.01)
      .sort((a, b) => b.atas - a.atas),
    2,
  );
  const zonaPilihan = [...supplyAtas, ...demandBawah];
  if (!zonaPilihan.length && zonaAktif.length) zonaPilihan.push(...saringZonaTerpisah(zonaAktif.slice().reverse(), 2));

  return {
    garis,
    sapuan: sapuan.slice(-6),
    zona: zonaPilihan,
    labelStruktur,
    arahAkhir: arah,
    rentang: {
      atas,
      bawah,
      ekuilibrium,
      pctRentang,
      labelRentang,
      labelAtas: arah <= 0 ? 'High kuat' : 'High lemah',
      labelBawah: arah >= 0 ? 'Low kuat' : 'Low lemah',
    },
  };
}

function agregasiBarKePeriode(bar, mode = 'minggu') {
  const peta = new Map();
  for (const b of bar) {
    const d = new Date((b.t + WIB) * 1000);
    let kunci;
    if (mode === 'bulan') {
      kunci = `${d.getUTCFullYear()}-${d.getUTCMonth()}`;
    } else {
      // Minggu bursa Senin..Jumat
      const hari = Math.floor((b.t + WIB) / 86400);
      const pekan = Math.floor((hari + 3) / 7);
      kunci = `W-${pekan}`;
    }
    const ada = peta.get(kunci);
    if (!ada) peta.set(kunci, { t: b.t, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v });
    else {
      ada.h = Math.max(ada.h, b.h);
      ada.l = Math.min(ada.l, b.l);
      ada.c = b.c;
      ada.v += b.v;
    }
  }
  return [...peta.values()];
}

export function strukturPasar(bar, intraday = false) {
  const eks = analisisSatuKerangkaSmc(bar, false);
  const int = analisisSatuKerangkaSmc(bar, true);
  const cKini = bar.at(-1)?.c ?? 0;

  const formatZonaTerdekat = (zona) => {
    const parts = [];
    const sup = zona.find((z) => z.jenis === 'supply');
    const dem = zona.find((z) => z.jenis === 'demand');
    if (sup && cKini > 0) {
      const d = ((sup.bawah - cKini) / cKini) * 100;
      parts.push(d <= 0 && cKini <= sup.atas ? 'Di zona Supply' : `Supply ${d >= 0 ? '+' : ''}${d.toFixed(1)}%`);
    }
    if (dem && cKini > 0) {
      const d = ((dem.atas - cKini) / cKini) * 100;
      parts.push(d >= 0 && cKini >= dem.bawah ? 'Di zona Demand' : `Demand ${d.toFixed(1)}%`);
    }
    return parts.join(' · ') || 'Menunggu OB baru';
  };

  const intLabel = int.arahAkhir > 0 ? 'int. Bullish' : int.arahAkhir < 0 ? 'int. Bearish' : 'int. Netral';
  const tabelMtf = [
    {
      periode: intraday ? 'Intraday' : '1D',
      struktur: `${eks.labelStruktur} · ${intLabel}`,
      arah: eks.arahAkhir,
      rentang: eks.rentang?.labelRentang ?? '–',
      zonaTerdekat: formatZonaTerdekat(eks.zona),
    },
  ];

  let arahW = eks.arahAkhir;
  let arahM = eks.arahAkhir;
  if (!intraday && bar.length >= 90) {
    const barW = agregasiBarKePeriode(bar, 'minggu');
    if (barW.length >= 22) {
      const smcW = analisisSatuKerangkaSmc(barW, false);
      arahW = smcW.arahAkhir;
      tabelMtf.push({
        periode: '1W',
        struktur: smcW.labelStruktur,
        arah: smcW.arahAkhir,
        rentang: smcW.rentang?.labelRentang ?? '–',
        zonaTerdekat: formatZonaTerdekat(smcW.zona),
      });
    }
    const barM = agregasiBarKePeriode(bar, 'bulan');
    if (barM.length >= 20) {
      const smcM = analisisSatuKerangkaSmc(barM, false);
      arahM = smcM.arahAkhir;
      tabelMtf.push({
        periode: '1M',
        struktur: smcM.labelStruktur,
        arah: smcM.arahAkhir,
        rentang: smcM.rentang?.labelRentang ?? '–',
        zonaTerdekat: formatZonaTerdekat(smcM.zona),
      });
    } else {
      // Fallback ringkasan makro dari 200 bar harian bila jumlah bulan < 20
      const tinggiM = Math.max(...bar.map((x) => x.h));
      const rendahM = Math.min(...bar.map((x) => x.l));
      const pctM = tinggiM > rendahM ? Math.round(((cKini - rendahM) / (tinggiM - rendahM)) * 100) : 50;
      arahM = cKini >= (tinggiM + rendahM) / 2 ? 1 : -1;
      tabelMtf.push({
        periode: '1M',
        struktur: arahM > 0 ? 'HL HH Makro Bullish' : 'LH LL Makro Bearish',
        arah: arahM,
        rentang: pctM >= 50 ? `Premium ${pctM}%` : `Diskon ${100 - pctM}%`,
        zonaTerdekat: formatZonaTerdekat(eks.zona),
      });
    }
  }

  const jumArah = eks.arahAkhir + arahW + arahM;
  const keseluruhan =
    jumArah >= 2
      ? `Bullish · ${intLabel}`
      : jumArah <= -2
        ? `Bearish · ${eks.arahAkhir >= 0 ? '1D mulai pulih' : 'tren turun selaras'}`
        : `Sideways / Transisi · ${intLabel}`;

  // Saring garis struktur agar i-BOS/i-CHoCH tidak pernah menimpa BOS/CHoCH eksternal atau sesama internal
  const eksPilihan = [];
  for (const eg of eks.garis.slice(-9)) {
    const midE = (eg.idxAwal + eg.idxAkhir) / 2;
    const timpaEks = eksPilihan.some((ada) => {
      const midAda = (ada.idxAwal + ada.idxAkhir) / 2;
      return Math.abs(midE - midAda) <= 6 && Math.abs(eg.harga - ada.harga) / Math.max(1, ada.harga) < 0.015;
    });
    if (!timpaEks) eksPilihan.push(eg);
  }

  const batasInternalMulai = Math.max(0, bar.length - 130);
  const intPilihan = [];
  for (const ig of int.garis) {
    if (ig.idxAkhir < batasInternalMulai) continue;
    const midI = (ig.idxAwal + ig.idxAkhir) / 2;
    const timpaEksternal = eksPilihan.some((eg) => {
      const midE = (eg.idxAwal + eg.idxAkhir) / 2;
      const samaPivot = Math.abs(ig.idxAwal - eg.idxAwal) <= 2 || Math.abs(ig.idxAkhir - eg.idxAkhir) <= 4;
      const dekatPosisi = Math.abs(midI - midE) <= 8 && Math.abs(ig.harga - eg.harga) / Math.max(1, eg.harga) < 0.02;
      return samaPivot || dekatPosisi;
    });
    if (timpaEksternal) continue;
    const timpaInternal = intPilihan.some((ada) => {
      const midAda = (ada.idxAwal + ada.idxAkhir) / 2;
      return Math.abs(midI - midAda) <= 8 && Math.abs(ig.harga - ada.harga) / Math.max(1, ada.harga) < 0.022;
    });
    if (!timpaInternal) intPilihan.push(ig);
  }

  return {
    garisStruktur: [...eksPilihan, ...intPilihan.slice(-6)].sort((a, b) => a.idxAkhir - b.idxAkhir),
    sapuan: eks.sapuan,
    zona: eks.zona,
    rentang: eks.rentang,
    tabelMtf,
    keseluruhan,
    arahKeseluruhan: jumArah >= 2 ? 1 : jumArah <= -2 ? -1 : 0,
  };
}

// --- 3. Deteksi Siklus Fase Wyckoff (Akumulasi / Distribusi, Fase A/B, SOS/SOW) --

export function deteksiWyckoff(bar) {
  const n = bar.length;
  if (n < 40) return { kotak: [], penanda: [] };

  const mulaiScan = Math.max(5, n - 240);
  const kandidat = [];

  for (let i = mulaiScan; i <= n - 24; i += 4) {
    for (const panjang of [48, 36, 26]) {
      const akhir = i + panjang - 1;
      if (akhir >= n) continue;
      const segmen = bar.slice(i, akhir + 1);
      const urutH = segmen.map((x) => x.h).sort((a, b) => a - b);
      const urutL = segmen.map((x) => x.l).sort((a, b) => a - b);
      // Gunakan persentil 90% dan 10% agar ekor Spring / Upthrust tidak merusak batas kotak konsolidasi!
      const atas = urutH[Math.floor(urutH.length * 0.9)];
      const bawah = urutL[Math.floor(urutL.length * 0.1)];
      const tengah = (atas + bawah) / 2;
      const lebarPct = tengah > 0 ? ((atas - bawah) / tengah) * 100 : 99;
      if (lebarPct < 3.2 || lebarPct > 19) continue;

      // Pastikan harga benar-benar bolak-balik di dalam kotak (bukan tren lurus searah)
      let diDalam = 0;
      let sentuhAtas = 0;
      let sentuhBawah = 0;
      let volNaik = 0;
      let volTurun = 0;
      for (let k = 0; k < segmen.length; k++) {
        const bk = segmen[k];
        if (bk.c >= bawah * 0.985 && bk.c <= atas * 1.015) diDalam++;
        if (bk.h >= atas * 0.985) sentuhAtas++;
        if (bk.l <= bawah * 1.015) sentuhBawah++;
        const prevC = k > 0 ? segmen[k - 1].c : bk.o;
        if (bk.c >= prevC) volNaik += bk.v || 0;
        else volTurun += bk.v || 0;
      }
      if (diDalam / segmen.length < 0.72 || sentuhAtas < 2 || sentuhBawah < 2) continue;

      const kualitas = (diDalam / segmen.length) * panjang - lebarPct * 0.6;
      const pasca = akhir + 6 < n ? bar[akhir + 6].c : bar.at(-1).c;
      const jenis =
        pasca > atas * 1.015
          ? 'Akumulasi'
          : pasca < bawah * 0.985
            ? 'Distribusi'
            : volNaik >= volTurun
              ? 'Akumulasi'
              : 'Distribusi';

      kandidat.push({
        jenis,
        idxAwal: i,
        idxAkhir: akhir,
        idxFaseB: i + Math.round(panjang * 0.42),
        tAwal: bar[i].t,
        tAkhir: bar[akhir].t,
        tFaseB: bar[i + Math.round(panjang * 0.42)].t,
        atas,
        bawah,
        tengah,
        kualitas,
      });
    }
  }

  // Pilih maksimal 2 kotak terbaik yang tidak saling tumpang tindih
  kandidat.sort((a, b) => b.kualitas - a.kualitas);
  const kotak = [];
  for (const k of kandidat) {
    if (kotak.length >= 2) break;
    const tumpangTindih = kotak.some((ada) => !(k.idxAkhir < ada.idxAwal - 4 || k.idxAwal > ada.idxAkhir + 4));
    if (!tumpangTindih) kotak.push(k);
  }
  kotak.sort((a, b) => a.idxAwal - b.idxAwal);

  // Deteksi penanda kejadian kunci Wyckoff (Spring/Sapuan pada Akumulasi, UT pada Distribusi, SOS, SOW, LPS)
  const penanda = [];
  for (const k of kotak) {
    const panjangKotak = k.idxAkhir - k.idxAwal + 1;
    const mulaiUji = k.idxAwal + Math.max(5, Math.round(panjangKotak * 0.24));
    let sudahSpring = false;
    let sudahUt = false;
    for (let i = mulaiUji; i <= k.idxAkhir; i++) {
      const b = bar[i];
      if (k.jenis === 'Akumulasi' && !sudahSpring && b.l < k.bawah * 0.996 && b.c > k.bawah) {
        penanda.push({ kode: 'Spring', ket: 'Spring / Shakeout Akumulasi Wyckoff', arah: 1, idx: i, t: b.t, harga: b.l });
        sudahSpring = true;
      }
      if (k.jenis === 'Distribusi' && !sudahUt && b.h > k.atas * 1.004 && b.c < k.atas) {
        penanda.push({ kode: 'UT', ket: 'Upthrust Distribusi Wyckoff', arah: -1, idx: i, t: b.t, harga: b.h });
        sudahUt = true;
      }
    }
    const batasCek = Math.min(n - 1, k.idxAkhir + 16);
    for (let i = k.idxAkhir - 2; i <= batasCek; i++) {
      if (i < 1) continue;
      const b = bar[i];
      if (b.c > k.atas * 1.008 && bar[i - 1].c <= k.atas * 1.008) {
        penanda.push({ kode: 'SOS', ket: 'Sign of Strength (Breakout Markup)', arah: 1, idx: i, t: b.t, harga: b.h });
        // Cek pullback LPS minimal 4 bar setelah SOS agar badge tidak bertumpuk
        for (let j = i + 4; j <= Math.min(n - 1, i + 12); j++) {
          if (bar[j].l <= k.atas * 1.02 && bar[j].c >= k.atas) {
            penanda.push({ kode: 'LPS', ket: 'Last Point of Support', arah: 1, idx: j, t: bar[j].t, harga: bar[j].l });
            break;
          }
        }
        break;
      }
      if (b.c < k.bawah * 0.992 && bar[i - 1].c >= k.bawah * 0.992) {
        penanda.push({ kode: 'SOW', ket: 'Sign of Weakness (Breakdown Markdown)', arah: -1, idx: i, t: b.t, harga: b.l });
        break;
      }
    }
  }

  return { kotak, penanda };
}

// --- 4. Volume Profile Visible Range (VPVR + POC + Value Area 70%) ---------------

export function hitungVolumeProfile(bar, jumlahBin = 28) {
  if (!bar.length) return { bins: [], poc: null, vah: null, val: null };
  let rendah = Infinity;
  let tinggi = -Infinity;
  for (const b of bar) {
    if (b.l < rendah) rendah = b.l;
    if (b.h > tinggi) tinggi = b.h;
  }
  if (!(tinggi > rendah)) tinggi = rendah + 1;
  const lebarBin = (tinggi - rendah) / jumlahBin;

  const bins = Array.from({ length: jumlahBin }, (_, i) => ({
    bawah: rendah + i * lebarBin,
    atas: rendah + (i + 1) * lebarBin,
    tengah: rendah + (i + 0.5) * lebarBin,
    volBeli: 0,
    volJual: 0,
    volTotal: 0,
    rasioMaks: 0,
    dalamVa: false,
    adalahPoc: false,
  }));

  let totalSemuaVol = 0;
  for (const b of bar) {
    const v = Math.max(0, b.v || 0);
    if (!v) continue;
    totalSemuaVol += v;
    const rng = b.h - b.l;
    const porsiBeli = rng > 0 ? jepit((b.c - b.l) / rng, 0.1, 0.9) : b.c >= b.o ? 0.65 : 0.35;
    const bMulai = jepit(Math.floor((b.l - rendah) / lebarBin), 0, jumlahBin - 1);
    const bAkhir = jepit(Math.floor((b.h - rendah) / lebarBin), 0, jumlahBin - 1);
    const cacahBin = bAkhir - bMulai + 1;
    const vPerBin = v / cacahBin;
    for (let k = bMulai; k <= bAkhir; k++) {
      bins[k].volBeli += vPerBin * porsiBeli;
      bins[k].volJual += vPerBin * (1 - porsiBeli);
      bins[k].volTotal += vPerBin;
    }
  }

  let idxPoc = 0;
  let maksVol = 0;
  for (let i = 0; i < jumlahBin; i++) {
    if (bins[i].volTotal > maksVol) {
      maksVol = bins[i].volTotal;
      idxPoc = i;
    }
  }
  bins[idxPoc].adalahPoc = true;
  bins[idxPoc].dalamVa = true;

  // Ekspansi Value Area 70% dari sekitar POC
  let kumulatifVa = bins[idxPoc].volTotal;
  const targetVa = totalSemuaVol * 0.7;
  let bawahIdx = idxPoc;
  let atasIdx = idxPoc;
  while (kumulatifVa < targetVa && (bawahIdx > 0 || atasIdx < jumlahBin - 1)) {
    const vAtas = atasIdx < jumlahBin - 1 ? bins[atasIdx + 1].volTotal : -1;
    const vBawah = bawahIdx > 0 ? bins[bawahIdx - 1].volTotal : -1;
    if (vAtas >= vBawah && atasIdx < jumlahBin - 1) {
      atasIdx++;
      bins[atasIdx].dalamVa = true;
      kumulatifVa += bins[atasIdx].volTotal;
    } else if (bawahIdx > 0) {
      bawahIdx--;
      bins[bawahIdx].dalamVa = true;
      kumulatifVa += bins[bawahIdx].volTotal;
    } else break;
  }

  for (const bn of bins) bn.rasioMaks = maksVol > 0 ? bn.volTotal / maksVol : 0;

  return {
    bins,
    poc: bins[idxPoc].tengah,
    val: bins[bawahIdx].bawah,
    vah: bins[atasIdx].atas,
  };
}

// --- 5. Aliran Slipstream (Smart-Money Order Flow %) & Osilator Sub-Panel --------

export function aliranSlipstream(bar) {
  const n = bar.length;
  if (!n) {
    return {
      netPct: [],
      trenUtama: [],
      institusional: [],
      blokZona: [],
      ringkasan: { netHariIniPct: 0, biasanyaPct: 0, pemainBesarPct: 0, momentumAsingProxyPct: 0 },
    };
  }

  const volArr = bar.map((b) => b.v || 0);
  const volMa20 = sma(volArr, 20);
  const a14 = atr(bar, 14);
  const netPct = new Array(n).fill(0);
  const arusBesar = new Array(n).fill(0);

  for (let i = 0; i < n; i++) {
    const b = bar[i];
    const prevC = i > 0 ? bar[i - 1].c : b.o;
    const rng = b.h - b.l;
    const clv = rng > 0 ? (b.c - b.l - (b.h - b.c)) / rng : b.c >= prevC ? 0.4 : -0.4;
    const skalaAtr = a14[i] || Math.max(1e-6, Math.abs(b.c) * 0.02);
    const doronganBody = Math.tanh(((b.c - prevC) / skalaAtr) * 0.9);
    const vAvg = volMa20[i] || volArr[i] || 1;
    const relVol = vAvg > 0 ? jepit((b.v || 0) / vAvg, 0.25, 3.0) : 1;

    const tekanan = jepit((0.58 * clv + 0.42 * doronganBody) * Math.pow(relVol, 0.75) * 24, -44, 44);
    netPct[i] = +tekanan.toFixed(2);
    // Partisipasi pemain besar / institusi saat terjadi volume di atas rata-rata
    arusBesar[i] = +(relVol >= 1.1 ? tekanan * 1.18 : tekanan * 0.35).toFixed(2);
  }

  const trenUtama = ema(netPct, 18).map((v, i) => +(v ?? netPct[i]).toFixed(2));
  const institusional = ema(arusBesar, 12).map((v, i) => +(v ?? arusBesar[i]).toFixed(2));

  // Kelompokkan blok zona latar hijau ('beli') vs merah muda ('jual') berdasarkan tanda trenUtama
  const blokZona = [];
  let sedang = null;
  for (let i = 0; i < n; i++) {
    const jenis = trenUtama[i] >= 0 ? 'beli' : 'jual';
    if (!sedang || sedang.jenis !== jenis) {
      if (sedang) blokZona.push(sedang);
      sedang = { jenis, idxAwal: i, idxAkhir: i, tAwal: bar[i].t, tAkhir: bar[i].t };
    } else {
      sedang.idxAkhir = i;
      sedang.tAkhir = bar[i].t;
    }
  }
  if (sedang) blokZona.push(sedang);

  const ekor20 = netPct.slice(-20);
  const biasanyaPct = ekor20.length ? +(ekor20.reduce((s, x) => s + x, 0) / ekor20.length).toFixed(1) : 0;

  return {
    netPct,
    trenUtama,
    institusional,
    blokZona: blokZona.filter((z) => z.idxAkhir - z.idxAwal >= 3),
    ringkasan: {
      netHariIniPct: +(netPct.at(-1) ?? 0).toFixed(1),
      biasanyaPct,
      pemainBesarPct: +(institusional.at(-1) ?? 0).toFixed(1),
      momentumKumulatifPct: +(trenUtama.at(-1) ?? 0).toFixed(1),
    },
  };
}

export function stochRsi(tutup, pRsi = 14, pStoch = 14, kSmooth = 3, dSmooth = 3) {
  const n = tutup.length;
  const r = rsi(tutup, pRsi);
  const mentah = new Array(n).fill(null);
  for (let i = pRsi + pStoch - 1; i < n; i++) {
    let lo = Infinity;
    let hi = -Infinity;
    let lengkap = true;
    for (let j = i - pStoch + 1; j <= i; j++) {
      if (r[j] == null) {
        lengkap = false;
        break;
      }
      if (r[j] < lo) lo = r[j];
      if (r[j] > hi) hi = r[j];
    }
    if (!lengkap) continue;
    mentah[i] = hi > lo ? ((r[i] - lo) / (hi - lo)) * 100 : 50;
  }
  const k = sma(mentah, kSmooth);
  const d = sma(k, dSmooth);
  return { k, d };
}

export function cmfSeri(bar, periode = 20) {
  const n = bar.length;
  const hasil = new Array(n).fill(null);
  if (n < periode) return hasil;
  for (let i = periode - 1; i < n; i++) {
    let jumMfv = 0;
    let jumV = 0;
    for (let j = i - periode + 1; j <= i; j++) {
      const b = bar[j];
      const rng = b.h - b.l;
      const clv = rng > 0 ? (b.c - b.l - (b.h - b.c)) / rng : 0;
      const v = b.v || 0;
      jumMfv += clv * v;
      jumV += v;
    }
    hasil[i] = jumV > 0 ? (jumMfv / jumV) * 100 : 0;
  }
  return hasil;
}

export function obvSeri(bar) {
  const n = bar.length;
  const nilai = new Array(n).fill(0);
  let kum = 0;
  for (let i = 1; i < n; i++) {
    if (bar[i].c > bar[i - 1].c) kum += bar[i].v || 0;
    else if (bar[i].c < bar[i - 1].c) kum -= bar[i].v || 0;
    nilai[i] = kum;
  }
  return { nilai, ema20: ema(nilai, 20) };
}

export function adxDmi(bar, periode = 14) {
  const n = bar.length;
  const plusDi = new Array(n).fill(null);
  const minusDi = new Array(n).fill(null);
  const adx = new Array(n).fill(null);
  if (n <= periode * 2) return { adx, plusDi, minusDi };

  const tr = new Array(n).fill(0);
  const dmPlus = new Array(n).fill(0);
  const dmMinus = new Array(n).fill(0);

  for (let i = 1; i < n; i++) {
    const naik = bar[i].h - bar[i - 1].h;
    const turun = bar[i - 1].l - bar[i].l;
    dmPlus[i] = naik > turun && naik > 0 ? naik : 0;
    dmMinus[i] = turun > naik && turun > 0 ? turun : 0;
    tr[i] = Math.max(bar[i].h - bar[i].l, Math.abs(bar[i].h - bar[i - 1].c), Math.abs(bar[i].l - bar[i - 1].c));
  }

  let sTr = 0;
  let sP = 0;
  let sM = 0;
  for (let i = 1; i <= periode; i++) {
    sTr += tr[i];
    sP += dmPlus[i];
    sM += dmMinus[i];
  }

  const dx = new Array(n).fill(null);
  for (let i = periode; i < n; i++) {
    if (i > periode) {
      sTr = sTr - sTr / periode + tr[i];
      sP = sP - sP / periode + dmPlus[i];
      sM = sM - sM / periode + dmMinus[i];
    }
    const pDi = sTr > 0 ? (sP / sTr) * 100 : 0;
    const mDi = sTr > 0 ? (sM / sTr) * 100 : 0;
    plusDi[i] = pDi;
    minusDi[i] = mDi;
    dx[i] = pDi + mDi > 0 ? (Math.abs(pDi - mDi) / (pDi + mDi)) * 100 : 0;
  }

  let jumDx = 0;
  const awalAdx = periode * 2 - 1;
  for (let i = periode; i <= awalAdx; i++) jumDx += dx[i] ?? 0;
  let a = jumDx / periode;
  adx[awalAdx] = a;
  for (let i = awalAdx + 1; i < n; i++) {
    a = (a * (periode - 1) + (dx[i] ?? 0)) / periode;
    adx[i] = a;
  }

  return { adx, plusDi, minusDi };
}

// --- 6. Orkestrator Perhitungan Sesuai Opsi Indikator Aktif ----------------------

export function hitungSemuaIndikatorPro(bar, opsi = {}, intraday = false) {
  if (!Array.isArray(bar) || !bar.length) return {};
  const tutup = bar.map((b) => b.c);
  const vol = bar.map((b) => b.v || 0);
  const hasil = {
    volMa20: sma(vol, 20),
    sma20: opsi.sma20 ? sma(tutup, 20) : null,
    sma50: opsi.sma50 ? sma(tutup, 50) : null,
    sma100: opsi.sma100 ? sma(tutup, 100) : null,
    sma200: opsi.sma200 ? sma(tutup, 200) : null,
    ema9: opsi.emaRibbon ? ema(tutup, 9) : null,
    ema21: opsi.emaRibbon ? ema(tutup, 21) : null,
    ema55: opsi.emaRibbon ? ema(tutup, 55) : null,
    bollinger: opsi.bollinger ? bollingerBands(tutup, 20, 2) : null,
    qvwap: opsi.qvwap ? qvwapBands(bar, intraday) : null,
    supertrend: opsi.supertrend ? supertrend(bar, 10, 3) : null,
    ichimoku: opsi.ichimoku ? ichimoku(bar, 9, 26, 52) : null,
    psar: opsi.psar ? parabolicSar(bar, 0.02, 0.2) : null,
    smc: opsi.strukturPasar ? strukturPasar(bar, intraday) : null,
    wyckoff: opsi.wyckoff ? deteksiWyckoff(bar) : null,
    volumeProfile: opsi.volumeProfile ? hitungVolumeProfile(bar, 28) : null,
    slipstream: opsi.slipstream ? aliranSlipstream(bar) : null,
    rsi14: opsi.rsi ? rsi(tutup, 14) : null,
    rsiSma14: null,
    macd: opsi.macd ? macd(tutup, 12, 26, 9) : null,
    stochRsi: opsi.stochRsi ? stochRsi(tutup, 14, 14, 3, 3) : null,
    cmf20: opsi.cmf ? cmfSeri(bar, 20) : null,
    obv: opsi.obv ? obvSeri(bar) : null,
    adx: opsi.adx ? adxDmi(bar, 14) : null,
  };
  if (hasil.rsi14) hasil.rsiSma14 = sma(hasil.rsi14, 14);
  // Hilangkan duplikasi label Sapuan SMC jika sudah diwakili penanda Wyckoff di bar berdekatan
  if (hasil.smc?.sapuan?.length && hasil.wyckoff?.penanda?.length) {
    hasil.smc = {
      ...hasil.smc,
      sapuan: hasil.smc.sapuan.filter((sp) => !hasil.wyckoff.penanda.some((p) => Math.abs(p.idx - sp.idx) <= 6)),
    };
  }
  return hasil;
}

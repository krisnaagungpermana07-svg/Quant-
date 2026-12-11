// Screener "Layak Akumulasi (1–2 Tahun)": menyaring 500 emiten terbesar IDX dengan 3 tahap:
// 1. Saringan Cepat (screenerIdx): EPS > 0, valuasi masuk akal (PER ≤ 22 atau PBV ≤ 3), ROE dasar ≥ 8%, likuid ≥ Rp2M/hari.
// 2. Analisis Mendalam (candle 2 tahun + Support Resistance Channels + laporan keuangan 4 tahun Yahoo):
//    menilai 5 pilar (Murah, Sehat, Bisnis Bagus, Growth Makin Besar, Konsisten di Support).
// 3. Katalis Berita Terbaru (Google News 30 hari untuk kandidat teratas):
//    mendeteksi berita pendorong growth (laba melonjak, ekspansi, kontrak, dividen, buyback, akuisisi) vs risiko berat.

import { tersimpan, lupakan, petaTerbatas } from './http.js';
import * as yahoo from './yahoo.js';
import * as berita from './berita.js';
import { srChannel } from './srchannel.js';
import { indikatorSaham, bulatFraksi, fraksi } from './mingguan.js';

const ada = (v) => typeof v === 'number' && Number.isFinite(v);
const potong = (v, min = 0, max = 100) => Math.max(min, Math.min(max, Math.round(v)));

// Biaya modal ekuitas (Cost of Equity, r_e) pasar saham Indonesia:
// Risk-Free Rate SBN 10 Tahun (~6,7%) + Equity Risk Premium Indonesia (~4,8%) = 11,5% per tahun.
export const COST_OF_EQUITY_ID = 0.115;

// --- Landasan 5 Jurnal Akademis Penilaian Bisnis & Valuasi Intrinsik ----------------------------

export const REFERENSI_JURNAL_INVESTASI = [
  {
    id: 'piotroski-2000',
    singkat: 'Piotroski (2000) F-Score',
    penulis: 'Joseph D. Piotroski',
    tahun: 2000,
    jurnal: 'Journal of Accounting Research, Vol. 38 (Supplement), 1–41',
    judul: 'Value Investing: The Use of Historical Financial Statement Information to Separate Winners from Losers',
    fokus: 'Menyaring Value Trap (saham murah tapi bisnis membusuk) dengan 9 sinyal Profitabilitas, Neraca/Likuiditas, dan Efisiensi Operasional.',
    rumus: 'F-Score (0–9) = Σ Indikator[ROA > 0, EPS > 0, ΔLaba > 0, Kualitas Operasi, Net Cash/DER Aman, Current Ratio ≥ 1,2×, ROE ≥ r_e, Margin Tebal, Pendapatan Tumbuh]',
  },
  {
    id: 'novy-marx-2013',
    singkat: 'Novy-Marx (2013) Gross Profitability',
    penulis: 'Robert Novy-Marx',
    tahun: 2013,
    jurnal: 'Journal of Financial Economics (JFE), Vol. 108(1), 1–28',
    judul: 'The Other Side of Value: The Gross Profitability Premium',
    fokus: 'Mengukur kekuatan parit ekonomi (economic moat) dan pricing power bisnis melalui profitabilitas kotor/operasional dan produktivitas aset.',
    rumus: 'Gross/Operating Moat = Laba Kotor / Pendapatan, Margin Operasional (EBIT/Revenue), serta ROA & ROE',
  },
  {
    id: 'asness-qmj-2019',
    singkat: 'Asness, Frazzini, & Pedersen (2019) QMJ',
    penulis: 'Clifford S. Asness, Andrea Frazzini, & Lasse Heje Pedersen',
    tahun: 2019,
    jurnal: 'Review of Accounting Studies, Vol. 24(1), 34–112',
    judul: 'Quality Minus Junk (QMJ)',
    fokus: 'Merumuskan kualitas bisnis terukur (Quality = Profitability + Growth + Safety) yang menentukan seberapa tinggi kelipatan P/B & P/E wajar suatu saham.',
    rumus: 'Skor QMJ (0–100) = 40% Profitabilitas + 35% Growth Laba/Pendapatan + 25% Safety Neraca',
  },
  {
    id: 'ohlson-1995',
    singkat: 'Ohlson (1995) & Penman (2010) Residual Income',
    penulis: 'James A. Ohlson & Stephen H. Penman',
    tahun: 1995,
    jurnal: 'Contemporary Accounting Research, Vol. 11(2), 661–687',
    judul: 'Earnings, Book Values, and Dividends in Equity Valuation',
    fokus: 'Menghitung nilai intrinsik saham (Target Jual 1 & 2) dari Nilai Buku (BVPS) ditambah nilai sekarang Laba Residual (Abnormal Earnings) di atas biaya modal r_e = 11,5%.',
    rumus: 'V_0 = BVPS_0 + Σ [ (EPS_t − r_e · BVPS_{t-1}) / (1 + r_e)^t ] + Nilai Terminal Residual Income',
  },
  {
    id: 'fama-french-2015',
    singkat: 'Fama & French (2015) Five-Factor',
    penulis: 'Eugene F. Fama & Kenneth R. French',
    tahun: 2015,
    jurnal: 'Journal of Financial Economics (JFE), Vol. 116(1), 1–22',
    judul: 'A Five-Factor Asset Pricing Model',
    fokus: 'Menggabungkan faktor Value (HML: PBV & PER rendah), Robust Operating Profitability (RMW), dan Conservative Investment/Balance Sheet (CMA).',
    rumus: 'Expected Return = f(Value HML + Robust Profitability RMW + Conservative Balance Sheet CMA)',
  },
];

export function hitungSkorJurnalBisnis(x) {
  const g = x.growth ?? {};
  const netCash = Boolean(x.netCash || (ada(x.kas) && ada(x.utang) && x.kas > x.utang));
  const marginKotorPct =
    ada(x.labaKotor) && ada(x.pendapatanTtm) && x.pendapatanTtm > 0
      ? +((x.labaKotor / x.pendapatanTtm) * 100).toFixed(1)
      : null;

  // 1. Piotroski (2000) F-Score Teradaptasi (9 indikator laporan keuangan)
  const rincianFScore = [
    ['roaPositif', Boolean((ada(x.roa) && x.roa > 0) || (ada(x.roe) && x.roe > 0)), 'ROA / Pengembalian Aset Positif'],
    ['labaPositif', Boolean((ada(x.eps) && x.eps > 0) || (ada(x.labaBersihTtm) && x.labaBersihTtm > 0)), 'Laba Bersih & EPS TTM Positif'],
    [
      'deltaLabaPositif',
      Boolean((ada(g.labaYoy) && g.labaYoy > 0) || (ada(g.cagrLaba) && g.cagrLaba > 0) || (g.tahunLabaNaik ?? 0) >= 2),
      'Tren Laba Bersih / ΔROA Meningkat',
    ],
    [
      'kualitasOperasi',
      Boolean(
        (ada(x.marginOperasi) && ada(x.marginBersih) && x.marginOperasi >= x.marginBersih * 0.9) ||
          netCash ||
          (ada(x.marginOperasi) && x.marginOperasi >= 12),
      ),
      'Kualitas Laba Operasional & Kas Kuat (Accrual Quality)',
    ],
    ['leverageAman', Boolean(netCash || (ada(x.der) && x.der >= 0 && x.der <= 0.85)), 'Utang Jangka Panjang Aman (Net Cash / DER ≤ 0,85×)'],
    ['likuiditasLancar', Boolean((ada(x.currentRatio) && x.currentRatio >= 1.2) || netCash), 'Likuiditas Lancar Sehat (Current Ratio ≥ 1,2×)'],
    ['roeDiAtasBiayaModal', Boolean(ada(x.roe) && x.roe >= COST_OF_EQUITY_ID * 100), 'ROE Melampaui Biaya Modal Ekuitas (ROE ≥ 11,5%)'],
    [
      'marginMoatKuat',
      Boolean(
        (ada(x.marginOperasi) && x.marginOperasi >= 12) ||
          (ada(x.marginBersih) && x.marginBersih >= 10) ||
          (ada(marginKotorPct) && marginKotorPct >= 22),
      ),
      'Margin Operasional / Kotor Tebal (Daya Saing Harga)',
    ],
    [
      'pendapatanTumbuh',
      Boolean((ada(g.pendapatanYoy) && g.pendapatanYoy > 0) || (ada(g.cagrPendapatan) && g.cagrPendapatan > 0)),
      'Pendapatan Ekspansif (Perputaran Aset Meningkat)',
    ],
  ];

  const fScore = rincianFScore.filter(([, lolos]) => lolos).length;
  const fScoreLabel =
    fScore >= 7
      ? 'Kuat (Bebas Value Trap)'
      : fScore >= 5
        ? 'Sehat / Standar'
        : 'Lemah (Waspada Value Trap)';

  // 2. Novy-Marx (2013) Gross & Operating Profitability Moat
  const opMargin = x.marginOperasi ?? x.marginBersih ?? 0;
  const moatLabel =
    (opMargin >= 18 || (x.marginBersih ?? 0) >= 15 || (x.roe ?? 0) >= 18)
      ? 'Moat Kuat (Pricing Power Tinggi)'
      : (opMargin >= 10 || (x.marginBersih ?? 0) >= 8 || (x.roe ?? 0) >= 11)
        ? 'Moat Moderat / Stabil'
        : 'Margin Tipis / Siklikal';

  // 3. Asness, Frazzini, & Pedersen (2019) Quality Minus Junk (QMJ: Profitability + Growth + Safety)
  const skorProfitabilitas = potong(
    (Math.min(28, Math.max(0, x.roe ?? 10)) / 28) * 50 +
      (Math.min(25, Math.max(0, x.marginOperasi ?? x.marginBersih ?? 8)) / 25) * 30 +
      (Math.min(14, Math.max(0, x.roa ?? 5)) / 14) * 20,
    0,
    100,
  );
  const lajuGrowthAcuan = Math.max(g.cagrLaba ?? 0, (g.labaYoy ?? 0) * 0.7, g.pendapatanYoy ?? 0, 0);
  const skorGrowth = potong(
    (Math.min(30, Math.max(0, lajuGrowthAcuan)) / 30) * 65 +
      (g.konsistenNaik ? 20 : 0) +
      (g.akselerasi ? 15 : 0),
    0,
    100,
  );
  const skorSafety = potong(
    (netCash ? 55 : ada(x.der) ? Math.max(0, 45 - x.der * 20) : 30) +
      (ada(x.currentRatio) ? Math.min(25, x.currentRatio * 12) : 15) +
      (fScore >= 7 ? 20 : fScore * 2.5),
    0,
    100,
  );
  const qmjSkor = potong(skorProfitabilitas * 0.4 + skorGrowth * 0.35 + skorSafety * 0.25, 0, 100);
  const qmjIndeks = +(qmjSkor / 100).toFixed(2);
  const qmjLabel =
    qmjSkor >= 75
      ? 'High Quality (QMJ Unggul)'
      : qmjSkor >= 58
        ? 'Quality Solid'
        : qmjSkor >= 42
          ? 'Quality Moderat'
          : 'Junk / Risiko Tinggi';

  // 4. Fama & French (2015) Five-Factor Alignment (HML Value + RMW Profitability + CMA Conservative Neraca)
  const hmlValue = Boolean((ada(x.per) && x.per > 0 && x.per <= 15) || (ada(x.pbv) && x.pbv > 0 && x.pbv <= 1.5));
  const rmwRobust = Boolean((ada(x.roe) && x.roe >= 12) || (ada(x.marginOperasi) && x.marginOperasi >= 12));
  const cmaKonservatif = Boolean(netCash || !ada(x.der) || x.der <= 1.0);
  const jmlFaktorFF = [hmlValue, rmwRobust, cmaKonservatif].filter(Boolean).length;
  const famaFrenchLabel =
    jmlFaktorFF === 3
      ? '3/3 Faktor Unggul (Value HML + Robust RMW + Konservatif CMA)'
      : jmlFaktorFF === 2
        ? '2/3 Faktor Terpenuhi'
        : '1/3 Faktor Terpenuhi';

  return {
    fScore,
    fScoreMax: 9,
    fScoreLabel,
    fScoreLolos: rincianFScore.filter(([, ok]) => ok).map(([, , label]) => label),
    fScoreGagal: rincianFScore.filter(([, ok]) => !ok).map(([, , label]) => label),
    marginKotorPct,
    marginOperasiPct: ada(x.marginOperasi) ? +x.marginOperasi.toFixed(1) : null,
    moatLabel,
    qmjSkor,
    qmjIndeks,
    qmjLabel,
    qmjKomponen: {
      profitabilitas: skorProfitabilitas,
      growth: skorGrowth,
      safety: skorSafety,
    },
    famaFrenchLabel,
    costOfEquityPct: +(COST_OF_EQUITY_ID * 100).toFixed(1),
  };
}

// --- Tahap 1: Saringan cepat dari screenerIdx ---------------------------------------------------

export function lolosTahap1(q) {
  const harga = q?.regularMarketPrice;
  const eps = q?.epsTrailingTwelveMonths;
  const bv = q?.bookValue;
  const per = q?.trailingPE ?? (ada(harga) && ada(eps) && eps > 0 ? harga / eps : null);
  const pbv = q?.priceToBook ?? (ada(harga) && ada(bv) && bv > 0 ? harga / bv : null);
  const vol = q?.averageDailyVolume3Month ?? q?.regularMarketVolume ?? 0;
  const nilaiTransaksi = ada(harga) && ada(vol) ? harga * vol : 0;

  if (!ada(harga) || harga <= 0) return false;
  if (!ada(eps) || eps <= 0) return false;
  if (nilaiTransaksi < 2e9) return false; // minimal Rp2 miliar/hari agar aman dicicil

  const valuasiWajar = (ada(per) && per > 0 && per <= 22) || (ada(pbv) && pbv > 0 && pbv <= 3);
  if (!valuasiWajar) return false;

  const roeDasar = ada(bv) && bv > 0 ? (eps / bv) * 100 : ada(per) && ada(pbv) && per > 0 ? (pbv / per) * 100 : null;
  if (ada(roeDasar) && roeDasar < 7.5) return false;

  return true;
}

// --- Perhitungan Growth 4 Tahun & Akselerasi ----------------------------------------------------

export function hitungGrowthTahunan(tahunan = [], kuartal = {}) {
  const urut = [...(tahunan ?? [])].filter((x) => x && ada(x.tahun)).sort((a, b) => a.tahun - b.tahun);
  let tahunLabaNaik = 0;
  let tahunPendapatanNaik = 0;
  for (let i = 1; i < urut.length; i++) {
    if (ada(urut[i].laba) && ada(urut[i - 1].laba) && urut[i].laba > urut[i - 1].laba) tahunLabaNaik++;
    if (ada(urut[i].pendapatan) && ada(urut[i - 1].pendapatan) && urut[i].pendapatan > urut[i - 1].pendapatan) tahunPendapatanNaik++;
  }

  const hitungCagr = (kunci) => {
    const valid = urut.filter((x) => ada(x[kunci]) && x[kunci] > 0);
    if (valid.length < 2) return null;
    const awal = valid[0];
    const akhir = valid.at(-1);
    const n = Math.max(1, akhir.tahun - awal.tahun);
    if (awal[kunci] <= 0 || akhir[kunci] <= 0) return null;
    return +((Math.pow(akhir[kunci] / awal[kunci], 1 / n) - 1) * 100).toFixed(2);
  };

  const cagrLaba = hitungCagr('laba');
  const cagrPendapatan = hitungCagr('pendapatan');
  const labaYoy = ada(kuartal.labaYoy) ? +kuartal.labaYoy.toFixed(2) : null;
  const pendapatanYoy = ada(kuartal.pendapatanYoy) ? +kuartal.pendapatanYoy.toFixed(2) : null;

  // Akselerasi: pertumbuhan YoY terbaru positif dan melampaui rata-rata CAGR multi-tahun (atau laba tahun terakhir tumbuh lebih cepat dari tahun sebelumnya)
  let akselerasiTahunan = false;
  if (urut.length >= 3) {
    const a = urut.at(-3)?.laba;
    const b = urut.at(-2)?.laba;
    const c = urut.at(-1)?.laba;
    if (ada(a) && ada(b) && ada(c) && a > 0 && b > 0 && c > b) {
      const gTerbaru = (c - b) / b;
      const gSebelumnya = (b - a) / a;
      if (gTerbaru > 0.08 && gTerbaru > gSebelumnya) akselerasiTahunan = true;
    }
  }

  const akselerasi = Boolean(
    (ada(labaYoy) && labaYoy >= 12 && (cagrLaba == null || labaYoy > cagrLaba)) ||
      (ada(pendapatanYoy) && pendapatanYoy >= 12 && (cagrPendapatan == null || pendapatanYoy > cagrPendapatan)) ||
      akselerasiTahunan,
  );

  const konsistenNaik = Boolean(
    (urut.length >= 3 && tahunLabaNaik >= urut.length - 1) ||
      (ada(cagrLaba) && cagrLaba >= 10 && tahunLabaNaik >= 2),
  );

  return {
    labaYoy,
    pendapatanYoy,
    cagrLaba,
    cagrPendapatan,
    tahunLabaNaik,
    tahunPendapatanNaik,
    jumlahTahun: urut.length,
    konsistenNaik,
    akselerasi,
    riwayat: urut,
  };
}

// --- Evaluasi Konsistensi di Support (Support Resistance Channels) ------------------------------

export function konsistensiSupport(bar, kanal) {
  if (!Array.isArray(bar) || !bar.length) {
    return { support: null, resisten: null, dalam: false, jarakPct: null, diSupport: false, tidakJebol30h: false, rasioBertahan: 0 };
  }
  const c = bar.at(-1).c;
  const di = (kanal ?? []).find((k) => k.bawah <= c && c <= k.atas) ?? null;
  const bawahHarga = (kanal ?? []).filter((k) => k.atas < c).sort((x, y) => y.atas - x.atas)[0] ?? null;
  const support = di ?? bawahHarga;
  const resisten = (kanal ?? [])
    .filter((k) => k.bawah > (support?.atas ?? c) && k.bawah > c)
    .sort((x, y) => x.bawah - y.bawah)[0] ?? null;

  if (!support) {
    return { support: null, resisten, dalam: false, jarakPct: null, diSupport: false, tidakJebol30h: false, rasioBertahan: 0 };
  }

  const jarakPct = di ? 0 : +(((c - support.atas) / c) * 100).toFixed(2);
  const jendela = bar.slice(-30);
  const batasJebol = support.bawah * 0.985; // toleransi 1,5% untuk ekor penutupan tipis
  const bertahan = jendela.filter((b) => b.c >= batasJebol).length;
  const rasioBertahan = jendela.length ? +(bertahan / jendela.length).toFixed(2) : 0;
  const tidakJebol30h = rasioBertahan >= 0.93 && c >= support.bawah;
  const diSupport = Boolean((di || (jarakPct != null && jarakPct <= 6)) && tidakJebol30h);

  return {
    support: {
      bawah: support.bawah,
      atas: support.atas,
      pivot: support.pivot ?? 1,
      sentuhan: support.sentuhan ?? 0,
      kekuatan: support.kekuatan ?? 20,
    },
    resisten: resisten ? { bawah: resisten.bawah, atas: resisten.atas } : null,
    dalam: Boolean(di),
    jarakPct,
    diSupport,
    tidakJebol30h,
    rasioBertahan,
  };
}

// --- Deteksi Katalis Berita Growth 30 Hari Terakhir ---------------------------------------------

const KATA_KATALIS = [
  ['laba melonjak', /\b(laba|untung|kinerja)\b.*\b(melonjak|melesat|meroket|naik|rekor|tumbuh|moncer)\b/i],
  ['rekor kinerja', /\b(rekor|tertinggi|melampaui|all time high)\b/i],
  ['ekspansi', /\b(ekspansi|pabrik baru|kapasitas|smelter|tambang baru|gerai baru|capex)\b/i],
  ['kontrak baru', /\b(kontrak baru|proyek baru|tender|pesanan|order book|kerja sama strategis)\b/i],
  ['dividen', /\b(dividen|dividend|cum date|interim)\b/i],
  ['buyback', /\b(buyback|pembelian kembali saham)\b/i],
  ['akuisisi', /\b(akuisisi|merger|investasi strategis|suntikan modal)\b/i],
];

const KATA_RISIKO_BERAT = /\b(pkpu|pailit|gagal bayar|default|suspensi|suspend|delisting|korupsi|fraud|gugatan|digugat|rugi bersih)\b/i;

export function nilaiKatalisBerita(daftar = [], emiten = null) {
  if (!Array.isArray(daftar) || !daftar.length) {
    return { bobot: 0, label: 'Belum ada berita khusus', katalis: [], risikoBerat: false, utama: [] };
  }
  let reEmiten = null;
  if (emiten?.kode || emiten?.nama) {
    const kataNama = String(emiten.nama ?? '')
      .replace(/^PT\s+|\s+Tbk\.?|\(Persero\)|Indonesia/gi, ' ')
      .split(/[^A-Za-z0-9]+/)
      .filter((w) => w.length >= 4);
    const pola = [emiten.kode, ...kataNama]
      .filter(Boolean)
      .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (pola.length) reEmiten = new RegExp(`\\b(${pola.join('|')})\\b`, 'i');
  }

  const katalisSet = new Set();
  let jmlPositif = 0;
  let jmlNegatif = 0;
  let risikoBerat = false;
  const relevan = [];

  for (const b of daftar) {
    const judul = String(b?.judul ?? '');
    if (!judul) continue;
    if (reEmiten && !reEmiten.test(judul)) continue;
    if (KATA_RISIKO_BERAT.test(judul)) risikoBerat = true;
    let punyaKatalis = false;
    for (const [nama, re] of KATA_KATALIS) {
      if (re.test(judul)) {
        katalisSet.add(nama);
        punyaKatalis = true;
      }
    }
    const sent = b.sentimen?.label ?? berita.nilaiSentimen(judul).label;
    if (sent === 'positif' || punyaKatalis) jmlPositif++;
    else if (sent === 'negatif') jmlNegatif++;
    if (punyaKatalis || sent !== 'netral') relevan.push({ judul, sumber: b.sumber ?? '', waktu: b.waktu ?? 0, tautan: b.tautan ?? '', sentimen: sent });
  }

  const katalis = [...katalisSet];
  let bobot = 0;
  let label = 'Berita netral';
  if (risikoBerat) {
    bobot = -12;
    label = 'Ada berita risiko berat';
  } else if (katalis.length >= 2 && jmlPositif >= jmlNegatif) {
    bobot = 8;
    label = 'Katalis Growth Kuat';
  } else if (katalis.length === 1 && jmlPositif >= jmlNegatif) {
    bobot = 5;
    label = `Katalis: ${katalis[0]}`;
  } else if (jmlPositif >= jmlNegatif + 2) {
    bobot = 3;
    label = 'Sentimen berita positif';
  } else if (jmlNegatif >= jmlPositif + 2) {
    bobot = -5;
    label = 'Sentimen berita negatif';
  }

  const utama = relevan.slice(0, 2).map((x) => ({
    judul: x.judul,
    sumber: x.sumber ?? '',
    waktu: x.waktu ?? 0,
    tautan: x.tautan ?? '',
  }));

  return { bobot, label, katalis, risikoBerat, utama };
}

// --- Penilaian Utama 5 Pilar + Berita + Rencana Investasi 1–2 Tahun -----------------------------

export const STATUS_INVESTASI = {
  layak_akumulasi: 'Layak Akumulasi',
  pantau_support: 'Tunggu di Support',
  pantau: 'Layak Dipantau',
  hindari: 'Hindari',
};

export function nilaiInvestasi(x) {
  const sinyal = [];
  const tambah = (kode, bobot, label, ket) => sinyal.push({ kode, bobot, label, ket });

  const c = ada(x.harga) && x.harga > 0 ? x.harga : 100;
  const a = ada(x.atr) && x.atr > 0 ? x.atr : c * 0.025;
  const diskon52w = ada(x.tinggi52) && x.tinggi52 > 0 ? ((x.tinggi52 - c) / x.tinggi52) * 100 : 0;

  // 1. PILAR MURAH (Valuasi)
  let poinMurah = 0;
  if (ada(x.per) && x.per > 0) {
    if (x.per <= 8) {
      poinMurah += 10;
      tambah('per-sangat-murah', 10, `PER sangat murah (${x.per.toFixed(1)}×)`, 'Earnings yield > 12% per tahun');
    } else if (x.per <= 12) {
      poinMurah += 7;
      tambah('per-murah', 7, `PER murah (${x.per.toFixed(1)}×)`, 'Harga di bawah 12× laba tahunan');
    } else if (x.per <= 16) {
      poinMurah += 3;
    } else if (x.per > 25) {
      poinMurah -= 6;
      tambah('per-mahal', -6, `PER tinggi (${x.per.toFixed(1)}×)`, 'Valuasi laba relatif mahal');
    }
  }
  if (ada(x.pbv) && x.pbv > 0) {
    if (x.pbv <= 1.0) {
      poinMurah += 6;
      tambah('pbv-diskon', 6, `Di bawah nilai buku (PBV ${x.pbv.toFixed(2)}×)`, 'Harga saham ≤ modal bersih per saham');
    } else if (x.pbv <= 1.6) {
      poinMurah += 4;
      tambah('pbv-wajar', 4, `PBV rendah (${x.pbv.toFixed(2)}×)`, 'Valuasi aset masih murah');
    }
  }
  if (ada(x.divYield) && x.divYield >= 5) {
    poinMurah += 5;
    tambah('dividen', 5, `Dividen ${x.divYield.toFixed(1)}%`, 'Memberi arus kas sambil menunggu kenaikan harga');
  } else if (ada(x.divYield) && x.divYield >= 3) {
    poinMurah += 2;
  }
  if (diskon52w >= 15 && diskon52w <= 55) {
    poinMurah += 3;
    tambah('diskon-52w', 3, `Diskon ${diskon52w.toFixed(0)}% dari puncak 52W`, 'Harga sedang terkoreksi dari puncak tahunan');
  }
  const murah = Boolean((ada(x.per) && x.per > 0 && x.per <= 15) || (ada(x.pbv) && x.pbv > 0 && x.pbv <= 1.5));

  // 2. PILAR SEHAT (Neraca & Arus Kas)
  let poinSehat = 0;
  const netCash = ada(x.kas) && ada(x.utang) && x.kas > x.utang;
  if (netCash) {
    poinSehat += 7;
    tambah('net-cash', 7, 'Net Cash (Kas > Utang)', 'Kas perusahaan lebih besar dari total utang berbunga');
  } else if (ada(x.der) && x.der >= 0 && x.der <= 0.8) {
    poinSehat += 5;
    tambah('der-aman', 5, `Utang rendah (DER ${x.der.toFixed(2)}×)`, 'Beban utang terhadap modal sangat terkendali');
  } else if (ada(x.der) && x.der > 2.0) {
    poinSehat -= 6;
    tambah('der-tinggi', -6, `Utang tinggi (DER ${x.der.toFixed(2)}×)`, 'Rasio utang terhadap ekuitas > 2×');
  }
  if (ada(x.currentRatio)) {
    if (x.currentRatio >= 1.5) poinSehat += 3;
    else if (x.currentRatio < 0.9) poinSehat -= 4;
  }
  const sehat = Boolean(netCash || !ada(x.der) || x.der <= 1.2);

  // 3. PILAR BISNIS BAGUS (Profitabilitas: ROE & Margin)
  let poinBisnis = 0;
  if (ada(x.roe)) {
    if (x.roe >= 18) {
      poinBisnis += 9;
      tambah('roe-tinggi', 9, `ROE istimewa (${x.roe.toFixed(1)}%)`, 'Pengembalian modal sangat produktif');
    } else if (x.roe >= 12) {
      poinBisnis += 6;
      tambah('roe-sehat', 6, `ROE bagus (${x.roe.toFixed(1)}%)`, 'ROE ≥ 12% per tahun');
    } else if (x.roe < 6) {
      poinBisnis -= 5;
    }
  }
  if (ada(x.marginBersih)) {
    if (x.marginBersih >= 15) {
      poinBisnis += 5;
      tambah('margin-tebal', 5, `Margin bersih tebal (${x.marginBersih.toFixed(1)}%)`, 'Bisnis punya daya saing harga yang kuat');
    } else if (x.marginBersih >= 8) {
      poinBisnis += 3;
    } else if (x.marginBersih < 3) {
      poinBisnis -= 4;
    }
  }
  const bisnisBagus = Boolean((ada(x.roe) && x.roe >= 11) || (ada(x.marginBersih) && x.marginBersih >= 12));

  // 4. PILAR GROWTH MAKIN BESAR
  const g = x.growth ?? {};
  let poinGrowth = 0;
  if (ada(g.labaYoy)) {
    if (g.labaYoy >= 25) {
      poinGrowth += 10;
      tambah('laba-melonjak', 10, `Laba YoY +${g.labaYoy.toFixed(0)}%`, 'Pertumbuhan laba kuartal terakhir sangat kencang');
    } else if (g.labaYoy >= 10) {
      poinGrowth += 6;
      tambah('laba-tumbuh', 6, `Laba YoY +${g.labaYoy.toFixed(0)}%`, 'Laba bersih tumbuh dua digit');
    } else if (g.labaYoy < -15) {
      poinGrowth -= 7;
      tambah('laba-turun', -7, `Laba YoY ${g.labaYoy.toFixed(0)}%`, 'Laba sedang mengalami kontraksi');
    }
  }
  if (ada(g.cagrLaba) && g.cagrLaba >= 12) {
    poinGrowth += 6;
    tambah('cagr-laba', 6, `CAGR Laba +${g.cagrLaba.toFixed(0)}%/thn`, `Tren laba multi-tahun tumbuh (${g.tahunLabaNaik ?? 0} thn naik)`);
  } else if (g.konsistenNaik) {
    poinGrowth += 4;
    tambah('laba-konsisten', 4, 'Laba tahunan naik konsisten', 'Laba bersih meningkat dari tahun ke tahun');
  }
  if (g.akselerasi) {
    poinGrowth += 6;
    tambah('akselerasi-growth', 6, 'Growth Makin Besar (Akselerasi)', 'Laju pertumbuhan terbaru melampaui rata-rata historisnya');
  }
  if (ada(g.pendapatanYoy) && g.pendapatanYoy >= 10) {
    poinGrowth += 3;
  }
  const growthBesar = Boolean(
    g.akselerasi ||
      (ada(g.labaYoy) && g.labaYoy >= 12) ||
      (ada(g.cagrLaba) && g.cagrLaba >= 12) ||
      (ada(g.pendapatanYoy) && g.pendapatanYoy >= 15),
  );

  // 5. PILAR KONSISTEN DI SUPPORT
  const ps = x.posisiSupport ?? {};
  const sup = ps.support;
  let poinSupport = 0;
  if (sup) {
    if (ps.diSupport && (sup.pivot ?? 1) >= 2) {
      poinSupport += 12;
      tambah(
        'support-kuat',
        12,
        `Konsisten di Support (${sup.pivot} pivot, ${sup.sentuhan ?? 0} sentuhan)`,
        ps.dalam
          ? `Harga di dalam kanal support Rp${sup.bawah.toLocaleString('id-ID')}–Rp${sup.atas.toLocaleString('id-ID')} dan tidak jebol 30 hari`
          : `Harga ${ps.jarakPct}% di atas kanal support Rp${sup.bawah.toLocaleString('id-ID')}–Rp${sup.atas.toLocaleString('id-ID')} dan bertahan 30 hari`,
      );
    } else if (ps.tidakJebol30h && ps.jarakPct != null && ps.jarakPct <= 10) {
      poinSupport += 6;
      tambah('dekat-support', 6, `Bertahan di atas support (${ps.jarakPct}% di atas kanal)`, 'Support struktur 30 hari terakhir terjaga');
    } else if (!ps.tidakJebol30h) {
      poinSupport -= 6;
      tambah('support-rawan', -6, 'Support baru ditembus', 'Harga sempat jebol di bawah kanal support dalam 30 hari terakhir');
    }
  }
  const diSupport = Boolean(ps.diSupport);

  // 6. KATALIS BERITA
  const br = x.berita ?? { bobot: 0, label: '', katalis: [], risikoBerat: false, utama: [] };
  if (br.bobot > 0) {
    tambah('berita-katalis', br.bobot, br.label, br.utama[0]?.judul ?? 'Sentimen berita korporasi positif');
  } else if (br.bobot < 0) {
    tambah('berita-risiko', br.bobot, br.label, br.utama[0]?.judul ?? 'Perhatikan berita negatif terbaru');
  }

  if (ada(x.nilaiTransaksi) && x.nilaiTransaksi < 5e9) {
    tambah('likuiditas-sedang', -4, 'Likuiditas tipis (< Rp5M/hr)', 'Cicil bertahap dengan limit order');
  }

  // 7. PENILAIAN JURNAL AKADEMIS (Piotroski 2000 F-Score, Novy-Marx 2013, Asness QMJ 2019, Fama-French 2015)
  const jurnal = hitungSkorJurnalBisnis({ ...x, netCash });
  if (jurnal.fScore >= 7) {
    tambah('fscore-kuat', 4, `Piotroski F-Score ${jurnal.fScore}/9 (Bebas Value Trap)`, `Lolos ${jurnal.fScore} dari 9 uji kesehatan laporan keuangan Piotroski (2000)`);
  } else if (jurnal.fScore <= 3) {
    tambah('fscore-lemah', -5, `Piotroski F-Score ${jurnal.fScore}/9 (Waspada Value Trap)`, 'Indikator kesehatan fundamental Piotroski rendah');
  }

  const rawSkor = 45 + sinyal.reduce((t, s) => t + s.bobot, 0);
  // Di atas 80 skala dikompresi halus supaya tidak banyak saham menumpuk di angka 100
  const skor = potong(rawSkor <= 80 ? rawSkor : 80 + (rawSkor - 80) * 0.45, 0, 99);
  const pilar = { murah, sehat, bisnisBagus, growthBesar, diSupport };
  const jmlPilar = Object.values(pilar).filter(Boolean).length;

  let status = 'pantau';
  if (br.risikoBerat || (!murah && !growthBesar) || skor <= 48) {
    status = 'hindari';
  } else if (skor >= 74 && murah && sehat && bisnisBagus && growthBesar && diSupport) {
    status = 'layak_akumulasi';
  } else if (skor >= 70 && jmlPilar >= 4 && diSupport) {
    status = 'layak_akumulasi';
  } else if (skor >= 66 && jmlPilar >= 4 && !diSupport) {
    status = 'pantau_support';
  }

  // --- Rencana Akumulasi & Valuasi Intrinsik Jurnal (Ohlson 1995 & Asness QMJ 2019) ---
  const bawahCicil = sup && ps.jarakPct != null && ps.jarakPct <= 8 ? bulatFraksi(sup.bawah, 'atas') : bulatFraksi(c - 1.2 * a, 'atas');
  const atasCicil = sup && ps.dalam ? bulatFraksi(Math.min(sup.atas, c * 1.02), 'bawah') : c;
  const areaCicil = [Math.min(bawahCicil, atasCicil), Math.max(bawahCicil, atasCicil)];

  const dasarBatal = sup ? Math.min(sup.bawah - 0.6 * a, areaCicil[0] - a) : c - 2.5 * a;
  const batasBatal = Math.min(bulatFraksi(Math.max(dasarBatal, c * 0.82), 'bawah'), areaCicil[0] - fraksi(areaCicil[0]));

  // 1. Laju tumbuh konservatif tahunan (dipotong ke 8%..28% agar memiliki margin of safety)
  const lajuRaw = Math.max(g.cagrLaba ?? 0, (g.labaYoy ?? 0) * 0.6, (g.pendapatanYoy ?? 0) * 0.8, 10);
  const lajuTahunan = Math.max(0.08, Math.min(0.28, lajuRaw / 100));

  // 2. Justified PER & PBV berbasis Asness, Frazzini, & Pedersen (2019) QMJ dan Graham-Penman
  //    PER tanpa pertumbuhan pada r_e = 11,5% adalah 1 / 0,115 = 8,7x, ditambah premi growth & premi kualitas QMJ
  const premiGrowthPer = lajuTahunan * 21;
  const premiQualityPer = (jurnal.qmjIndeks - 0.45) * 4.2;
  const penaltiUtangPer = !netCash && ada(x.der) && x.der > 1.5 ? 1.2 : 0;
  const perWajar = +Math.max(8.5, Math.min(16.5, 8.7 + premiGrowthPer + premiQualityPer - penaltiUtangPer)).toFixed(1);

  const bv0 =
    ada(x.bv) && x.bv > 0 && x.bv < c * 15
      ? x.bv
      : ada(x.pbv) && x.pbv > 0
        ? c / x.pbv
        : ada(x.eps) && x.eps > 0 && ada(x.roe) && x.roe > 0
          ? x.eps / (x.roe / 100)
          : c * 0.85;
  const roeDes = (ada(x.roe) && x.roe > 0 ? x.roe : ada(x.eps) && bv0 > 0 ? (x.eps / bv0) * 100 : 12) / 100;
  const gTerm = Math.min(0.055, lajuTahunan * 0.35);
  const pbvWajarJurnal = +Math.max(0.85, Math.min(4.2, 1 + (roeDes - COST_OF_EQUITY_ID) / Math.max(0.045, COST_OF_EQUITY_ID - gTerm))).toFixed(2);

  // 3. Model Residual Income Ohlson (1995): V_0 = BVPS_0 + PV(Abnormal Earnings)
  const payoutRatio =
    ada(x.divYield) && ada(x.per) && x.divYield > 0 && x.per > 0
      ? Math.min(0.75, Math.max(0.15, (x.divYield / 100) * x.per))
      : 0.3;
  const eps0 = ada(x.eps) && x.eps > 0 ? x.eps : c / 12;
  const eps1 = eps0 * (1 + lajuTahunan);
  const bv1 = bv0 + eps1 * (1 - payoutRatio);
  const eps2 = eps1 * (1 + lajuTahunan);
  const bv2 = bv1 + eps2 * (1 - payoutRatio);
  const ri1 = eps1 - COST_OF_EQUITY_ID * bv0;
  const ri2 = eps2 - COST_OF_EQUITY_ID * bv1;
  const omega = 0.68; // Parameter persistensi laba abnormal Ohlson (1995)
  const pvRi =
    ri1 / (1 + COST_OF_EQUITY_ID) +
    ri2 / Math.pow(1 + COST_OF_EQUITY_ID, 2) +
    (omega * ri2) / ((1 + COST_OF_EQUITY_ID - omega) * Math.pow(1 + COST_OF_EQUITY_ID, 2));
  const nilaiWajarOhlson0 = Math.round(Math.max(bv0 * 0.85, bv0 + pvRi));
  const nilaiWajarOhlson1Thn = Math.round(Math.max(bv1 * 0.9, nilaiWajarOhlson0 * (1 + COST_OF_EQUITY_ID) - eps1 * payoutRatio));
  const nilaiWajarOhlson2Thn = Math.round(Math.max(bv2 * 0.95, nilaiWajarOhlson1Thn * (1 + COST_OF_EQUITY_ID) - eps2 * payoutRatio));

  const nilaiWajarEps1 = ada(x.eps) && x.eps > 0 ? x.eps * (1 + lajuTahunan) * perWajar : c * 1.2;
  const nilaiWajarEps2 = ada(x.eps) && x.eps > 0 ? x.eps * Math.pow(1 + lajuTahunan, 2) * perWajar : c * 1.4;
  // Gabungan konservatif Earnings Power (65%) + Residual Income Ohlson (35%)
  const nilaiIntrinsik1 = 0.65 * nilaiWajarEps1 + 0.35 * nilaiWajarOhlson1Thn;
  const nilaiIntrinsik2 = 0.65 * nilaiWajarEps2 + 0.35 * nilaiWajarOhlson2Thn;
  const acuanResisten = ps.resisten?.bawah ?? x.tinggi52 ?? c * 1.25;

  const target1Raw = Math.max(c * 1.15, Math.min(c * 1.85, 0.65 * nilaiIntrinsik1 + 0.35 * acuanResisten));
  const target2Raw = Math.max(target1Raw * 1.12, Math.min(c * 2.5, nilaiIntrinsik2));
  const target1Thn = bulatFraksi(target1Raw, 'bawah');
  const target2Thn = Math.max(bulatFraksi(target2Raw, 'bawah'), target1Thn + fraksi(target1Thn));
  const targetOptimisRaw = ada(x.eps) && x.eps > 0 ? Math.max(target2Thn * 1.1, Math.min(c * 2.9, x.eps * Math.pow(1 + lajuTahunan, 2) * (perWajar + 2))) : target2Thn * 1.15;
  const targetOptimis = Math.max(bulatFraksi(targetOptimisRaw, 'bawah'), target2Thn + fraksi(target2Thn));
  const risikoPerSaham = Math.max(1, c - batasBatal);
  const rrInvestasi = +((target1Thn - c) / risikoPerSaham).toFixed(1);
  const upside1ThnPct = +(((target1Thn - c) / c) * 100).toFixed(1);
  const upside2ThnPct = +(((target2Thn - c) / c) * 100).toFixed(1);
  const upsideOptimisPct = +(((targetOptimis - c) / c) * 100).toFixed(1);
  const risikoBatalPct = +(((c - batasBatal) / c) * 100).toFixed(1);

  const langkahJual = [
    `Cicil Beli di Area Support: Antre beli bertahap (2–3 tahap) di rentang Rp${areaCicil[0].toLocaleString('id-ID')}–Rp${areaCicil[1].toLocaleString('id-ID')}.`,
    `Target Jual 1 (TP1 · Horizon 6–12 Bulan) di Rp${target1Thn.toLocaleString('id-ID')} (+${upside1ThnPct.toLocaleString('id-ID')}%): Jual 50% posisi untuk mengunci keuntungan tunai saat menyentuh resisten/nilai intrinsik Ohlson tahun ke-1, lalu geser batas pengaman sisa posisi ke harga modal (BEP).`,
    `Target Jual 2 (TP2 · Horizon 1–2 Tahun) di Rp${target2Thn.toLocaleString('id-ID')} (+${upside2ThnPct.toLocaleString('id-ID')}%): Jual penuh sisa 50% posisi di area nilai wajar Rp${target2Thn.toLocaleString('id-ID')}–Rp${targetOptimis.toLocaleString('id-ID')} (atau saat valuasi sudah mencapai Justified PER jurnal ${perWajar.toLocaleString('id-ID')}× / PBV wajar ${pbvWajarJurnal.toLocaleString('id-ID')}×).`,
    `Batas Jual Pengaman / Stop Loss Struktur di Rp${batasBatal.toLocaleString('id-ID')} (−${risikoBatalPct.toLocaleString('id-ID')}%): Wajib jual / cut loss bila harga penutupan jebol di bawah support ini atau bila Piotroski F-Score turun drastis akibat berbalik rugi.`,
  ];

  const rencana = {
    areaCicil,
    batasBatal,
    risikoBatalPct,
    target1Thn,
    target2Thn,
    targetOptimis,
    upside1ThnPct,
    upside2ThnPct,
    upsideOptimisPct,
    rrInvestasi,
    perWajarAcuan: perWajar,
    pbvWajarAcuan: pbvWajarJurnal,
    nilaiWajarOhlson1Thn,
    nilaiWajarOhlson2Thn,
    asumsiGrowthThnPct: +(lajuTahunan * 100).toFixed(1),
    langkahJual,
  };

  const { perhitunganLaba, narasi } = susunNarasiInvestasi(x, {
    skor,
    status,
    pilar,
    jmlPilar,
    jurnal,
    rencana,
    lajuTahunan,
    perWajar,
    pbvWajarJurnal,
    nilaiWajarOhlson0,
    nilaiWajarOhlson1Thn,
    nilaiWajarOhlson2Thn,
    acuanResisten,
    diskon52w,
    netCash,
  });

  return {
    skor,
    status,
    pilar,
    jmlPilar,
    jurnal,
    sinyal: sinyal.sort((x1, x2) => Math.abs(x2.bobot) - Math.abs(x1.bobot)),
    rencana,
    perhitunganLaba,
    narasi,
  };
}

// --- Penyusun Narasi Tertulis & Perhitungan Laba 1–2 Tahun --------------------------------------

const SEKTOR_ID = {
  Energy: 'Energi & Pertambangan',
  'Basic Materials': 'Barang Baku & Material Dasar',
  'Financial Services': 'Jasa Keuangan & Perbankan',
  'Consumer Defensive': 'Konsumer Primer (Kebutuhan Pokok)',
  'Consumer Cyclical': 'Konsumer Non-Primer (Ritel, Otomotif & Gaya Hidup)',
  Industrials: 'Perindustrian, Konstruksi & Logistik',
  Healthcare: 'Kesehatan & Farmasi',
  'Real Estate': 'Properti & Kawasan Industri',
  'Communication Services': 'Telekomunikasi, Menara & Media',
  Technology: 'Teknologi & Digital',
  Utilities: 'Utilitas & Infrastruktur Energi',
};

const INDUSTRI_ID = {
  'Thermal Coal': 'Pertambangan Batu Bara Termal',
  'Coking Coal': 'Pertambangan Batu Bara Metalurgi',
  'Oil & Gas E&P': 'Eksplorasi & Produksi Minyak dan Gas',
  'Oil & Gas Integrated': 'Energi & Migas Terintegrasi',
  'Oil & Gas Midstream': 'Distribusi & Infrastruktur Gas/Migas',
  'Oil & Gas Equipment & Services': 'Jasa & Peralatan Penunjang Migas',
  'Banks - Regional': 'Perbankan Umum & Regional',
  'Credit Services': 'Lembaga Pembiayaan (Multifinance)',
  'Capital Markets': 'Pasar Modal & Manajer Investasi',
  'Insurance - Property & Casualty': 'Asuransi Umum & Properti',
  'Insurance - Diversified': 'Asuransi Terdiversifikasi',
  'Packaged Foods': 'Makanan & Minuman Kemasan',
  'Farm Products': 'Agribisnis, Perkebunan Sawit (CPO) & Peternakan',
  Tobacco: 'Industri Hasil Tembakau & Rokok',
  Beverages: 'Minuman Kemasan',
  'Household & Personal Products': 'Produk Rumah Tangga & Perawatan Diri',
  'Telecom Services': 'Operator Telekomunikasi & Menara',
  'Real Estate - Development': 'Pengembang Properti & Kawasan',
  'Real Estate - Diversified': 'Properti & Real Estat Terpadu',
  'Marine Shipping': 'Pelayaran & Logistik Laut',
  'Integrated Freight & Logistics': 'Logistik & Transportasi Terpadu',
  'Engineering & Construction': 'Rekayasa & Konstruksi Infrastruktur',
  'Heavy Construction': 'Konstruksi Berat',
  'Building Materials': 'Semen & Material Bangunan',
  Chemicals: 'Industri Kimia Dasar & Petrokimia',
  'Paper & Paper Products': 'Bubur Kertas (Pulp) & Kertas Kemasan',
  Gold: 'Pertambangan Emas & Logam Mulia',
  Copper: 'Pertambangan Tembaga & Emas',
  'Other Industrial Metals & Mining': 'Pertambangan Nikel, Logam & Mineral',
  Aluminum: 'Smelter & Pengolahan Aluminium',
  Steel: 'Industri Baja & Logam',
  'Auto Parts': 'Komponen & Suku Cadang Otomotif',
  'Auto & Truck Dealerships': 'Distribusi & Diler Otomotif',
  'Specialty Retail': 'Ritel Khusus & Modern',
  'Department Stores': 'Pusat Perbelanjaan & Toserba',
  'Medical Care Facilities': 'Rumah Sakit & Klinik Kesehatan',
  'Drug Manufacturers - Specialty & Generic': 'Industri Farmasi & Obat-obatan',
  'Information Technology Services': 'Solusi & Layanan Teknologi Informasi',
};

const AKTIVITAS_BISNIS = [
  [/\b(coal|batu\s*bara|mining)\b/i, 'pertambangan batu bara, perdagangan energi, dan logistik tambang'],
  [/\b(palm oil|cpo|fresh fruit bunches|plantation|sawit)\b/i, 'perkebunan kelapa sawit, pengolahan CPO, dan produk turunan agribisnis'],
  [/\b(smelter|nickel|nikel|alumina|aluminum|bauxite|copper|gold)\b/i, 'pertambangan mineral/logam serta hilirisasi smelter'],
  [/\b(oil and gas|natural gas|lng|lpg|ammonia|petrochemical)\b/i, 'produksi minyak & gas bumi, distribusi energi, serta pengolahan kimia/petrokimia'],
  [/\b(banking|loans|deposits|credit|mortgages|sharia)\b/i, 'penghimpunan dana pihak ketiga (tabungan/deposito) serta penyaluran kredit ritel, UMKM, dan korporasi'],
  [/\b(financing|leasing|multifinance|consumer finance|vehicle)\b/i, 'pembiayaan kendaraan bermotor, alat berat, dan kredit multiguna'],
  [/\b(hospital|healthcare|clinic|medical|diagnostic)\b/i, 'jaringan rumah sakit, layanan medis spesialis, dan laboratorium kesehatan'],
  [/\b(pharmaceutical|medicine|vitamin|herbal|over-the-counter)\b/i, 'manufaktur obat-obatan farmasi, suplemen kesehatan, dan distribusi produk medis'],
  [/\b(telecommunication|cellular|broadband|data center|tower|fiber)\b/i, 'jaringan telekomunikasi seluler, internet pita lebar (fiber), pusat data, dan infrastruktur menara'],
  [/\b(residential|township|industrial estate|commercial property|mall|hotel)\b/i, 'pengembangan kota mandiri, kawasan industri, properti komersial, dan perhotelan'],
  [/\b(shipping|vessel|tug|barge|port|stevedoring|logistics)\b/i, 'armada pelayaran, kapal tunda/tongkang, kepelabuhanan, dan logistik rantai pasok'],
  [/\b(pulp|paper|tissue|packaging)\b/i, 'produksi bubur kertas (pulp), kertas industri, tisu, dan kemasan'],
  [/\b(cigarette|tobacco|kretek)\b/i, 'produksi dan distribusi rokok kretek serta produk tembakau'],
  [/\b(poultry|animal feed|day-old chicks|broiler|processed food)\b/i, 'pakan ternak, pembibitan ayam (DOC), peternakan terpadu, dan makanan olahan'],
  [/\b(food|beverage|dairy|snack|noodle|confectionery|coffee)\b/i, 'produksi makanan dan minuman kemasan bermerek untuk konsumsi harian masyarakat'],
  [/\b(retail|store|minimarket|supermarket|fashion|apparel)\b/i, 'jaringan gerai ritel modern dan distribusi barang konsumsi'],
  [/\b(automotive|motorcycle|tire|spare parts|component)\b/i, 'manufaktur komponen otomotif, ban, serta distribusi kendaraan dan suku cadang'],
  [/\b(cement|concrete|ceramic|glass)\b/i, 'produksi semen, beton pracetak, dan bahan bangunan konstruksi'],
];

const fmtRp = (v) => (ada(v) ? 'Rp' + Math.round(v).toLocaleString('id-ID') : '–');
const fmtDes = (v, d = 1) => (ada(v) ? v.toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d }) : '–');

export function fmtUangSkala(v, mataUang = 'IDR') {
  if (!ada(v)) return '–';
  const tanda = v < 0 ? '−' : '';
  const a = Math.abs(v);
  if (mataUang === 'USD') {
    if (a >= 1e9) return `${tanda}US$${fmtDes(a / 1e9, 2)} miliar`;
    if (a >= 1e6) return `${tanda}US$${fmtDes(a / 1e6, 1)} juta`;
    return `${tanda}US$${Math.round(a).toLocaleString('id-ID')}`;
  }
  if (a >= 1e12) return `${tanda}Rp${fmtDes(a / 1e12, 2)} triliun`;
  if (a >= 1e9) return `${tanda}Rp${fmtDes(a / 1e9, 1)} miliar`;
  if (a >= 1e6) return `${tanda}Rp${fmtDes(a / 1e6, 1)} juta`;
  return `${tanda}Rp${Math.round(a).toLocaleString('id-ID')}`;
}

export function susunNarasiInvestasi(x, ctx) {
  const c = ada(x.harga) && x.harga > 0 ? x.harga : 100;
  const g = x.growth ?? {};
  const ps = x.posisiSupport ?? {};
  const sup = ps.support;
  const br = x.berita ?? { bobot: 0, label: '', katalis: [], risikoBerat: false, utama: [] };
  const rc = ctx.rencana;
  const mataUang = x.mataUangKeuangan ?? 'IDR';

  const sektorId = SEKTOR_ID[x.sektor] ?? x.sektor ?? 'Sektor Bursa Efek Indonesia';
  const industriId = INDUSTRI_ID[x.industri] ?? x.industri ?? 'Industri Nasional';

  // --- 1. Perhitungan Laba, Riwayat 4 Tahun & Proyeksi 1–2 Tahun ---
  const riwayatRaw = g.riwayat ?? [];
  const riwayatTahunan = riwayatRaw.map((r, i) => {
    const seb = i > 0 ? riwayatRaw[i - 1] : null;
    const marginPct = ada(r.pendapatan) && r.pendapatan > 0 && ada(r.laba) ? +((r.laba / r.pendapatan) * 100).toFixed(1) : null;
    const naikPendapatanPct =
      seb && ada(seb.pendapatan) && seb.pendapatan > 0 && ada(r.pendapatan)
        ? +(((r.pendapatan - seb.pendapatan) / Math.abs(seb.pendapatan)) * 100).toFixed(1)
        : null;
    const naikLabaPct =
      seb && ada(seb.laba) && seb.laba > 0 && ada(r.laba)
        ? +(((r.laba - seb.laba) / Math.abs(seb.laba)) * 100).toFixed(1)
        : null;
    return {
      tahun: r.tahun,
      pendapatan: r.pendapatan ?? null,
      laba: r.laba ?? null,
      marginPct,
      naikPendapatanPct,
      naikLabaPct,
    };
  });

  const pendapatanTtm = x.pendapatanTtm ?? riwayatRaw.at(-1)?.pendapatan ?? null;
  const labaBersihTtm = x.labaBersihTtm ?? riwayatRaw.at(-1)?.laba ?? null;
  const epsSaatIni = ada(x.eps) ? +x.eps.toFixed(2) : null;
  const eps1Thn = ada(x.eps) ? +(x.eps * (1 + ctx.lajuTahunan)).toFixed(1) : null;
  const eps2Thn = ada(x.eps) ? +(x.eps * Math.pow(1 + ctx.lajuTahunan, 2)).toFixed(1) : null;
  const nilaiWajarMurni1Thn = ada(eps1Thn) ? Math.round(eps1Thn * ctx.perWajar) : Math.round(c * 1.2);
  const nilaiWajarMurni2Thn = ada(eps2Thn) ? Math.round(eps2Thn * ctx.perWajar) : Math.round(c * 1.4);
  const divYieldPct = ada(x.divYield) && x.divYield > 0 ? +x.divYield.toFixed(2) : 0;
  const dividenPerSaham = divYieldPct > 0 ? Math.round((c * divYieldPct) / 100) : 0;
  const totalReturn1ThnPct = +(rc.upside1ThnPct + divYieldPct).toFixed(1);
  const totalReturn2ThnPct = +(rc.upside2ThnPct + divYieldPct * 2).toFixed(1);

  const sumberLaju = [];
  if (ada(g.cagrLaba)) sumberLaju.push(`CAGR laba 3 tahun ${g.cagrLaba > 0 ? '+' : ''}${fmtDes(g.cagrLaba, 1)}%/thn`);
  if (ada(g.labaYoy)) sumberLaju.push(`pertumbuhan laba YoY ${g.labaYoy > 0 ? '+' : ''}${fmtDes(g.labaYoy, 1)}% (diambil 60% = ${fmtDes(g.labaYoy * 0.6, 1)}%)`);
  if (ada(g.pendapatanYoy)) sumberLaju.push(`pertumbuhan pendapatan YoY ${g.pendapatanYoy > 0 ? '+' : ''}${fmtDes(g.pendapatanYoy, 1)}%`);
  const dasarAsumsiGrowth = sumberLaju.length
    ? `Diambil konservatif ${fmtDes(rc.asumsiGrowthThnPct, 1)}%/tahun dari ${sumberLaju.join(', ')} (dibatasi 8%–28%/thn agar tetap punya margin of safety).`
    : `Menggunakan asumsi pertumbuhan konservatif ${fmtDes(rc.asumsiGrowthThnPct, 1)}%/tahun.`;

  const jr = ctx.jurnal ?? {};
  const rumusTeks = ada(epsSaatIni)
    ? `EPS TTM saat ini ${fmtRp(epsSaatIni)} × (1 + ${fmtDes(rc.asumsiGrowthThnPct, 1)}%) = Proyeksi EPS 1 Thn ${fmtRp(eps1Thn)} dan EPS 2 Thn ${fmtRp(eps2Thn)}. ` +
      `Berdasarkan Justified PER jurnal (Asness QMJ & Graham-Penman) ${fmtDes(ctx.perWajar, 1)}× diperoleh nilai wajar laba ${fmtRp(nilaiWajarMurni1Thn)} (1 thn) dan ${fmtRp(nilaiWajarMurni2Thn)} (2 thn), ` +
      `sedangkan Model Residual Income Ohlson (1995) pada biaya modal ekuitas r_e ${fmtDes(jr.costOfEquityPct ?? 11.5, 1)}% menghasilkan nilai intrinsik ${fmtRp(ctx.nilaiWajarOhlson1Thn)} (1 thn) dan ${fmtRp(ctx.nilaiWajarOhlson2Thn)} (2 thn). ` +
      `Setelah diselaraskan dengan resisten struktur (${fmtRp(ctx.acuanResisten)}), diperoleh Target 1 Thn ${fmtRp(rc.target1Thn)} (+${fmtDes(rc.upside1ThnPct, 1)}%) dan Target 2 Thn ${fmtRp(rc.target2Thn)} (+${fmtDes(rc.upside2ThnPct, 1)}%).`
    : `Target 1 Thn ${fmtRp(rc.target1Thn)} (+${fmtDes(rc.upside1ThnPct, 1)}%) dan Target 2 Thn ${fmtRp(rc.target2Thn)} (+${fmtDes(rc.upside2ThnPct, 1)}%).`;

  const perhitunganLaba = {
    mataUangKeuangan: mataUang,
    pendapatanTtm,
    labaBersihTtm,
    epsSaatIni,
    bvps: ada(x.bv) ? Math.round(x.bv) : null,
    perSaatIni: ada(x.per) ? +x.per.toFixed(2) : null,
    pbvSaatIni: ada(x.pbv) ? +x.pbv.toFixed(2) : null,
    asumsiGrowthThnPct: rc.asumsiGrowthThnPct,
    dasarAsumsiGrowth,
    eps1Thn,
    eps2Thn,
    perWajarAcuan: ctx.perWajar,
    pbvWajarJurnal: ctx.pbvWajarJurnal ?? null,
    costOfEquityPct: jr.costOfEquityPct ?? 11.5,
    nilaiWajarMurni1Thn,
    nilaiWajarMurni2Thn,
    nilaiWajarOhlson0: ctx.nilaiWajarOhlson0 ?? null,
    nilaiWajarOhlson1Thn: ctx.nilaiWajarOhlson1Thn ?? null,
    nilaiWajarOhlson2Thn: ctx.nilaiWajarOhlson2Thn ?? null,
    acuanResisten: Math.round(ctx.acuanResisten),
    target1Thn: rc.target1Thn,
    target2Thn: rc.target2Thn,
    upside1ThnPct: rc.upside1ThnPct,
    upside2ThnPct: rc.upside2ThnPct,
    divYieldPct,
    dividenPerSaham,
    totalReturn1ThnPct,
    totalReturn2ThnPct,
    riwayatTahunan,
    rumusTeks,
  };

  // --- 2. Narasi Tertulis: Bisnisnya Gimana ---
  const liniBisnis = [];
  if (x.ringkasanBisnis) {
    for (const [re, ket] of AKTIVITAS_BISNIS) {
      if (re.test(x.ringkasanBisnis) && liniBisnis.length < 2) liniBisnis.push(ket);
    }
  }
  const kalimatAktivitas = liniBisnis.length
    ? `Kegiatan usaha utamanya mencakup ${liniBisnis.join(' serta ')}.`
    : `Perusahaan menjalankan kegiatan operasional utama di bidang ${industriId.toLowerCase()}.`;

  const skalaKalimat = [];
  if (ada(x.mcap)) skalaKalimat.push(`kapitalisasi pasar ${fmtUangSkala(x.mcap, 'IDR')}`);
  if (ada(pendapatanTtm)) skalaKalimat.push(`pendapatan 12 bulan terakhir (TTM) sebesar ${fmtUangSkala(pendapatanTtm, mataUang)}`);
  if (ada(labaBersihTtm)) skalaKalimat.push(`laba bersih ${fmtUangSkala(labaBersihTtm, mataUang)}`);
  if (ada(x.karyawan) && x.karyawan > 0) skalaKalimat.push(`didukung sekitar ${x.karyawan.toLocaleString('id-ID')} karyawan`);

  const kualitasKalimat = [];
  if (ada(x.roe)) {
    kualitasKalimat.push(
      `ROE ${fmtDes(x.roe, 1)}% (${x.roe >= 18 ? 'sangat istimewa, modal berputar sangat produktif' : x.roe >= 12 ? 'sehat dan melampaui biaya modal ekuitas BEI 11,5%' : 'cukup stabil'})`,
    );
  }
  if (ada(x.marginBersih)) {
    kualitasKalimat.push(
      `margin laba bersih ${fmtDes(x.marginBersih, 1)}% (dari setiap Rp100 pendapatan, perusahaan mengantongi laba bersih Rp${fmtDes(x.marginBersih, 1)})`,
    );
  }
  if (ada(x.marginOperasi)) {
    kualitasKalimat.push(`margin operasional ${fmtDes(x.marginOperasi, 1)}%`);
  }

  const kalimatJurnalBisnis =
    jr.fScore != null
      ? ` Berdasarkan uji jurnal akademis, emiten ini meraih Piotroski (2000) F-Score ${jr.fScore}/9 (${jr.fScoreLabel}) serta indeks Asness et al. (2019) Quality Minus Junk (QMJ) ${jr.qmjSkor}/100 (${jr.qmjLabel}).`
      : '';

  const bisnis =
    `${x.nama ?? x.kode} (${x.kode}) bergerak di sektor ${sektorId} pada sub-industri ${industriId}. ` +
    `${kalimatAktivitas} ` +
    (skalaKalimat.length ? `Dari sisi skala usaha, perseroan memiliki ${skalaKalimat.join(', ')}. ` : '') +
    (kualitasKalimat.length ? `Kualitas model bisnisnya tercermin dari ${kualitasKalimat.join(', ')}.` : '') +
    kalimatJurnalBisnis;

  // --- 3. Narasi Tertulis: Apa yang Menarik (Tesis Akumulasi) ---
  const butirMenarik = [];
  if (jr.fScore != null) {
    butirMenarik.push(
      `Skor Jurnal Akademis Kuat: Piotroski (2000) F-Score ${jr.fScore}/9 (${jr.fScoreLabel}), Skor Kualitas QMJ Asness et al. (2019) ${jr.qmjSkor}/100 (${jr.qmjLabel}), dan Moat Novy-Marx (2013): ${jr.moatLabel}.`,
    );
  }
  if (ada(x.per) && x.per > 0) {
    const ey = (100 / x.per).toFixed(1).replace('.', ',');
    const pbvTeks = ada(x.pbv) ? ` dan PBV ${fmtDes(x.pbv, 2)}×${x.pbv < 1 ? ' (di bawah nilai buku modal bersihnya)' : ` vs PBV wajar jurnal ${fmtDes(ctx.pbvWajarJurnal, 2)}×`}` : '';
    const diskonTeks = ctx.diskon52w >= 10 ? `, sedang terkoreksi ${fmtDes(ctx.diskon52w, 0)}% dari puncak 52 minggu (${fmtRp(x.tinggi52)})` : '';
    butirMenarik.push(
      `Valuasi Murah vs Nilai Intrinsik Ohlson (1995): Diperdagangkan pada PER ${fmtDes(x.per, 1)}× (earnings yield ~${ey}%/tahun, di bawah Justified PER ${fmtDes(ctx.perWajar, 1)}×)${pbvTeks}${diskonTeks}.`,
    );
  }
  if (divYieldPct >= 2.5) {
    butirMenarik.push(
      `Arus Kas Dividen: Rutin membagikan dividen dengan indikasi yield ~${fmtDes(divYieldPct, 1)}%/tahun (≈ ${fmtRp(dividenPerSaham)}/lembar), sehingga investor mendapat bayaran tunai sambil menunggu apresiasi harga.`,
    );
  }
  if (ctx.netCash) {
    butirMenarik.push(
      `Neraca Sangat Sehat (Net Cash): Posisi kas (${fmtUangSkala(x.kas, mataUang)}) lebih besar daripada total utang berbunga (${fmtUangSkala(x.utang, mataUang)}), sehingga risiko gagal bayar sangat rendah dan ruang ekspansi/dividen longgar.`,
    );
  } else if (ada(x.der) && x.der <= 1.0) {
    butirMenarik.push(
      `Neraca Aman: Rasio utang terhadap ekuitas (DER) terjaga rendah di ${fmtDes(x.der, 2)}×${ada(x.currentRatio) ? ` dengan likuiditas lancar (Current Ratio) ${fmtDes(x.currentRatio, 2)}×` : ''}.`,
    );
  }
  if (sup) {
    const posTeks = ps.dalam
      ? `berada tepat di dalam zona kanal support ${fmtRp(sup.bawah)}–${fmtRp(sup.atas)}`
      : `berada ${fmtDes(ps.jarakPct, 1)}% di atas kanal support ${fmtRp(sup.bawah)}–${fmtRp(sup.atas)}`;
    butirMenarik.push(
      `Posisi Harga di Support Kuat: Harga saat ini (${fmtRp(c)}) ${posTeks} (${sup.pivot} pivot, ${sup.sentuhan ?? 0} sentuhan historis) dan bertahan ${Math.round((ps.rasioBertahan ?? 0) * 100)}% hari bursa dalam 30 hari terakhir.`,
    );
  }
  if (br.bobot > 0 && br.utama.length) {
    butirMenarik.push(
      `Katalis Berita Positif (${br.label}): Didukung sentimen berita terbaru — “${br.utama[0].judul}”.`,
    );
  } else if (br.bobot < 0 && br.utama.length) {
    butirMenarik.push(
      `Catatan Risiko Berita (${br.label}): Perlu mencermati kabar terbaru — “${br.utama[0].judul}”.`,
    );
  }

  const menarik =
    `${x.kode} lolos ${ctx.jmlPilar} dari 5 pilar investasi dengan skor total ${ctx.skor}/99 (${STATUS_INVESTASI[ctx.status] ?? ctx.status}). ` +
    `Kombinasi yang jarang ditemukan di pasar adalah saham dengan kualitas laba tinggi (ROE ${fmtDes(x.roe, 1)}%), dijual di valuasi murah (PER ${fmtDes(x.per, 1)}×), ` +
    `namun pertumbuhan labanya masih melaju kencang dan harganya sedang tertahan di area support teknikal yang teruji.`;

  // --- 4. Narasi Tertulis: Bagaimana Growth-nya ---
  const bagianGrowth = [];
  if (riwayatTahunan.length >= 2) {
    const awal = riwayatTahunan[0];
    const akhir = riwayatTahunan.at(-1);
    if (ada(awal.laba) && ada(akhir.laba)) {
      bagianGrowth.push(
        `Dalam periode ${awal.tahun}–${akhir.tahun}, laba bersih tahunan bergerak dari ${fmtUangSkala(awal.laba, mataUang)} menjadi ${fmtUangSkala(akhir.laba, mataUang)} (${g.tahunLabaNaik ?? 0} dari ${ Math.max(1, riwayatTahunan.length - 1)} tahun mencatatkan kenaikan laba)`,
      );
    }
    if (ada(awal.pendapatan) && ada(akhir.pendapatan)) {
      bagianGrowth.push(
        `sementara pendapatan tumbuh dari ${fmtUangSkala(awal.pendapatan, mataUang)} ke ${fmtUangSkala(akhir.pendapatan, mataUang)}`,
      );
    }
  }
  const metrikGrowth = [];
  if (ada(g.cagrLaba)) metrikGrowth.push(`rata-rata pertumbuhan majemuk (CAGR) laba bersih ${g.cagrLaba > 0 ? '+' : ''}${fmtDes(g.cagrLaba, 1)}%/tahun`);
  if (ada(g.cagrPendapatan)) metrikGrowth.push(`CAGR pendapatan ${g.cagrPendapatan > 0 ? '+' : ''}${fmtDes(g.cagrPendapatan, 1)}%/tahun`);
  if (ada(g.labaYoy)) metrikGrowth.push(`pertumbuhan laba bersih kuartal terakhir (YoY) mencapai ${g.labaYoy > 0 ? '+' : ''}${fmtDes(g.labaYoy, 1)}%`);
  if (ada(g.pendapatanYoy)) metrikGrowth.push(`pendapatan YoY ${g.pendapatanYoy > 0 ? '+' : ''}${fmtDes(g.pendapatanYoy, 1)}%`);

  const growthCerita =
    (bagianGrowth.length ? `${bagianGrowth.join(', ')}. ` : '') +
    (metrikGrowth.length ? `Secara kuantitatif, emiten ini mencatat ${metrikGrowth.join(', ')}. ` : '') +
    (g.akselerasi
      ? `Yang paling menarik, laju pertumbuhan terbarunya sedang mengalami akselerasi (tumbuh lebih cepat dibanding rata-rata historisnya), menandakan momentum ekspansi laba yang makin besar.`
      : g.konsistenNaik
        ? `Tren pertumbuhan multi-tahunnya tergolong stabil dan konsisten meningkat dari tahun ke tahun.`
        : `Pertumbuhan kinerja operasionalnya terus dipantau untuk memastikan pemulihan margin berlanjut.`);

  // --- 5. Narasi Tertulis: Bagaimana Potensinya & Rencana Cicil 1–2 Tahun ---
  const potensiCerita =
    `${rumusTeks} ` +
    (divYieldPct > 0
      ? `Jika ditambah estimasi dividen tunai ~${fmtDes(divYieldPct, 1)}%/tahun, potensi total imbal hasil (capital gain + dividen) mencapai +${fmtDes(totalReturn1ThnPct, 1)}% dalam 1 tahun dan +${fmtDes(totalReturn2ThnPct, 1)}% dalam 2 tahun. `
      : '') +
    `Strategi eksekusi: cicil bertahap di Area Cicil Support ${fmtRp(rc.areaCicil[0])}–${fmtRp(rc.areaCicil[1])}, dan lakukan evaluasi ulang bila harga penutupan jebol di bawah Batas Evaluasi ${fmtRp(rc.batasBatal)} (−${fmtDes(rc.risikoBatalPct, 1)}%).`;

  return {
    perhitunganLaba,
    narasi: {
      sektorId,
      industriId,
      bisnis,
      menarik,
      butirMenarik,
      growthCerita,
      potensiCerita,
      ringkasanAsli: x.ringkasanBisnis ?? null,
    },
  };
}

// --- Orkestrasi Screener Investasi 1–2 Tahun (500 Emiten) ---------------------------------------

export function screener({ segar = false } = {}) {
  const kunci = 'screener:investasi:v4';
  if (segar) lupakan(kunci);
  return tersimpan(kunci, 1800, async () => {
    const semua = await yahoo.screenerIdx();
    const kandidat1 = semua.filter(lolosTahap1);

    // Ambil candle 2 tahun + laporan keuangan 4 tahun untuk kandidat yang lolos Tahap 1
    const [hasilCandle, hasilFund] = await Promise.all([
      petaTerbatas(kandidat1, 14, (q) => yahoo.candleHarian(q.symbol)),
      petaTerbatas(kandidat1, 14, (q) => yahoo.fundamentalInvestasi(q.symbol)),
    ]);

    const sementara = [];
    kandidat1.forEach((q, idx) => {
      const rc = hasilCandle[idx];
      if (!rc?.ok || rc.nilai.length < 90) return;
      const bar = rc.nilai;
      const fd = hasilFund[idx]?.ok ? hasilFund[idx].nilai : {};
      const ind = indikatorSaham(bar);
      const akhir = bar.length - 1;
      const c = bar[akhir].c;
      const a = ind.atr14[akhir] ?? c * 0.025;
      const kanal = srChannel(bar);
      const posisiSupport = konsistensiSupport(bar, kanal);

      const kode = q.symbol.replace(/\.JK$/, '');
      const eps = q.epsTrailingTwelveMonths;
      const bv = q.bookValue;
      const per = q.trailingPE ?? (ada(eps) && eps > 0 ? c / eps : null);
      const roeDasar = ada(eps) && ada(bv) && bv > 0 && bv < c * 20 ? (eps / bv) * 100 : null;
      const roe = fd.roe ?? roeDasar;
      // Untuk emiten berlaporan USD (mis. ADRO, AADI, ESSA), Yahoo kadang membagi harga IDR dengan bookValue USD
      // sehingga priceToBook > 500×. Bila janggal, turunkan PBV dari PER × ROE.
      const pbvRaw = q.priceToBook ?? (ada(bv) && bv > 0 ? c / bv : null);
      const pbv =
        ada(pbvRaw) && pbvRaw > 0 && pbvRaw <= 50
          ? pbvRaw
          : ada(per) && ada(roe) && per > 0 && roe > 0
            ? +((per * roe) / 100).toFixed(2)
            : null;
      const divYield =
        q.dividendYield ??
        (ada(q.trailingAnnualDividendYield) ? q.trailingAnnualDividendYield * 100 : null) ??
        fd.divYield ??
        null;
      const avgVol = q.averageDailyVolume3Month ?? q.regularMarketVolume ?? 0;
      const nilaiTransaksi = avgVol * c;
      const tinggi52 = q.fiftyTwoWeekHigh ?? Math.max(...bar.slice(-252).map((b) => b.h));
      const rendah52 = q.fiftyTwoWeekLow ?? Math.min(...bar.slice(-252).map((b) => b.l));

      const growth = hitungGrowthTahunan(fd.tahunan ?? [], {
        labaYoy: fd.labaYoy,
        pendapatanYoy: fd.pendapatanYoy,
      });

      const masukan = {
        kode,
        id: `idx:${kode}`,
        nama: q.longName || q.shortName || kode,
        sektor: fd.sektor ?? null,
        industri: fd.industri ?? null,
        karyawan: fd.karyawan ?? null,
        situs: fd.situs ?? null,
        ringkasanBisnis: fd.ringkasanBisnis ?? null,
        mataUangKeuangan: fd.mataUangKeuangan ?? 'IDR',
        pendapatanTtm: fd.pendapatanTtm ?? null,
        labaKotor: fd.labaKotor ?? null,
        labaBersihTtm: fd.labaBersihTtm ?? null,
        harga: c,
        ubah1h: ((c - bar[akhir - 1].c) / bar[akhir - 1].c) * 100,
        tinggi52,
        rendah52,
        diskon52w: tinggi52 > 0 ? +(((tinggi52 - c) / tinggi52) * 100).toFixed(1) : null,
        atr: a,
        mcap: q.marketCap ?? null,
        nilaiTransaksi,
        per,
        pbv,
        eps,
        bv: ada(pbv) && pbv > 0 ? Math.round(c / pbv) : bv,
        roe,
        roa: fd.roa ?? null,
        marginBersih: fd.marginBersih ?? null,
        marginOperasi: fd.marginOperasi ?? null,
        divYield,
        kas: fd.kas ?? null,
        utang: fd.utang ?? null,
        der: fd.der ?? null,
        currentRatio: fd.currentRatio ?? null,
        netCash: ada(fd.kas) && ada(fd.utang) ? fd.kas > fd.utang : false,
        growth,
        posisiSupport,
        spark: bar.slice(-120).map((b) => b.c),
      };

      const awal = nilaiInvestasi({ ...masukan, berita: { bobot: 0, label: '', katalis: [], risikoBerat: false, utama: [] } });
      sementara.push({ ...masukan, ...awal });
    });

    // Tahap 3: Ambil berita 30 hari terakhir untuk 25 kandidat dengan skor awal tertinggi
    sementara.sort((a, b) => b.skor - a.skor);
    const kandidatBerita = sementara.slice(0, 25);
    const hasilBerita = await petaTerbatas(kandidatBerita, 10, (b) => {
      const namaBersih = b.nama.replace(/^PT\s+|\s+Tbk\.?$/gi, '').trim();
      return tersimpan(`berita:inv:${b.kode}`, 3600, () => berita.cari(`"${b.kode}" OR "${namaBersih}" saham`, 12));
    });

    kandidatBerita.forEach((b, i) => {
      const daftar = hasilBerita[i]?.ok ? hasilBerita[i].nilai : [];
      const infoBerita = nilaiKatalisBerita(daftar, { kode: b.kode, nama: b.nama });
      const nilaiAkhir = nilaiInvestasi({ ...b, berita: infoBerita });
      Object.assign(b, { berita: infoBerita, ...nilaiAkhir });
    });
    for (const b of sementara.slice(25)) {
      b.berita = { bobot: 0, label: 'Belum dipindai', katalis: [], risikoBerat: false, utama: [] };
    }

    const bobotStatus = { layak_akumulasi: 3, pantau_support: 2, pantau: 1, hindari: 0 };
    sementara.sort(
      (a, b) =>
        bobotStatus[b.status] - bobotStatus[a.status] ||
        b.skor - a.skor ||
        (b.rencana?.upside1ThnPct ?? 0) - (a.rencana?.upside1ThnPct ?? 0),
    );

    const topPick = sementara.filter((b) => b.status === 'layak_akumulasi' || b.status === 'pantau_support').slice(0, 3);

    return {
      waktu: Date.now(),
      totalEmiten: semua.length,
      lolosTahap1: kandidat1.length,
      referensiJurnal: REFERENSI_JURNAL_INVESTASI,
      topPick,
      baris: sementara,
    };
  });
}

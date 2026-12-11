// Tab Quant Trading (Saham IHSG / BEI):
// Menampilkan arsitektur pipeline Quant Trader, metode & mekanisme 3 buku strategi (Momentum,
// Ornstein-Uhlenbeck Mean Reversion, & Multi-Factor Core), rumus hitungan transparan, konstruktor
// portofolio Risk-Parity (Inverse Volatility + Quarter-Kelly + VaR 95%), bedah ekonometrika per saham,
// serta Watchlist Quant lintas saham likuid IHSG.

import { $, el, api, simpanLokal, fmtAngka, fmtRingkas, harga, persen, kelasArah, token } from './util.js';
import { batangSkor, spark, tabel, urutkan, gantiUrut, ubin } from './komponen.js';

const LC = window.LightweightCharts;
let grafikBt = null;

const keadaan = {
  data: null,
  galat: null,
  pilihanKode: null,
  bukuAktif: simpanLokal.baca('pp:quant-buku', 'semua'),
  cari: '',
  urut: { kolom: 'skor', arah: -1 },
  opsiModal: {
    modal: 100_000_000,
    slot: 5,
    targetVol: 16,
    risiko: 1.25,
    pratinjauSiaga: false,
    ...simpanLokal.baca('pp:quant-modal', {}),
  },
};

let dibangun = false;
let pewaktu = null;

// --- format & kalkulator posisi sisi klien (instan saat input modal diubah) --------

const rp = (v) =>
  v == null || !Number.isFinite(v)
    ? '–'
    : 'Rp' + (Math.abs(v) >= 1e9 ? `${fmtAngka(v / 1e9, 2)} M` : Math.abs(v) >= 1e6 ? `${fmtAngka(v / 1e6, 2)} jt` : fmtAngka(Math.round(v), 0));

const pct = (v, d = 2) => (v == null || !Number.isFinite(v) ? '–' : `${v > 0 ? '+' : ''}${fmtAngka(v, d)}%`);
const fmtZ = (v) => (v == null || !Number.isFinite(v) ? '–' : `${v > 0 ? '+' : ''}${fmtAngka(v, 2)}σ`);
const kelasZ = (v) => (v == null ? '' : v >= 0.35 ? 'naik' : v <= -0.35 ? 'turun' : '');
const fraksiBei = (h) => (h < 200 ? 1 : h < 500 ? 2 : h < 2000 ? 5 : h < 5000 ? 10 : 25);

const BUKU_BADGE = {
  momentum: ['⚡', 'Buku A · Momentum', 'kandidat'],
  mean_reversion: ['↺', 'Buku B · Mean Reversion', 'pantau'],
  factor_core: ['◆', 'Buku C · Factor Core', 'kandidat'],
  pantau: ['·', 'Pantau (Menunggu Z)', 'netral'],
  hindari: ['⚠', 'Hindari', 'berisiko'],
};

function chipBuku(buku) {
  const [ikon, label, kls] = BUKU_BADGE[buku] ?? BUKU_BADGE.pantau;
  return el('span', { kelas: `chip-status st-${kls}`, title: label }, `${ikon} ${label}`);
}

function hitungSizingKlien(s, { modal, targetVol, risiko, maksBobotPct = 25 }) {
  const c = s?.harga ?? 0;
  const sl = s?.sl ?? c * 0.94;
  if (!(c > 0) || !(modal > 0)) {
    return {
      lotVolTarget: 0,
      lotRisikoAtr: 0,
      lotKelly: 0,
      lotDisarankan: 0,
      nilaiPosisiRp: 0,
      bobotPortofolioPct: 0,
      risikoMaksRp: 0,
      var95HarianRp: 0,
      kellyPenuhPct: 0,
      kellySeperempatPct: 0,
    };
  }
  const hargaPerLot = c * 100;
  const lotMaks = Math.floor((modal * (maksBobotPct / 100)) / hargaPerLot);
  const volSaham = Math.max(8, s.volTahunanPct ?? 28);
  const bobotVol = Math.min(maksBobotPct / 100, Math.max(5, Math.min(40, targetVol)) / volSaham);
  const lotVolTarget = Math.floor((modal * bobotVol) / hargaPerLot);

  const jarakStop = Math.max(fraksiBei(c), c - sl);
  const lotRisikoAtr = Math.floor((modal * (Math.max(0.2, Math.min(5, risiko)) / 100)) / (jarakStop * 100));

  const p = s.probMenang ?? 0.5;
  const b = Math.max(0.2, s.rrBersih ?? 1.2);
  const kellyPenuh = Math.max(0, (p * b - (1 - p)) / b);
  const kellySeperempat = kellyPenuh * 0.25;
  const lotKelly = Math.floor((modal * kellySeperempat) / hargaPerLot);

  const layak = kellyPenuh > 0 && s.buku !== 'hindari';
  const lotDisarankan = layak
    ? Math.max(0, Math.min(lotMaks, lotVolTarget, lotRisikoAtr, lotKelly > 0 ? lotKelly : lotVolTarget))
    : 0;
  const nilaiPosisiRp = Math.round(lotDisarankan * hargaPerLot);
  const sigmaHarian = volSaham / 100 / Math.sqrt(252);

  return {
    lotVolTarget,
    lotRisikoAtr,
    lotKelly,
    lotDisarankan,
    nilaiPosisiRp,
    bobotPortofolioPct: +((nilaiPosisiRp / modal) * 100).toFixed(2),
    risikoMaksRp: Math.round(lotDisarankan * jarakStop * 100),
    var95HarianRp: Math.round(1.645 * sigmaHarian * nilaiPosisiRp),
    kellyPenuhPct: +(kellyPenuh * 100).toFixed(2),
    kellySeperempatPct: +(kellySeperempat * 100).toFixed(2),
  };
}

function bangunPortofolioKlien(baris, rezim, { modal, slot, targetVol, risiko, pratinjauSiaga = false }) {
  const cashGateTutup = Boolean(rezim?.eksposurMaksPct === 0 && !pratinjauSiaga);
  if (cashGateTutup || !(modal > 0)) {
    return {
      cashGateAktif: Boolean(rezim?.eksposurMaksPct === 0),
      eksposurTargetPct: 0,
      totalInvestasiRp: 0,
      kasCadanganRp: modal,
      bobotTerpakaiPct: 0,
      betaPortofolio: 0,
      volPortofolioPct: 0,
      var95PortofolioRp: 0,
      item: [],
    };
  }
  const jumlahSlot = Math.max(2, Math.min(12, Math.round(slot) || 5));
  const layak = (baris ?? []).filter((s) => s.buku === 'momentum' || s.buku === 'mean_reversion' || s.buku === 'factor_core');
  const terpilih = [];
  const sudah = new Set();
  const ambil = (buku, kuota) => {
    for (const s of layak) {
      if (terpilih.length >= jumlahSlot || kuota <= 0) break;
      if (s.buku === buku && !sudah.has(s.kode)) {
        terpilih.push(s);
        sudah.add(s.kode);
        kuota--;
      }
    }
  };
  if (rezim?.kode === 'risk_off') {
    ambil('mean_reversion', Math.max(1, Math.ceil(jumlahSlot * 0.4)));
    ambil('factor_core', Math.max(1, Math.floor(jumlahSlot * 0.35)));
    ambil('momentum', jumlahSlot);
  } else {
    ambil('momentum', Math.ceil(jumlahSlot * 0.5));
    ambil('factor_core', Math.ceil(jumlahSlot * 0.3));
    ambil('mean_reversion', jumlahSlot);
  }
  for (const s of layak) {
    if (terpilih.length >= jumlahSlot) break;
    if (!sudah.has(s.kode)) {
      terpilih.push(s);
      sudah.add(s.kode);
    }
  }
  if (!terpilih.length || !(modal > 0)) {
    return {
      eksposurTargetPct: rezim?.eksposurMaksPct ?? 0,
      totalInvestasiRp: 0,
      kasCadanganRp: modal,
      bobotTerpakaiPct: 0,
      betaPortofolio: 0,
      volPortofolioPct: 0,
      var95PortofolioRp: 0,
      item: [],
    };
  }
  const targetEksposurRaw = rezim?.eksposurMaksPct === 0 ? 35 : rezim?.eksposurMaksPct ?? 75;
  const eksposurMaks = Math.max(20, Math.min(100, targetEksposurRaw)) / 100;
  const invVol = terpilih.map((s) => 1 / Math.max(10, s.volTahunanPct ?? 28));
  const totalInv = invVol.reduce((a, b) => a + b, 0) || 1;
  const maksPerSaham = Math.max(0.22, Math.min(0.4, (1.5 / terpilih.length) * eksposurMaks));

  const item = terpilih.map((s, idx) => {
    const bobotParity = Math.min(maksPerSaham, (invVol[idx] / totalInv) * eksposurMaks);
    const sz = hitungSizingKlien(s, { modal, targetVol, risiko, maksBobotPct: bobotParity * 100 });
    const lotParity = Math.floor((modal * bobotParity) / (s.harga * 100));
    const lot = Math.max(0, Math.min(lotParity, sz.lotRisikoAtr > 0 ? sz.lotRisikoAtr : lotParity));
    const nilaiRp = Math.round(lot * s.harga * 100);
    const jarakStop = Math.max(fraksiBei(s.harga), s.harga - s.sl);
    const sigmaHarian = Math.max(8, s.volTahunanPct ?? 28) / 100 / Math.sqrt(252);
    return {
      ...s,
      bobotTargetPct: +(bobotParity * 100).toFixed(2),
      bobotAktualPct: +((nilaiRp / modal) * 100).toFixed(2),
      lot,
      nilaiRp,
      risikoRp: Math.round(lot * jarakStop * 100),
      var95HarianRp: Math.round(1.645 * sigmaHarian * nilaiRp),
    };
  });

  const totalInvestasiRp = item.reduce((sum, x) => sum + x.nilaiRp, 0);
  const kasCadanganRp = Math.max(0, modal - totalInvestasiRp);
  const betaPortofolio = +item.reduce((sum, x) => sum + (x.nilaiRp / modal) * (x.beta ?? 1), 0).toFixed(2);
  let varPort = 0;
  for (let i = 0; i < item.length; i++) {
    for (let j = 0; j < item.length; j++) {
      const wi = item[i].nilaiRp / modal;
      const wj = item[j].nilaiRp / modal;
      const si = (item[i].volTahunanPct ?? 25) / 100;
      const sj = (item[j].volTahunanPct ?? 25) / 100;
      varPort += wi * wj * si * sj * (i === j ? 1 : 0.35);
    }
  }
  const volPortofolioPct = +(Math.sqrt(Math.max(0, varPort)) * 100).toFixed(2);
  const var95PortofolioRp = Math.round(1.645 * (volPortofolioPct / 100 / Math.sqrt(252)) * modal);

  return {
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

// --- aksi lintas tab -------------------------------------------------------------

function bukaGrafikDasbor(id) {
  window.dispatchEvent(new CustomEvent('pp:buka', { detail: { id } }));
}

async function tambahPantau(kode, tombol) {
  try {
    const r = await api('/api/watchlist', { method: 'POST', body: { pasar: 'idx', kode } });
    window.dispatchEvent(new CustomEvent('pp:watchlist', { detail: r }));
    if (tombol) tombol.textContent = '✓ Dipantau';
  } catch (e) {
    if (tombol) tombol.textContent = e.message.includes('Sudah') ? '✓ Sudah dipantau' : 'Gagal';
  }
}

async function pasangAlertQuant(s, tombol) {
  try {
    await Promise.all([
      api('/api/alert', { method: 'POST', body: { id: s.id, kondisi: 'di_atas', nilai: s.tp1, catatan: `Quant TP1 ${s.kode}` } }),
      api('/api/alert', { method: 'POST', body: { id: s.id, kondisi: 'di_bawah', nilai: s.sl, catatan: `Quant Volatility Stop ${s.kode}` } }),
    ]);
    window.dispatchEvent(new CustomEvent('pp:alert-baru'));
    if (tombol) tombol.textContent = '✓ Alert TP1 & Stop Aktif';
  } catch {
    if (tombol) tombol.textContent = 'Gagal pasang alert';
  }
}

// --- siklus hidup tab ------------------------------------------------------------

export function buka() {
  if (!dibangun) {
    window.addEventListener('pp:tema', () => keadaan.data && render());
    dibangun = true;
  }
  const m = /^#quant(?:\/([A-Za-z0-9]+))?/.exec(location.hash);
  if (m?.[1]) keadaan.pilihanKode = m[1].toUpperCase();
  history.replaceState(null, '', `#quant${keadaan.pilihanKode ? '/' + keadaan.pilihanKode : ''}`);
  render();
  if (!keadaan.data) muat(false);
  clearInterval(pewaktu);
  pewaktu = setInterval(() => !document.hidden && muat(false), 900_000);
}

export function tutup() {
  clearInterval(pewaktu);
  pewaktu = null;
  grafikBt?.remove();
  grafikBt = null;
}

async function muat(segar = false) {
  const akar = $('#quant');
  akar?.classList.add('memuat');
  keadaan.galat = null;
  try {
    const { modal, slot, targetVol, risiko } = keadaan.opsiModal;
    const q = `?modal=${modal}&slot=${slot}&targetVol=${targetVol}&risiko=${risiko}${segar ? '&segar=1' : ''}`;
    keadaan.data = await api(`/api/screener/quant${q}`);
    if (!keadaan.pilihanKode && keadaan.data?.baris?.length) {
      keadaan.pilihanKode = keadaan.data.baris[0].kode;
    }
  } catch (e) {
    keadaan.galat = e.message;
  } finally {
    akar?.classList.remove('memuat');
    render();
  }
}

function pilihSahamQuant(kode) {
  keadaan.pilihanKode = kode;
  history.replaceState(null, '', `#quant/${kode}`);
  render();
  document.getElementById('quant-bedah-pilihan')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// --- 1. Panel Rezim IHSG & Statistik Validasi IC ----------------------------------

function renderKepalaRezim(d) {
  const rz = d.rezim ?? {};
  const vl = d.validasi ?? {};
  const warnaRezim = rz.kode === 'risk_on' ? 'st-kandidat' : rz.kode === 'risk_off' ? 'st-berisiko' : 'st-pantau';
  const karakterIhsg =
    rz.hurstIhsg >= 0.54 ? 'Trending Persisten' : rz.hurstIhsg <= 0.46 ? 'Mean-Reverting' : 'Random-Walk / Transisi';

  return el(
    'section',
    { kelas: 'kartu quant-kepala' },
    el(
      'div',
      { kelas: 'kartu-kepala' },
      el(
        'div',
        { kelas: 'quant-judul-baris' },
        el('h2', { teks: 'Meja Riset & Watchlist Quant IHSG' }),
        el('span', { kelas: `chip-status ${warnaRezim}`, teks: `Rezim: ${rz.label ?? '–'}` }),
        el('span', { kelas: 'redup kecil', teks: `Acuan candle selesai: ${d.tanggalKeputusan ?? '–'} · Semesta likuid: ${d.totalSemestaLikuid ?? 0} dari ${d.totalSemestaAwal ?? 500} emiten BEI` }),
      ),
      el(
        'button',
        { type: 'button', kelas: 'tombol-mini', onclick: () => muat(true) },
        '↻ Hitung Ulang Semesta',
      ),
    ),
    el(
      'div',
      { kelas: 'ubin-baris' },
      ubin(
        'Rezim Makro IHSG (^JKSE)',
        rz.ihsg != null ? fmtAngka(rz.ihsg, 0) : '–',
        el(
          'span',
          {},
          'vs SMA50 ',
          el('b', { kelas: kelasArah(rz.vsSma50Pct), teks: pct(rz.vsSma50Pct) }),
          ' · vs SMA200 ',
          el('b', { kelas: kelasArah(rz.vsSma200Pct), teks: pct(rz.vsSma200Pct) }),
        ),
      ),
      ubin(
        'Volatilitas & Hurst IHSG',
        `${fmtAngka(rz.volTahunanPct ?? 0, 1)}% / thn`,
        `Hurst H = ${fmtAngka(rz.hurstIhsg ?? 0.5, 2)} (${karakterIhsg}) · Breadth >SMA50: ${fmtAngka(rz.breadthDiatasSma50Pct ?? 0, 0)}%`,
      ),
      ubin(
        'Batas Eksposur Buku Quant',
        `${rz.eksposurMaksPct ?? 70}% Modal`,
        `Cadangan Kas Wajib: ${100 - (rz.eksposurMaksPct ?? 70)}% (karena BEI tanpa short-sell ritel)`,
      ),
      ubin(
        'Information Coefficient (IC 20H)',
        el('span', { kelas: kelasArah(vl.icRata), teks: vl.icRata != null ? (vl.icRata > 0 ? `+${fmtAngka(vl.icRata, 3)}` : fmtAngka(vl.icRata, 3)) : '–' }),
        `Spread Q5−Q1: ${pct(vl.spreadQ5Q1Pct)} / 20H bersih fee (${vl.jumlahPeriode ?? 0} jendela uji)`,
      ),
    ),
    el('p', { kelas: 'catatan', teks: `🧭 Direktif Rezim Quant: ${rz.catatan ?? ''}` }),
  );
}

// --- 2. Blueprint: Bagaimana Watchlist Quant Trader, Metode, Mekanisme, & Rumus ---

function renderBlueprintQuant(d) {
  const tahapan = [
    [
      'Tahap 1 · Deteksi Rezim & Kendala Bursa Efek Indonesia (No Retail Short-Selling)',
      'Seorang Quant Trader tidak langsung memilih saham, melainkan mengukur kondisi distribusi pasar (^JKSE): posisi terhadap SMA50/SMA200, volatilitas realisasi σ_20√252, Hurst Exponent H, dan persentase saham di atas SMA50 (Market Breadth). Di BEI ritel tidak dapat melakukan short-selling seperti hedge fund AS, sehingga fungsi pertahanan utama saat rezim Risk-Off adalah memangkas Gross Exposure ke ≤ 40% dan memutar bobot ke Mean-Reversion kualitas tinggi.',
    ],
    [
      'Tahap 2 · Penyaringan Semesta & Mikrostruktur BEI (Anti Saham Gorengan / Slippage)',
      'Dari 500+ saham BEI, mesin langsung membuang waran/right, saham harga < Rp100 (rawan papan FCA, dislokasi fraksi Rp1, dan bid kosong ARB), serta saham dengan nilai transaksi rata-rata (ADTV) < Rp3 Miliar/hari. Untuk sisanya, dihitung Rasio Illikuiditas Amihud (|Return %| per Rp1 Miliar volume) dan Ambang Friksi BEI = Fee Broker PP (0,40%) + Spread 1 Fraksi Tick BEI + Dampak Pasar. Saham hanya masuk watchlist jika Ekspektasi Alpha > 2,5× Friksi.',
    ],
    [
      'Tahap 3 · Standarisasi Lintas Saham (Winsorized Cross-Sectional Z-Score 5 Faktor)',
      'Quant Trader tidak pernah membaca angka mentah sendirian (mis. PER 12x atau Return +8%). Seluruh saham distandarkan secara serentak pada hari t menggunakan Z-Score terpotong [-3σ, +3σ]: Z_{i,k} = (X_{i,k} − μ_k) / σ_k atas 5 faktor ortogonal: (1) Volatility-Scaled Momentum + FIP, (2) Ornstein-Uhlenbeck Mean Reversion Z_20 & RSI(2), (3) Institutional Volume Flow CMF_20, (4) Quality-Value (E/P, B/P, ROE), dan (5) Low Idiosyncratic Volatility.',
    ],
    [
      'Tahap 4 · Pemisahan ke 3 Buku Algoritma Eksekusi (Dilarang Mencampur Aturan Keluar)',
      'Kesalahan terbesar trader diskresioner adalah membeli karena "breakout momentum" lalu menahan saat rugi dengan alasan "murah/mean-reversion". Watchlist Quant wajib dipecah menjadi 3 Buku terpisah: Buku A (Momentum: beli kekuatan tren H > 0,50, kawal dengan Chandelier Trailing Stop 2,5 ATR), Buku B (Mean Reversion OU: beli kepanikan jenuh jual Z_20 ≤ −1,0 pada emiten sehat, jual mekanis tepat saat kembali ke SMA20 atau 2× Half-Life), dan Buku C (Factor Core: compounder beta rendah yang di-rebalance tiap 20–25 hari bursa).',
    ],
    [
      'Tahap 5 · Position Sizing Risk-Parity, Quarter-Kelly, & Value-at-Risk (VaR 95%)',
      'Jumlah lot tiap saham di watchlist tidak pernah dibagi rata nominal rupiahnya. Saham berfluktuasi liar (mis. σ = 55%/thn) otomatis mendapat lot jauh lebih kecil daripada saham stabil (σ = 18%/thn) melalui rumus Inverse-Volatility (w_i ∝ 1/σ_i), dibatasi Anggaran Risiko Stop Loss ATR (mis. maks rugi 1% modal per posisi) dan Quarter-Kelly (0,25 f*) agar portofolio tahan terhadap kesalahan estimasi statistik.',
    ],
  ];

  const rumusKotak = [
    ['1. Cross-Sectional Z-Score', 'Z_{i,k} = clip( (X_{i,k} − μ_k) / σ_k , −3, +3 )', 'Menyamakan satuan semua faktor lintas ~110 saham likuid IHSG'],
    ['2. Vol-Scaled Momentum', 'Mom_i = [0,25·(R_21/σ_21) + 0,45·(R_63/σ_63) + 0,30·(R_126/σ_126)] × FIP', 'Skip 1 hari terakhir (anti bid-ask bounce) + filter kontinuitas Frog-in-the-Pan'],
    ['3. Ornstein-Uhlenbeck & Half-Life', 'Z_20 = (P_t − SMA_20)/σ_20 · ΔX_t = a + b·X_{t−1} · t_{1/2} = ln(2) / (−ln(1+b))', 'Mengukur seberapa ekstrem diskon pendek & estimasi hari pantulan 50% ke rata-rata'],
    ['4. Hurst (GHE) & Variance Ratio', 'E[(ln P_{t+τ} − ln P_t)²] ∝ τ^{2H} · VR(5) = Var(r_{5h}) / [5 · Var(r_{1h})]', 'H > 0,54 & VR > 1 = Trending (pakai Momentum) · H < 0,46 & VR < 1 = Mean-Reverting'],
    ['5. CAPM IHSG, Alpha & Amihud', 'R_i − R_f = α + β(R_{IHSG} − R_f) + ε · ILLIQ = Rata2(|r_t%| / NilaiMiliar_t)', 'Memisahkan Jensen Alpha murni dari tarikan pasar IHSG & mengukur biaya slippage'],
    ['6. Lot Sizing & VaR 95% Harian', 'Lot = min(Modal·(σ_target/σ_i), Modal·r_risk/(P−SL), 0,25·f*·Modal) ÷ (100·P)', 'VaR_{95%,1h} = 1,645 × (σ_tahunan / √252) × NilaiPosisiRp'],
  ];

  return el(
    'details',
    { kelas: 'kartu inv-jurnal-acuan quant-blueprint', open: true },
    el(
      'summary',
      { kelas: 'inv-jurnal-ringkasan' },
      el('span', { teks: '📐 Metode, Mekanisme Pipeline, & Rumus Hitungan Seorang Quant Trader di Saham IHSG' }),
      el('small', { kelas: 'redup', teks: '5 Tahap Sistemik · 6 Rumus Ekonometrika · 6 Jurnal Akademis Q1 (Klik untuk lipat/buka)' }),
    ),
    el(
      'div',
      { kelas: 'quant-tahap-grid' },
      tahapan.map(([judul, isi]) =>
        el(
          'div',
          { kelas: 'quant-tahap-item' },
          el('div', { kelas: 'inv-jurnal-judul', teks: judul }),
          el('p', { kelas: 'kecil', style: 'margin:0;line-height:1.5;color:var(--teks-2)', teks: isi }),
        ),
      ),
    ),
    el('h3', { kelas: 'sub-judul', style: 'margin:14px 0 8px', teks: 'Rumus Matematika yang Dijalankan Mesin pada Tiap Emiten BEI' }),
    el(
      'div',
      { kelas: 'inv-jurnal-grid' },
      rumusKotak.map(([judul, kodeRumus, ket]) =>
        el(
          'div',
          { kelas: 'inv-jurnal-item' },
          el('div', { kelas: 'inv-jurnal-judul', teks: judul }),
          el('code', { kelas: 'inv-jurnal-rumus', teks: kodeRumus }),
          el('small', { kelas: 'redup', teks: ket }),
        ),
      ),
    ),
    el(
      'details',
      { style: 'margin-top:12px' },
      el('summary', { kelas: 'kecil', style: 'cursor:pointer;font-weight:600;color:var(--aksen)', teks: '📚 Lihat 6 Referensi Jurnal Akademis Kuantitatif (Jegadeesh-Titman, Avellaneda-Lee, Lo-MacKinlay, Amihud, Moskowitz-Kelly, Grinold-Kahn)' }),
      el(
        'div',
        { kelas: 'inv-jurnal-grid', style: 'margin-top:8px' },
        (d.jurnal ?? []).map((j) =>
          el(
            'div',
            { kelas: 'inv-jurnal-item' },
            el('div', { kelas: 'inv-jurnal-judul', teks: j.singkat }),
            el('small', { kelas: 'redup', teks: `${j.jurnal} — ${j.judul}` }),
            el('p', { kelas: 'kecil', style: 'margin:4px 0;line-height:1.4', teks: j.fokus }),
            el('code', { kelas: 'inv-jurnal-rumus', teks: j.rumus }),
          ),
        ),
      ),
    ),
  );
}

// --- 3. Kalkulator Modal & Konstruktor Model Portofolio Risk-Parity ---------------

function renderPortofolioQuant(d) {
  const om = keadaan.opsiModal;
  const port = bangunPortofolioKlien(d.baris, d.rezim, om);

  const simpanDanRender = (kunci, nilai, min, maks) => {
    const num = Number(nilai);
    if (!Number.isFinite(num)) return;
    keadaan.opsiModal[kunci] = Math.max(min, Math.min(maks, num));
    simpanLokal.tulis('pp:quant-modal', keadaan.opsiModal);
    render();
  };

  return el(
    'section',
    { kelas: 'kartu' },
    el(
      'div',
      { kelas: 'kartu-kepala' },
      el('h2', { teks: 'Keranjang Watchlist Eksekusi: Portofolio Inverse-Volatility (Risk Parity)' }),
      el('span', { kelas: 'redup kecil', teks: 'Bobot otomatis berbanding terbalik dengan volatilitas saham & menyesuaikan batas kas rezim IHSG' }),
    ),
    el(
      'div',
      { kelas: 'quant-kontrol-baris' },
      el(
        'label',
        { kelas: 'isian' },
        el('span', { teks: 'Modal Portofolio (Rp)' }),
        el('input', {
          type: 'number',
          min: 5_000_000,
          step: 5_000_000,
          value: String(om.modal),
          onchange: (e) => simpanDanRender('modal', e.target.value, 1_000_000, 100_000_000_000),
        }),
      ),
      el(
        'label',
        { kelas: 'isian' },
        el('span', { teks: 'Jumlah Slot Saham' }),
        el('input', {
          type: 'number',
          min: 2,
          max: 12,
          step: 1,
          value: String(om.slot),
          onchange: (e) => simpanDanRender('slot', e.target.value, 2, 12),
        }),
      ),
      el(
        'label',
        { kelas: 'isian' },
        el('span', { teks: 'Target Volatilitas Tahunan (%)' }),
        el('input', {
          type: 'number',
          min: 6,
          max: 35,
          step: 1,
          value: String(om.targetVol),
          onchange: (e) => simpanDanRender('targetVol', e.target.value, 6, 40),
        }),
      ),
      el(
        'label',
        { kelas: 'isian' },
        el('span', { teks: 'Batas Risiko SL / Transaksi (%)' }),
        el('input', {
          type: 'number',
          min: 0.25,
          max: 3.0,
          step: 0.25,
          value: String(om.risiko),
          onchange: (e) => simpanDanRender('risiko', e.target.value, 0.2, 5),
        }),
      ),
    ),
    el(
      'div',
      { kelas: 'ubin-baris', style: 'margin:12px 0' },
      ubin(
        'Dana Terpakai di Saham',
        rp(port.totalInvestasiRp),
        `${fmtAngka(port.bobotTerpakaiPct, 1)}% dari modal (batas rezim ${port.eksposurTargetPct}%)`,
      ),
      ubin(
        'Cadangan Kas Kuantitatif',
        rp(port.kasCadanganRp),
        `${fmtAngka(100 - port.bobotTerpakaiPct, 1)}% kas bebas risiko / peluru mean-reversion`,
      ),
      ubin(
        'Beta & Volatilitas Portofolio',
        `β ${fmtAngka(port.betaPortofolio, 2)} · σ ${fmtAngka(port.volPortofolioPct, 1)}%`,
        'Estimasi terdiversifikasi (ρ rata-rata BEI ≈ 0,35)',
      ),
      ubin(
        'Daily VaR 95% Portofolio',
        rp(port.var95PortofolioRp),
        'Batas fluktuasi rugi wajar 1 hari bursa (tingkat keyakinan 95%)',
      ),
    ),
    port.item.length
      ? tabel({
          kolom: [
            {
              kunci: 'kode',
              label: 'Emiten',
              tampil: (r) =>
                el(
                  'span',
                  { kelas: 'koin' },
                  el(
                    'span',
                    {},
                    el('button', { type: 'button', kelas: 'tautan-kode', onclick: () => pilihSahamQuant(r.kode) }, r.kode),
                    el('small', { teks: r.nama }),
                  ),
                ),
            },
            { kunci: 'buku', label: 'Buku Strategi', tampil: (r) => chipBuku(r.buku) },
            { kunci: 'skor', label: 'Skor', kelas: 'angka', tampil: (r) => batangSkor(r.skorQuant) },
            { kunci: 'vol', label: 'Vol / Thn', kelas: 'angka', tampil: (r) => `${fmtAngka(r.volTahunanPct, 1)}%` },
            {
              kunci: 'bobot',
              label: 'Bobot Parity',
              kelas: 'angka',
              tampil: (r) => el('b', { teks: `${fmtAngka(r.bobotAktualPct, 1)}%` }),
            },
            {
              kunci: 'lot',
              label: 'Ukuran Lot BEI',
              kelas: 'angka',
              tampil: (r) => el('b', { teks: `${fmtAngka(r.lot, 0)} lot` }),
            },
            { kunci: 'nilai', label: 'Nilai Posisi', kelas: 'angka', tampil: (r) => rp(r.nilaiRp) },
            {
              kunci: 'area',
              label: 'Zona Antre Limit',
              kelas: 'angka',
              tampil: (r) => `${harga(r.areaBeli[0])}–${harga(r.areaBeli[1])}`,
            },
            {
              kunci: 'sltp',
              label: 'Stop / TP1',
              kelas: 'angka',
              tampil: (r) =>
                el(
                  'span',
                  {},
                  el('span', { kelas: 'turun', teks: harga(r.sl) }),
                  ' / ',
                  el('span', { kelas: 'naik', teks: harga(r.tp1) }),
                ),
            },
            { kunci: 'var', label: 'VaR 95% (1H)', kelas: 'angka', tampil: (r) => rp(r.var95HarianRp) },
          ],
          baris: port.item,
          urut: {},
          onPilih: (r) => pilihSahamQuant(r.kode),
          pilihan: (r) => r.kode === keadaan.pilihanKode,
        })
      : d.rezim?.eksposurMaksPct === 0
        ? el(
            'div',
            { kelas: 'catatan', style: 'display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px' },
            el(
              'span',
              {},
              el('b', { teks: '🛡 Gerbang Proteksi Kas Aktif (Absolute Momentum Cash Gate): ' }),
              'Karena IHSG sedang di bawah SMA50 & kehilangan dukungan breadth, mesin menahan 100% modal di Kas/RDN untuk posisi baru (aturan inilah yang menyelamatkan portofolio dari kejatuhan IHSG −46% pada backtest).',
            ),
            el(
              'button',
              {
                type: 'button',
                kelas: 'tombol-mini',
                onclick: () => {
                  keadaan.opsiModal.pratinjauSiaga = !keadaan.opsiModal.pratinjauSiaga;
                  render();
                },
              },
              keadaan.opsiModal.pratinjauSiaga ? 'Kembali ke Proteksi Kas 100%' : '👁 Pratinjau Lot Siaga (Simulasi 35% Modal)',
            ),
          )
        : el('p', { kelas: 'kosong', teks: 'Tidak ada saham yang memenuhi ambang alokasi pada modal ini.' }),
    d.rezim?.eksposurMaksPct === 0 && keadaan.opsiModal.pratinjauSiaga
      ? el(
          'p',
          { kelas: 'peringatan kecil', style: 'margin-top:8px' },
          '⚠ Mode Pratinjau Siaga aktif (simulasi taktis 35% modal). Untuk disiplin sistemik sesuai backtest, tunggu IHSG kembali di atas SMA50 atau breadth ≥ 38% sebelum mengeksekusi penuh.',
          ' ',
          el(
            'button',
            {
              type: 'button',
              kelas: 'tombol-mini',
              onclick: () => {
                keadaan.opsiModal.pratinjauSiaga = false;
                render();
              },
            },
            'Aktifkan Kembali Cash Gate',
          ),
        )
      : null,
  );
}

// --- 3B. Panel Backtest Historis 5 Tahun (Zero-Lookahead + Kurva Ekuitas) ---------

function renderBacktestQuant(d) {
  const bt = d.backtest;
  const u = bt?.utama;
  if (!u || !u.hari) return null;

  const pb = bt.perBuku ?? {};
  const oos = bt.outOfSample ?? {};

  const barisPerbandingan = [
    ['★ Portofolio Gabungan Multi-Buku + Cash Gate (Strategi Aktif)', pb.gabungan ?? u],
    ['⚡ Khusus Buku A · Dual Momentum & 52W-High', pb.momentum],
    ['↺ Khusus Buku B · Uptrend Swing Pullback (OU)', pb.mean_reversion],
    ['◆ Khusus Buku C · Institutional Volume Flow', pb.factor_core],
    ['⚠ Tanpa Cash Gate (Selalu Beli saat Bear Market)', pb.tanpa_cash_gate],
  ].filter(([, x]) => x && x.hari > 0);

  const barisOos = [
    ['In-Sample (Paruh 1 · Pasar Sideways/Bull Tipis)', oos.inSampleParuh1],
    ['Out-of-Sample (Paruh 2 · Crash IHSG Berat)', oos.outOfSampleParuh2],
    ['Jendela 2 Tahun Terakhir', oos.duaTahunTerakhir],
  ].filter(([, x]) => x && x.hari > 0);

  const kolomRingkas = [
    { kunci: 'nama', label: 'Varian / Periode Uji', tampil: ([lbl, x]) => el('span', {}, el('b', { teks: lbl }), x.dari ? el('small', { kelas: 'redup', style: 'display:block', teks: `${x.dari} s.d. ${x.sampai} (${x.hari} hari bursa)` }) : null) },
    { kunci: 'ret', label: 'Return Bersih', kelas: 'angka', tampil: ([, x]) => el('b', { kelas: kelasArah(x.totalReturnPct), teks: pct(x.totalReturnPct) }) },
    { kunci: 'cagr', label: 'CAGR/Thn', kelas: 'angka', tampil: ([, x]) => el('span', { kelas: kelasArah(x.cagrPct), teks: pct(x.cagrPct) }) },
    { kunci: 'ihsg', label: 'IHSG (^JKSE)', kelas: 'angka', tampil: ([, x]) => el('span', { kelas: kelasArah(x.ihsgReturnPct), teks: pct(x.ihsgReturnPct) }) },
    { kunci: 'alpha', label: 'Alpha vs IHSG', kelas: 'angka', tampil: ([, x]) => el('b', { kelas: kelasArah(x.alphaVsIhsgPct), teks: pct(x.alphaVsIhsgPct) }) },
    { kunci: 'dd', label: 'Max Drawdown', kelas: 'angka', tampil: ([, x]) => el('span', { kelas: 'turun', teks: `${pct(x.maxDdPct)} (IHSG ${pct(x.ihsgMaxDdPct, 1)})` }) },
    { kunci: 'sh', label: 'Sharpe / Sortino', kelas: 'angka', tampil: ([, x]) => `${fmtAngka(x.sharpe, 2)} / ${fmtAngka(x.sortino, 2)}` },
    { kunci: 'pf', label: 'Profit Factor', kelas: 'angka', tampil: ([, x]) => el('b', { kelas: x.profitFactor >= 1.2 ? 'naik' : x.profitFactor < 1 ? 'turun' : '', teks: fmtAngka(x.profitFactor, 2) }) },
    { kunci: 'wr', label: 'WR · AvgWin/Loss', kelas: 'angka', tampil: ([, x]) => `${fmtAngka(x.winRatePct, 1)}% · ${pct(x.rataMenangPct, 1)} / ${pct(x.rataKalahPct, 1)}` },
    { kunci: 'trx', label: 'Trx · Eksposur', kelas: 'angka', tampil: ([, x]) => `${x.jumlahTransaksi} trx · ${fmtAngka(x.rataEksposurPct, 0)}%` },
  ];

  return el(
    'section',
    { kelas: 'kartu', id: 'quant-backtest' },
    el(
      'div',
      { kelas: 'kartu-kepala' },
      el(
        'div',
        { kelas: 'quant-judul-baris' },
        el('h2', { teks: `Bukti Backtest Historis Quant IHSG (${u.dari} s.d. ${u.sampai} · ${u.hari} Hari Bursa)` }),
        el('span', { kelas: 'chip-status st-kandidat', teks: `✓ Bebas Lookahead · Bersih Fee 0,40% + Spread Fraksi BEI` }),
      ),
      el('span', { kelas: 'redup kecil', teks: 'Sinyal dievaluasi penutupan hari t → eksekusi di Open hari t+1 (SL konservatif didahulukan)' }),
    ),
    el(
      'div',
      { kelas: 'ubin-baris', style: 'margin-bottom:12px' },
      ubin(
        'Total Return Bersih Quant',
        el('span', { kelas: kelasArah(u.totalReturnPct), teks: pct(u.totalReturnPct) }),
        `CAGR ${pct(u.cagrPct)}/thn vs IHSG ${pct(u.ihsgReturnPct)} (Alpha ${pct(u.alphaVsIhsgPct)})`,
      ),
      ubin(
        'Sharpe & Sortino Ratio',
        `${fmtAngka(u.sharpe, 2)} · ${fmtAngka(u.sortino, 2)}`,
        `Calmar Ratio ${fmtAngka(u.calmar, 2)} · Volatilitas ${fmtAngka(u.volTahunanPct, 1)}%/thn`,
      ),
      ubin(
        'Max Drawdown Portofolio',
        el('span', { kelas: 'turun', teks: pct(u.maxDdPct) }),
        `Jauh lebih terjaga dibanding kejatuhan IHSG ${pct(u.ihsgMaxDdPct)}`,
      ),
      ubin(
        'Profit Factor & Expectancy',
        `PF ${fmtAngka(u.profitFactor, 2)} · ${pct(u.expectancyPct)}/trx`,
        `Payoff ${fmtAngka(u.payoffRatio, 2)}× (Win ${pct(u.rataMenangPct, 1)} vs Loss ${pct(u.rataKalahPct, 1)} · WR ${fmtAngka(u.winRatePct, 1)}%)`,
      ),
    ),
    el(
      'div',
      { kelas: 'grafik-bungkus', style: 'margin-bottom:14px' },
      el('div', { id: 'grafik-quant-bt', kelas: 'grafik-uji' }),
      el(
        'div',
        { kelas: 'legenda-statis' },
        el('span', { kelas: 'kunci-garis s1' }), 'Portofolio Quant Multi-Buku (% Kumulatif Bersih)',
        el('span', { kelas: 'kunci-garis n2' }), 'Benchmark IHSG (^JKSE Buy & Hold)',
        el('span', { kelas: 'kunci-garis s3' }), 'Drawdown Portofolio Quant (%)',
      ),
    ),
    el('h3', { kelas: 'sub-judul', style: 'margin:8px 0 6px', teks: 'A. Atribusi Kinerja per Buku Strategi & Bukti Pentingnya Cash Gate di BEI' }),
    tabel({ kolom: kolomRingkas, baris: barisPerbandingan, urut: {} }),
    barisOos.length
      ? el(
          'div',
          { style: 'margin-top:14px' },
          el('h3', { kelas: 'sub-judul', style: 'margin:0 0 6px', teks: 'B. Validasi Ketahanan In-Sample vs Out-of-Sample (Uji Anti-Overfitting)' }),
          tabel({ kolom: kolomRingkas, baris: barisOos, urut: {} }),
        )
      : null,
    renderResepMultiBuku(d, u),
    u.transaksiTerbaru?.length
      ? el(
          'details',
          { kelas: 'rincian-minggu', style: 'margin-top:12px' },
          el('summary', { teks: `Lihat 30 Transaksi Simulasi Terakhir (dari total ${u.jumlahTransaksi} transaksi · rata-rata tahan ${fmtAngka(u.rataHariTahan, 1)} hari bursa)` }),
          tabel({
            kolom: [
              { kunci: 'kode', label: 'Saham', tampil: (t) => el('b', { teks: t.kode }) },
              { kunci: 'buku', label: 'Buku', tampil: (t) => chipBuku(t.buku) },
              { kunci: 'masuk', label: 'Beli (Open t+1)', kelas: 'angka', tampil: (t) => `${t.tglMasuk} · Rp${harga(t.hargaMasuk)}` },
              { kunci: 'keluar', label: 'Jual', kelas: 'angka', tampil: (t) => `${t.tglKeluar} · Rp${harga(t.hargaKeluar)}` },
              { kunci: 'hari', label: 'Tahan', kelas: 'angka', tampil: (t) => `${t.hari}h` },
              { kunci: 'ret', label: 'Hasil Bersih', kelas: 'angka', tampil: (t) => el('b', { kelas: kelasArah(t.retPct), teks: pct(t.retPct) }) },
              { kunci: 'alasan', label: 'Pemicu Keluar', tampil: (t) => el('small', { kelas: 'redup', teks: t.alasan }) },
            ],
            baris: u.transaksiTerbaru,
            urut: {},
          }),
        )
      : null,
  );
}

function renderResepMultiBuku(d, u) {
  const modal = keadaan.opsiModal.modal || 100_000_000;
  const rz = d.rezim ?? {};
  const cashGate = Boolean(rz.cashGateAktif);
  const posAktif = u.posisiTerbuka ?? [];
  const antreanKetat = (u.antreanSiaga ?? []).map((x) => ({ ...x, tahap: 'Lolos Ketat Backtest (SMA50 > SMA200)' }));
  const sudahKode = new Set(antreanKetat.map((x) => x.kode));
  const cadanganMulti = [
    ...(d.topMomentum ?? []).slice(0, 2),
    ...(d.topMeanReversion ?? []).slice(0, 2),
    ...(d.topFactorCore ?? []).slice(0, 2),
  ]
    .filter((s) => !sudahKode.has(s.kode) && sudahKode.add(s.kode))
    .map((s) => ({
      kode: s.kode,
      nama: s.nama,
      buku: s.buku,
      harga: s.harga,
      sl: s.sl,
      risikoPct: s.risikoPct,
      r63: s.r63 ?? 0,
      rasio52w: s.tinggi52 ? s.harga / s.tinggi52 : null,
      cmf20: s.cmf20 ?? 0,
      tahap: 'Siaga Pemulihan (Menunggu Konfirmasi Rezim)',
    }));
  const antrean = [...antreanKetat, ...cadanganMulti].slice(0, 5);

  const aturanKas = [
    ['🟢 Risk-On (Tren Sehat)', 'IHSG > SMA50 & Breadth ≥ 42%', 'Maks 95% Saham (5 slot penuh)', 'Min 5% Kas', 'Buka penuh Buku A + C + B'],
    ['🟡 Selektif / Rotasi', 'IHSG > SMA50 atau (IHSG > SMA200 & Breadth ≥ 38%)', 'Maks 60% Saham (3 slot aktif)', 'Min 40% Kas', 'Hanya skor prioritas teratas'],
    ['🛡 Risk-Off (Cash Gate)', 'IHSG ≤ SMA50 & Breadth < 38%', '0% Entri Baru (tahan posisi lama yg masih > SL)', '100% Kas Bebas', 'Posisi lama tetap dikawal Trailing 3 ATR'],
  ];

  const hitungLotResep = (r) => {
    const jarak = Math.max(fraksiBei(r.harga) * 2, r.harga - r.sl);
    const lotRisiko = Math.floor((modal * 0.0125) / (jarak * 100));
    const lotSlot = Math.floor((modal * 0.2) / (r.harga * 100 * 1.0015));
    const lot = Math.max(0, Math.min(lotRisiko, lotSlot));
    const nilai = lot * 100 * r.harga;
    return { lot, nilai, bobotPct: +((nilai / modal) * 100).toFixed(1) };
  };

  return el(
    'div',
    { style: 'margin-top:16px;padding-top:14px;border-top:1px dashed var(--garis)' },
    el('h3', { kelas: 'sub-judul', style: 'margin:0 0 8px', teks: 'C. Resep Susunan Portofolio Gabungan Multi-Buku, Aturan Kas & Isi Saham Hari Ini' }),
    el(
      'div',
      { kelas: 'quant-dua-kolom', style: 'margin-bottom:12px' },
      el(
        'div',
        { kelas: 'quant-kotak-detail' },
        el('b', { teks: '1. Susunan Slot, Bobot & Disiplin Eksekusi (Persis Strategi Backtest)' }),
        el(
          'ul',
          { kelas: 'kecil', style: 'margin:4px 0 0 16px;line-height:1.55;color:var(--teks-2)' },
          el('li', { teks: 'Jumlah Slot: Maksimal 5 saham serentak (plafon maks 20% modal per saham).' }),
          el('li', { teks: 'Sizing Lot 1R: Risiko ke Stop Loss awal dibatasi tepat 1,25% ekuitas per transaksi — lot diambil dari nilai terkecil antara batas risiko 1,25% vs plafon 20% slot.' }),
          el('li', { teks: 'Komposisi 3 Buku: Semua kandidat lolos Buku A (Dual Momentum), Buku C (Institutional Flow), dan Buku B (Swing Pullback) diadu peringkat prioritasnya untuk mengisi slot kosong tiap 5 hari bursa.' }),
          el('li', { teks: 'Aturan Keluar: Tidak ada potong 50% di tengah jalan — biarkan pemenang berlari dengan Chandelier Trailing Stop (Puncak − 3,0 ATR untuk Buku A/C, − 2,6 ATR untuk Buku B), plus Time-Stop hari ke-12 bila harga belum untung.' }),
        ),
      ),
      el(
        'div',
        { kelas: 'quant-kotak-detail' },
        el('b', { teks: '2. Aturan Alokasi Kas 3 Rezim IHSG (Cash Gate)' }),
        tabel({
          kolom: [
            { kunci: 'r', label: 'Rezim', tampil: (x) => el('b', { teks: x[0] }) },
            { kunci: 's', label: 'Syarat IHSG', tampil: (x) => el('small', { teks: x[1] }) },
            { kunci: 'e', label: 'Saham', tampil: (x) => x[2] },
            { kunci: 'k', label: 'Kas', tampil: (x) => el('b', { teks: x[3] }) },
          ],
          baris: aturanKas,
          urut: {},
        }),
      ),
    ),
    el(
      'div',
      { style: 'margin-bottom:12px' },
      el(
        'div',
        { kelas: 'kartu-kepala', style: 'margin-bottom:6px' },
        el('b', { teks: `3. Isi Saham yang Masih Dipegang Model Backtest Hari Ini (${posAktif.length}/5 slot · Kas Model: ${fmtAngka(u.kasAkhirPct ?? 100, 1)}%)` }),
        el('span', { kelas: 'redup kecil', teks: 'Posisi lama yang belum kena Trailing Stop tetap ditahan meski Cash Gate menutup entri baru' }),
      ),
      posAktif.length
        ? tabel({
            kolom: [
              { kunci: 'kode', label: 'Saham', tampil: (p) => el('button', { type: 'button', kelas: 'tautan-kode', onclick: () => pilihSahamQuant(p.kode) }, p.kode) },
              { kunci: 'buku', label: 'Buku', tampil: (p) => chipBuku(p.buku) },
              { kunci: 'masuk', label: 'Beli', kelas: 'angka', tampil: (p) => `${p.tglMasuk} · Rp${harga(p.hargaMasuk)}` },
              { kunci: 'kini', label: 'Harga Kini', kelas: 'angka', tampil: (p) => `Rp${harga(p.hargaKini)}` },
              { kunci: 'hasil', label: 'P&L Berjalan', kelas: 'angka', tampil: (p) => el('b', { kelas: kelasArah(p.hasilPct), teks: pct(p.hasilPct) }) },
              { kunci: 'sl', label: 'Trailing Stop Kini', kelas: 'angka', tampil: (p) => el('span', { kelas: 'turun', teks: `Rp${harga(p.sl)}` }) },
              { kunci: 'bobot', label: 'Bobot', kelas: 'angka', tampil: (p) => `${fmtAngka(p.bobotPct, 1)}%` },
              { kunci: 'hari', label: 'Tahan', kelas: 'angka', tampil: (p) => `${p.hari}h` },
            ],
            baris: posAktif,
            urut: {},
          })
        : el('p', { kelas: 'catatan', teks: `Saat ini Model Multi-Buku memegang 0 saham (100% Kas di RDN) karena seluruh posisi sebelumnya sudah ditutup Trailing Stop / Time-Stop dan Cash Gate sedang menahan pembelian baru.` }),
    ),
    el(
      'div',
      {},
      el(
        'div',
        { kelas: 'kartu-kepala', style: 'margin-bottom:6px' },
        el('b', { teks: `4. Antrean Isi Saham Multi-Buku Siaga Hari Ini (Estimasi Lot untuk Modal ${rp(modal)})` }),
        el(
          'span',
          { kelas: `chip-status ${cashGate ? 'st-berisiko' : 'st-kandidat'}`, teks: cashGate ? '🛡 Cash Gate Tertutup — Tunggu IHSG > SMA50 / Breadth ≥ 38%' : `✓ Gerbang Terbuka — Eksposur s.d. ${rz.eksposurMaksPct}%` },
        ),
      ),
      antrean.length
        ? tabel({
            kolom: [
              { kunci: 'kode', label: 'Saham', tampil: (r) => el('span', {}, el('button', { type: 'button', kelas: 'tautan-kode', onclick: () => pilihSahamQuant(r.kode) }, r.kode), ' ', el('small', { kelas: 'redup', teks: r.nama })) },
              { kunci: 'buku', label: 'Buku', tampil: (r) => chipBuku(r.buku) },
              { kunci: 'harga', label: 'Harga', kelas: 'angka', tampil: (r) => `Rp${harga(r.harga)}` },
              { kunci: 'sl', label: 'Stop Awal', kelas: 'angka', tampil: (r) => el('span', { kelas: 'turun', teks: `Rp${harga(r.sl)} (−${fmtAngka(r.risikoPct, 1)}%)` }) },
              {
                kunci: 'lot',
                label: 'Lot 1R (1,25%)',
                kelas: 'angka',
                tampil: (r) => {
                  const h = hitungLotResep(r);
                  return el('b', { teks: `${fmtAngka(h.lot, 0)} lot (${fmtAngka(h.bobotPct, 1)}%)` });
                },
              },
              {
                kunci: 'nilai',
                label: 'Alokasi Rp',
                kelas: 'angka',
                tampil: (r) => rp(hitungLotResep(r).nilai),
              },
              {
                kunci: 'metrik',
                label: 'Status Filter & Statistik',
                tampil: (r) =>
                  el(
                    'small',
                    { kelas: 'redup' },
                    el('b', { kelas: r.tahap?.startsWith('Lolos') ? 'naik' : '', teks: `${r.tahap}` }),
                    ` · R63 ${pct(r.r63, 1)} · CMF ${fmtAngka(r.cmf20, 2)}`,
                  ),
              },
            ],
            baris: antrean,
            urut: {},
          })
        : el('p', { kelas: 'catatan', teks: 'Belum ada emiten BEI yang memenuhi syarat ketat Buku A / B / C pada penutupan terakhir (memperkuat sinyal untuk tetap memegang kas).' }),
    ),
  );
}

function bangunGrafikBacktest(d) {
  grafikBt?.remove();
  grafikBt = null;
  const wadah = $('#grafik-quant-bt');
  const kurva = d?.backtest?.utama?.kurva;
  if (!wadah || !LC || !Array.isArray(kurva) || kurva.length < 2) return;

  const g = LC.createChart(wadah, {
    autoSize: true,
    layout: {
      background: { type: 'solid', color: token('--permukaan') },
      textColor: token('--teks-2'),
      fontSize: 11,
      attributionLogo: false,
    },
    grid: { vertLines: { visible: false }, horzLines: { color: token('--grid') } },
    rightPriceScale: { borderVisible: false },
    timeScale: { borderVisible: false },
    localization: { locale: 'id-ID' },
  });
  grafikBt = g;

  const fmt = { type: 'custom', formatter: (v) => `${v > 0 ? '+' : ''}${fmtAngka(v, 0)}%`, minMove: 0.1 };
  const sQuant = g.addSeries(LC.LineSeries, {
    color: token('--s1'),
    lineWidth: 2,
    priceLineVisible: false,
    lastValueVisible: true,
    priceFormat: fmt,
  });
  const sIhsg = g.addSeries(LC.LineSeries, {
    color: token('--teks-2'),
    lineWidth: 2,
    priceLineVisible: false,
    lastValueVisible: true,
    priceFormat: fmt,
  });
  const sDd = g.addSeries(LC.LineSeries, {
    color: token('--s3'),
    lineWidth: 1,
    lineStyle: LC.LineStyle.Dashed,
    priceLineVisible: false,
    lastValueVisible: false,
    priceFormat: fmt,
  });

  sQuant.setData(kurva.map((k) => ({ time: k.tgl, value: k.quantPct })));
  sIhsg.setData(kurva.map((k) => ({ time: k.tgl, value: k.ihsgPct })));
  sDd.setData(kurva.map((k) => ({ time: k.tgl, value: k.drawdownPct })));
  sIhsg.createPriceLine({
    price: 0,
    color: token('--teks-3'),
    lineWidth: 1,
    lineStyle: LC.LineStyle.Dashed,
    axisLabelVisible: false,
  });
  g.timeScale().fitContent();
}

// --- 4. Ringkasan 3 Buku Unggulan Watchlist Quant ---------------------------------

function renderTigaBukuUnggulan(d) {
  const kelompok = [
    {
      kunci: 'momentum',
      judul: '⚡ Buku A · Dual Momentum & 52W-High',
      sub: 'Beli pemimpin dekat puncak 52-minggu ber-Z_MOM tinggi. Biarkan pemenang right-tail berlari penuh (Chandelier Trailing 3,0 ATR, tanpa potong separuh).',
      daftar: d.topMomentum ?? [],
    },
    {
      kunci: 'mean_reversion',
      judul: '↺ Buku B · Uptrend Swing Pullback (OU)',
      sub: 'Beli koreksi terukur pada saham uptrend primer (Harga & SMA50 > SMA200) ber-horizon menengah agar imbal hasil melampaui ≥ 7× friksi BEI.',
      daftar: d.topMeanReversion ?? [],
    },
    {
      kunci: 'factor_core',
      judul: '◆ Buku C · Institutional Flow & Quality Core',
      sub: 'Akumulasi volume institusional kuat (CMF 20H ≥ +0,12 & rasio volume naik/turun tinggi) dengan pengawalan Trailing Stop 3,0 ATR.',
      daftar: d.topFactorCore ?? [],
    },
  ];

  return el(
    'section',
    { kelas: 'quant-tiga-buku' },
    kelompok.map((klp) =>
      el(
        'div',
        { kelas: 'kartu quant-buku-kartu' },
        el('h3', { kelas: 'sub-judul', teks: klp.judul }),
        el('p', { kelas: 'redup kecil', style: 'margin:4px 0 10px;line-height:1.45', teks: klp.sub }),
        klp.daftar.length
          ? el(
              'div',
              { kelas: 'quant-mini-daftar' },
              klp.daftar.map((s) =>
                el(
                  'button',
                  {
                    type: 'button',
                    kelas: `quant-mini-baris ${s.kode === keadaan.pilihanKode ? 'aktif' : ''}`,
                    onclick: () => pilihSahamQuant(s.kode),
                  },
                  el(
                    'div',
                    {},
                    el('b', { teks: s.kode }),
                    ' ',
                    el('small', { kelas: 'redup', teks: `Rp${harga(s.harga)}` }),
                    el('div', { kelas: 'redup kecil', teks: `ZKomp ${fmtZ(s.zKomposit)} · Z20 ${fmtZ(s.zScore20)} · H ${fmtAngka(s.hurst, 2)}` }),
                  ),
                  el(
                    'div',
                    { style: 'text-align:right' },
                    batangSkor(s.skorQuant),
                    el('div', { kelas: `kecil ${kelasArah(s.ekspektasiAlpha20hPct)}`, teks: `E[α] ${pct(s.ekspektasiAlpha20hPct)}` }),
                  ),
                ),
              ),
            )
          : el('p', { kelas: 'kosong kecil', teks: 'Belum ada emiten yang memenuhi ambang ketat buku ini pada penutupan terakhir.' }),
      ),
    ),
  );
}

// --- 5. Inspektor Bedah Matematika & Sinyal Eksekusi per Emiten -------------------

function renderBedahEmiten(d) {
  const s = (d.baris ?? []).find((x) => x.kode === keadaan.pilihanKode) ?? d.baris?.[0];
  if (!s) return null;

  const om = keadaan.opsiModal;
  const sz = hitungSizingKlien(s, om);
  const fz = s.faktorZ ?? {};
  const st = s.statistikSemesta ?? {};

  const barisFaktor = [
    [
      '1. Volatility-Scaled Momentum (Z_MOM)',
      fmtAngka(s.skorMomMentah, 3),
      `μ ${fmtAngka(st.mom?.mean ?? 0, 2)} · σ ${fmtAngka(st.mom?.std ?? 1, 2)}`,
      fz.mom,
      `R_21 ${pct(s.r21)} · R_63 ${pct(s.r63)} · FIP ${s.fipKontinu ? 'Kontinu ✓' : 'Fluktuatif'}`,
    ],
    [
      '2. Ornstein-Uhlenbeck Reversion (Z_MR)',
      fmtAngka(s.skorMrMentah, 3),
      `μ ${fmtAngka(st.mr?.mean ?? 0, 2)} · σ ${fmtAngka(st.mr?.std ?? 1, 2)}`,
      fz.mr,
      `Z_20 Harga = ${fmtZ(s.zScore20)} · RSI(2) = ${s.rsi2 != null ? fmtAngka(s.rsi2, 1) : '–'} · t_{1/2} = ${s.halfLife != null ? `${fmtAngka(s.halfLife, 1)} hari` : 'Tren lepas'}`,
    ],
    [
      '3. Institutional Volume Flow (Z_FLOW)',
      fmtAngka(s.skorFlowMentah, 3),
      `μ ${fmtAngka(st.flow?.mean ?? 0, 2)} · σ ${fmtAngka(st.flow?.std ?? 1, 2)}`,
      fz.flow,
      `CMF_20 = ${fmtAngka(s.cmf20, 2)} · Rasio Vol Naik/Turun = ${fmtAngka(s.upDownVolRasio, 2)}×`,
    ],
    [
      '4. Quality-Value Composite (Z_QV)',
      fmtAngka(s.skorQvMentah, 2),
      `μ ${fmtAngka(st.qv?.mean ?? 0, 2)} · σ ${fmtAngka(st.qv?.std ?? 1, 2)}`,
      fz.qv,
      `PER ${s.per != null ? `${fmtAngka(s.per, 1)}×` : '–'} · PBV ${s.pbv != null ? `${fmtAngka(s.pbv, 2)}×` : '–'} · ROE ${s.roe != null ? `${fmtAngka(s.roe, 1)}%` : '–'}`,
    ],
    [
      '5. Low Idiosyncratic Vol & Beta (Z_LVOL)',
      fmtAngka(s.skorLvolMentah, 2),
      `μ ${fmtAngka(st.lvol?.mean ?? 0, 2)} · σ ${fmtAngka(st.lvol?.std ?? 1, 2)}`,
      fz.lvol,
      `Vol Idio ${fmtAngka(s.volIdioTahunanPct, 1)}%/thn · Beta IHSG β = ${fmtAngka(s.beta, 2)}`,
    ],
  ];

  const metrikKiri = [
    ['Hurst Exponent (GHE) & VR(5)', `H = ${fmtAngka(s.hurst, 3)} · VR(5) = ${fmtAngka(s.vr5, 2)}`, s.karakterDeret === 'trending' ? 'Karakter: Trending Persisten' : s.karakterDeret === 'mean_reverting' ? 'Karakter: Mean-Reverting' : 'Karakter: Acak / Transisi'],
    ['Ekuilibrium 20H & Simpangan', `SMA20 Rp${harga(s.mean20)} ± Rp${harga(s.std20)}`, `Z-Score Harga saat ini: ${fmtZ(s.zScore20)}`],
    ['Kecepatan Reversi OU (κ & t_1/2)', s.halfLife != null ? `t_1/2 = ${fmtAngka(s.halfLife, 1)} hari bursa (κ = ${fmtAngka(s.kappa, 3)})` : 'Tidak stasioner (sedang tren searah)', 'Estimasi waktu paruh kembali ke rata-rata 20H'],
    ['CAPM vs IHSG (126 Hari)', `β = ${fmtAngka(s.beta, 2)} · R² = ${fmtAngka((s.rSquared ?? 0) * 100, 0)}%`, `Jensen Alpha α = ${pct(s.alphaTahunanPct)}/thn · IR = ${fmtAngka(s.informationRatio, 2)}`],
    ['Likuiditas & Friksi BEI', `ADTV ${rp(s.adtvRp)}/hari`, `Amihud ${fmtAngka(s.amihud, 4)} · Friksi PP ${fmtAngka(s.biayaFriksiPct, 2)}% (Fraksi Rp${s.fraksiTick})`],
  ];

  const metrikKanan = [
    ['Zona Antre Limit Quant', `Rp${harga(s.areaBeli[0])} – Rp${harga(s.areaBeli[1])}`, 'Gunakan Limit Order (hindari HAKA bila melebar > 1 ATR)'],
    ['Volatility Stop Loss (Fraksi BEI)', `Rp${harga(s.sl)} (${pct(-s.risikoPct)})`, `ATR_14 saat ini = Rp${harga(s.atr14)}`],
    ['Target Kuantitatif TP1 & TP2', `Rp${harga(s.tp1)} (+${fmtAngka(s.potensiTp1Pct, 1)}%) / Rp${harga(s.tp2)} (+${fmtAngka(s.potensiTp2Pct, 1)}%)`, `Net Reward/Risk setelah fee = ${fmtAngka(s.rrBersih, 2)}× · P(Menang) ≈ ${fmtAngka((s.probMenang ?? 0.5) * 100, 0)}%`],
    ['3 Hitungan Lot (Modal ' + rp(om.modal) + ')', `Vol-Target: ${fmtAngka(sz.lotVolTarget, 0)} · ATR Risk: ${fmtAngka(sz.lotRisikoAtr, 0)} · ¼-Kelly (${fmtAngka(sz.kellySeperempatPct, 1)}%): ${fmtAngka(sz.lotKelly, 0)}`, `Disarankan (konservatif minimum): ${fmtAngka(sz.lotDisarankan, 0)} lot (${rp(sz.nilaiPosisiRp)})`],
    ['Risiko SL & Daily VaR 95%', `Risiko Stop: ${rp(sz.risikoMaksRp)} · VaR 95% (1H): ${rp(sz.var95HarianRp)}`, `Horizon evaluasi: ±${s.horizonHari} hari bursa`],
  ];

  return el(
    'section',
    { kelas: 'kartu quant-dossier', id: 'quant-bedah-pilihan' },
    el(
      'div',
      { kelas: 'kartu-kepala' },
      el(
        'div',
        { kelas: 'quant-judul-baris' },
        el('span', { kelas: 'redup kecil', teks: 'INSPEKTOR HITUNGAN QUANT:' }),
        el('strong', { style: 'font-size:1.25rem', teks: `${s.kode} — ${s.nama}` }),
        chipBuku(s.buku),
        batangSkor(s.skorQuant),
      ),
      el(
        'div',
        { kelas: 'form-baris' },
        el('button', { type: 'button', kelas: 'tombol-mini', onclick: () => bukaGrafikDasbor(s.id) }, '📈 Buka Grafik'),
        el('button', { type: 'button', kelas: 'tombol-mini', onclick: (e) => tambahPantau(s.kode, e.currentTarget) }, '+ Pantau'),
        el('button', { type: 'button', kelas: 'tombol-mini', onclick: (e) => pasangAlertQuant(s, e.currentTarget) }, '🔔 Alert TP1 & SL'),
      ),
    ),
    el(
      'div',
      { kelas: 'harga-baris', style: 'margin:8px 0 12px' },
      el('b', { style: 'font-size:1.3rem', teks: `Rp${harga(s.harga)}` }),
      el('span', { kelas: kelasArah(s.ubahLivePct ?? s.ubah1h), teks: persen(s.ubahLivePct ?? s.ubah1h) }),
      el('span', { kelas: 'redup kecil', teks: `Z-Komposit: ${fmtZ(s.zKomposit)} · Ekspektasi Net Alpha 20H: ` }),
      el('b', { kelas: kelasArah(s.ekspektasiAlpha20hPct), teks: pct(s.ekspektasiAlpha20hPct) }),
      spark(s.spark, 110, 26),
    ),
    el('h3', { kelas: 'sub-judul', style: 'margin-bottom:6px', teks: 'A. Dekomposisi Cross-Sectional Z-Score 5 Faktor terhadap Semesta IHSG' }),
    tabel({
      kolom: [
        { kunci: 'f', label: 'Faktor Ortogonal', tampil: (r) => el('b', { teks: r[0] }) },
        { kunci: 'raw', label: 'Nilai Mentah Saham', kelas: 'angka', tampil: (r) => r[1] },
        { kunci: 'sem', label: 'Rata-rata & SD Semesta', kelas: 'angka', tampil: (r) => el('small', { kelas: 'redup', teks: r[2] }) },
        { kunci: 'z', label: 'Z-Score Lintas IHSG', kelas: 'angka', tampil: (r) => el('b', { kelas: kelasZ(r[3]), teks: fmtZ(r[3]) }) },
        { kunci: 'ket', label: 'Komponen Pembentuk', tampil: (r) => el('small', { teks: r[4] }) },
      ],
      baris: barisFaktor,
      urut: {},
    }),
    el(
      'div',
      { kelas: 'quant-dua-kolom', style: 'margin-top:14px' },
      el(
        'div',
        { kelas: 'quant-kotak-detail' },
        el('h3', { kelas: 'sub-judul', teks: 'B. Statistik Deret Waktu, CAPM, & Mikrostruktur' }),
        ...metrikKiri.map(([lbl, val, sub]) =>
          el(
            'div',
            { kelas: 'rencana-baris' },
            el('span', { kelas: 'redup', teks: lbl }),
            el('b', { teks: val }),
            el('small', { kelas: 'redup', teks: sub }),
          ),
        ),
      ),
      el(
        'div',
        { kelas: 'quant-kotak-detail' },
        el('h3', { kelas: 'sub-judul', teks: 'C. Kalkulasi Sizing Lot & Protokol Eksekusi Mekanis' }),
        ...metrikKanan.map(([lbl, val, sub]) =>
          el(
            'div',
            { kelas: 'rencana-baris' },
            el('span', { kelas: 'redup', teks: lbl }),
            el('b', { teks: val }),
            el('small', { kelas: 'redup', teks: sub }),
          ),
        ),
        el('p', { kelas: 'catatan', style: 'margin-top:8px', teks: `⚙ Protokol Keluar (${s.infoBuku?.singkat ?? s.buku}): ${s.aturanKeluar}` }),
      ),
    ),
  );
}

// --- 6. Tabel Utama Watchlist Quant Lintas Saham IHSG + Bukti Validasi IC ---------

function renderTabelWatchlistQuant(d) {
  const rb = d.ringkasanBuku ?? {};
  const daftarBuku = [
    ['semua', `Semua Likuid (${d.baris?.length ?? 0})`],
    ['momentum', `⚡ Buku A: Momentum (${rb.momentum ?? 0})`],
    ['mean_reversion', `↺ Buku B: Mean Reversion (${rb.mean_reversion ?? 0})`],
    ['factor_core', `◆ Buku C: Factor Core (${rb.factor_core ?? 0})`],
    ['pantau', `· Pantau (${rb.pantau ?? 0})`],
    ['hindari', `⚠ Hindari (${rb.hindari ?? 0})`],
  ];

  const q = keadaan.cari.trim().toLowerCase();
  const tersaring = (d.baris ?? []).filter((b) => {
    if (keadaan.bukuAktif !== 'semua' && b.buku !== keadaan.bukuAktif) return false;
    if (q && !b.kode.toLowerCase().includes(q) && !b.nama.toLowerCase().includes(q)) return false;
    return true;
  });

  const kolom = [
    {
      kunci: 'kode',
      label: 'Saham',
      kelas: 'kol-nama',
      nilai: (b) => b.kode,
      tampil: (b) =>
        el(
          'span',
          { kelas: 'koin' },
          el(
            'span',
            {},
            el('b', { teks: b.kode }),
            el('small', { teks: b.nama }),
          ),
        ),
    },
    {
      kunci: 'buku',
      label: 'Buku Quant',
      nilai: (b) => b.buku,
      tampil: (b) => chipBuku(b.buku),
    },
    {
      kunci: 'skor',
      label: 'Skor',
      kelas: 'angka',
      judul: 'Skor Komposit Multi-Faktor (0–100)',
      nilai: (b) => b.skorQuant,
      tampil: (b) => batangSkor(b.skorQuant),
    },
    {
      kunci: 'zKomp',
      label: 'Z-Komp',
      kelas: 'angka',
      judul: 'Z-Score Komposit Lintas Saham',
      nilai: (b) => b.zKomposit,
      tampil: (b) => el('b', { kelas: kelasZ(b.zKomposit), teks: fmtZ(b.zKomposit) }),
    },
    {
      kunci: 'harga',
      label: 'Harga',
      kelas: 'angka',
      nilai: (b) => b.harga,
      tampil: (b) =>
        el(
          'span',
          {},
          harga(b.harga),
          el('br'),
          el('small', { kelas: kelasArah(b.ubahLivePct ?? b.ubah1h), teks: persen(b.ubahLivePct ?? b.ubah1h) }),
        ),
    },
    {
      kunci: 'zmom',
      label: 'Z_MOM',
      kelas: 'angka',
      judul: 'Z-Score Volatility-Scaled Momentum',
      nilai: (b) => b.faktorZ?.mom,
      tampil: (b) => el('span', { kelas: kelasZ(b.faktorZ?.mom), teks: fmtZ(b.faktorZ?.mom) }),
    },
    {
      kunci: 'z20',
      label: 'Z_20 (OU)',
      kelas: 'angka',
      judul: 'Simpangan baku harga terhadap SMA20 (negatif = jenuh jual / murah secara statistik)',
      nilai: (b) => b.zScore20,
      tampil: (b) => el('span', { kelas: b.zScore20 <= -1.0 ? 'naik' : b.zScore20 >= 2.0 ? 'turun' : '', teks: fmtZ(b.zScore20) }),
    },
    {
      kunci: 'hl',
      label: 'Half-Life',
      kelas: 'angka',
      judul: 'Ornstein-Uhlenbeck Half-Life (hari bursa kembali 50% ke rata-rata)',
      nilai: (b) => b.halfLife ?? 999,
      tampil: (b) => (b.halfLife != null ? `${fmtAngka(b.halfLife, 1)}h` : el('span', { kelas: 'redup', teks: 'tren' })),
    },
    {
      kunci: 'hurst',
      label: 'Hurst H',
      kelas: 'angka',
      judul: 'Generalized Hurst Exponent (>0,54 Trending · <0,46 Mean-Reverting)',
      nilai: (b) => b.hurst,
      tampil: (b) => fmtAngka(b.hurst, 2),
    },
    {
      kunci: 'alpha',
      label: 'E[α] 20H',
      kelas: 'angka',
      judul: 'Ekspektasi Net Alpha 20 Hari setelah dikurangi biaya broker & spread BEI',
      nilai: (b) => b.ekspektasiAlpha20hPct,
      tampil: (b) => el('b', { kelas: kelasArah(b.ekspektasiAlpha20hPct), teks: pct(b.ekspektasiAlpha20hPct) }),
    },
    {
      kunci: 'betaVol',
      label: 'β / Vol',
      kelas: 'angka',
      judul: 'Beta terhadap IHSG & Volatilitas Tahunan',
      nilai: (b) => b.volTahunanPct,
      tampil: (b) => `${fmtAngka(b.beta, 2)} / ${fmtAngka(b.volTahunanPct, 0)}%`,
    },
    {
      kunci: 'cmf',
      label: 'CMF 20H',
      kelas: 'angka',
      judul: 'Chaikin Money Flow 20 Hari (>0 akumulasi institusional)',
      nilai: (b) => b.cmf20,
      tampil: (b) => el('span', { kelas: kelasArah(b.cmf20), teks: fmtAngka(b.cmf20, 2) }),
    },
    {
      kunci: 'adtv',
      label: 'ADTV',
      kelas: 'angka',
      judul: 'Rata-rata Nilai Transaksi Harian 20 Hari',
      nilai: (b) => b.adtvRp,
      tampil: (b) => fmtRingkas.format(b.adtvRp),
    },
  ];

  const terurut = urutkan(tersaring, kolom, keadaan.urut);
  const vl = d.validasi ?? {};

  return el(
    'section',
    { kelas: 'kartu' },
    el(
      'div',
      { kelas: 'kartu-kepala' },
      el('h2', { teks: 'Watchlist Lengkap Semesta Quant IHSG (Klik Baris untuk Bedah Matematika)' }),
      el(
        'span',
        {
          kelas: 'redup kecil',
          teks: `Uji Walk-Forward 20H (bersih fee 0,40%): Top Quintile Q5 rata-rata ${pct(vl.q5Return20hPct)} (WR ${fmtAngka(vl.q5WinRatePct ?? 0, 1)}%) vs Bottom Q1 ${pct(vl.q1Return20hPct)} · IC Positif ${fmtAngka(vl.icPositifPct ?? 0, 0)}% periode`,
        },
      ),
    ),
    el(
      'div',
      { kelas: 'filter' },
      el(
        'div',
        { kelas: 'segmen', role: 'group', 'aria-label': 'Saring Buku Quant' },
        daftarBuku.map(([k, lbl]) =>
          el(
            'button',
            {
              type: 'button',
              'aria-pressed': String(keadaan.bukuAktif === k),
              onclick: () => {
                keadaan.bukuAktif = k;
                simpanLokal.tulis('pp:quant-buku', k);
                render();
              },
            },
            lbl,
          ),
        ),
      ),
      el('input', {
        type: 'search',
        placeholder: 'Cari kode / nama emiten… (/)',
        value: keadaan.cari,
        oninput: (e) => {
          keadaan.cari = e.target.value;
          render();
        },
      }),
    ),
    terurut.length
      ? tabel({
          kolom,
          baris: terurut,
          urut: keadaan.urut,
          onUrut: (kunci) => {
            gantiUrut(keadaan.urut, kunci);
            render();
          },
          onPilih: (b) => pilihSahamQuant(b.kode),
          pilihan: (b) => b.kode === keadaan.pilihanKode,
        })
      : el('p', { kelas: 'kosong', teks: 'Tidak ada saham yang cocok dengan saringan buku / pencarian ini.' }),
  );
}

// --- render utama ----------------------------------------------------------------

function render() {
  const akar = $('#quant');
  if (!akar) return;
  const d = keadaan.data;

  if (keadaan.galat && !d) {
    akar.replaceChildren(
      el(
        'section',
        { kelas: 'kartu' },
        el('p', { kelas: 'galat-kartu', teks: `Gagal memuat mesin Quant IHSG: ${keadaan.galat}` }),
        el('button', { type: 'button', onclick: () => muat(true) }, 'Coba Lagi'),
      ),
    );
    return;
  }

  if (!d) {
    akar.replaceChildren(
      el(
        'section',
        { kelas: 'kartu' },
        el(
          'p',
          {
            kelas: 'kosong',
            teks: 'Menghitung regresi CAPM, Hurst Exponent, Ornstein-Uhlenbeck Half-Life, Z-Score 5 Faktor, & Information Coefficient atas ~110 saham paling likuid IHSG… (± 3–8 detik pertama kali)',
          },
        ),
      ),
    );
    return;
  }

  grafikBt?.remove();
  grafikBt = null;

  akar.replaceChildren(
    renderKepalaRezim(d),
    renderBacktestQuant(d),
    renderBlueprintQuant(d),
    renderPortofolioQuant(d),
    renderTigaBukuUnggulan(d),
    renderBedahEmiten(d),
    renderTabelWatchlistQuant(d),
  );
  bangunGrafikBacktest(d);
}

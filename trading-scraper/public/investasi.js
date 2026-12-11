// Tab Investasi (1–2 Tahun): bedah mendalam model bisnis (tulisan), apa yang menarik (tesis & katalis),
// rekam jejak growth 4 tahun, perhitungan laba & proyeksi valuasi 1–2 tahun, serta area cicil support.
// Dimuat malas dari app.js saat tab Investasi dibuka.

import { $, el, api, simpanLokal, fmtAngka, fmtRingkas, harga, persen, kelasArah } from './util.js';
import { chipSinyal, batangSkor, spark, tabel, urutkan, gantiUrut, ubin } from './komponen.js';

const keadaan = {
  data: null,
  galat: null,
  pilihanKode: null, // kode saham yang sedang dibuka bedah lengkapnya dari tabel
  filter: { preset: 'semua', perMaks: 22, roeMin: 10, cari: '', ...simpanLokal.baca('pp:inv-filter', {}) },
  urut: { kolom: 'skor', arah: -1 },
};

let dibangun = false;
let pewaktu = null;

// --- format bantu ----------------------------------------------------------------

const STATUS_INV = {
  layak_akumulasi: ['★', 'Layak Akumulasi', 'kandidat'],
  pantau_support: ['◆', 'Tunggu di Support', 'pantau'],
  pantau: ['·', 'Layak Dipantau', 'netral'],
  hindari: ['⚠', 'Hindari', 'berisiko'],
};

const chipStatusInv = (s) => {
  const [ikon, label, kls] = STATUS_INV[s] ?? STATUS_INV.pantau;
  return el('span', { kelas: `chip-status st-${kls}`, title: label }, `${ikon} ${label}`);
};

function fmtUang(v, mataUang = 'IDR') {
  if (v == null || !Number.isFinite(v)) return '–';
  const tanda = v < 0 ? '−' : '';
  const a = Math.abs(v);
  if (mataUang === 'USD') {
    if (a >= 1e9) return `${tanda}US$${fmtAngka(a / 1e9, 2)} miliar`;
    if (a >= 1e6) return `${tanda}US$${fmtAngka(a / 1e6, 1)} juta`;
    return `${tanda}US$${fmtAngka(a, 0)}`;
  }
  if (a >= 1e12) return `${tanda}Rp${fmtAngka(a / 1e12, 2)} triliun`;
  if (a >= 1e9) return `${tanda}Rp${fmtAngka(a / 1e9, 1)} miliar`;
  if (a >= 1e6) return `${tanda}Rp${fmtAngka(a / 1e6, 1)} juta`;
  return `${tanda}Rp${fmtAngka(a, 0)}`;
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

function bukaGrafikDasbor(id) {
  window.dispatchEvent(new CustomEvent('pp:buka', { detail: { id } }));
}

async function pasangAlertInvestasi(b, tombol) {
  const rc = b.rencana ?? {};
  try {
    await Promise.all([
      api('/api/alert', { method: 'POST', body: { id: b.id, kondisi: 'di_atas', nilai: rc.target1Thn, catatan: `Target Jual 1 (TP1) ${b.kode}` } }),
      api('/api/alert', { method: 'POST', body: { id: b.id, kondisi: 'di_bawah', nilai: rc.batasBatal, catatan: `Batas Jual Pengaman (SL) ${b.kode}` } }),
    ]);
    window.dispatchEvent(new CustomEvent('pp:alert-baru'));
    if (tombol) tombol.textContent = '✓ Alert Target & SL Aktif';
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
  const m = /^#investasi(?:\/([A-Za-z0-9]+))?/.exec(location.hash);
  if (m?.[1]) keadaan.pilihanKode = m[1].toUpperCase();
  history.replaceState(null, '', `#investasi${keadaan.pilihanKode ? '/' + keadaan.pilihanKode : ''}`);
  render();
  muat(false);
  clearInterval(pewaktu);
  pewaktu = setInterval(() => !document.hidden && muat(false), 900_000);
}

export function tutup() {
  clearInterval(pewaktu);
  pewaktu = null;
}

async function muat(segar = false) {
  const akar = $('#investasi');
  akar?.classList.add('memuat');
  keadaan.galat = null;
  try {
    keadaan.data = await api(`/api/screener/investasi${segar ? '?segar=1' : ''}`);
    if (!keadaan.pilihanKode && keadaan.data?.baris?.length) {
      const diluarTop = keadaan.data.baris.find((b) => !keadaan.data.topPick?.some((t) => t.kode === b.kode));
      keadaan.pilihanKode = (diluarTop ?? keadaan.data.baris[0])?.kode ?? null;
    }
  } catch (e) {
    keadaan.galat = e.message;
  } finally {
    akar?.classList.remove('memuat');
    render();
  }
}

function pilihSahamBedah(kode) {
  keadaan.pilihanKode = kode;
  history.replaceState(null, '', `#investasi/${kode}`);
  render();
  document.getElementById('inv-bedah-pilihan')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// --- komponen kartu dossier (bedah lengkap 1 emiten) -----------------------------

const JURNAL_ACUAN = [
  {
    singkat: '1. Piotroski (2000) F-Score',
    jurnal: 'Journal of Accounting Research, Vol. 38',
    judul: 'Value Investing: The Use of Historical Financial Statement Information to Separate Winners from Losers',
    fokus: 'Menyaring Value Trap (saham murah tapi bisnis membusuk) melalui 9 uji Profitabilitas (ROA, EPS, ΔLaba, Kualitas Operasi), Neraca/Likuiditas (Net Cash/DER, Current Ratio), dan Efisiensi Margin.',
    rumus: 'F-Score (0–9): ≥ 7 = Kuat (Bebas Value Trap) · 5–6 = Sehat · ≤ 4 = Rawan Value Trap',
  },
  {
    singkat: '2. Novy-Marx (2013) Gross Profitability',
    jurnal: 'Journal of Financial Economics (JFE), Vol. 108(1)',
    judul: 'The Other Side of Value: The Gross Profitability Premium',
    fokus: 'Mengukur kekuatan parit ekonomi (economic moat) dan pricing power bisnis melalui margin laba kotor, margin operasional (EBIT), serta produktivitas aset (ROA & ROE).',
    rumus: 'Moat Bisnis = Margin Operasional, Margin Bersih & ROE di atas Biaya Modal',
  },
  {
    singkat: '3. Asness, Frazzini, & Pedersen (2019) QMJ',
    jurnal: 'Review of Accounting Studies, Vol. 24(1)',
    judul: 'Quality Minus Junk (QMJ)',
    fokus: 'Merumuskan kualitas bisnis terukur dari 3 pilar kuantitatif (40% Profitabilitas + 35% Growth Laba/Pendapatan + 25% Safety Neraca) untuk menentukan premi PER/PBV wajar yang layak.',
    rumus: 'Skor QMJ (0–100): ≥ 75 = High Quality · 58–74 = Quality Solid · < 58 = Moderat/Risiko',
  },
  {
    singkat: '4. Ohlson (1995) & Penman (2010) Residual Income',
    jurnal: 'Contemporary Accounting Research, Vol. 11(2)',
    judul: 'Earnings, Book Values, and Dividends in Equity Valuation',
    fokus: 'Menghitung nilai intrinsik saham (Target Jual 1 & 2) dari Nilai Buku Ekuitas (BVPS) ditambah nilai sekarang Laba Residual (Abnormal Earnings) di atas biaya modal ekuitas BEI (r_e = 11,5%).',
    rumus: 'V_0 = BVPS_0 + Σ [ (EPS_t − r_e · BVPS_{t-1}) / (1 + r_e)^t ] + Terminal Value',
  },
  {
    singkat: '5. Fama & French (2015) Five-Factor Model',
    jurnal: 'Journal of Financial Economics (JFE), Vol. 116(1)',
    judul: 'A Five-Factor Asset Pricing Model',
    fokus: 'Mengintegrasikan faktor Value (HML: PER & PBV murah), Robust Operating Profitability (RMW: ROE & margin tangguh), serta Conservative Investment/Neraca (CMA: utang rendah/Net Cash).',
    rumus: 'Kombinasi HML (Murah) + RMW (Profitabilitas Kuat) + CMA (Neraca Konservatif)',
  },
];

function renderKotakReferensiJurnal(daftarJurnal) {
  const daftar = Array.isArray(daftarJurnal) && daftarJurnal.length ? daftarJurnal : JURNAL_ACUAN;
  return el(
    'details',
    { kelas: 'kartu inv-jurnal-acuan', open: true },
    el(
      'summary',
      { kelas: 'inv-jurnal-ringkasan' },
      el('span', { teks: '📚 Landasan 5 Jurnal Akademis Penilaian Bisnis & Valuasi Intrinsik (Bukan Asumsi Mengada-ada)' }),
      el('small', { kelas: 'redup', teks: 'Piotroski (2000) · Novy-Marx (2013) · Asness QMJ (2019) · Ohlson (1995) · Fama-French (2015)' }),
    ),
    el(
      'p',
      {
        kelas: 'inv-paragraf kecil',
        teks: 'Seluruh skor bisnis, saringan Value Trap, hingga penentuan PER/PBV Wajar dan Target Jual 1–2 Tahun pada tab ini diturunkan langsung dari 5 jurnal keuangan & akuntansi internasional bereputasi tertinggi (Q1 Top-Tier Journals) dengan penyesuaian biaya modal ekuitas Indonesia (Cost of Equity r_e = 11,5%/tahun dari SBN 10Y ~6,7% + ERP ~4,8%):',
      },
    ),
    el(
      'div',
      { kelas: 'inv-jurnal-grid' },
      daftar.map((j) =>
        el(
          'div',
          { kelas: 'inv-jurnal-item' },
          el('div', { kelas: 'inv-jurnal-judul', teks: j.singkat }),
          el('div', { kelas: 'redup kecil', teks: `${j.jurnal} — “${j.judul}”` }),
          el('p', { kelas: 'inv-paragraf kecil', teks: j.fokus }),
          el('code', { kelas: 'inv-jurnal-rumus', teks: j.rumus }),
        ),
      ),
    ),
  );
}

function lencanaPilar(b) {
  const jr = b.jurnal ?? {};
  const daftar = [
    ['Murah', b.pilar?.murah, 'PER ≤ 15× atau PBV ≤ 1,5× (Fama-French HML)'],
    ['Sehat', b.pilar?.sehat, 'Net Cash (Kas > Utang) atau DER ≤ 1,2× (Piotroski Safety)'],
    ['Bisnis Bagus', b.pilar?.bisnisBagus, 'ROE ≥ 11% atau Margin Laba Bersih ≥ 12% (Novy-Marx Moat)'],
    ['Growth Besar', b.pilar?.growthBesar, 'Laba YoY / CAGR ≥ 12% atau akselerasi (Asness QMJ Growth)'],
    ['Di Support', b.pilar?.diSupport, 'Di dalam / ≤ 6% dari kanal support & tahan 30 hari'],
  ];
  return el(
    'div',
    { kelas: 'sinyal-daftar' },
    daftar.map(([label, ok, ket]) =>
      el('span', { kelas: `chip-sinyal ${ok ? 'plus' : 'info'}`, title: ket, teks: `${ok ? '✓' : '·'} ${label}` }),
    ),
    jr.fScore != null
      ? el('span', {
          kelas: `chip-sinyal ${jr.fScore >= 7 ? 'plus' : 'info'}`,
          title: `Piotroski (2000) F-Score: ${jr.fScore}/9 — ${jr.fScoreLabel}`,
          teks: `📚 F-Score ${jr.fScore}/9`,
        })
      : null,
    jr.qmjSkor != null
      ? el('span', {
          kelas: `chip-sinyal ${jr.qmjSkor >= 70 ? 'plus' : 'info'}`,
          title: `Asness et al. (2019) Quality Minus Junk: ${jr.qmjSkor}/100 — ${jr.qmjLabel}`,
          teks: `🏆 QMJ ${jr.qmjSkor}/100`,
        })
      : null,
  );
}

function tabelRiwayatTahunan(pl) {
  const riwayat = pl?.riwayatTahunan ?? [];
  if (!riwayat.length) {
    return el('p', { kelas: 'redup kecil', teks: 'Data riwayat laporan tahunan multi-tahun belum tersedia lengkap dari sumber.' });
  }
  const mu = pl?.mataUangKeuangan ?? 'IDR';
  return el(
    'div',
    { kelas: 'tabel-gulir inv-tabel-kecil' },
    el(
      'table',
      { kelas: 'tabel' },
      el(
        'thead',
        {},
        el(
          'tr',
          {},
          el('th', { teks: 'Tahun' }),
          el('th', { kelas: 'angka', teks: `Pendapatan (${mu})` }),
          el('th', { kelas: 'angka', teks: `Laba Bersih (${mu})` }),
          el('th', { kelas: 'angka', teks: 'Margin Bersih' }),
          el('th', { kelas: 'angka', teks: 'Pertumbuhan Laba' }),
        ),
      ),
      el(
        'tbody',
        {},
        riwayat.map((r) =>
          el(
            'tr',
            {},
            el('td', {}, el('b', { teks: String(r.tahun) })),
            el('td', { kelas: 'angka', teks: fmtUang(r.pendapatan, mu) }),
            el('td', { kelas: `angka ${r.laba > 0 ? '' : 'turun'}`, teks: fmtUang(r.laba, mu) }),
            el('td', { kelas: 'angka', teks: r.marginPct != null ? `${fmtAngka(r.marginPct, 1)}%` : '–' }),
            el(
              'td',
              { kelas: `angka ${kelasArah(r.naikLabaPct)}` },
              r.naikLabaPct != null ? persen(r.naikLabaPct) : 'Tahun dasar',
            ),
          ),
        ),
      ),
    ),
  );
}

function renderKartuDossier(b, labelUrut = null) {
  const nr = b.narasi ?? {};
  const pl = b.perhitunganLaba ?? {};
  const g = b.growth ?? {};
  const ps = b.posisiSupport ?? {};
  const sup = ps.support;
  const rc = b.rencana ?? {};
  const mu = pl.mataUangKeuangan ?? 'IDR';
  const br = b.berita?.utama ?? [];

  const barisMetrik = (label, nilai, ket = null, kelas = '') =>
    el(
      'div',
      { kelas: 'inv-metrik-baris' },
      el('span', { kelas: 'redup', teks: label }),
      el('b', { kelas, teks: nilai }),
      ket ? el('small', { kelas: 'redup', teks: ket }) : null,
    );

  return el(
    'article',
    { kelas: 'kartu inv-dossier' },
    // Kepala Dossier
    el(
      'div',
      { kelas: 'inv-dossier-kepala' },
      el(
        'div',
        { kelas: 'inv-dossier-kiri' },
        el(
          'div',
          { kelas: 'inv-judul-baris' },
          labelUrut ? el('span', { kelas: 'chip-status st-kandidat', teks: labelUrut }) : chipStatusInv(b.status),
          el(
            'button',
            {
              type: 'button',
              kelas: 'kode-besar',
              title: 'Buka grafik & indikator di Dasbor',
              onclick: () => bukaGrafikDasbor(b.id),
            },
            b.kode,
          ),
          el('span', { kelas: 'inv-nama-emiten', teks: b.nama }),
          el('span', { kelas: 'chip-setup', teks: `${b.jmlPilar}/5 Pilar Lolos` }),
          batangSkor(b.skor),
        ),
        el(
          'div',
          { kelas: 'redup kecil' },
          `${nr.sektorId ?? b.sektor ?? 'BEI'} · ${nr.industriId ?? b.industri ?? 'Emiten Indonesia'}${b.mcap ? ` · Kapitalisasi ${fmtUang(b.mcap, 'IDR')}` : ''}`,
        ),
        lencanaPilar(b),
      ),
      el(
        'div',
        { kelas: 'inv-dossier-kanan' },
        el(
          'div',
          { kelas: 'harga-baris' },
          el('b', { kelas: 'inv-harga-utama', teks: `Rp${harga(b.harga)}` }),
          el('span', { kelas: kelasArah(b.ubah1h), teks: persen(b.ubah1h) }),
          spark(b.spark, 100, 26),
        ),
        el(
          'div',
          { kelas: 'inv-aksi-baris' },
          el('button', { type: 'button', kelas: 'tombol-mini', onclick: () => bukaGrafikDasbor(b.id) }, 'Grafik & S/R ↗'),
          el('button', { type: 'button', kelas: 'tombol-mini', onclick: (e) => pasangAlertInvestasi(b, e.currentTarget) }, '🔔 Alert Target & SL'),
          el('button', { type: 'button', kelas: 'tombol-mini', onclick: (e) => tambahPantau(b.kode, e.currentTarget) }, '+ Daftar Pantau'),
        ),
      ),
    ),

    // Pita Ringkasan Target Beli & Jual di Berapa (Langsung Terlihat Jelas)
    el(
      'div',
      { kelas: 'inv-pita-target', 'aria-label': `Ringkasan target beli dan jual ${b.kode}` },
      el(
        'div',
        { kelas: 'inv-kotak-target inv-kotak-beli' },
        el('span', { kelas: 'inv-label-target', teks: '🛒 Area Beli / Cicil Support' }),
        el('strong', { kelas: 'inv-angka-target', teks: `Rp${harga(rc.areaCicil[0])} – Rp${harga(rc.areaCicil[1])}` }),
        el(
          'small',
          { kelas: 'redup' },
          sup
            ? `Cicil 2–3 tahap · Kanal S/R Rp${harga(sup.bawah)}–Rp${harga(sup.atas)} (${sup.pivot} pivot)`
            : 'Antre beli bertahap di area bawah (jangan kejar pucuk)',
        ),
      ),
      el(
        'div',
        { kelas: 'inv-kotak-target inv-kotak-tp1' },
        el('span', { kelas: 'inv-label-target', teks: '🎯 Target Jual 1 (TP1 · Jual 50%)' }),
        el('strong', { kelas: 'inv-angka-target naik', teks: `Jual di Rp${harga(rc.target1Thn)} (+${fmtAngka(rc.upside1ThnPct, 0)}%)` }),
        el(
          'small',
          { kelas: 'redup' },
          pl.divYieldPct > 0
            ? `Horizon 6–12 bln · Total + dividen ~+${fmtAngka(pl.totalReturn1ThnPct, 1)}% · Geser stop ke modal`
            : 'Horizon 6–12 bln · Kunci untung 50% posisi & geser stop ke modal',
        ),
      ),
      el(
        'div',
        { kelas: 'inv-kotak-target inv-kotak-tp2' },
        el('span', { kelas: 'inv-label-target', teks: '🚀 Target Jual 2 (TP2 · Jual Penuh)' }),
        el('strong', { kelas: 'inv-angka-target naik', teks: `Jual di Rp${harga(rc.target2Thn)} (+${fmtAngka(rc.upside2ThnPct, 0)}%)` }),
        el(
          'small',
          { kelas: 'redup' },
          rc.targetOptimis
            ? `Horizon 1–2 thn (PER wajar ${fmtAngka(rc.perWajarAcuan, 1)}×) · Optimis s.d. Rp${harga(rc.targetOptimis)} (+${fmtAngka(rc.upsideOptimisPct, 0)}%)`
            : `Horizon 1–2 thn · Nilai wajar EPS × PER ${fmtAngka(rc.perWajarAcuan, 1)}×`,
        ),
      ),
      el(
        'div',
        { kelas: 'inv-kotak-target inv-kotak-sl' },
        el('span', { kelas: 'inv-label-target', teks: '🛡 Jual Pengaman / Stop Loss' }),
        el('strong', { kelas: 'inv-angka-target turun', teks: `Jual < Rp${harga(rc.batasBatal)} (−${fmtAngka(rc.risikoBatalPct, 1)}%)` }),
        el(
          'small',
          { kelas: 'redup' },
          `Risk/Reward 1 : ${fmtAngka(rc.rrInvestasi ?? 2, 1)} · Wajib keluar bila tutup di bawah level ini`,
        ),
      ),
    ),

    // Grid 4 Blok Analisis Tertulis
    el(
      'div',
      { kelas: 'inv-grid-4' },

      // 1. BISNISNYA GIMANA
      el(
        'section',
        { kelas: 'inv-blok' },
        el('h3', { kelas: 'inv-blok-judul', teks: '1. Bisnisnya Gimana (Profil, Model Usaha & Skor Jurnal)' }),
        el('p', { kelas: 'inv-paragraf', teks: nr.bisnis ?? `${b.nama} bergerak di sektor ${b.sektor ?? 'utama BEI'}.` }),
        el(
          'div',
          { kelas: 'inv-metrik-kotak' },
          barisMetrik('Pendapatan TTM', fmtUang(pl.pendapatanTtm, mu), g.pendapatanYoy != null ? `YoY ${persen(g.pendapatanYoy)}` : null),
          barisMetrik('Laba Bersih TTM', fmtUang(pl.labaBersihTtm, mu), g.labaYoy != null ? `YoY ${persen(g.labaYoy)}` : null, 'naik'),
          barisMetrik(
            'Profitabilitas',
            `ROE ${b.roe != null ? fmtAngka(b.roe, 1) + '%' : '–'} · Margin Bersih ${b.marginBersih != null ? fmtAngka(b.marginBersih, 1) + '%' : '–'}`,
            b.marginOperasi != null ? `Margin Operasi ${fmtAngka(b.marginOperasi, 1)}% · ROA ${b.roa != null ? fmtAngka(b.roa, 1) + '%' : '–'}` : null,
          ),
          barisMetrik(
            'Kesehatan Neraca',
            b.netCash ? 'Net Cash (Kas > Utang)' : b.der != null ? `DER ${fmtAngka(b.der, 2)}×` : 'EPS Positif',
            b.kas != null || b.utang != null ? `Kas ${fmtUang(b.kas, mu)} vs Utang ${fmtUang(b.utang, mu)}` : null,
            b.netCash ? 'naik' : '',
          ),
          b.jurnal?.fScore != null
            ? barisMetrik(
                '📚 Piotroski (2000) F-Score',
                `${b.jurnal.fScore} / 9 — ${b.jurnal.fScoreLabel}`,
                b.jurnal.fScoreLolos?.length ? `Lolos: ${b.jurnal.fScoreLolos.slice(0, 3).join(' · ')}` : null,
                b.jurnal.fScore >= 7 ? 'naik' : '',
              )
            : null,
          b.jurnal?.qmjSkor != null
            ? barisMetrik(
                '🏆 Asness (2019) Quality (QMJ)',
                `${b.jurnal.qmjSkor} / 100 — ${b.jurnal.qmjLabel}`,
                `Profitabilitas ${b.jurnal.qmjKomponen?.profitabilitas ?? '–'} · Growth ${b.jurnal.qmjKomponen?.growth ?? '–'} · Safety ${b.jurnal.qmjKomponen?.safety ?? '–'}`,
                b.jurnal.qmjSkor >= 70 ? 'naik' : '',
              )
            : null,
          b.jurnal?.moatLabel
            ? barisMetrik(
                '🏰 Novy-Marx (2013) & Fama-French',
                b.jurnal.moatLabel,
                b.jurnal.famaFrenchLabel ?? null,
              )
            : null,
        ),
        nr.ringkasanAsli
          ? el(
              'details',
              { kelas: 'inv-rincian' },
              el('summary', { teks: 'Baca deskripsi operasional lengkap perusahaan' }),
              el('p', { kelas: 'inv-paragraf kecil', teks: nr.ringkasanAsli }),
            )
          : null,
      ),

      // 2. APA YANG MENARIK SEKARANG
      el(
        'section',
        { kelas: 'inv-blok' },
        el('h3', { kelas: 'inv-blok-judul', teks: '2. Apa yang Menarik Sekarang (Tesis Akumulasi)' }),
        el('p', { kelas: 'inv-paragraf', teks: nr.menarik ?? '' }),
        nr.butirMenarik?.length
          ? el(
              'ul',
              { kelas: 'inv-daftar-butir' },
              nr.butirMenarik.map((butir) => el('li', { teks: butir })),
            )
          : null,
        br.length
          ? el(
              'div',
              { kelas: 'kapan-jual inv-berita-kotak' },
              el('div', { kelas: 'kapan-jual-judul', teks: `📰 Katalis Berita 30 Hari Terakhir (${b.berita.label})` }),
              el(
                'ul',
                { kelas: 'inv-berita-daftar' },
                br.map((item) =>
                  el(
                    'li',
                    {},
                    el('a', { href: item.tautan || '#', target: '_blank', rel: 'noopener noreferrer', teks: item.judul }),
                    item.sumber ? el('small', { kelas: 'redup', teks: ` — ${item.sumber}` }) : null,
                  ),
                ),
              ),
            )
          : el('p', { kelas: 'redup kecil', teks: 'Belum ada berita katalis khusus 30 hari terakhir; tesis bertumpu pada valuasi murah & kinerja laba.' }),
      ),

      // 3. BAGAIMANA GROWTH-NYA & REKAM JEJAK 4 TAHUN
      el(
        'section',
        { kelas: 'inv-blok' },
        el('h3', { kelas: 'inv-blok-judul', teks: '3. Bagaimana Growth-nya (Rekam Jejak Laba 4 Tahun)' }),
        el('p', { kelas: 'inv-paragraf', teks: nr.growthCerita ?? '' }),
        el(
          'div',
          { kelas: 'inv-metrik-kotak' },
          barisMetrik('Laba Bersih YoY (Kuartal Terakhir)', g.labaYoy != null ? persen(g.labaYoy) : '–', g.akselerasi ? '⚡ Sedang Akselerasi' : null, kelasArah(g.labaYoy)),
          barisMetrik('Pendapatan YoY (Kuartal Terakhir)', g.pendapatanYoy != null ? persen(g.pendapatanYoy) : '–', null, kelasArah(g.pendapatanYoy)),
          barisMetrik('CAGR Laba (3 Tahun)', g.cagrLaba != null ? `${persen(g.cagrLaba)} / tahun` : '–', `${g.tahunLabaNaik ?? 0} tahun mencatatkan kenaikan laba`, kelasArah(g.cagrLaba)),
          barisMetrik('CAGR Pendapatan (3 Tahun)', g.cagrPendapatan != null ? `${persen(g.cagrPendapatan)} / tahun` : '–', null, kelasArah(g.cagrPendapatan)),
        ),
        tabelRiwayatTahunan(pl),
      ),

      // 4. BAGAIMANA POTENSINYA, PERHITUNGAN LABA & HARGA JUALNYA (1-2 TAHUN)
      el(
        'section',
        { kelas: 'inv-blok' },
        el('h3', { kelas: 'inv-blok-judul', teks: '4. Potensi, Perhitungan Laba & Target Jual di Berapa (1–2 Tahun)' }),
        el('p', { kelas: 'inv-paragraf', teks: nr.potensiCerita ?? '' }),
        el(
          'div',
          { kelas: 'inv-metrik-kotak' },
          barisMetrik(
            'Laba per Saham (EPS Kini)',
            pl.epsSaatIni != null ? `Rp${fmtAngka(pl.epsSaatIni, 0)} / lembar` : '–',
            `PER kini ${b.per != null ? fmtAngka(b.per, 1) + '×' : '–'} · PBV ${b.pbv != null ? fmtAngka(b.pbv, 2) + '×' : '–'}${pl.bvps ? ` (Nilai Buku Rp${fmtAngka(pl.bvps, 0)})` : ''}`,
          ),
          barisMetrik(
            'Asumsi Growth Laba Konservatif',
            `+${fmtAngka(pl.asumsiGrowthThnPct ?? rc.asumsiGrowthThnPct, 1)}% / tahun`,
            pl.dasarAsumsiGrowth ?? 'Dibatasi konservatif 8%–28%/thn',
          ),
          barisMetrik(
            'Proyeksi EPS 1–2 Tahun ke Depan',
            `1 Thn: Rp${fmtAngka(pl.eps1Thn, 0)} → 2 Thn: Rp${fmtAngka(pl.eps2Thn, 0)}`,
            `Justified PER Jurnal ${fmtAngka(pl.perWajarAcuan ?? rc.perWajarAcuan, 1)}× · PBV Wajar ${fmtAngka(pl.pbvWajarJurnal ?? rc.pbvWajarAcuan ?? 1.5, 2)}×`,
            'naik',
          ),
          pl.nilaiWajarOhlson1Thn != null
            ? barisMetrik(
                '💎 Nilai Intrinsik Ohlson (1995) Residual Income',
                `1 Thn: Rp${fmtAngka(pl.nilaiWajarOhlson1Thn, 0)} → 2 Thn: Rp${fmtAngka(pl.nilaiWajarOhlson2Thn, 0)}`,
                `BVPS + PV(Abnormal Earnings) pada Cost of Equity BEI r_e = ${fmtAngka(pl.costOfEquityPct ?? 11.5, 1)}%/thn`,
                'naik',
              )
            : null,
          barisMetrik(
            '🛒 Area Beli / Cicil Support',
            `Rp${harga(rc.areaCicil[0])} – Rp${harga(rc.areaCicil[1])}`,
            sup ? `Kanal S/R Rp${harga(sup.bawah)}–Rp${harga(sup.atas)} (${sup.pivot} pivot, ${Math.round((ps.rasioBertahan ?? 0) * 100)}% tahan 30 hari)` : 'Cicil bertahap di area bawah',
          ),
          barisMetrik(
            '🎯 Target Jual 1 (TP1 · Jual 50% Posisi)',
            `Jual di Rp${harga(rc.target1Thn)} (+${fmtAngka(rc.upside1ThnPct, 0)}%)`,
            pl.divYieldPct > 0
              ? `Amankan 50% di resisten/wajar 1 thn (+ Dividen ~${fmtAngka(pl.divYieldPct, 1)}% = Total +${fmtAngka(pl.totalReturn1ThnPct, 1)}%)`
              : 'Jual 50% posisi di target 6–12 bulan & geser stop ke harga modal',
            'naik',
          ),
          barisMetrik(
            '🚀 Target Jual 2 (TP2 · Jual Penuh 100%)',
            `Jual di Rp${harga(rc.target2Thn)} (+${fmtAngka(rc.upside2ThnPct, 0)}%)`,
            pl.divYieldPct > 0
              ? `Target valuasi 1–2 thn (+ akumulasi dividen 2 thn = Total +${fmtAngka(pl.totalReturn2ThnPct, 1)}%)`
              : 'Jual sisa 50% posisi saat menyentuh nilai wajar 1–2 tahun',
            'naik',
          ),
          rc.targetOptimis
            ? barisMetrik(
                '✨ Target Jual Optimis (Puncak Siklus)',
                `Rp${harga(rc.targetOptimis)} (+${fmtAngka(rc.upsideOptimisPct, 0)}%)`,
                `Bila pasar mengapresiasi laba hingga PER ${fmtAngka((rc.perWajarAcuan ?? 12) + 2, 1)}×`,
                'naik',
              )
            : null,
          barisMetrik(
            '🛡 Batas Jual Pengaman (Stop Loss Struktur)',
            `Jual < Rp${harga(rc.batasBatal)} (−${fmtAngka(rc.risikoBatalPct, 1)}%)`,
            `Risk/Reward 1 : ${fmtAngka(rc.rrInvestasi ?? 2, 1)} · Jual bila penutupan jebol di bawah support ini`,
            'turun',
          ),
        ),
        rc.langkahJual?.length
          ? el(
              'div',
              { kelas: 'kapan-jual' },
              el('div', { kelas: 'kapan-jual-judul', teks: '📋 Panduan Eksekusi: Kapan & di Harga Berapa Harus Jual' }),
              el(
                'ol',
                {},
                rc.langkahJual.map((langkah) => el('li', { teks: langkah })),
              ),
            )
          : null,
      ),
    ),
  );
}

// --- tabel lengkap semua emiten --------------------------------------------------

const PRESET_INVESTASI = [
  ['semua', 'Semua lolos tahap 1', 'Semua emiten untung, likuid, dan bervaluasi wajar yang dianalisis mendalam'],
  ['layak', '★ Layak Akumulasi', 'Memenuhi 4–5 pilar + konsisten berada di support kuat'],
  ['akselerasi', 'Growth Makin Besar', 'Pertumbuhan laba/pendapatan YoY melampaui rata-rata historis (akselerasi)'],
  ['katalis', 'Ada Katalis Berita', 'Punya berita positif/katalis ekspansi, laba melonjak, dividen, atau kontrak baru'],
  ['netcash', 'Sehat & Net Cash', 'Kas perusahaan lebih besar dari total utang berbunga'],
];

const SARING_INVESTASI = {
  semua: () => true,
  layak: (b) => b.status === 'layak_akumulasi',
  akselerasi: (b) => b.growth?.akselerasi || (b.growth?.labaYoy ?? 0) >= 20,
  katalis: (b) => (b.berita?.bobot ?? 0) > 0,
  netcash: (b) => b.netCash || (b.der != null && b.der <= 0.5),
};

const KOLOM_INVESTASI = [
  {
    kunci: 'kode',
    label: 'Emiten & Sektor',
    nilai: (b) => b.kode,
    tampil: (b) =>
      el(
        'div',
        { kelas: 'sel-aset' },
        el(
          'div',
          {},
          el('b', { teks: b.kode }),
          b.narasi?.sektorId ? el('small', { kelas: 'redup', teks: ` · ${b.narasi.sektorId}` }) : null,
          el('small', { kelas: 'redup', teks: b.nama }),
        ),
      ),
  },
  {
    kunci: 'status',
    label: 'Status',
    nilai: (b) => ({ layak_akumulasi: 3, pantau_support: 2, pantau: 1, hindari: 0 }[b.status] ?? 0),
    tampil: (b) => chipStatusInv(b.status),
  },
  { kunci: 'skor', label: 'Skor', kelas: 'angka', nilai: (b) => b.skor, tampil: (b) => batangSkor(b.skor) },
  {
    kunci: 'pilar',
    label: '5 Pilar & Skor Jurnal',
    judul: 'Murah · Sehat · Bisnis Bagus · Growth Besar · Konsisten di Support + Piotroski F-Score & Asness QMJ',
    nilai: (b) => b.jmlPilar * 100 + (b.jurnal?.fScore ?? 0) * 10 + (b.jurnal?.qmjSkor ?? 0),
    tampil: (b) => {
      const item = [
        ['M', b.pilar?.murah, 'Murah (PER ≤ 15 atau PBV ≤ 1,5)'],
        ['S', b.pilar?.sehat, 'Sehat (Net Cash atau DER ≤ 1,2×)'],
        ['B', b.pilar?.bisnisBagus, 'Bisnis Bagus (ROE ≥ 11% atau Margin ≥ 12%)'],
        ['G', b.pilar?.growthBesar, 'Growth Makin Besar (YoY/CAGR ≥ 12% atau akselerasi)'],
        ['Sup', b.pilar?.diSupport, 'Konsisten di Support (≤ 6% dari kanal & tidak jebol 30 hari)'],
      ];
      return el(
        'div',
        { kelas: 'sel-bursa' },
        el(
          'span',
          { kelas: 'sinyal-daftar' },
          item.map(([kode, ok, ket]) => el('span', { kelas: `chip-sinyal ${ok ? 'plus' : 'info'}`, title: ket, teks: `${ok ? '✓' : '·'} ${kode}` })),
        ),
        b.jurnal?.fScore != null
          ? el('small', { kelas: 'redup', teks: `F-Score ${b.jurnal.fScore}/9 · QMJ ${b.jurnal.qmjSkor}/100` })
          : null,
      );
    },
  },
  {
    kunci: 'harga',
    label: 'Harga & Area Beli',
    kelas: 'angka',
    nilai: (b) => b.harga,
    tampil: (b) =>
      el(
        'span',
        { kelas: 'sel-bursa' },
        el('b', { teks: `Rp${harga(b.harga)}` }),
        el('small', { kelas: 'redup', teks: `Beli Rp${harga(b.rencana.areaCicil[0])}–${harga(b.rencana.areaCicil[1])}` }),
      ),
  },
  {
    kunci: 'target1',
    label: 'Target Jual 1 (TP1 · 50%)',
    kelas: 'angka',
    judul: 'Target Jual 1 (6–12 bulan): jual 50% posisi & geser stop ke harga modal',
    nilai: (b) => b.rencana?.upside1ThnPct ?? 0,
    tampil: (b) =>
      el(
        'span',
        { kelas: 'sel-bursa' },
        el('b', { kelas: 'naik', teks: `Jual Rp${harga(b.rencana.target1Thn)} (+${fmtAngka(b.rencana.upside1ThnPct, 0)}%)` }),
        el('small', { kelas: 'redup', teks: `Jual 50% · R/R 1:${fmtAngka(b.rencana.rrInvestasi ?? 2, 1)}` }),
      ),
  },
  {
    kunci: 'target2',
    label: 'Target Jual 2 & Batas SL',
    kelas: 'angka',
    judul: 'Target Jual 2 (1–2 tahun, jual penuh) dan Batas Jual Pengaman / Stop Loss Struktur',
    nilai: (b) => b.rencana?.upside2ThnPct ?? 0,
    tampil: (b) =>
      el(
        'span',
        { kelas: 'sel-bursa' },
        el('b', { kelas: 'naik', teks: `TP2 Rp${harga(b.rencana.target2Thn)} (+${fmtAngka(b.rencana.upside2ThnPct, 0)}%)` }),
        el('small', { kelas: 'turun', teks: `SL < Rp${harga(b.rencana.batasBatal)} (−${fmtAngka(b.rencana.risikoBatalPct, 1)}%)` }),
      ),
  },
  {
    kunci: 'valuasi',
    label: 'PER / PBV / Div',
    kelas: 'angka',
    nilai: (b) => b.per ?? 999,
    tampil: (b) =>
      el(
        'span',
        { kelas: 'sel-bursa' },
        el('b', { teks: `${b.per != null ? fmtAngka(b.per, 1) + '×' : '–'} · ${b.pbv != null ? fmtAngka(b.pbv, 2) + '×' : '–'}` }),
        el('small', { kelas: 'redup', teks: b.divYield ? `Div ${fmtAngka(b.divYield, 1)}%` : 'Div –' }),
      ),
  },
  {
    kunci: 'roe',
    label: 'ROE & Neraca',
    kelas: 'angka',
    nilai: (b) => b.roe ?? -99,
    tampil: (b) =>
      el(
        'span',
        { kelas: 'sel-bursa' },
        el('b', { kelas: (b.roe ?? 0) >= 15 ? 'naik' : '', teks: b.roe != null ? `${fmtAngka(b.roe, 1)}%` : '–' }),
        el('small', { kelas: 'redup', teks: b.netCash ? 'Net Cash' : b.der != null ? `DER ${fmtAngka(b.der, 2)}×` : 'Neraca aman' }),
      ),
  },
  {
    kunci: 'growth',
    label: 'Growth Laba',
    kelas: 'angka',
    judul: 'Pertumbuhan Laba YoY kuartal terakhir dan CAGR Laba 3 tahun',
    nilai: (b) => b.growth?.labaYoy ?? b.growth?.cagrLaba ?? -999,
    tampil: (b) => {
      const g = b.growth ?? {};
      const utama = g.labaYoy != null ? `YoY ${persen(g.labaYoy)}` : g.cagrLaba != null ? `CAGR ${persen(g.cagrLaba)}` : '–';
      const sub = g.cagrLaba != null && g.labaYoy != null ? `CAGR ${persen(g.cagrLaba)}${g.akselerasi ? ' · Akselerasi' : ''}` : g.akselerasi ? 'Akselerasi' : `${g.tahunLabaNaik ?? 0} thn naik`;
      return el('span', { kelas: 'sel-bursa' }, el('b', { kelas: kelasArah(g.labaYoy ?? g.cagrLaba ?? 0), teks: utama }), el('small', { kelas: 'redup', teks: sub }));
    },
  },
  {
    kunci: 'support',
    label: 'Kanal Support',
    judul: 'Kanal Support Resistance Channels terdekat & ketahanan 30 hari bursa terakhir',
    nilai: (b) => (b.posisiSupport?.diSupport ? 1000 : 0) + (b.posisiSupport?.support?.kekuatan ?? 0),
    tampil: (b) => {
      const ps = b.posisiSupport;
      const s = ps?.support;
      if (!s) return el('span', { kelas: 'redup', teks: '–' });
      return el(
        'span',
        { kelas: 'sel-bursa' },
        el('b', { teks: `${harga(s.bawah)}–${harga(s.atas)}` }),
        el('small', { kelas: 'redup', teks: `${ps.dalam ? 'di dalam kanal' : `+${fmtAngka(ps.jarakPct, 1)}%`} · ${s.pivot} pivot (${Math.round((ps.rasioBertahan ?? 0) * 100)}% tahan)` }),
      );
    },
  },
  {
    kunci: 'aksi',
    label: '',
    tampil: (b) =>
      el(
        'span',
        { kelas: 'aksi-posisi' },
        el('button', { type: 'button', kelas: 'tombol-mini', onclick: (e) => (e.stopPropagation(), pilihSahamBedah(b.kode)) }, 'Bedah'),
        el('button', { type: 'button', kelas: 'tombol-mini', onclick: (e) => (e.stopPropagation(), bukaGrafikDasbor(b.id)) }, 'Grafik'),
      ),
  },
];

// --- render utama ----------------------------------------------------------------

function render() {
  const akar = $('#investasi');
  if (!akar) return;
  const d = keadaan.data;

  const kepala = el(
    'div',
    { kelas: 'scr-kepala' },
    el(
      'div',
      { kelas: 'lomba-judul' },
      el('h2', { teks: 'Riset & Akumulasi Saham (Horizon 1–2 Tahun)' }),
      el('span', { kelas: 'redup kecil', teks: 'Murah · Sehat · Bisnis Bagus · Growth Makin Besar · Konsisten di Support · Katalis Berita' }),
    ),
    el('span', { kelas: 'spasi' }),
    d?.waktu
      ? el('span', {
          kelas: 'redup kecil',
          teks: `diperbarui ${new Date(d.waktu).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`,
        })
      : null,
    el('button', { type: 'button', kelas: 'tombol-teks', onclick: () => muat(true) }, 'Muat ulang'),
  );

  if (keadaan.galat) {
    akar.replaceChildren(kepala, el('p', { kelas: 'galat-kartu', teks: `Gagal memuat data investasi: ${keadaan.galat}` }));
    return;
  }

  if (!d) {
    akar.replaceChildren(
      kepala,
      el('p', {
        kelas: 'kosong',
        teks: 'Menyaring 500 emiten IDX → mengambil laporan keuangan 4 tahun, menghitung pertumbuhan & proyeksi laba, mengecek kanal support S/R, dan memindai berita katalis terbaru… (± 8–12 detik pertama kali)',
      }),
    );
    return;
  }

  const f = keadaan.filter;
  if (!SARING_INVESTASI[f.preset]) f.preset = 'semua';
  const simpan = () => simpanLokal.tulis('pp:inv-filter', f);
  const cari = f.cari.trim().toLowerCase();

  let baris = d.baris.filter(
    (b) =>
      SARING_INVESTASI[f.preset](b) &&
      (b.per == null || b.per <= f.perMaks) &&
      (b.roe == null || b.roe >= f.roeMin) &&
      (!cari ||
        b.kode.toLowerCase().includes(cari) ||
        b.nama.toLowerCase().includes(cari) ||
        (b.narasi?.sektorId ?? b.sektor ?? '').toLowerCase().includes(cari)),
  );
  baris = urutkan(baris, KOLOM_INVESTASI, keadaan.urut);

  const jmlStatus = (s) => d.baris.filter((b) => b.status === s).length;
  const jmlAksel = d.baris.filter((b) => b.growth?.akselerasi).length;
  const jmlKatalis = d.baris.filter((b) => (b.berita?.bobot ?? 0) > 0).length;

  const pilihSelect = (label, kunci, opsi) =>
    el(
      'label',
      { kelas: 'centang' },
      label,
      el(
        'select',
        {
          onchange: (e) => {
            f[kunci] = +e.target.value;
            simpan();
            render();
          },
        },
        opsi.map(([v, t]) => el('option', { value: String(v), selected: f[kunci] === v, teks: t })),
      ),
    );

  const topPicks = d.topPick ?? [];
  const sahamPilihan = d.baris.find((b) => b.kode === keadaan.pilihanKode) ?? null;

  akar.replaceChildren(
    kepala,
    // Ringkasan Ubin
    el(
      'div',
      { kelas: 'ubin-baris' },
      ubin('★ Layak Akumulasi', String(jmlStatus('layak_akumulasi')), 'lolos ≥ 4 pilar & sedang di support'),
      ubin('◆ Tunggu di Support', String(jmlStatus('pantau_support')), 'fundamental & growth bagus, harga di atas support'),
      ubin('Growth Akselerasi', String(jmlAksel), 'pertumbuhan terbaru > rata-rata 3 tahun'),
      ubin('Ada Katalis Berita', String(jmlKatalis), 'berita ekspansi / laba naik / dividen / kontrak'),
      ubin('Dianalisis Mendalam', `${d.baris.length} / ${d.totalEmiten}`, 'lolos saringan EPS > 0, valuasi & likuiditas'),
    ),

    // Kotak Landasan 5 Jurnal Akademis Penilaian Bisnis & Valuasi Intrinsik
    renderKotakReferensiJurnal(d.referensiJurnal),

    // Seksi 1: 3 Kandidat Utama (Dossier Tertulis Lengkap)
    topPicks.length
      ? el(
          'section',
          { kelas: 'inv-seksi-utama' },
          el(
            'div',
            { kelas: 'kartu-kepala' },
            el('h2', { teks: '★ 3 Kandidat Utama Akumulasi Investasi (1–2 Tahun) — Bedah Bisnis & Perhitungan Laba' }),
            el('span', { kelas: 'redup kecil', teks: 'Klik kode saham untuk membuka grafik interaktif di Dasbor' }),
          ),
          el(
            'div',
            { kelas: 'inv-daftar-dossier' },
            topPicks.map((b, i) => renderKartuDossier(b, `#${i + 1} Pilihan Utama`)),
          ),
        )
      : null,

    // Seksi 2: Bedah Mendalam Saham yang Dipilih dari Tabel
    sahamPilihan
      ? el(
          'section',
          { id: 'inv-bedah-pilihan', kelas: 'inv-seksi-utama' },
          el(
            'div',
            { kelas: 'kartu-kepala' },
            el('h2', { teks: `🔍 Bedah Mendalam Emiten Pilihan: ${sahamPilihan.kode} (${sahamPilihan.nama})` }),
            el(
              'div',
              { kelas: 'inv-pilih-cepat' },
              el('span', { kelas: 'redup kecil', teks: 'Ganti emiten:' }),
              el(
                'select',
                {
                  'aria-label': 'Pilih emiten untuk dibedah',
                  onchange: (e) => pilihSahamBedah(e.target.value),
                },
                d.baris.map((b) =>
                  el('option', {
                    value: b.kode,
                    selected: b.kode === sahamPilihan.kode,
                    teks: `${b.kode} — ${b.nama} (Skor ${b.skor})`,
                  }),
                ),
              ),
            ),
          ),
          renderKartuDossier(sahamPilihan),
        )
      : null,

    // Seksi 3: Tabel Lengkap Semua Saham Lolos Saringan
    el(
      'section',
      { kelas: 'kartu' },
      el(
        'div',
        { kelas: 'kartu-kepala' },
        el('h2', { teks: 'Daftar Lengkap Saham Investasi (1–2 Tahun)' }),
        el('span', { kelas: 'redup kecil', teks: `${baris.length} saham ditampilkan · klik baris mana saja untuk membaca bedah bisnis, perhitungan laba & potensinya di atas` }),
      ),
      el(
        'div',
        { kelas: 'filter' },
        el(
          'div',
          { kelas: 'chip-preset', role: 'group', 'aria-label': 'Saringan cepat investasi' },
          PRESET_INVESTASI.map(([k, label, ket]) =>
            el(
              'button',
              {
                type: 'button',
                'aria-pressed': String(f.preset === k),
                title: ket,
                onclick: () => {
                  f.preset = k;
                  simpan();
                  render();
                },
              },
              label,
            ),
          ),
        ),
        pilihSelect('PER maksimal', 'perMaks', [
          [10, '≤ 10×'],
          [15, '≤ 15×'],
          [22, '≤ 22×'],
          [99, 'Semua'],
        ]),
        pilihSelect('ROE minimal', 'roeMin', [
          [0, 'Semua'],
          [10, '≥ 10%'],
          [15, '≥ 15%'],
          [20, '≥ 20%'],
        ]),
        el(
          'form',
          {
            kelas: 'cari-tabel-form',
            onsubmit: (e) => {
              e.preventDefault();
              clearTimeout(render.t);
              render();
              const inp = $('#investasi input[type=search]');
              if (inp) {
                inp.focus();
                const p = inp.value.length;
                inp.setSelectionRange?.(p, p);
              }
            },
          },
          el('input', {
            type: 'search',
            placeholder: 'Cari kode, nama, atau sektor…',
            value: f.cari,
            'aria-label': 'Cari saham investasi',
            oninput: (e) => {
              f.cari = e.target.value;
              simpan();
              clearTimeout(render.t);
              render.t = setTimeout(() => {
                render();
                const inp = $('#investasi input[type=search]');
                if (inp) {
                  inp.focus();
                  const p = inp.value.length;
                  inp.setSelectionRange?.(p, p);
                }
              }, 250);
            },
          }),
          el('button', { type: 'submit', kelas: 'tombol-cari' }, 'Cari'),
        ),
      ),
      baris.length
        ? tabel({
            kolom: KOLOM_INVESTASI,
            baris,
            urut: keadaan.urut,
            onUrut: (k) => (gantiUrut(keadaan.urut, k), render()),
            onPilih: (b) => pilihSahamBedah(b.kode),
            pilihan: (b) => b.kode === keadaan.pilihanKode,
          })
        : el('p', { kelas: 'kosong', teks: 'Tidak ada saham yang memenuhi filter ini. Longgarkan pilihan di atas.' }),
      el('p', {
        kelas: 'catatan',
        teks:
          'Metodologi 5 Pilar Berbasis Jurnal Akademis: (1) Murah (Fama-French 2015 HML & Ohlson 1995) = PER ≤ 15× atau PBV ≤ 1,5× + dividen; ' +
          '(2) Sehat (Piotroski 2000 F-Score Safety & Fama-French CMA) = Net Cash (Kas > Utang) atau DER ≤ 1,2× dengan Current Ratio sehat; ' +
          '(3) Bisnis Bagus (Novy-Marx 2013 Gross/Operating Profitability & RMW) = ROE ≥ 11% atau Margin Laba Bersih ≥ 12%; ' +
          '(4) Growth Makin Besar (Asness, Frazzini, & Pedersen 2019 Quality Minus Junk / QMJ) = Laba YoY / CAGR 3 tahun ≥ 12% atau akselerasi; ' +
          '(5) Konsisten di Support = harga berada di dalam atau ≤ 6% di atas kanal Support Resistance Channels dan tidak jebol selama 30 hari bursa terakhir. ' +
          'Target Jual 1 (TP1) & Target Jual 2 (TP2) dihitung dari gabungan Model Residual Income Ohlson (1995) pada Cost of Equity BEI r_e = 11,5%/tahun dan Justified PER/PBV QMJ.',
      }),
    ),
  );
}

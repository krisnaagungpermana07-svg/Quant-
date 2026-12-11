// Tab Screener: kripto (pasar, ETF, tabel skor, detail derivatif + peta likuidasi),
// saham IDX, dan whale & dompet. Dimuat malas dari app.js saat tab dibuka pertama kali.

import { $, el, api, simpanLokal, fmtAngka, fmtRingkas, harga, persen, kelasArah, waktuRelatif, jamMenit, token, PitaSR, srTerdekat } from './util.js';
import { chipSinyal, batangSkor, spark, tabel, urutkan, gantiUrut, ubin } from './komponen.js';

const LC = window.LightweightCharts;
const WIB = 7 * 3600;

const keadaan = {
  sub: simpanLokal.baca('pp:scr-sub', 'kripto'),
  kripto: null,
  pasar: null,
  saham: null,
  whale: null,
  dompet: [],
  etfAset: 'btc',
  detail: null, // simbol koin yang lacinya terbuka
  filterKripto: bacaFilterKripto(),
  filterSaham: simpanLokal.baca('pp:scr-fs', { preset: 'semua', illikuid: false, cari: '' }),
  urutKripto: { kolom: 'skor', arah: -1 },
  urutSaham: { kolom: 'skor', arah: -1 },
  diskon: null,
  daftarLomba: null,
  filterDiskon: { semesta: 'top500', turunMin: 20, posisi: 'dekat', pivotMin: 2, eps: false, rr2: false, illikuid: false, cari: '', ...simpanLokal.baca('pp:scr-fd', {}) },
  urutDiskon: { kolom: 'kekuatan', arah: -1 },
};
const grafikAktif = new Set();
if (keadaan.sub === 'investasi') {
  keadaan.sub = 'saham';
  simpanLokal.tulis('pp:scr-sub', 'saham');
}
if (keadaan.filterDiskon.semesta === 'top250') {
  keadaan.filterDiskon.semesta = 'top500';
  simpanLokal.tulis('pp:scr-fd', keadaan.filterDiskon);
}

// Pengaturan lama menyimpan { indodax: true }; sekarang pilihan bursa: semua | lokal | indodax | tokocrypto | pintu | reku.
function bacaFilterKripto() {
  const f = { preset: 'semua', bursa: 'semua', cari: '', ...simpanLokal.baca('pp:scr-fk', {}) };
  if (f.indodax) f.bursa = 'indodax';
  delete f.indodax;
  return f;
}

const BURSA = { indodax: 'Indodax', tokocrypto: 'Tokocrypto', pintu: 'Pintu', reku: 'Reku' };
const chipBursa = (daftar) =>
  daftar?.length
    ? el('span', { kelas: 'bursa-daftar' }, daftar.map((b) => el('span', { kelas: `chip-bursa b-${b}`, title: `Bisa dibeli di ${BURSA[b]}`, teks: BURSA[b] })))
    : el('span', { kelas: 'redup', teks: 'belum di bursa Indonesia' });
const lolosBursa = (b, pilihan) => pilihan === 'semua' || (pilihan === 'lokal' ? b.lokal?.length > 0 : b.lokal?.includes(pilihan));
let dibangun = false;
let pewaktu = null;

// --- format ------------------------------------------------------------------

const usd = (v) => {
  if (v == null || !Number.isFinite(v)) return '–';
  const tanda = v < 0 ? '−' : '';
  const a = Math.abs(v);
  return tanda + '$' + (a >= 1e5 ? fmtRingkas.format(a) : fmtAngka(a, a >= 100 ? 0 : 2));
};
const usdBertanda = (v) => (v == null ? '–' : (v > 0 ? '+' : '') + usd(v));
const hargaUsd = (v) => (v == null ? '–' : '$' + harga(v, 'USDT'));
const rp = (v) => (v == null || !Number.isFinite(v) ? '–' : 'Rp' + (Math.abs(v) >= 1e6 ? fmtRingkas.format(v) : harga(v, 'IDR')));
const pctPolos = (v, d = 1) => (v == null || !Number.isFinite(v) ? '–' : fmtAngka(v, d) + '%');
const funding = (v) => (v == null ? '–' : (v > 0 ? '+' : '') + fmtAngka(v, 4) + '%');
const alamatPendek = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : '–');
const kelasNilai = (v) => (v > 0 ? 'naik' : v < 0 ? 'turun' : '');
const angka2 = (v) => (v == null || !Number.isFinite(v) ? '–' : fmtAngka(v, 2));

const STATUS = {
  kandidat: ['★', 'Kandidat beli'],
  pantau: ['◆', 'Layak dipantau'],
  netral: ['·', 'Netral'],
  berisiko: ['⚠', 'Berisiko'],
};
const chipStatus = (s) => el('span', { kelas: `chip-status st-${s}`, title: STATUS[s][1] }, `${STATUS[s][0]} ${STATUS[s][1]}`);

// --- tabel generik -------------------------------------------------------------

function filterBaris(opsi, preset, onPreset, ekstra) {
  return el(
    'div',
    { kelas: 'filter' },
    el(
      'div',
      { kelas: 'chip-preset', role: 'group', 'aria-label': 'Saringan cepat' },
      preset.map(([k, label, ket]) =>
        el('button', { type: 'button', 'aria-pressed': String(opsi.preset === k), title: ket, onclick: () => onPreset(k) }, label),
      ),
    ),
    ekstra,
  );
}

// --- grafik (lightweight-charts) ------------------------------------------------------

function buatGrafik(wadah, opsi = {}) {
  const g = LC.createChart(wadah, {
    autoSize: true,
    layout: {
      background: { type: 'solid', color: token('--permukaan') },
      textColor: token('--teks-2'),
      fontSize: 11,
      attributionLogo: false,
      panes: { separatorColor: token('--garis'), separatorHoverColor: token('--permukaan-2') },
    },
    grid: { vertLines: { visible: false }, horzLines: { color: token('--grid') } },
    rightPriceScale: { borderVisible: false },
    timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false },
    crosshair: { mode: LC.CrosshairMode.Normal },
    localization: { locale: 'id-ID' },
    ...opsi,
  });
  grafikAktif.add(g);
  return g;
}

function hapusGrafik(wadahInduk) {
  for (const g of [...grafikAktif]) {
    if (!wadahInduk || wadahInduk.contains(g.chartElement())) {
      g.remove();
      grafikAktif.delete(g);
    }
  }
}

const fmtUsdSkala = { type: 'custom', formatter: (v) => usd(v), minMove: 1 };

// --- kerangka ------------------------------------------------------------------

const SUB = [
  ['kripto', 'Kripto'],
  ['saham', 'Saham IDX'],
  ['diskon', 'Saham di support'],
  ['whale', 'Whale & Dompet'],
];

function bangunKerangka() {
  const akar = $('#screener');
  akar.replaceChildren(
    el(
      'div',
      { kelas: 'scr-kepala' },
      el(
        'div',
        { kelas: 'segmen', role: 'tablist', 'aria-label': 'Jenis screener' },
        SUB.map(([k, label]) => el('button', { type: 'button', role: 'tab', 'data-sub': k, onclick: () => pilihSub(k) }, label)),
      ),
      el('span', { id: 'scr-waktu', kelas: 'redup kecil' }),
      el('span', { kelas: 'spasi' }),
      el('button', { type: 'button', kelas: 'tombol-teks', onclick: () => muatSub(true) }, 'Muat ulang'),
    ),
    el('div', { id: 'scr-kripto', kelas: 'scr-sub' }),
    el('div', { id: 'scr-saham', kelas: 'scr-sub' }),
    el('div', { id: 'scr-diskon', kelas: 'scr-sub' }),
    el('div', { id: 'scr-whale', kelas: 'scr-sub' }),
    el('aside', { id: 'laci', kelas: 'laci', hidden: true, 'aria-label': 'Detail koin' }),
  );
  window.addEventListener('pp:tema', () => {
    renderSub();
    if (keadaan.detail) bukaDetail(keadaan.detail, { diam: true });
  });
  document.addEventListener('keydown', (e) => e.key === 'Escape' && keadaan.detail && tutupDetail());
  dibangun = true;
}

export function buka(hash = location.hash) {
  if (!dibangun) bangunKerangka();
  const m = /^#screener(?:\/(kripto|saham|diskon|whale))?(?:\/([A-Za-z0-9]+))?/.exec(hash);
  if (m?.[1]) keadaan.sub = m[1];
  pilihSub(keadaan.sub);
  if (m?.[2] && keadaan.sub === 'kripto') bukaDetail(m[2].toUpperCase());
}

export function tutup() {
  clearInterval(pewaktu);
  pewaktu = null;
}

function pilihSub(sub) {
  keadaan.sub = sub;
  simpanLokal.tulis('pp:scr-sub', sub);
  if (sub !== 'kripto' && keadaan.detail) tutupDetail();
  history.replaceState(null, '', `#screener/${sub}${keadaan.detail ? '/' + keadaan.detail : ''}`);
  for (const b of document.querySelectorAll('#screener [data-sub]')) b.setAttribute('aria-selected', String(b.dataset.sub === sub));
  for (const k of ['kripto', 'saham', 'diskon', 'whale']) $(`#scr-${k}`).hidden = k !== sub;
  renderSub();
  muatSub(false);
  clearInterval(pewaktu);
  // Whale dimuat ulang tiap menit (sekaligus menjaga pemindai on-chain tetap jalan).
  pewaktu = setInterval(() => !document.hidden && muatSub(false), { kripto: 180_000, saham: 600_000, diskon: 900_000, whale: 60_000 }[sub]);
}

async function muatSub(paksa, { revisi = false, kodeRevisi = null } = {}) {
  const sub = keadaan.sub;
  const wadah = $(`#scr-${sub}`);
  wadah.classList.add('memuat');
  try {
    if (sub === 'kripto') {
      const [k, p] = await Promise.all([api('/api/screener/kripto'), api('/api/screener/pasar')]);
      keadaan.kripto = k;
      keadaan.pasar = p;
    } else if (sub === 'saham') {
      const q = [];
      if (paksa) q.push('segar=1');
      if (revisi) q.push('revisi=1');
      if (kodeRevisi) q.push(`kodeRevisi=${encodeURIComponent(kodeRevisi)}`);
      keadaan.saham = await api(`/api/screener/saham${q.length ? '?' + q.join('&') : ''}`);
    }
    else if (sub === 'diskon') {
      const f = keadaan.filterDiskon;
      [keadaan.diskon, keadaan.daftarLomba] = await Promise.all([
        api(`/api/screener/diskon?semesta=${encodeURIComponent(f.semesta)}${paksa ? '&segar=1' : ''}`),
        keadaan.daftarLomba ?? api('/api/lomba').catch(() => []),
      ]);
    }
    else {
      const [w, d] = await Promise.all([api('/api/whale'), api('/api/dompet')]);
      keadaan.whale = w;
      keadaan.dompet = d;
    }
    if (keadaan.sub === sub) renderSub();
    if (sub === 'kripto' && keadaan.detail) {
      const b = keadaan.kripto.baris.find((x) => x.simbol === keadaan.detail);
      if (b) $('#laci .laci-kepala')?.replaceWith(kepalaDetail(keadaan.detail, b));
    }
    const t = { kripto: keadaan.kripto, saham: keadaan.saham, diskon: keadaan.diskon, whale: keadaan.whale }[sub]?.waktu ?? Date.now();
    $('#scr-waktu').textContent = `diperbarui ${new Date(t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`;
  } catch (e) {
    if (keadaan.sub === sub) wadah.replaceChildren(el('p', { kelas: 'galat-kartu', teks: `Gagal memuat: ${e.message}` }));
  } finally {
    wadah.classList.remove('memuat');
  }
}

function renderSub() {
  if (keadaan.sub === 'kripto') renderKripto();
  else if (keadaan.sub === 'saham') renderSaham();
  else if (keadaan.sub === 'diskon') renderDiskon();
  else renderWhale();
}

// --- kripto: ringkasan pasar ------------------------------------------------------

const FNG_ID = {
  'Extreme Fear': 'Sangat takut',
  Fear: 'Takut',
  Neutral: 'Netral',
  Greed: 'Serakah',
  'Extreme Greed': 'Sangat serakah',
};

function renderRingkasanPasar() {
  const p = keadaan.pasar;
  if (!p) return el('div', { kelas: 'ubin-baris' });
  const fng = p.fng?.at(-1);
  const btc = p.derivatif?.find((d) => d.simbol === 'BTC');
  const etfBtc = p.etf?.btc?.harian ?? [];
  const tujuh = etfBtc.slice(-5).reduce((s, x) => s + x.nilai, 0); // 5 hari bursa ≈ seminggu
  return el(
    'div',
    { kelas: 'ubin-baris' },
    ubin('Kapitalisasi kripto', usd(p.kapitalisasi), el('span', { kelas: kelasArah(p.kapitalisasiUbah24), teks: `${persen(p.kapitalisasiUbah24)} 24 jam` })),
    ubin('Dominasi BTC', pctPolos(p.dominasiBtc), `ETH ${pctPolos(p.dominasiEth)}`),
    ubin(
      'Fear & Greed',
      fng ? `${fng.nilai}` : '–',
      fng ? `${FNG_ID[fng.label] ?? fng.label} · 30 hari:` : '',
      p.fng && spark(p.fng.map((x) => x.nilai), 110, 22),
    ),
    ubin('Open interest BTC', usd(btc?.oi), `funding ${funding(btc?.funding)} /8 jam`),
    ubin(
      'ETF BTC (hari bursa terakhir)',
      el('span', { kelas: kelasNilai(etfBtc.at(-1)?.nilai), teks: usdBertanda(etfBtc.at(-1)?.nilai) }),
      el('span', { kelas: kelasNilai(tujuh), teks: `5 hari bursa ${usdBertanda(tujuh)}` }),
    ),
  );
}

function renderEtf() {
  const p = keadaan.pasar;
  const aset = keadaan.etfAset;
  const e = p?.etf?.[aset];
  const kartu = el('section', { kelas: 'kartu' });
  const pilih = el(
    'div',
    { kelas: 'segmen kecil-seg', role: 'group', 'aria-label': 'Aset ETF' },
    ['btc', 'eth', 'sol'].map((a) =>
      el('button', { type: 'button', 'aria-pressed': String(a === aset), onclick: () => ((keadaan.etfAset = a), renderKripto()) }, a.toUpperCase()),
    ),
  );
  kartu.append(el('div', { kelas: 'kartu-kepala' }, el('h2', { teks: 'Aliran bersih ETF spot' }), pilih));
  if (!e?.harian?.length) {
    kartu.append(el('p', { kelas: 'kosong', teks: e?.galat ? `Gagal: ${e.galat}` : 'Belum ada data.' }));
    return kartu;
  }
  const total = e.harian.reduce((s, x) => s + x.nilai, 0);
  kartu.append(
    el(
      'div',
      { kelas: 'etf-ringkas' },
      el('span', {}, 'Terakhir ', el('b', { kelas: kelasNilai(e.harian.at(-1).nilai), teks: usdBertanda(e.harian.at(-1).nilai) })),
      el('span', {}, `${e.harian.length} hari bursa `, el('b', { kelas: kelasNilai(total), teks: usdBertanda(total) })),
    ),
  );
  const wadah = el('div', { kelas: 'grafik-etf' });
  kartu.append(wadah);
  requestAnimationFrame(() => {
    const g = buatGrafik(wadah, { timeScale: { borderVisible: false, timeVisible: false } });
    const s = g.addSeries(LC.HistogramSeries, { priceFormat: fmtUsdSkala, priceLineVisible: false, lastValueVisible: false });
    s.setData(e.harian.map((x) => ({ time: x.t + WIB, value: x.nilai, color: x.nilai >= 0 ? token('--naik') : token('--turun') })));
    g.timeScale().fitContent();
  });
  if (e.perEtf?.dana?.length) {
    const maks = Math.max(...e.perEtf.dana.map((d) => Math.abs(d.nilai)));
    kartu.append(
      el('h3', { kelas: 'sub-judul', teks: `Per ETF, ${new Date((e.perEtf.tanggal + WIB) * 1000).toISOString().slice(0, 10)} (The Block)` }),
      el(
        'div',
        { kelas: 'etf-dana' },
        e.perEtf.dana.slice(0, 8).map((d) =>
          el(
            'div',
            { kelas: 'etf-baris' },
            el('span', { kelas: 'etf-nama', teks: d.nama }),
            el('span', { kelas: 'etf-bar' }, el('span', { kelas: d.nilai >= 0 ? 'isi-naik' : 'isi-turun', style: `width:${(Math.abs(d.nilai) / maks) * 100}%` })),
            el('b', { kelas: kelasNilai(d.nilai), teks: usdBertanda(d.nilai) }),
          ),
        ),
      ),
    );
  }
  kartu.append(el('p', { kelas: 'catatan', teks: 'Hijau = dana masuk (permintaan beli dari institusi), merah = keluar. Sumber: CoinMarketCap & The Block.' }));
  return kartu;
}

// --- kripto: tabel -----------------------------------------------------------------

const PRESET_KRIPTO = [
  ['semua', 'Semua', 'Semua koin di luar stablecoin & token pembungkus'],
  ['kandidat', '★ Kandidat beli', 'Skor ≥ 70 tanpa sinyal risiko besar'],
  ['layak', 'Layak dipantau', 'Kandidat beli + layak dipantau'],
  ['momentum', 'Momentum', 'Tren naik atau tembus puncak 7 hari'],
  ['oversold', 'Oversold', 'RSI 4 jam < 30'],
  ['squeeze', 'Short squeeze', 'Funding negatif saat harga naik'],
  ['whale', 'Whale long', 'Whale Hyperliquid mayoritas long'],
  ['volume', 'Volume aktif', 'Volume 24 jam ≥ 10% kapitalisasi'],
  ['berisiko', '⚠ Berisiko', 'Skor ≤ 40'],
];

const punya = (b, ...kode) => b.sinyal.some((s) => kode.includes(s.kode) && s.bobot > 0);
const SARING_KRIPTO = {
  semua: () => true,
  kandidat: (b) => b.status === 'kandidat',
  layak: (b) => b.status === 'kandidat' || b.status === 'pantau',
  momentum: (b) => punya(b, 'tren', 'breakout'),
  oversold: (b) => punya(b, 'oversold'),
  squeeze: (b) => punya(b, 'squeeze'),
  whale: (b) => punya(b, 'whale'),
  volume: (b) => punya(b, 'vol'),
  berisiko: (b) => b.status === 'berisiko',
};

const KOLOM_KRIPTO = [
  { kunci: 'status', label: 'Status', nilai: (b) => b.skor, tampil: (b) => chipStatus(b.status) },
  {
    kunci: 'koin',
    label: 'Koin',
    nilai: (b) => b.peringkat,
    kelas: 'kol-nama',
    tampil: (b) =>
      el(
        'span',
        { kelas: 'koin' },
        el('img', { src: b.gambar, alt: '', width: 18, height: 18, loading: 'lazy', referrerpolicy: 'no-referrer' }),
        el('span', {}, el('b', { teks: b.simbol }), el('small', { teks: `#${b.peringkat ?? '–'} ${b.nama}` })),
      ),
  },
  { kunci: 'harga', label: 'Harga', kelas: 'angka', nilai: (b) => b.harga, tampil: (b) => hargaUsd(b.harga) },
  ...[
    ['p1h', '1j'],
    ['p24h', '24j'],
    ['p7d', '7h'],
    ['p30d', '30h'],
  ].map(([k, label]) => ({ kunci: k, label, kelas: 'angka', nilai: (b) => b[k], tampil: (b) => el('span', { kelas: kelasArah(b[k]), teks: persen(b[k], false) }) })),
  { kunci: 'spark', label: '7 hari', tampil: (b) => spark(b.spark) },
  { kunci: 'volMcap', label: 'Vol/Kap', kelas: 'angka', judul: 'Volume 24 jam ÷ kapitalisasi pasar', nilai: (b) => b.volMcap, tampil: (b) => pctPolos(b.volMcap * 100, 0) },
  { kunci: 'rsi4j', label: 'RSI 4j', kelas: 'angka', nilai: (b) => b.rsi4j, tampil: (b) => el('span', { kelas: b.rsi4j < 30 ? 'naik' : b.rsi4j > 75 ? 'turun' : '', teks: b.rsi4j == null ? '–' : fmtAngka(b.rsi4j, 0) }) },
  { kunci: 'funding', label: 'Funding', kelas: 'angka', judul: 'Funding rata-rata tertimbang OI, % per 8 jam, bursa besar', nilai: (b) => b.funding, tampil: (b) => el('span', { kelas: b.funding < 0 ? 'naik' : b.funding > 0.03 ? 'turun' : '', teks: funding(b.funding) }) },
  { kunci: 'oi', label: 'OI', kelas: 'angka', judul: 'Open interest perpetual di bursa besar (USD)', nilai: (b) => b.oi, tampil: (b) => usd(b.oi) },
  { kunci: 'oiUbah24', label: 'OI Δ24j', kelas: 'angka', judul: 'Perubahan open interest 24 jam (Gate.io)', nilai: (b) => b.oiUbah24, tampil: (b) => el('span', { kelas: kelasArah(b.oiUbah24), teks: persen(b.oiUbah24, false) }) },
  { kunci: 'whale', label: 'Whale L/S', judul: 'Posisi whale Hyperliquid: long vs short (USD)', nilai: (b) => (b.whaleLong ?? 0) - (b.whaleShort ?? 0) || null, tampil: (b) => biasWhale(b.whaleLong, b.whaleShort) },
  {
    kunci: 'lokal',
    label: 'Bursa Indonesia',
    judul: 'Bursa kripto berizin di Indonesia yang mendaftarkan koin ini',
    nilai: (b) => b.lokal?.length ?? 0,
    tampil: (b) => chipBursa(b.lokal),
  },
  { kunci: 'skor', label: 'Skor', nilai: (b) => b.skor, tampil: (b) => batangSkor(b.skor) },
  { kunci: 'sinyal', label: 'Sinyal', kelas: 'kol-sinyal', tampil: (b) => el('span', { kelas: 'sinyal-daftar' }, b.sinyal.slice(0, 3).map(chipSinyal)) },
];

// Kolom keputusan (nama, status, skor, sinyal) di kiri; angka teknis di kanan dan boleh digulir.
function susun(kolom, urutan) {
  const peta = new Map(kolom.map((k) => [k.kunci, k]));
  return [...urutan.map((k) => peta.get(k)), ...kolom.filter((k) => !urutan.includes(k.kunci))];
}

function biasWhale(l, s) {
  if (!l && !s) return el('span', { kelas: 'redup', teks: '–' });
  const total = (l ?? 0) + (s ?? 0);
  const pl = ((l ?? 0) / total) * 100;
  return el(
    'span',
    { kelas: 'bias', title: `Long ${usd(l ?? 0)} · Short ${usd(s ?? 0)}` },
    el('span', { kelas: 'bias-bar' }, el('span', { kelas: 'bias-long', style: `width:${pl}%` })),
    el('small', { teks: `${fmtAngka(pl, 0)}% L` }),
  );
}

const KOLOM_KRIPTO_TAMPIL = susun(KOLOM_KRIPTO, ['koin', 'status', 'skor', 'sinyal']);

function renderKripto() {
  const wadah = $('#scr-kripto');
  hapusGrafik(wadah);
  const d = keadaan.kripto;
  if (!d) {
    wadah.replaceChildren(el('p', { kelas: 'kosong', teks: 'Memuat data pasar kripto…' }));
    return;
  }
  const f = keadaan.filterKripto;
  const cari = f.cari.trim().toLowerCase();
  let baris = d.baris.filter((b) => SARING_KRIPTO[f.preset](b) && lolosBursa(b, f.bursa) && (!cari || b.simbol.toLowerCase().includes(cari) || b.nama.toLowerCase().includes(cari)));
  baris = urutkan(baris, KOLOM_KRIPTO, keadaan.urutKripto);
  const simpanFilter = () => simpanLokal.tulis('pp:scr-fk', f);

  const kartuTabel = el(
    'section',
    { kelas: 'kartu' },
    el('div', { kelas: 'kartu-kepala' }, el('h2', { teks: 'Screener kripto' }), el('span', { kelas: 'redup kecil', teks: `${baris.length} dari ${d.baris.length} koin · klik baris untuk detail derivatif, peta likuidasi & whale` })),
    filterBaris(f, PRESET_KRIPTO, (k) => ((f.preset = k), simpanFilter(), renderKripto()), [
      el(
        'label',
        { kelas: 'centang' },
        'Bisa dibeli di',
        el(
          'select',
          { 'aria-label': 'Bisa dibeli di bursa', onchange: (e) => ((f.bursa = e.target.value), simpanFilter(), renderKripto()) },
          [['semua', 'semua bursa'], ['lokal', 'bursa Indonesia mana pun'], ...Object.entries(BURSA)].map(([k, v]) => el('option', { value: k, selected: f.bursa === k, teks: v })),
        ),
      ),
      el(
        'form',
        {
          kelas: 'cari-tabel-form',
          onsubmit: (e) => {
            e.preventDefault();
            clearTimeout(renderKripto.t);
            renderKripto();
            const inp = $('#scr-kripto input[type=search]');
            if (inp) {
              inp.focus();
              const p = inp.value.length;
              inp.setSelectionRange?.(p, p);
            }
          },
        },
        el('input', {
          type: 'search',
          placeholder: 'Cari koin…',
          value: f.cari,
          'aria-label': 'Cari koin',
          oninput: (e) => {
            f.cari = e.target.value;
            clearTimeout(renderKripto.t);
            renderKripto.t = setTimeout(() => {
              renderKripto();
              const inp = $('#scr-kripto input[type=search]');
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
    ]),
    !d.oiSiap || !d.whaleSiap ? el('p', { kelas: 'catatan', teks: `Masih memuat di latar: ${[!d.oiSiap && 'perubahan OI', !d.whaleSiap && 'posisi whale'].filter(Boolean).join(' & ')} — muncul otomatis pada pembaruan berikutnya.` }) : null,
    tabel({
      kolom: KOLOM_KRIPTO_TAMPIL,
      baris,
      urut: keadaan.urutKripto,
      onUrut: (k) => (gantiUrut(keadaan.urutKripto, k), renderKripto()),
      onPilih: (b) => bukaDetail(b.simbol),
      pilihan: (b) => b.simbol === keadaan.detail,
    }),
    el(
      'p',
      { kelas: 'catatan' },
      'Skor = 50 + bobot sinyal (arahkan kursor ke sinyal untuk alasannya). ★ Kandidat beli: skor ≥ 70 tanpa sinyal risiko besar. Aturan lengkap di src/skor.js — ini penyaring berbasis aturan, keputusan tetap di tangan Anda.',
    ),
  );

  wadah.replaceChildren(renderRingkasanPasar(), el('div', { kelas: 'scr-grid-etf' }, renderEtf(), renderTeratas(d)), kartuTabel);
}

// Kartu ringkas: kandidat terbaik, diutamakan yang bisa langsung dibeli di bursa Indonesia.
function renderTeratas(d) {
  const atas = d.baris.filter((b) => b.status === 'kandidat').sort((a, b) => b.skor - a.skor);
  const diLokal = atas.filter((b) => b.lokal?.length);
  const daftar = (diLokal.length ? diLokal : atas).slice(0, 8);
  return el(
    'section',
    { kelas: 'kartu' },
    el('div', { kelas: 'kartu-kepala' }, el('h2', { teks: '★ Kandidat beli teratas' }), el('span', { kelas: 'redup kecil', teks: diLokal.length ? 'yang bisa dibeli di bursa Indonesia' : 'belum ada yang di bursa Indonesia' })),
    daftar.length
      ? el(
          'ol',
          { kelas: 'teratas' },
          daftar.map((b) =>
            el(
              'li',
              {},
              el(
                'button',
                { type: 'button', onclick: () => bukaDetail(b.simbol) },
                el('img', { src: b.gambar, alt: '', width: 20, height: 20, referrerpolicy: 'no-referrer' }),
                el('span', { kelas: 'teratas-nama' }, el('b', { teks: b.simbol }), el('small', { teks: b.sinyal.filter((s) => s.bobot > 0).slice(0, 2).map((s) => s.label).join(' · ') })),
                el('span', { kelas: 'teratas-kanan' }, batangSkor(b.skor), el('small', { kelas: kelasArah(b.p7d), teks: `${persen(b.p7d)} 7h` })),
              ),
            ),
          ),
        )
      : el('p', { kelas: 'kosong', teks: 'Saat ini tidak ada koin yang memenuhi syarat kandidat beli.' }),
  );
}

// --- kripto: laci detail --------------------------------------------------------------

async function bukaDetail(simbol, { diam = false } = {}) {
  keadaan.detail = simbol;
  history.replaceState(null, '', `#screener/kripto/${simbol}`);
  const laci = $('#laci');
  laci.hidden = false;
  document.body.classList.add('laci-buka');
  const b = keadaan.kripto?.baris.find((x) => x.simbol === simbol);
  if (!diam) {
    hapusGrafik(laci);
    laci.replaceChildren(kepalaDetail(simbol, b), el('p', { kelas: 'kosong', teks: 'Memuat derivatif, peta likuidasi & posisi whale…' }));
  }
  for (const tr of document.querySelectorAll('#scr-kripto tbody tr')) tr.removeAttribute('aria-selected');
  try {
    const d = await api(`/api/kripto/detail?simbol=${encodeURIComponent(simbol)}`);
    if (keadaan.detail !== simbol) return;
    // Tabel mungkin baru selesai dimuat selama menunggu (mis. laci dibuka dari tautan).
    const bKini = keadaan.kripto?.baris.find((x) => x.simbol === simbol) ?? b;
    hapusGrafik(laci);
    laci.replaceChildren(kepalaDetail(simbol, bKini), ...isiDetail(d, bKini));
    laci.querySelector('.laci-tutup')?.focus({ preventScroll: true });
  } catch (e) {
    if (keadaan.detail === simbol) laci.append(el('p', { kelas: 'galat-kartu', teks: `Gagal memuat detail: ${e.message}` }));
  }
}

function tutupDetail() {
  keadaan.detail = null;
  hapusGrafik($('#laci'));
  $('#laci').hidden = true;
  document.body.classList.remove('laci-buka');
  history.replaceState(null, '', `#screener/${keadaan.sub}`);
}

function kepalaDetail(simbol, b) {
  // Grafik USDT (Binance/Gate) untuk koin yang ada di sana; koin dari tab Whale yang tidak ada di tabel
  // tetap dicoba — server yang memastikan tersedia.
  const global = b ? b.global : true;
  const buka = (id) => window.dispatchEvent(new CustomEvent('pp:buka', { detail: { id } }));
  return el(
    'div',
    { kelas: 'laci-kepala' },
    b?.gambar && el('img', { src: b.gambar, alt: '', width: 28, height: 28, referrerpolicy: 'no-referrer' }),
    el(
      'div',
      {},
      el('h2', { teks: `${simbol}${b ? ' · ' + b.nama : ''}` }),
      b && el('div', { kelas: 'redup kecil' }, `${hargaUsd(b.harga)} `, el('span', { kelas: kelasArah(b.p24h), teks: `${persen(b.p24h)} 24j` }), ' · ', chipBursa(b.lokal)),
    ),
    el('span', { kelas: 'spasi' }),
    b && chipStatus(b.status),
    global && el('button', { type: 'button', kelas: 'tombol-teks', title: `Grafik ${simbol}/USDT (${b?.global === 'gate' ? 'Gate.io' : 'Binance'})`, onclick: () => buka(`global:${simbol}`) }, 'Grafik & alert'),
    global && el('button', { type: 'button', kelas: 'tombol-teks', onclick: (e) => tambahPantau('global', simbol, e.currentTarget) }, '+ Daftar pantau'),
    el('button', { type: 'button', kelas: 'tombol-teks laci-tutup', 'aria-label': 'Tutup detail', onclick: tutupDetail }, '✕'),
  );
}

async function tambahPantau(pasar, kode, tombol) {
  try {
    const r = await api('/api/watchlist', { method: 'POST', body: { pasar, kode } });
    window.dispatchEvent(new CustomEvent('pp:watchlist', { detail: r }));
    if (tombol) tombol.textContent = '✓ Dipantau';
  } catch (e) {
    if (tombol) tombol.textContent = e.message.includes('Sudah') ? '✓ Sudah dipantau' : 'Gagal';
  }
}

function isiDetail(d, b) {
  const bagian = [];
  if (b?.sinyal.length) {
    bagian.push(
      el(
        'section',
        { kelas: 'laci-bagian' },
        el('h3', { teks: `Kenapa skornya ${b.skor}` }),
        el(
          'ul',
          { kelas: 'alasan' },
          b.sinyal.map((s) => el('li', {}, chipSinyal(s), el('span', { kelas: 'redup', teks: ` ${s.ket}` }), el('b', { kelas: kelasNilai(s.bobot), teks: ` ${s.bobot > 0 ? '+' : ''}${s.bobot}` }))),
        ),
      ),
    );
  }
  const g = d.gate;
  bagian.push(
    el(
      'div',
      { kelas: 'ubin-baris ubin-kecil' },
      ubin('Open interest (bursa besar)', usd(d.oi), g?.oiUbah24 != null ? el('span', { kelas: kelasArah(g.oiUbah24), teks: `${persen(g.oiUbah24)} 24j (Gate)` }) : ''),
      ubin('Funding rata-rata', el('span', { kelas: d.funding < 0 ? 'naik' : d.funding > 0.03 ? 'turun' : '', teks: funding(d.funding) }), d.funding != null ? `≈ ${fmtAngka(d.funding * 3 * 365, 1)}%/tahun` : 'tidak ada perpetual'),
      g && ubin('Likuidasi 24j (Gate)', el('span', {}, el('span', { kelas: 'turun', teks: `L ${usd(g.likLong24)}` }), ' · ', el('span', { kelas: 'naik', teks: `S ${usd(g.likShort24)}` }))),
      g && ubin('Long/short akun', angka2(g.seri.at(-1)?.lsrAkun), `top trader ${angka2(g.seri.at(-1)?.lsrTop)}`),
    ),
  );

  if (g) {
    const wadah = el('div', { kelas: 'grafik-detail' });
    const legenda = el('div', { kelas: 'legenda' });
    bagian.push(
      el(
        'section',
        { kelas: 'laci-bagian' },
        el('h3', { teks: 'Harga + SMA 100/200 + S/R channel, open interest, long/short & likuidasi — per jam (Gate.io)' }),
        el('div', { kelas: 'grafik-bungkus' }, wadah, legenda),
        el('p', { kelas: 'catatan', teks: 'Pita amber = resisten, violet = support, abu-abu = harga di dalam kanal (Support Resistance Channels © LonesomeTheBlue, MPL 2.0). OI naik bersama harga = uang baru ikut tren. Rasio long/short > 1 = lebih banyak akun long. Batang hijau = short terlikuidasi (harga didorong naik), merah = long terlikuidasi.' }),
      ),
    );
    requestAnimationFrame(() => grafikDerivatif(wadah, legenda, g));
  }

  bagian.push(petaLikuidasiBagian(d, b));

  if (d.bursa.length) {
    const maksOi = Math.max(...d.bursa.map((x) => x.oi));
    bagian.push(
      el(
        'section',
        { kelas: 'laci-bagian' },
        el('h3', { teks: 'Per bursa' }),
        tabel({
          kolom: [
            { kunci: 'bursa', label: 'Bursa', tampil: (x) => el('span', {}, el('b', { teks: x.bursa }), ' ', el('small', { kelas: 'redup', teks: x.simbol })) },
            { kunci: 'oi', label: 'Open interest', tampil: (x) => el('span', { kelas: 'oi-sel' }, el('span', { kelas: 'oi-bar', style: `width:${(x.oi / maksOi) * 100}%` }), usd(x.oi)) },
            { kunci: 'funding', label: 'Funding /8j', kelas: 'angka', tampil: (x) => el('span', { kelas: x.funding < 0 ? 'naik' : x.funding > 0.03 ? 'turun' : '', teks: funding(x.funding) }) },
            { kunci: 'volume', label: 'Volume 24j', kelas: 'angka', tampil: (x) => usd(x.volume) },
          ],
          baris: d.bursa,
          urut: {},
        }),
      ),
    );
  }

  bagian.push(
    el(
      'section',
      { kelas: 'laci-bagian' },
      el('h3', { teks: 'Posisi whale Hyperliquid' }),
      d.whale == null
        ? el('p', { kelas: 'kosong', teks: 'Data whale masih dimuat di latar.' })
        : d.whale.length
          ? tabelPosisi(d.whale, { whale: false, koin: false })
          : el('p', { kelas: 'kosong', teks: 'Tidak ada whale yang dipantau memegang posisi di koin ini.' }),
    ),
  );
  return bagian;
}

function grafikDerivatif(wadah, legenda, gate) {
  const seri = gate.seri;
  const g = buatGrafik(wadah);
  const t = (x) => x.t + WIB;
  const fmtHarga = { type: 'custom', formatter: (v) => hargaUsd(v), minMove: 1e-8 };
  const garis = { lineWidth: 1, priceLineVisible: false, lastValueVisible: false, priceFormat: fmtHarga };
  // Panel harga: candle per jam + SMA 100/200 + Support Resistance Channels (sama dengan grafik dasbor).
  const harga_ = g.addSeries(LC.CandlestickSeries, {
    upColor: 'rgba(0,0,0,0)', borderUpColor: token('--naik'), wickUpColor: token('--naik'),
    downColor: token('--turun'), borderDownColor: token('--turun'), wickDownColor: token('--turun'),
    priceFormat: fmtHarga,
  });
  const sma100 = g.addSeries(LC.LineSeries, { ...garis, color: token('--s3') });
  const sma200 = g.addSeries(LC.LineSeries, { ...garis, color: token('--teks') });
  harga_.attachPrimitive(new PitaSR(gate.sr));
  harga_.priceScale().applyOptions({ scaleMargins: { top: 0.28, bottom: 0.05 } }); // ruang untuk legenda 3 baris
  const oi = g.addSeries(LC.AreaSeries, { lineColor: token('--s1'), topColor: token('--s1') + '55', bottomColor: token('--s1') + '08', lineWidth: 2, priceLineVisible: false, priceFormat: fmtUsdSkala }, 1);
  const akun = g.addSeries(LC.LineSeries, { color: token('--s2'), lineWidth: 2, priceLineVisible: false, lastValueVisible: false, priceFormat: { type: 'custom', formatter: (v) => fmtAngka(v, 2), minMove: 0.01 } }, 2);
  // Ukuran yang sama untuk dua kelompok: warna sama, top trader putus-putus.
  const top = g.addSeries(LC.LineSeries, { color: token('--s2'), lineWidth: 2, lineStyle: LC.LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false, priceFormat: { type: 'custom', formatter: (v) => fmtAngka(v, 2), minMove: 0.01 } }, 2);
  akun.createPriceLine({ price: 1, color: token('--teks-3'), lineWidth: 1, lineStyle: LC.LineStyle.Dashed, axisLabelVisible: false });
  // Dua seri pada skala yang sama: short terlikuidasi di atas nol, long di bawah nol.
  const likShort = g.addSeries(LC.HistogramSeries, { color: token('--naik'), priceLineVisible: false, lastValueVisible: false, priceFormat: fmtUsdSkala }, 3);
  const likLong = g.addSeries(LC.HistogramSeries, { color: token('--turun'), priceLineVisible: false, lastValueVisible: false, priceFormat: fmtUsdSkala }, 3);

  harga_.setData(gate.candle.map((c) => ({ time: t(c), open: c.o, high: c.h, low: c.l, close: c.c })));
  const titik = (arr) => gate.candle.flatMap((c, i) => (arr[i] == null ? [] : [{ time: t(c), value: arr[i] }]));
  sma100.setData(titik(gate.sma100));
  sma200.setData(titik(gate.sma200));
  oi.setData(seri.filter((x) => x.oi != null).map((x) => ({ time: t(x), value: x.oi })));
  akun.setData(seri.filter((x) => x.lsrAkun != null).map((x) => ({ time: t(x), value: x.lsrAkun })));
  top.setData(seri.filter((x) => x.lsrTop != null).map((x) => ({ time: t(x), value: x.lsrTop })));
  likShort.setData(seri.map((x) => ({ time: t(x), value: x.likShort ?? 0 })));
  likLong.setData(seri.map((x) => ({ time: t(x), value: -(x.likLong ?? 0) })));
  const panel = g.panes();
  panel[0].setStretchFactor(4.5);
  panel[1].setStretchFactor(2);
  panel[2].setStretchFactor(1.6);
  panel[3].setStretchFactor(1.6);
  // Tampilkan rentang statistik (± 8 hari); candle lebih panjang hanya untuk SMA & S/R.
  if (seri.length) g.timeScale().setVisibleRange({ from: t(seri[0]), to: t(seri.at(-1)) });
  else g.timeScale().fitContent();

  const perWaktu = new Map(seri.map((x) => [t(x), x]));
  const candlePerWaktu = new Map(gate.candle.map((c, i) => [t(c), i]));
  const kunci = (warna, label, v) => el('span', { kelas: 'lg-kunci' }, el('span', { kelas: `kunci-garis ${warna}` }), `${label} `, el('b', { teks: v }));
  const tulis = (p) => {
    const waktu = p?.time ?? t(gate.candle.at(-1) ?? seri.at(-1));
    const i = candlePerWaktu.get(waktu) ?? gate.candle.length - 1;
    const c = gate.candle[i];
    const x = perWaktu.get(waktu) ?? {}; // statistik hanya ± 200 jam terakhir
    if (!c) return;
    const iso = new Date(t(c) * 1000).toISOString();
    const { resisten, support, di } = srTerdekat(gate.sr ?? [], c.c);
    const rentang = (k) => (k.atas === k.bawah ? hargaUsd(k.atas) : `${hargaUsd(k.bawah)}–${hargaUsd(k.atas)}`);
    legenda.replaceChildren(
      el('div', { kelas: 'lg-baris' }, el('span', { teks: `${iso.slice(0, 10)} ${iso.slice(11, 16)} WIB` }), el('span', {}, 'C ', el('b', { teks: hargaUsd(c.c) })), kunci('s3', 'SMA 100', hargaUsd(gate.sma100[i])), kunci('n1', 'SMA 200', hargaUsd(gate.sma200[i]))),
      gate.sr?.length
        ? el(
            'div',
            { kelas: 'lg-baris' },
            'S/R',
            di && el('span', {}, el('span', { kelas: 'kunci-sr kanal' }), 'di kanal ', el('b', { teks: rentang(di) })),
            resisten && el('span', {}, el('span', { kelas: 'kunci-sr res' }), 'resisten ', el('b', { teks: rentang(resisten) })),
            support && el('span', {}, el('span', { kelas: 'kunci-sr sup' }), 'support ', el('b', { teks: rentang(support) })),
          )
        : null,
      el(
        'div',
        { kelas: 'lg-baris' },
        kunci('s1', 'OI', usd(x.oi)),
        kunci('s2', 'L/S akun', angka2(x.lsrAkun)),
        kunci('s2 putus', 'top', angka2(x.lsrTop)),
        el('span', {}, 'Lik. ', el('b', { kelas: 'turun', teks: `L ${usd(x.likLong)}` }), ' ', el('b', { kelas: 'naik', teks: `S ${usd(x.likShort)}` })),
      ),
    );
  };
  g.subscribeCrosshairMove(tulis);
  tulis();
}

// Peta likuidasi: SVG batang per rentang harga. Long (bawah harga) merah, short (atas) hijau.
function petaLikuidasiBagian(d, b) {
  const sek = el('section', { kelas: 'laci-bagian' }, el('h3', { teks: 'Peta likuidasi (perkiraan)' }));
  const p = d.peta;
  if (!p) {
    sek.append(el('p', { kelas: 'kosong', teks: 'Tidak tersedia: koin ini tidak punya kontrak perpetual di Gate.io.' }));
    return sek;
  }
  const hg = (v) => hargaUsd(v);
  sek.append(
    el(
      'div',
      { kelas: 'ubin-baris ubin-kecil' },
      ubin('Klaster long terbesar', p.klasterLong ? `${hg(p.klasterLong.bawah)}–${hg(p.klasterLong.atas)}` : '–', p.klasterLong ? el('span', { kelas: 'turun', teks: `${usd(p.klasterLong.long)} · ${persen(((p.klasterLong.atas - p.hargaKini) / p.hargaKini) * 100, false)} dari harga` }) : ''),
      ubin('Klaster short terbesar', p.klasterShort ? `${hg(p.klasterShort.bawah)}–${hg(p.klasterShort.atas)}` : '–', p.klasterShort ? el('span', { kelas: 'naik', teks: `${usd(p.klasterShort.short)} · +${fmtAngka(((p.klasterShort.bawah - p.hargaKini) / p.hargaKini) * 100, 2)}% dari harga` }) : ''),
      ubin('Total ±12% dari harga', el('span', {}, el('span', { kelas: 'turun', teks: `L ${usd(p.totalLong)}` }), ' · ', el('span', { kelas: 'naik', teks: `S ${usd(p.totalShort)}` }))),
    ),
  );
  sek.append(svgPeta(p, d.whale ?? []));
  sek.append(
    el('p', {
      kelas: 'catatan',
      teks:
        `Model: posisi dari kenaikan OI ${p.jamModel} jam terakhir (Gate.io, diskalakan ×${fmtAngka(p.skala, 1)} ke OI semua bursa besar), dibagi long/short menurut rasio taker, ` +
        'leverage 5–100×; posisi dianggap hilang kalau harganya sudah tersentuh. Klaster besar sering menarik harga (likuiditas yang diburu). ' +
        'Titik ▲▼ = harga likuidasi nyata posisi whale Hyperliquid.',
    }),
  );
  return sek;
}

function svgPeta(p, whalePos) {
  const ns = 'http://www.w3.org/2000/svg';
  const L = 640;
  const T = 220;
  const kiri = 8;
  const kanan = 8;
  const atasPad = 16;
  const bawahPad = 26;
  const maks = Math.max(...p.bin.map((x) => Math.max(x.long, x.short)), 1);
  const bawahH = p.bin[0].bawah;
  const atasH = p.bin.at(-1).atas;
  const x = (h) => kiri + ((h - bawahH) / (atasH - bawahH)) * (L - kiri - kanan);
  const y = (v) => T - bawahPad - (v / maks) * (T - bawahPad - atasPad);
  const lebarBin = x(p.bin[0].atas) - x(p.bin[0].bawah);

  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${L} ${T}`);
  svg.setAttribute('class', 'peta-lik');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `Peta likuidasi: klaster long ${p.klasterLong ? usd(p.klasterLong.long) : '-'}, klaster short ${p.klasterShort ? usd(p.klasterShort.short) : '-'}`);
  const buat = (tag, atr) => {
    const e = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(atr)) e.setAttribute(k, v);
    return e;
  };
  svg.append(buat('line', { x1: kiri, x2: L - kanan, y1: T - bawahPad, y2: T - bawahPad, class: 'sumbu' }));

  const tip = el('div', { kelas: 'tip', hidden: true });
  p.bin.forEach((bn) => {
    const v = bn.long || bn.short;
    const sisi = bn.long ? 'long' : 'short';
    const g = buat('g', { class: 'bin' });
    // Area sentuh selebar bin penuh, bukan hanya batangnya.
    g.append(buat('rect', { x: x(bn.bawah), y: atasPad, width: lebarBin, height: T - bawahPad - atasPad, class: 'sentuh' }));
    if (v > 0) {
      const tinggi = Math.max(1, T - bawahPad - y(v));
      g.append(buat('rect', { x: x(bn.bawah) + 1, y: T - bawahPad - tinggi, width: Math.max(1, lebarBin - 2), height: tinggi, rx: 2, class: `batang-${sisi}` }));
    }
    g.addEventListener('pointerenter', () => {
      tip.hidden = false;
      tip.replaceChildren(
        el('b', { teks: `${hargaUsd(bn.bawah)} – ${hargaUsd(bn.atas)}` }),
        el('div', { kelas: bn.long ? 'turun' : 'naik', teks: bn.long ? `Long terlikuidasi di sini: ${usd(bn.long)}` : bn.short ? `Short terlikuidasi di sini: ${usd(bn.short)}` : 'Tidak ada tumpukan' }),
        el('div', { kelas: 'redup', teks: bn.long ? `Kumulatif long sampai harga ini: ${usd(bn.kumLong)}` : bn.short ? `Kumulatif short sampai harga ini: ${usd(bn.kumShort)}` : '' }),
      );
      const kiriPx = ((x(bn.bawah) + lebarBin / 2) / L) * 100;
      tip.style.left = `${Math.min(80, Math.max(2, kiriPx - 10))}%`;
    });
    g.addEventListener('pointerleave', () => (tip.hidden = true));
    svg.append(g);
  });

  // Harga kini
  const xh = x(p.hargaKini);
  svg.append(buat('line', { x1: xh, x2: xh, y1: atasPad - 6, y2: T - bawahPad, class: 'garis-harga' }));
  const lbl = buat('text', { x: xh, y: atasPad - 8, class: 'label-harga', 'text-anchor': 'middle' });
  lbl.textContent = `Harga ${hargaUsd(p.hargaKini)}`;
  svg.append(lbl);

  // Label sumbu harga: kiri, tengah-kiri, tengah-kanan, kanan
  for (const f of [0, 0.25, 0.75, 1]) {
    const h = bawahH + (atasH - bawahH) * f;
    const tx = buat('text', { x: x(h), y: T - 8, class: 'label-sumbu', 'text-anchor': f === 0 ? 'start' : f === 1 ? 'end' : 'middle' });
    tx.textContent = hargaUsd(h);
    svg.append(tx);
  }

  // Harga likuidasi nyata whale Hyperliquid
  for (const w of whalePos) {
    if (!w.likuidasi || w.likuidasi < bawahH || w.likuidasi > atasH) continue;
    const t = buat('text', { x: x(w.likuidasi), y: T - bawahPad + 11, class: `whale-${w.sisi}`, 'text-anchor': 'middle' });
    t.textContent = w.sisi === 'long' ? '▲' : '▼';
    const judul = buat('title', {});
    judul.textContent = `Whale ${w.sisi} ${usd(w.nilai)} (${w.leverage}×) likuidasi di ${hargaUsd(w.likuidasi)}`;
    t.append(judul);
    svg.append(t);
  }

  return el(
    'div',
    { kelas: 'peta-bungkus' },
    el('div', { kelas: 'legenda-statis' }, el('span', { kelas: 'kunci-kotak turun-bg' }), 'Long terlikuidasi bila harga turun ke sini', el('span', { kelas: 'kunci-kotak naik-bg' }), 'Short terlikuidasi bila harga naik ke sini'),
    svg,
    tip,
  );
}

// --- saham IDX --------------------------------------------------------------------

const PRESET_SAHAM = [
  ['semua', 'Semua', 'Semua saham (kecuali kurang likuid, kalau tidak dicentang)'],
  ['sniper', '★ Sniper Pocket Pivot (WR 64%)', 'Pendekatan 1: 5 Filter Jurnal + Pocket Pivot / Breakout + Scale-Out 50/50'],
  ['trend_rider', '★ 5-Jurnal Trend Rider (PF 2,09)', 'Pendekatan 2: Lolos 4 Filter Jurnal Lengkap (Dual Momentum, FIP, ≥84% 52W, Vol Tenang)'],
  ['macd_pullback', '★ MACD & Pullback Uptrend', 'Pendekatan 3: 5 Filter Jurnal + MACD Bullish Turn / Pullback MA20'],
  ['bottom_reversal', '★ Bottom Reversal (MA5/10 & MACD)', 'Pendekatan 4: Pantulan Dasar + Golden Cross MA5/10 + Reclaim/Uji MA20 + Histogram MACD Naik 4 Hari (WR 66% · PF 1,28)'],
  ['kandidat', '★ Kandidat beli', 'Skor ≥ 70 tanpa sinyal risiko besar'],
  ['layak', 'Layak dipantau', 'Kandidat beli + layak dipantau'],
  ['uptrend', 'Uptrend', 'Harga > MA50 > MA200'],
  ['breakout', 'Dekat puncak 52 mg', 'Dalam 3% dari tertinggi setahun'],
  ['oversold', 'Oversold', 'RSI 14 harian < 30'],
  ['murah', 'Valuasi murah', 'PER < 10 dan PBV < 1,5'],
  ['dividen', 'Dividen tinggi', 'Imbal hasil ≥ 6%'],
  ['akumulasi', 'Volume melonjak', 'Volume ≥ 2× rata-rata dan harga naik'],
  ['berisiko', '⚠ Berisiko', 'Skor ≤ 40'],
];
const SARING_SAHAM = {
  semua: () => true,
  sniper: (b) => Array.isArray(b.pendekatan) && b.pendekatan.includes('sniper'),
  trend_rider: (b) => Array.isArray(b.pendekatan) && b.pendekatan.includes('trend_rider'),
  macd_pullback: (b) => Array.isArray(b.pendekatan) && b.pendekatan.includes('macd_pullback'),
  bottom_reversal: (b) => Array.isArray(b.pendekatan) && b.pendekatan.includes('bottom_reversal'),
  kandidat: (b) => b.status === 'kandidat',
  layak: (b) => b.status === 'kandidat' || b.status === 'pantau',
  uptrend: (b) => punya(b, 'uptrend'),
  breakout: (b) => punya(b, 'breakout'),
  oversold: (b) => punya(b, 'oversold'),
  murah: (b) => punya(b, 'murah'),
  dividen: (b) => punya(b, 'dividen'),
  akumulasi: (b) => punya(b, 'akumulasi'),
  berisiko: (b) => b.status === 'berisiko',
};

const relatif = (a, b) => (a && b ? ((a - b) / b) * 100 : null);
const KOLOM_SAHAM = [
  { kunci: 'status', label: 'Status', nilai: (b) => b.skor, tampil: (b) => chipStatus(b.status) },
  { kunci: 'kode', label: 'Saham', kelas: 'kol-nama', nilai: (b) => b.kode, tampil: (b) => el('span', { kelas: 'koin' }, el('span', {}, el('b', { teks: b.kode }), el('small', { teks: b.nama }))) },
  { kunci: 'harga', label: 'Harga', kelas: 'angka', nilai: (b) => b.harga, tampil: (b) => harga(b.harga) },
  ...[
    ['ubah1h', '1H', 'Perubahan hari ini'],
    ['r1mg', '1Mg', '5 hari bursa'],
    ['r1b', '1B', '21 hari bursa'],
    ['r3b', '3B', '63 hari bursa'],
  ].map(([k, label, judul]) => ({ kunci: k, label, judul, kelas: 'angka', nilai: (b) => b[k], tampil: (b) => el('span', { kelas: kelasArah(b[k]), teks: persen(b[k], false) }) })),
  { kunci: 'spark', label: '3 bulan', tampil: (b) => spark(b.spark) },
  { kunci: 'rsi', label: 'RSI', kelas: 'angka', nilai: (b) => b.rsi, tampil: (b) => el('span', { kelas: b.rsi < 30 ? 'naik' : b.rsi > 75 ? 'turun' : '', teks: b.rsi == null ? '–' : fmtAngka(b.rsi, 0) }) },
  { kunci: 'ma50', label: 'vs MA50', kelas: 'angka', judul: 'Jarak harga dari rata-rata 50 hari', nilai: (b) => relatif(b.harga, b.ma50), tampil: (b) => el('span', { kelas: kelasArah(relatif(b.harga, b.ma50)), teks: persen(relatif(b.harga, b.ma50), false) }) },
  { kunci: 'ma200', label: 'vs MA200', kelas: 'angka', judul: 'Jarak harga dari rata-rata 200 hari', nilai: (b) => relatif(b.harga, b.ma200), tampil: (b) => el('span', { kelas: kelasArah(relatif(b.harga, b.ma200)), teks: persen(relatif(b.harga, b.ma200), false) }) },
  { kunci: 'volRasio', label: 'Vol×', kelas: 'angka', judul: 'Volume hari ini ÷ rata-rata 3 bulan', nilai: (b) => b.volRasio, tampil: (b) => (b.volRasio == null ? '–' : fmtAngka(b.volRasio, 1) + '×') },
  { kunci: 'nilaiTransaksi', label: 'Nilai trx', kelas: 'angka', judul: 'Rata-rata nilai transaksi harian (3 bulan)', nilai: (b) => b.nilaiTransaksi, tampil: (b) => rp(b.nilaiTransaksi) },
  { kunci: 'per', label: 'PER', kelas: 'angka', nilai: (b) => b.per, tampil: (b) => (b.per == null ? '–' : fmtAngka(b.per, 1) + '×') },
  { kunci: 'pbv', label: 'PBV', kelas: 'angka', nilai: (b) => b.pbv, tampil: (b) => (b.pbv == null ? '–' : fmtAngka(b.pbv, 2) + '×') },
  { kunci: 'divYield', label: 'Div', kelas: 'angka', judul: 'Imbal hasil dividen', nilai: (b) => b.divYield, tampil: (b) => pctPolos(b.divYield) },
  { kunci: 'skor', label: 'Skor', nilai: (b) => b.skor, tampil: (b) => batangSkor(b.skor) },
  { kunci: 'sinyal', label: 'Sinyal', kelas: 'kol-sinyal', tampil: (b) => el('span', { kelas: 'sinyal-daftar' }, b.sinyal.slice(0, 3).map(chipSinyal)) },
  {
    kunci: 'aksi',
    label: '',
    tampil: (b) => el('button', { type: 'button', kelas: 'tombol-mini', title: 'Tambah ke daftar pantau', onclick: (e) => (e.stopPropagation(), tambahPantau('idx', b.kode, e.currentTarget)) }, '+ Pantau'),
  },
];

const KOLOM_SAHAM_TAMPIL = susun(KOLOM_SAHAM, ['kode', 'status', 'skor', 'sinyal']);

function renderTopPickSaham(d) {
  const picks = d.topPick ?? [];
  if (!picks.length) return null;
  const p = d.pasar;
  const rw = d.riwayatTopPick;
  const kandidatBaru = d.kandidatTerbaru ?? [];
  const barisRencana = (label, nilai, sub, kelas) =>
    el('div', { kelas: 'rencana-baris' }, el('span', { kelas: 'redup', teks: label }), el('b', { kelas, teks: nilai }), sub ? el('small', { kelas: 'redup', teks: sub }) : el('small'));

  return el(
    'section',
    { kelas: 'kartu' },
    el(
      'div',
      { kelas: 'kartu-kepala' },
      el('h2', { teks: '★ 2 Top Pick Terkunci & Strategi Eksekusi (Konsisten s.d. Target/SL)' }),
      el(
        'div',
        { kelas: 'form-baris' },
        el(
          'span',
          { kelas: 'redup kecil' },
          p?.ihsg
            ? `🔒 Acuan penutupan (${d.tanggalKeputusan ?? '–'}) · IHSG ${fmtAngka(p.ihsg, 0)} (${persen(p.ihsgVsSma50)} vs SMA 50)`
            : '🔒 Rencana dikunci sampai kena SL, TP/Trailing, atau kedaluwarsa 2 hari bursa',
        ),
        el(
          'button',
          {
            type: 'button',
            kelas: 'tombol-mini',
            title: 'Ganti pilihan terkunci dengan kandidat skor tertinggi dari candle penutupan terbaru',
            onclick: () => muatSub(true, { revisi: true }),
          },
          '🔄 Revisi ke Top Pick Penutupan Terbaru',
        ),
      ),
    ),
    p?.lemah
      ? el(
          'div',
          { kelas: 'peringatan', role: 'note' },
          el('b', { teks: '⚠ Mode Defensif (IHSG di bawah SMA 50): ' }),
          `IHSG saat ini ${persen(p.ihsgVsSma50)} dari SMA 50. Rencana di bawah dikunci agar tidak berganti-ganti di tengah jalan. Bila masuk pada kandidat Relative Strength ini, gunakan maksimal 50% porsi normal dan patuhi Stop Loss + Trailing Stop.`,
        )
      : el(
          'div',
          { kelas: 'peringatan baik', role: 'note' },
          el('b', { teks: '✓ Pasar Mendukung (IHSG di atas SMA 50): ' }),
          'Rencana Top Pick di bawah dikunci dari penutupan harian dan dipantau terus sampai selesai (menyentuh SL, TP/Trailing, atau tidak terjemput dalam 2 hari bursa).',
        ),
    el(
      'div',
      { kelas: 'pilihan-grid' },
      picks.map((b, i) => {
        const st = b.strategiEksekusi ?? {};
        const ev = b.evaluasi ?? { status: 'menunggu', sisaHari: 2 };
        const hargaTampil = ev.hargaKini ?? b.harga;
        const tp1Acuan = b.tp1 ?? b.tp1ScaleOut ?? b.harga;
        const pctSl = (((b.sl - b.harga) / b.harga) * 100);
        const pctTp1 = (((tp1Acuan - b.harga) / b.harga) * 100);
        const pctTp2 = (((b.tp2 - b.harga) / b.harga) * 100);
        const statusTeks =
          ev.status === 'aktif'
            ? `✓ Aktif · Hari ke-${ev.hariDitahan}${ev.sudahTp1 ? ' (Sudah TP1 / Stop di BEP)' : ''}`
            : `⏳ Menunggu Area Beli (sisa ${ev.sisaHari ?? 2} hari bursa)`;
        const statusSub =
          ev.status === 'aktif'
            ? `Masuk ${harga(ev.hargaMasuk)} (${ev.tanggalMasuk}) · Hasil ${persen(ev.hasilBerjalanPct)} · Stop kini ${harga(Math.round(ev.stopKini))}`
            : `Dikunci dari penutupan ${b.tanggalKeputusan ?? '–'} · acuan ${harga(b.harga)}`;
        return el(
          'article',
          { kelas: 'kartu-saham' },
          el(
            'div',
            { kelas: 'kartu-saham-kepala' },
            el('span', { kelas: 'chip-status st-kandidat', teks: `#${i + 1} Top Pick` }),
            el('button', { type: 'button', kelas: 'kode-besar', title: 'Buka grafik', onclick: () => window.dispatchEvent(new CustomEvent('pp:buka', { detail: { id: b.id } })) }, b.kode),
            el('span', { kelas: `chip-status ${ev.status === 'aktif' ? 'st-kandidat' : 'st-pantau'}`, teks: ev.status === 'aktif' ? '🔒 Posisi Aktif' : `🔒 Dikunci ${b.tanggalKeputusan ?? ''}` }),
            el('span', { kelas: 'chip-setup', teks: b.pendekatanUtama?.nama ?? 'Tahan & Trailing 3 ATR' }),
            el('span', { kelas: 'spasi' }),
            batangSkor(b.skor),
          ),
          el('div', { kelas: 'redup kecil nama-saham', teks: `${b.nama} · Lolos ${b.jurnal?.jmlFilter ?? 3}/4 filter jurnal${b.jurnal?.dekat52w ? ' · dekat puncak 52W' : ''}` }),
          el(
            'div',
            { kelas: 'harga-baris' },
            el('b', { teks: harga(hargaTampil) }),
            el('span', { kelas: kelasArah(b.ubah1h), teks: persen(b.ubah1h) }),
            hargaTampil !== b.harga ? el('small', { kelas: 'redup', teks: `acuan rencana ${harga(b.harga)}` }) : null,
            spark(b.spark, 90, 22),
          ),
          ev.peringatan ? el('div', { kelas: 'peringatan baik', role: 'status', teks: `🔔 ${ev.peringatan}` }) : null,
          el(
            'div',
            { kelas: 'rencana' },
            barisRencana('Status rencana', statusTeks, statusSub, ev.status === 'aktif' ? kelasNilai(ev.hasilBerjalanPct) : ''),
            barisRencana('Strategi', st.gaya ?? 'Tahan & Trailing 3 ATR', `Uji Agu 2022–Okt 2026: WR ${st.winRateHistoris ?? '33,6%'} · PF ${st.pfHistoris ?? '1,35'} (${st.rataHistoris ?? '+1,0%'}/trade)`),
            barisRencana('Area beli (terkunci)', `${harga(b.areaBeli?.[0] ?? b.harga)}–${harga(b.areaBeli?.[1] ?? b.harga)}`, 'antre beli, jangan kejar gap >3%'),
            barisRencana('Stop loss awal', harga(b.sl), `${persen(pctSl, false)} dari harga acuan`, 'turun'),
            b.tp1ScaleOut ? barisRencana('TP1 Scale-Out (50%)', harga(b.tp1ScaleOut), `jual 50% & geser stop ke BEP ${harga(b.hargaBe)}`, 'naik') : null,
            barisRencana('Trailing stop', st.jarakTrailing ? `Tertinggi − ${harga(st.jarakTrailing)}` : 'Tertinggi − 3 ATR', '3 ATR di bawah puncak sejak beli (tidak pernah turun)'),
            barisRencana('Acuan target', `${harga(tp1Acuan)} / ${harga(b.tp2)}`, `+${fmtAngka(pctTp1, 1)}% / +${fmtAngka(pctTp2, 1)}%`, 'naik'),
            barisRencana('Risk / Reward', `1 : ${fmtAngka(b.rr ?? 1.8, 1)}`, `ATR ≈ ${fmtAngka(b.atrPct ?? 2.5, 1)}%/hari`),
          ),
          el(
            'div',
            { kelas: 'kapan-jual' },
            el('div', { kelas: 'kapan-jual-judul', teks: 'Langkah Eksekusi Harian' }),
            el('ol', {}, (st.langkah ?? []).map((l) => el('li', { teks: l }))),
          ),
          el('div', { kelas: 'sinyal-daftar' }, (b.sinyal ?? []).filter((s) => s.bobot > 0).slice(0, 4).map(chipSinyal)),
          el(
            'div',
            { kelas: 'form-baris' },
            el('button', { type: 'button', kelas: 'tombol-mini', onclick: () => window.dispatchEvent(new CustomEvent('pp:buka', { detail: { id: b.id } })) }, 'Grafik & alert'),
            el('button', { type: 'button', kelas: 'tombol-mini', onclick: (e) => tambahPantau('idx', b.kode, e.currentTarget) }, '+ Pantau'),
            el(
              'button',
              {
                type: 'button',
                kelas: 'tombol-mini',
                title: `Ganti ${b.kode} dengan kandidat terkuat berikutnya dari penutupan terbaru`,
                onclick: () => muatSub(false, { revisi: true, kodeRevisi: b.kode }),
              },
              '🔄 Ganti Pilihan',
            ),
          ),
        );
      }),
    ),
    kandidatBaru.length
      ? el(
          'div',
          { kelas: 'kandidat-terbaru-box', style: 'margin-top:0.85rem;padding:0.75rem 1rem;border:1px dashed var(--garis);border-radius:10px;background:var(--latar-2)' },
          el(
            'div',
            { kelas: 'kartu-kepala', style: 'margin-bottom:0.5rem' },
            el('b', { teks: `✨ Kandidat Cadangan Penutupan Terbaru (${d.tanggalKeputusan ?? '–'})` }),
            el('span', { kelas: 'redup kecil', teks: 'Kandidat skor tertinggi berikutnya di luar 2 Top Pick terkunci di atas' }),
          ),
          tabel({
            kolom: [
              { kunci: 'kode', label: 'Saham', tampil: (r) => el('span', {}, el('button', { type: 'button', kelas: 'tautan-kode', onclick: () => window.dispatchEvent(new CustomEvent('pp:buka', { detail: { id: r.id } })) }, r.kode), ' ', el('small', { kelas: 'redup', teks: r.nama })) },
              { kunci: 'skor', label: 'Skor', kelas: 'angka', tampil: (r) => batangSkor(r.skor) },
              { kunci: 'harga', label: 'Penutupan', kelas: 'angka', tampil: (r) => el('span', {}, harga(r.harga), ' ', el('small', { kelas: kelasArah(r.ubah1h), teks: persen(r.ubah1h) })) },
              { kunci: 'area', label: 'Area Beli', kelas: 'angka', tampil: (r) => (r.areaBeli ? `${harga(r.areaBeli[0])}–${harga(r.areaBeli[1])}` : '–') },
              { kunci: 'sl', label: 'Stop Loss', kelas: 'angka', tampil: (r) => el('span', { kelas: 'turun', teks: `${harga(r.sl)} (${persen(-r.risikoPct, false)})` }) },
              { kunci: 'tp', label: 'TP1 / TP2', kelas: 'angka', tampil: (r) => el('span', { kelas: 'naik', teks: `${harga(r.tp1ScaleOut ?? r.tp1)} / ${harga(r.tp2)}` }) },
              { kunci: 'aksi', label: '', tampil: (r) => el('button', { type: 'button', kelas: 'tombol-mini', onclick: (e) => tambahPantau('idx', r.kode, e.currentTarget) }, '+ Pantau') },
            ],
            baris: kandidatBaru,
            urut: {},
          }),
        )
      : null,
    rw?.daftar?.length
      ? el(
          'details',
          { kelas: 'rincian-minggu' },
          el(
            'summary',
            {
              teks: `Riwayat Top Pick Terkunci (${rw.selesai} selesai${rw.winRate != null ? ` · WR ${fmtAngka(rw.winRate * 100, 0)}%` : ''}${rw.kedaluwarsa ? ` · ${rw.kedaluwarsa} kedaluwarsa` : ''})`,
            },
          ),
          tabel({
            kolom: [
              { kunci: 'kode', label: 'Saham', tampil: (r) => el('b', { teks: r.kode }) },
              { kunci: 'putus', label: 'Dikunci', tampil: (r) => r.tanggalKeputusan ?? '–' },
              { kunci: 'status', label: 'Akhir', tampil: (r) => `${r.status} (${r.alasan ?? '–'})` },
              { kunci: 'masuk', label: 'Masuk', kelas: 'angka', tampil: (r) => (r.hargaMasuk ? `${harga(r.hargaMasuk)} (${r.tanggalMasuk})` : '–') },
              { kunci: 'keluar', label: 'Keluar', kelas: 'angka', tampil: (r) => (r.hargaKeluar ? `${harga(r.hargaKeluar)} (${r.tanggalKeluar})` : r.tanggalKeluar ?? '–') },
              { kunci: 'hasil', label: 'Hasil', kelas: 'angka', tampil: (r) => (r.hasilPct == null ? '–' : el('span', { kelas: kelasNilai(r.hasilPct), teks: persen(r.hasilPct) })) },
            ],
            baris: rw.daftar,
            urut: {},
          }),
        )
      : null,
  );
}

function renderSaham() {
  const wadah = $('#scr-saham');
  const d = keadaan.saham;
  if (!d) {
    wadah.replaceChildren(el('p', { kelas: 'kosong', teks: 'Memuat seluruh saham IDX…' }));
    return;
  }
  const f = keadaan.filterSaham;
  if (!SARING_SAHAM[f.preset]) f.preset = 'semua';
  const cari = f.cari.trim().toLowerCase();
  let baris = d.baris.filter(
    (b) => SARING_SAHAM[f.preset](b) && (f.illikuid || f.preset === 'bottom_reversal' || !punyaMinus(b, 'illikuid')) && (!cari || b.kode.toLowerCase().includes(cari) || b.nama.toLowerCase().includes(cari)),
  );
  baris = urutkan(baris, KOLOM_SAHAM, keadaan.urutSaham);
  const simpanFilter = () => simpanLokal.tulis('pp:scr-fs', f);
  const jumlah = (s) => d.baris.filter((b) => b.status === s && !punyaMinus(b, 'illikuid')).length;
  const jmlPendekatan = (k) => d.baris.filter((b) => Array.isArray(b.pendekatan) && b.pendekatan.includes(k) && (k === 'bottom_reversal' || f.illikuid || !punyaMinus(b, 'illikuid'))).length;

  wadah.replaceChildren(
    ...[
      el(
        'div',
        { kelas: 'ubin-baris' },
        ubin('★ Sniper Pocket Pivot', String(jmlPendekatan('sniper')), 'Uji Tahan: WR 28,9% · PF 0,91'),
        ubin('★ 5-Jurnal Trend Rider', String(jmlPendekatan('trend_rider')), 'Uji Tahan: WR 31,4% · PF 1,12 (lolos 4 filter)'),
        ubin('★ MACD & Pullback', String(jmlPendekatan('macd_pullback')), 'Uji Tahan: WR 30,4% · PF 0,99'),
        ubin('★ Bottom Reversal (MA5/10)', String(jmlPendekatan('bottom_reversal')), 'Uji Scale-Out: WR 66,0% · PF 1,28 (reclaim MA20)'),
        ubin('Kandidat beli', String(jumlah('kandidat')), 'saham likuid, skor ≥ 70'),
        ubin('Layak dipantau', String(jumlah('pantau')), 'skor 62–69'),
      ),
      renderTopPickSaham(d),
      el(
        'section',
        { kelas: 'kartu' },
        el('div', { kelas: 'kartu-kepala' }, el('h2', { teks: 'Screener saham IDX' }), el('span', { kelas: 'redup kecil', teks: `${baris.length} dari ${d.baris.length} emiten IDX · klik baris untuk grafik, fundamental & berita` })),
        filterBaris(f, PRESET_SAHAM, (k) => ((f.preset = k), simpanFilter(), renderSaham()), [
          el('label', { kelas: 'centang' }, el('input', { type: 'checkbox', checked: f.illikuid, onchange: (e) => ((f.illikuid = e.target.checked), simpanFilter(), renderSaham()) }), 'Sertakan yang kurang likuid'),
          el(
            'form',
            {
              kelas: 'cari-tabel-form',
              onsubmit: (e) => {
                e.preventDefault();
                clearTimeout(renderSaham.t);
                renderSaham();
                const inp = $('#scr-saham input[type=search]');
                if (inp) {
                  inp.focus();
                  const p = inp.value.length;
                  inp.setSelectionRange?.(p, p);
                }
              },
            },
            el('input', {
              type: 'search',
              placeholder: 'Cari kode/nama…',
              value: f.cari,
              'aria-label': 'Cari saham',
              oninput: (e) => {
                f.cari = e.target.value;
                clearTimeout(renderSaham.t);
                renderSaham.t = setTimeout(() => {
                  renderSaham();
                  const inp = $('#scr-saham input[type=search]');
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
        ]),
        tabel({
          kolom: KOLOM_SAHAM_TAMPIL,
          baris,
          urut: keadaan.urutSaham,
          onUrut: (k) => (gantiUrut(keadaan.urutSaham, k), renderSaham()),
          onPilih: (b) => window.dispatchEvent(new CustomEvent('pp:buka', { detail: { id: b.id } })),
        }),
        el('p', {
          kelas: 'catatan',
          teks: 'Data Yahoo Finance (bisa tertunda). Kurang likuid = rata-rata transaksi < Rp5 miliar/hari. Aliran dana asing (net buy/sell) tidak tersedia karena situs IDX memblokir akses otomatis.',
        }),
      ),
    ].filter(Boolean),
  );
}
const punyaMinus = (b, kode) => b.sinyal.some((s) => s.kode === kode);

// --- whale & dompet ------------------------------------------------------------------

const ARAH = {
  'masuk-bursa': ['→ Masuk bursa', 'turun', 'Aset dikirim ke bursa: sering tanda akan dijual'],
  'keluar-bursa': ['← Keluar bursa', 'naik', 'Aset ditarik dari bursa: sering tanda akumulasi/disimpan'],
  'antar-bursa': ['⇄ Antar bursa', '', 'Perpindahan internal bursa'],
  cetak: ['✚ Dicetak', 'naik', 'Stablecoin baru dicetak: "amunisi" beli baru masuk pasar'],
  'dari-penerbit': ['✚ Dari penerbit', 'naik', 'Stablecoin dikeluarkan dari treasury penerbit'],
  bakar: ['✖ Dibakar', 'turun', 'Stablecoin ditarik dari peredaran'],
  dompet: ['Dompet → dompet', '', 'Pengirim/penerima tidak dikenal'],
};

// opsi: whale = kolom pemilik, koin = kolom koin, pantau = tombol pantau dompet.
function tabelPosisi(posisi, { whale = true, koin = true, pantau = true } = {}) {
  return tabel({
    kolom: [
      whale && {
        kunci: 'alamat',
        label: 'Whale',
        tampil: (p) => el('span', { kelas: 'koin' }, el('span', {}, el('a', { href: `https://hypurrscan.io/address/${p.alamat}`, target: '_blank', rel: 'noopener noreferrer', teks: p.nama || alamatPendek(p.alamat), onclick: (e) => e.stopPropagation() }), el('small', { teks: `akun ${usd(p.nilaiAkun)} · bulan ini ${usdBertanda(p.pnlBulan)}` }))),
      },
      koin && { kunci: 'koin', label: 'Koin', tampil: (p) => el('b', { teks: p.koin }) },
      { kunci: 'sisi', label: 'Posisi', tampil: (p) => el('span', { kelas: `chip-sisi ${p.sisi}`, teks: p.sisi === 'long' ? 'LONG' : 'SHORT' }) },
      { kunci: 'nilai', label: 'Nilai', kelas: 'angka', tampil: (p) => usd(p.nilai) },
      { kunci: 'masuk', label: 'Harga masuk', kelas: 'angka', tampil: (p) => hargaUsd(p.masuk) },
      { kunci: 'likuidasi', label: 'Likuidasi', kelas: 'angka', tampil: (p) => hargaUsd(p.likuidasi) },
      { kunci: 'leverage', label: 'Lev', kelas: 'angka', tampil: (p) => (p.leverage ? `${p.leverage}×` : '–') },
      { kunci: 'pnl', label: 'PnL terbuka', kelas: 'angka', tampil: (p) => el('span', { kelas: kelasNilai(p.pnl), teks: usdBertanda(p.pnl) }) },
      pantau && {
        kunci: 'aksi',
        label: '',
        tampil: (p) => el('button', { type: 'button', kelas: 'tombol-mini', onclick: (e) => tambahDompet(p.alamat, p.nama, e.currentTarget) }, whale ? 'Pantau' : 'Pantau dompet'),
      },
    ].filter(Boolean),
    baris: posisi,
    urut: {},
  });
}

async function tambahDompet(alamat, nama, tombol) {
  try {
    await api('/api/dompet', { method: 'POST', body: { alamat, nama: nama || `Whale ${alamatPendek(alamat)}` } });
    if (tombol) tombol.textContent = '✓ Dipantau';
    keadaan.dompet = await api('/api/dompet');
    if (keadaan.sub === 'whale') renderDompet();
  } catch (e) {
    if (tombol) tombol.textContent = e.message.includes('sudah') ? '✓ Sudah' : 'Gagal';
  }
}

function renderWhale() {
  const wadah = $('#scr-whale');
  const w = keadaan.whale;
  if (!w) {
    wadah.replaceChildren(el('p', { kelas: 'kosong', teks: 'Memuat posisi whale…' }));
    return;
  }
  const bagian = [];
  if (!w.siap) bagian.push(el('p', { kelas: 'catatan', teks: 'Leaderboard Hyperliquid (± 40 MB) masih diunduh di latar; muncul otomatis dalam semenit.' }));
  else {
    const L = w.perKoin.reduce((s, k) => s + k.long, 0);
    const S = w.perKoin.reduce((s, k) => s + k.short, 0);
    bagian.push(
      el(
        'div',
        { kelas: 'ubin-baris' },
        ubin('Whale dipantau', String(w.jumlahWhale), 'akun Hyperliquid ≥ $1 jt yang aktif minggu ini'),
        ubin('Total long', el('span', { kelas: 'naik', teks: usd(L) })),
        ubin('Total short', el('span', { kelas: 'turun', teks: usd(S) })),
        ubin('Condong', L >= S ? el('span', { kelas: 'naik', teks: `${fmtAngka((L / (L + S)) * 100, 0)}% long` }) : el('span', { kelas: 'turun', teks: `${fmtAngka((S / (L + S)) * 100, 0)}% short` }), 'dari total nilai posisi'),
      ),
    );
    const maks = Math.max(...w.perKoin.map((k) => Math.max(k.long, k.short)), 1);
    bagian.push(
      el(
        'div',
        { kelas: 'scr-grid-whale' },
        el(
          'section',
          { kelas: 'kartu' },
          el('div', { kelas: 'kartu-kepala' }, el('h2', { teks: 'Condong whale per koin' }), el('span', { kelas: 'redup kecil', teks: 'klik koin untuk detail' })),
          el(
            'div',
            { kelas: 'condong' },
            el('div', { kelas: 'condong-kepala' }, el('span', { teks: 'Short' }), el('span', {}), el('span', { teks: 'Long' })),
            w.perKoin.slice(0, 20).map((k) =>
              el(
                'button',
                { type: 'button', kelas: 'condong-baris', title: `${k.koin}: long ${usd(k.long)} (${k.nLong} whale) · short ${usd(k.short)} (${k.nShort} whale)`, onclick: () => (pilihSub('kripto'), bukaDetail(k.koin)) },
                el('span', { kelas: 'condong-kiri' }, el('small', { teks: k.short ? usd(k.short) : '' }), el('span', { kelas: 'isi-turun', style: `width:${(k.short / maks) * 100}%` })),
                el('b', { teks: k.koin }),
                el('span', { kelas: 'condong-kanan' }, el('span', { kelas: 'isi-naik', style: `width:${(k.long / maks) * 100}%` }), el('small', { teks: k.long ? usd(k.long) : '' })),
              ),
            ),
          ),
        ),
        el(
          'section',
          { kelas: 'kartu' },
          el('div', { kelas: 'kartu-kepala' }, el('h2', { teks: 'Transfer besar on-chain' }), el('span', { kelas: 'redup kecil', teks: 'BTC ≥ 100 · USDT/USDC ≥ $1 jt' })),
          renderTransfer(w.transfer),
        ),
      ),
      kartuPegangan(w),
      el(
        'section',
        { kelas: 'kartu' },
        el('div', { kelas: 'kartu-kepala' }, el('h2', { teks: 'Posisi whale terbesar' }), el('span', { kelas: 'redup kecil', teks: `per ${jamMenit(w.waktu)}` })),
        tabelPosisi(w.posisiTerbesar),
      ),
    );
  }
  bagian.push(el('div', { id: 'dompet-wadah' }));
  wadah.replaceChildren(...bagian);
  renderDompet();
}

// Ringkasan per koin: arah bersih, nilai, harga masuk rata-rata vs harga sekarang, PnL gabungan.
function kartuPegangan(w) {
  const selisih = (masuk, harga) => (masuk && harga ? ((harga - masuk) / masuk) * 100 : null);
  const kolom = [
    { kunci: 'koin', label: 'Koin', tampil: (k) => el('b', { teks: k.koin }) },
    {
      kunci: 'arah',
      label: 'Arah bersih',
      tampil: (k) => {
        const total = k.long + k.short;
        const pctLong = total ? (k.long / total) * 100 : 0;
        return k.net >= 0
          ? el('span', { kelas: 'chip-sisi long', teks: `NET LONG ${fmtAngka(pctLong, 0)}%` })
          : el('span', { kelas: 'chip-sisi short', teks: `NET SHORT ${fmtAngka(100 - pctLong, 0)}%` });
      },
    },
    { kunci: 'net', label: 'Net', kelas: 'angka', tampil: (k) => el('span', { kelas: kelasNilai(k.net), teks: usdBertanda(k.net) }) },
    { kunci: 'long', label: 'Long', kelas: 'angka', tampil: (k) => (k.long ? `${usd(k.long)} · ${k.nLong}` : '–') },
    { kunci: 'short', label: 'Short', kelas: 'angka', tampil: (k) => (k.short ? `${usd(k.short)} · ${k.nShort}` : '–') },
    { kunci: 'masukLong', label: 'Masuk rata-rata long', kelas: 'angka', judul: 'Harga masuk rata-rata posisi long, tertimbang nilai posisi', tampil: (k) => (k.masukLong ? el('span', {}, hargaUsd(k.masukLong), el('small', { kelas: kelasNilai(selisih(k.masukLong, k.harga)), teks: ` ${pctTanda(selisih(k.masukLong, k.harga))}` })) : '–') },
    { kunci: 'masukShort', label: 'Masuk rata-rata short', kelas: 'angka', judul: 'Harga masuk rata-rata posisi short, tertimbang nilai posisi', tampil: (k) => (k.masukShort ? el('span', {}, hargaUsd(k.masukShort), el('small', { kelas: kelasNilai(-selisih(k.masukShort, k.harga)), teks: ` ${pctTanda(selisih(k.masukShort, k.harga))}` })) : '–') },
    { kunci: 'harga', label: 'Harga kini', kelas: 'angka', tampil: (k) => hargaUsd(k.harga) },
    { kunci: 'leverage', label: 'Lev rata-rata', kelas: 'angka', tampil: (k) => (k.leverage ? `${fmtAngka(k.leverage, 1)}×` : '–') },
    { kunci: 'pnl', label: 'PnL terbuka whale', kelas: 'angka', tampil: (k) => el('span', { kelas: kelasNilai(k.pnl), teks: usdBertanda(k.pnl) }) },
  ];
  return el(
    'section',
    { kelas: 'kartu' },
    el('div', { kelas: 'kartu-kepala' }, el('h2', { teks: 'Whale lagi pegang apa' }), el('span', { kelas: 'redup kecil', teks: `${w.jumlahWhale} akun terbesar Hyperliquid · angka di kolom Long/Short = nilai · jumlah whale · klik baris untuk detail koin` })),
    tabel({ kolom, baris: w.perKoin.slice(0, 25), urut: {}, onPilih: (k) => (pilihSub('kripto'), bukaDetail(k.koin)) }),
    el('p', { kelas: 'catatan', teks: 'Persentase kecil di kolom harga masuk = jarak harga sekarang dari harga masuk rata-rata (hijau = posisi itu sedang untung). Hanya posisi perpetual; saldo spot di Hyperliquid tidak dihitung karena harga token spot yang sepi tidak bisa diandalkan.' }),
  );
}
const pctTanda = (v) => (v == null ? '' : `${v > 0 ? '+' : ''}${fmtAngka(v, 1)}%`);

function renderTransfer(daftar) {
  if (!daftar?.length) return el('p', { kelas: 'kosong', teks: 'Memindai blok terbaru… transfer besar muncul di sini (pemindaian berjalan selama tab ini terbuka).' });
  return el(
    'ul',
    { kelas: 'transfer' },
    daftar.slice(0, 30).map((t) => {
      const [label, kelas, ket] = ARAH[t.arah] ?? ARAH.dompet;
      return el(
        'li',
        {},
        el('span', { kelas: `chip-arah ${kelas}`, title: ket, teks: label }),
        el(
          'span',
          { kelas: 'transfer-isi' },
          el('a', { href: t.tautan, target: '_blank', rel: 'noopener noreferrer' }, el('b', { teks: `${fmtAngka(t.jumlah, t.aset === 'BTC' ? 1 : 0)} ${t.aset}` }), ` (${usd(t.nilaiUsd)})`),
          el('small', { teks: `${t.labelDari || alamatPendek(t.dari)} → ${t.labelKe || alamatPendek(t.ke)} · ${t.rantai} · ${waktuRelatif(t.waktu)}` }),
        ),
      );
    }),
  );
}

// --- dompet ---

function renderDompet() {
  const wadah = $('#dompet-wadah');
  if (!wadah) return;
  const galat = el('p', { kelas: 'galat', role: 'alert' });
  const form = el(
    'form',
    {
      kelas: 'form-baris',
      autocomplete: 'off',
      onsubmit: async (e) => {
        e.preventDefault();
        galat.textContent = '';
        const f = e.currentTarget;
        try {
          await api('/api/dompet', { method: 'POST', body: { alamat: f.alamat.value, nama: f.nama.value } });
          keadaan.dompet = await api('/api/dompet');
          renderDompet();
        } catch (err) {
          galat.textContent = err.message;
        }
      },
    },
    el('input', { name: 'alamat', placeholder: 'Alamat BTC (bc1…/1…/3…) atau 0x… (ETH & Hyperliquid)', required: true, 'aria-label': 'Alamat dompet' }),
    el('input', { name: 'nama', placeholder: 'Nama (opsional)', 'aria-label': 'Nama dompet', kelas: 'input-nama' }),
    el('button', { type: 'submit' }, 'Pantau'),
  );
  wadah.replaceChildren(
    el(
      'section',
      { kelas: 'kartu' },
      el('div', { kelas: 'kartu-kepala' }, el('h2', { teks: 'Dompet dipantau' }), el('span', { kelas: 'redup kecil', teks: 'saldo, posisi Hyperliquid & transaksi terakhir; nama dompet juga jadi label di feed transfer' })),
      form,
      galat,
      el('div', { kelas: 'dompet-grid' }, keadaan.dompet.map(kartuDompet)),
      !keadaan.dompet.length && el('p', { kelas: 'kosong', teks: 'Belum ada. Tempel alamat di atas, atau klik "Pantau" pada whale di tabel posisi.' }),
    ),
  );
}

// Isi dompet: aset bernilai terbesar dulu, dengan porsi terhadap total.
function isiDompet(a) {
  const isi = a.isi ?? [];
  const total = isi.reduce((s, x) => s + (x.nilaiUsd ?? 0), 0);
  if (!isi.length) return el('p', { kelas: 'kosong', teks: 'Dompet kosong.' });
  return el(
    'div',
    { kelas: 'isi-dompet' },
    el('div', { kelas: 'isi-total' }, 'Total ', el('b', { teks: usd(total) }), a.isiLainnya ? el('small', { kelas: 'redup', teks: ` · +${a.isiLainnya} token lain tanpa harga/di bawah $1.000 (umumnya airdrop spam)` }) : null),
    isi.slice(0, 12).map((x) =>
      el(
        'div',
        { kelas: 'isi-baris', title: x.nama },
        el('b', { teks: x.aset }),
        el('span', { kelas: 'isi-bar' }, el('span', { style: `width:${total ? ((x.nilaiUsd ?? 0) / total) * 100 : 0}%` })),
        el('span', { kelas: 'angka', teks: fmtRingkas.format(x.jumlah) }),
        el('span', { kelas: 'angka redup', teks: usd(x.nilaiUsd) }),
        el('small', { kelas: 'angka redup', teks: total && x.nilaiUsd ? `${fmtAngka((x.nilaiUsd / total) * 100, 1)}%` : '' }),
      ),
    ),
  );
}

function kartuDompet(d) {
  const isi = el('div', { kelas: 'dompet-isi' }, el('p', { kelas: 'kosong', teks: 'Memuat…' }));
  const kartu = el(
    'article',
    { kelas: 'dompet' },
    el(
      'div',
      { kelas: 'dompet-kepala' },
      el('div', {}, el('b', { teks: d.nama || 'Dompet' }), el('small', { kelas: 'redup', teks: ` ${alamatPendek(d.alamat)}` })),
      el('button', {
        type: 'button',
        kelas: 'tombol-mini',
        'aria-label': `Berhenti memantau ${d.nama || d.alamat}`,
        onclick: async () => {
          await api(`/api/dompet?alamat=${encodeURIComponent(d.alamat)}`, { method: 'DELETE' });
          keadaan.dompet = keadaan.dompet.filter((x) => x.alamat !== d.alamat);
          renderDompet();
        },
      }, 'Hapus'),
    ),
    isi,
  );
  api(`/api/dompet/aktivitas?alamat=${encodeURIComponent(d.alamat)}`)
    .then((a) => {
      const tautan = [
        el('a', { href: a.tautan, target: '_blank', rel: 'noopener noreferrer', teks: 'penjelajah ↗' }),
        a.tautanHl && el('a', { href: a.tautanHl, target: '_blank', rel: 'noopener noreferrer', teks: 'Hyperliquid ↗' }),
      ];
      isi.replaceChildren(el('div', {},
        isiDompet(a),
        el('div', { kelas: 'dompet-saldo' }, a.saldo.filter((s) => s.jumlah == null).map((s) => el('span', {}, `${s.aset} `, el('b', { teks: usd(s.nilaiUsd) }))), tautan),
        a.posisiHl?.length ? tabelPosisi(a.posisiHl.map((p) => ({ ...p, alamat: a.alamat })), { whale: false, pantau: false }) : null,
        el(
          'ul',
          { kelas: 'dompet-tx' },
          a.transaksi.slice(0, 10).map((t) =>
            el(
              'li',
              {},
              el('span', { kelas: `chip-arah ${t.arah === 'masuk' ? 'naik' : t.arah === 'keluar' ? 'turun' : ''}`, teks: t.arah === 'masuk' ? '↓ Masuk' : t.arah === 'keluar' ? '↑ Keluar' : '⇄ Trade' }),
              el('a', { href: t.tautan, target: '_blank', rel: 'noopener noreferrer' }, el('b', { teks: `${fmtAngka(t.jumlah, t.jumlah && t.jumlah < 0.01 ? 8 : 4)} ${t.aset}` }), t.harga ? ` @ ${hargaUsd(t.harga)}` : '', t.nilaiUsd != null ? el('small', { kelas: 'redup', teks: ` ≈ ${usd(t.nilaiUsd)}` }) : ''),
              el('small', { kelas: 'redup', teks: `${t.keterangan ? t.keterangan + ' · ' : ''}${waktuRelatif(t.waktu)}` }),
            ),
          ),
        ),
        !a.transaksi.length && el('p', { kelas: 'kosong', teks: 'Belum ada transaksi bernilai ≥ $10.' }),
        a.debuDisembunyikan ? el('p', { kelas: 'catatan', teks: `${a.debuDisembunyikan} transaksi terakhir < $10 disembunyikan (umumnya debu dari address poisoning / airdrop spam).` }) : null,
      ));
    })
    .catch((e) => isi.replaceChildren(el('p', { kelas: 'galat-kartu', teks: e.message })));
  return kartu;
}

// --- saham diskon di support -----------------------------------------------------------

function lolosDiskon(x, f) {
  return (
    x.r52 != null &&
    x.r52 <= -f.turunMin &&
    x.support != null &&
    x.support.jarakPct <= (f.posisi === 'dalam' ? 0 : 3) &&
    (x.support.pivot ?? 0) >= f.pivotMin &&
    (f.illikuid || (x.nilai20 ?? 0) >= 5e9) &&
    (!f.eps || x.eps > 0) &&
    (!f.rr2 || x.rr >= 2)
  );
}

const KOLOM_DISKON = [
  { kunci: 'kode', label: 'Saham', kelas: 'kol-nama', nilai: (b) => b.kode, tampil: (b) => el('span', { kelas: 'koin' }, el('span', {}, el('b', { teks: b.kode }), el('small', { teks: b.nama }))) },
  { kunci: 'harga', label: 'Harga', kelas: 'angka', nilai: (b) => b.harga, tampil: (b) => harga(b.harga) },
  { kunci: 'r52', label: 'Turun 52 mg', kelas: 'angka', judul: 'Harga sekarang vs 52 minggu lalu', nilai: (b) => b.r52, tampil: (b) => el('span', { kelas: kelasArah(b.r52), teks: persen(b.r52, false) }) },
  { kunci: 'dariPuncak', label: 'Dari puncak', kelas: 'angka', judul: 'Jarak dari harga tertinggi 52 minggu', nilai: (b) => b.dariPuncak, tampil: (b) => el('span', { kelas: 'turun', teks: persen(b.dariPuncak, false) }) },
  { kunci: 'spark', label: '6 bulan', tampil: (b) => spark(b.spark) },
  {
    kunci: 'support',
    label: 'Support (S/R channel)',
    nilai: (b) => b.support?.jarakPct,
    tampil: (b) =>
      el(
        'span',
        { kelas: 'sel-bursa' },
        el('b', { teks: b.support.atas === b.support.bawah ? harga(b.support.atas) : `${harga(b.support.bawah)}–${harga(b.support.atas)}` }),
        el('small', { kelas: 'redup', teks: b.support.dalam ? 'harga di dalam kanal' : `${fmtAngka(b.support.jarakPct, 1)}% di atas kanal` }),
      ),
  },
  {
    kunci: 'kekuatan',
    label: 'Kekuatan',
    judul: 'Skor indikator: 20 per pivot pembentuk kanal + jumlah bar yang menyentuh kanal (290 bar terakhir). # = peringkat kanal di saham itu.',
    nilai: (b) => b.support?.kekuatan,
    tampil: (b) => el('span', { kelas: 'sel-bursa' }, el('b', { teks: String(b.support.kekuatan) }), el('small', { kelas: 'redup', teks: `${b.support.pivot} pivot · ${b.support.sentuhan} sentuhan · #${b.support.peringkat}` })),
  },
  { kunci: 'rsi', label: 'RSI', kelas: 'angka', nilai: (b) => b.rsi, tampil: (b) => (b.rsi == null ? '–' : fmtAngka(b.rsi, 0)) },
  { kunci: 'sl', label: 'Stop loss', kelas: 'angka', judul: 'Sedikit di bawah kanal support: bila tembus, setup gagal', nilai: (b) => b.risikoPct, tampil: (b) => (b.sl ? el('span', {}, harga(b.sl), el('small', { kelas: 'redup', teks: ` −${fmtAngka(b.risikoPct, 1)}%` })) : '–') },
  { kunci: 'target', label: 'Target', kelas: 'angka', judul: 'Resisten terdekat di atas harga', nilai: (b) => b.potensiPct, tampil: (b) => (b.target ? el('span', {}, harga(b.target), el('small', { kelas: 'redup', teks: ` +${fmtAngka(b.potensiPct, 1)}%` })) : '–') },
  { kunci: 'rr', label: 'R/R', kelas: 'angka', nilai: (b) => b.rr, tampil: (b) => (b.rr == null ? '–' : fmtAngka(b.rr, 1)) },
  { kunci: 'nilai20', label: 'Nilai trx', kelas: 'angka', judul: 'Rata-rata nilai transaksi harian 20 hari', nilai: (b) => b.nilai20, tampil: (b) => rp(b.nilai20) },
  {
    kunci: 'catatan',
    label: 'Catatan',
    kelas: 'kol-sinyal',
    tampil: (b) =>
      el(
        'span',
        { kelas: 'sinyal-daftar' },
        b.pantul && el('span', { kelas: 'chip-sinyal info', title: 'Low 3 hari terakhir menyentuh kanal dan hari ini naik', teks: 'ⓘ Mulai memantul' }),
        b.eps != null && b.eps <= 0 && el('span', { kelas: 'chip-sinyal minus', title: 'EPS 12 bulan terakhir negatif', teks: '▼ Rugi' }),
        b.rsi < 30 && el('span', { kelas: 'chip-sinyal plus', title: 'RSI di bawah 30', teks: '▲ Oversold' }),
        b.vsSma200 != null && b.vsSma200 < -30 && el('span', { kelas: 'chip-sinyal minus', title: 'Lebih dari 30% di bawah SMA 200', teks: '▼ Tren turun dalam' }),
        b.per != null && b.per > 0 && b.per < 10 && el('span', { kelas: 'chip-sinyal plus', title: `PER ${fmtAngka(b.per, 1)}×`, teks: '▲ PER < 10' }),
      ),
  },
  {
    kunci: 'aksi',
    label: '',
    tampil: (b) => el('button', { type: 'button', kelas: 'tombol-mini', onclick: (e) => (e.stopPropagation(), tambahPantau('idx', b.kode, e.currentTarget)) }, '+ Pantau'),
  },
];

function renderDiskon() {
  const wadah = $('#scr-diskon');
  const d = keadaan.diskon;
  const f = keadaan.filterDiskon;
  if (!d || d.semesta !== f.semesta) {
    wadah.replaceChildren(el('p', { kelas: 'kosong', teks: 'Mengambil 2 tahun data harian & menghitung S/R channel tiap saham… (± 10 detik pertama kali)' }));
    return;
  }
  const simpan = () => simpanLokal.tulis('pp:scr-fd', f);
  const ubah = (kunci, nilai, muatUlang = false) => {
    f[kunci] = nilai;
    simpan();
    if (muatUlang) {
      keadaan.diskon = null;
      renderDiskon();
      muatSub(false);
    } else renderDiskon();
  };
  const cari = f.cari.trim().toLowerCase();
  let baris = d.baris.filter((b) => lolosDiskon(b, f) && (!cari || b.kode.toLowerCase().includes(cari) || b.nama.toLowerCase().includes(cari)));
  baris = urutkan(baris, KOLOM_DISKON, keadaan.urutDiskon);
  const pilih = (label, kunci, opsi, muatUlang) =>
    el(
      'label',
      { kelas: 'centang' },
      label,
      el('select', { onchange: (e) => ubah(kunci, typeof f[kunci] === 'number' ? +e.target.value : e.target.value, muatUlang) }, opsi.map(([v, t]) => el('option', { value: String(v), selected: String(f[kunci]) === String(v), teks: t }))),
    );
  const centang = (label, kunci, judul) => el('label', { kelas: 'centang', title: judul }, el('input', { type: 'checkbox', checked: f[kunci], onchange: (e) => ubah(kunci, e.target.checked) }), label);

  wadah.replaceChildren(
    el(
      'div',
      { kelas: 'ubin-baris' },
      ubin('Lolos saringan', String(baris.length), `dari ${d.baris.length} saham dianalisis`),
      ubin('Turun ≥ ' + f.turunMin + '% dalam 52 mg', String(d.baris.filter((b) => b.r52 != null && b.r52 <= -f.turunMin).length), 'sebelum syarat support'),
      ubin('Di dalam kanal support', String(baris.filter((b) => b.support.dalam).length), 'dari yang lolos'),
      ubin('Mulai memantul', String(baris.filter((b) => b.pantul).length), 'dari yang lolos'),
    ),
    el(
      'section',
      { kelas: 'kartu' },
      el('div', { kelas: 'kartu-kepala' }, el('h2', { teks: 'Saham yang sudah turun 52 minggu dan sedang di support kuat' }), el('span', { kelas: 'redup kecil', teks: 'klik baris untuk grafik + S/R channel' })),
      el(
        'div',
        { kelas: 'filter' },
        pilih('Saham', 'semesta', [['top500', '500 emiten terbesar'], ...(keadaan.daftarLomba ?? []).map((l) => [l.id, `${l.nama} (${l.kode.length})`])], true),
        pilih('Turun 52 mg minimal', 'turunMin', [10, 20, 30, 40, 50].map((v) => [v, `${v}%`])),
        pilih('Posisi', 'posisi', [['dekat', 'di dalam kanal atau ≤ 3% di atasnya'], ['dalam', 'di dalam kanal saja']]),
        pilih('Kanal minimal', 'pivotMin', [2, 3, 4].map((v) => [v, `${v} pivot`])),
        centang('EPS > 0', 'eps', 'Buang perusahaan yang merugi'),
        centang('R/R ≥ 2', 'rr2', 'Target resisten minimal 2× jarak stop loss'),
        centang('Sertakan kurang likuid', 'illikuid', 'Rata-rata transaksi < Rp5 miliar/hari'),
        el(
          'form',
          {
            kelas: 'cari-tabel-form',
            onsubmit: (e) => {
              e.preventDefault();
              clearTimeout(renderDiskon.t);
              renderDiskon();
              const inp = $('#scr-diskon input[type=search]');
              if (inp) {
                inp.focus();
                const p = inp.value.length;
                inp.setSelectionRange?.(p, p);
              }
            },
          },
          el('input', {
            type: 'search',
            placeholder: 'Cari kode/nama…',
            value: f.cari,
            'aria-label': 'Cari saham',
            oninput: (e) => {
              f.cari = e.target.value;
              clearTimeout(renderDiskon.t);
              renderDiskon.t = setTimeout(() => {
                renderDiskon();
                const inp = $('#scr-diskon input[type=search]');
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
        ? tabel({ kolom: KOLOM_DISKON, baris, urut: keadaan.urutDiskon, onUrut: (k) => (gantiUrut(keadaan.urutDiskon, k), renderDiskon()), onPilih: (b) => window.dispatchEvent(new CustomEvent('pp:buka', { detail: { id: b.id } })) })
        : el('p', { kelas: 'kosong', teks: 'Tidak ada saham yang memenuhi semua syarat. Longgarkan saringan di atas.' }),
      el('p', {
        kelas: 'catatan',
        teks:
          'Support = kanal Support Resistance Channels tempat harga berada, atau kanal terdekat di bawah harga. Stop loss diletakkan sedikit di bawah kanal: saham yang turun lama sering menembus supportnya, jadi keluar disiplin bila kanal jebol.',
      }),
    ),
    kartuUjiDiskon(d),
  );
}

function kartuUjiDiskon(d) {
  const u = d.uji;
  const k = d.kriteriaUji;
  const baris = (nama, v, tebal) =>
    el(
      'tr',
      {},
      el('th', { scope: 'row', kelas: tebal ? '' : 'redup' }, nama),
      el('td', { kelas: 'angka', teks: v.n != null ? String(v.n) : '–' }),
      el('td', { kelas: `angka ${kelasArah(v.rata20 * 100)}`, teks: v.rata20 != null ? persen(v.rata20 * 100, false) : '–' }),
      el('td', { kelas: `angka ${kelasArah((v.rata20sl ?? 0) * 100)}`, teks: v.rata20sl != null ? persen(v.rata20sl * 100, false) : '–' }),
      el('td', { kelas: 'angka', teks: v.menang20 != null ? `${fmtAngka(v.menang20 * 100, 0)}%` : '–' }),
      el('td', { kelas: 'angka', teks: v.jebol20 != null ? `${fmtAngka(v.jebol20 * 100, 0)}%` : '–' }),
    );
  return el(
    'section',
    { kelas: 'kartu' },
    el('div', { kelas: 'kartu-kepala' }, el('h2', { teks: 'Uji historis: dulu, saham dengan kondisi ini bagaimana 20 hari kemudian?' })),
    el(
      'div',
      { kelas: 'tabel-gulir' },
      el(
        'table',
        { kelas: 'tabel' },
        el('thead', {}, el('tr', {}, ['Syarat', 'Kejadian', 'Rata-rata (ditahan)', 'Rata-rata (dengan stop loss)', 'Untung', 'Support jebol'].map((h) => el('th', { scope: 'col', teks: h })))),
        el(
          'tbody',
          {},
          baris('Semua saham (pembanding)', { ...u.semua, rata20sl: null, jebol20: null }, false),
          u.varian.map((v, i) => baris(v.nama, v, i === 0)),
        ),
      ),
    ),
    el('p', {
      kelas: 'catatan',
      teks:
        `Tiap 5 hari bursa dalam ± 8 bulan terakhir, kondisi dicek hanya dengan data sampai hari itu (kriteria dasar: turun ≥ ${k.turunMin}% dalam 52 minggu, ≤ ${k.jarakMaks}% dari kanal support ≥ ${k.pivotMin} pivot, likuid), ` +
        'lalu dibeli di pembukaan esoknya dan dilihat 20 hari bursa kemudian; "dengan stop loss" = keluar bila stop loss di bawah kanal tersentuh, biaya 0,4%. ' +
        '"Support jebol" = pernah ditutup di bawah kanal dalam 20 hari. Kejadian dari saham yang sama berdekatan saling tumpang-tindih, jadi anggap angka ini gambaran kasar, bukan jaminan.',
    }),
  );
}

// Dasbor: daftar pantau, grafik candle, fundamental, berita, dan alert.
// Semua teks dari sumber luar dimasukkan lewat textContent, tidak pernah innerHTML.

import {
  $, el, api, simpanLokal, uraiId, desimalUntuk, fmtAngka, fmtRingkas, harga, persen, kelasArah,
  nilaiFundamental, waktuRelatif, jamMenit, token, PitaSR, srTerdekat, saringWatchlist, saringBerita,
} from './util.js';
import { KATALOG_INDIKATOR, PRESET_INDIKATOR, heikinAshi, hitungSemuaIndikatorPro } from './indikator-pro.js';
import { PrimitifOverlayPro, PrimitifSlipstream, ikonMataSvg, renderHudStrukturMtf, renderModalIndikator } from './grafik-pro.js';

const LC = window.LightweightCharts;
const WIB = 7 * 3600;
const DETIK_TF = { '15m': 900, '1h': 3600, '1d': 86400, '1w': 7 * 86400 };

// --- keadaan -------------------------------------------------------------

const keadaan = {
  watchlist: [],
  kutipan: {},
  aturan: [],
  kondisi: {},
  aktif: null,
  tf: simpanLokal.baca('pp:tf', '1d'),
  tipeGrafik: simpanLokal.baca('pp:tipe-grafik', 'hollow'),
  opsi: { ...PRESET_INDIKATOR.arthara.opsi, ...simpanLokal.baca('pp:opsi-pro', {}) },
  sembunyi: simpanLokal.baca('pp:sembunyi-pro', {}),
  semuaSembunyi: simpanLokal.baca('pp:semua-sembunyi', false),
  legendaLipat: simpanLokal.baca('pp:legenda-lipat', false),
  mtfLipat: simpanLokal.baca('pp:mtf-lipat', false),
  modalIndikatorBuka: false,
  cariIndikator: '',
  alatGambar: 'kursor',
  titikAwalGambar: null,
  draftGambar: null,
  gambarPerSimbol: simpanLokal.baca('pp:gambar', {}),
  replay: { aktif: false, memilihTitik: false, idx: null, jalan: false, timer: null },
  proData: null,
  candle: null,
  wlFilter: { pasar: 'semua', cari: '' },
  hasilCari: [],
  sedangCari: false,
  jelajahPasar: false,
  tabBawah: simpanLokal.baca('pp:tab-bawah', 'fundamental'),
  sentimenBerita: 'semua',
  beritaTerakhir: null,
};

// --- tema ----------------------------------------------------------------

const TEMA = ['otomatis', 'terang', 'gelap'];
let tema = simpanLokal.baca('pp:tema', 'otomatis');

function terapkanTema() {
  const akar = document.documentElement;
  if (tema === 'otomatis') akar.removeAttribute('data-theme');
  else akar.setAttribute('data-theme', tema === 'gelap' ? 'dark' : 'light');
  $('#tombol-tema').textContent = `Tema: ${tema}`;
  if (grafik) bangunGrafik();
  window.dispatchEvent(new Event('pp:tema')); // grafik di screener ikut dibangun ulang
}
$('#tombol-tema').addEventListener('click', () => {
  tema = TEMA[(TEMA.indexOf(tema) + 1) % TEMA.length];
  simpanLokal.tulis('pp:tema', tema);
  terapkanTema();
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => tema === 'otomatis' && terapkanTema());

// --- watchlist -----------------------------------------------------------

function renderWatchlist() {
  const wadah = $('#watchlist');
  $('#watchlist-count').textContent = `${keadaan.watchlist.length} aset`;
  wadah.replaceChildren();
  const tersaring = saringWatchlist(keadaan.watchlist, keadaan.kutipan, keadaan.wlFilter);
  const sedangMencari = Boolean(keadaan.wlFilter.cari.trim()) || keadaan.jelajahPasar;
  const grup = [
    ['Saham IDX', tersaring.filter((id) => id.startsWith('idx:'))],
    ['Kripto (USDT)', tersaring.filter((id) => id.startsWith('global:') || id.startsWith('kripto:'))],
  ];
  for (const [judul, ids] of grup) {
    if (!ids.length) continue;
    wadah.append(el('div', { kelas: 'wl-grup', teks: sedangMencari ? `${judul} (Di Daftar Pantau)` : judul }));
    for (const id of ids) {
      const s = uraiId(id);
      wadah.append(
        el(
          'div',
          { kelas: 'wl-baris', 'data-id': id, 'aria-current': String(id === keadaan.aktif) },
          el(
            'button',
            { kelas: 'wl-pilih', type: 'button', onclick: () => pilihSimbol(id) },
            el('span', { kelas: 'wl-kode', teks: s.label }),
            el('span', { kelas: 'wl-harga' }),
            el('span', { kelas: 'wl-nama' }),
            el('span', { kelas: 'wl-ubah' }),
          ),
          el('button', {
            kelas: 'wl-hapus',
            type: 'button',
            teks: '×',
            title: `Hapus ${s.label}`,
            'aria-label': `Hapus ${s.label}`,
            onclick: () => hapusWatchlist(id),
          }),
        ),
      );
      perbaruiBarisWatchlist(id);
    }
  }

  // Hasil pencarian lintas pasar (500 saham IDX + KOMPAS100 + Kripto USDT) di luar daftar pantau
  if (sedangMencari) {
    const luarPantau = keadaan.hasilCari.filter((h) => !keadaan.watchlist.includes(h.id));
    if (luarPantau.length) {
      wadah.append(
        el('div', {
          kelas: 'wl-grup wl-grup-cari',
          teks: keadaan.wlFilter.cari.trim() ? 'Hasil pencarian pasar (klik untuk grafik)' : 'Jelajah pasar (klik untuk grafik · + untuk pantau)',
        }),
      );
      for (const h of luarPantau) {
        if (h.harga != null && !keadaan.kutipan[h.id]?.harga) {
          keadaan.kutipan[h.id] = { harga: h.harga, perubahanPct: h.perubahanPct, nama: h.nama };
        } else if (h.nama && !keadaan.kutipan[h.id]?.nama) {
          keadaan.kutipan[h.id] = { ...keadaan.kutipan[h.id], nama: h.nama };
        }
        const s = uraiId(h.id);
        wadah.append(
          el(
            'div',
            { kelas: 'wl-baris wl-baris-cari', 'data-id': h.id, 'aria-current': String(h.id === keadaan.aktif) },
            el(
              'button',
              { kelas: 'wl-pilih', type: 'button', onclick: () => pilihSimbol(h.id) },
              el('span', { kelas: 'wl-kode', teks: s.label }),
              el('span', { kelas: 'wl-harga' }),
              el('span', { kelas: 'wl-nama' }),
              el('span', { kelas: 'wl-ubah' }),
            ),
            el('button', {
              kelas: 'wl-tambah-cepat',
              type: 'button',
              teks: '+',
              title: `Tambah ${s.label} ke daftar pantau`,
              'aria-label': `Tambah ${s.label} ke daftar pantau`,
              onclick: (e) => {
                e.stopPropagation();
                tambahWatchlistCepat(h);
              },
            }),
          ),
        );
        perbaruiBarisWatchlist(h.id);
      }
    } else if (keadaan.sedangCari) {
      wadah.append(el('p', { kelas: 'kosong wl-kosong', teks: 'Mencari di 500 saham IDX & Kripto USDT…' }));
    } else if (!tersaring.length) {
      wadah.append(
        el(
          'p',
          {
            kelas: 'kosong wl-kosong',
            teks: 'Tidak ada aset yang cocok. Ketik kode saham (mis. MDKA, INDY, ANTM) atau kripto (mis. SOL, PEPE) lalu klik Cari.',
          },
        ),
      );
    }
  } else if (!tersaring.length) {
    wadah.append(el('p', { kelas: 'kosong wl-kosong', teks: keadaan.watchlist.length ? 'Tidak ada aset yang cocok.' : 'Daftar pantau kosong.' }));
  }
}

let pewaktuCari = null;
let nomorCari = 0;

function jadwalCariPasar(segera = false) {
  clearTimeout(pewaktuCari);
  const q = keadaan.wlFilter.cari.trim();
  if (!q && !keadaan.jelajahPasar) {
    keadaan.hasilCari = [];
    keadaan.sedangCari = false;
    renderWatchlist();
    return;
  }
  keadaan.sedangCari = true;
  renderWatchlist();
  pewaktuCari = setTimeout(async () => {
    const nomor = ++nomorCari;
    try {
      const { hasil } = await api(`/api/cari?q=${encodeURIComponent(q)}&pasar=${encodeURIComponent(keadaan.wlFilter.pasar)}`);
      if (nomor !== nomorCari) return;
      keadaan.hasilCari = hasil ?? [];
    } catch {
      if (nomor !== nomorCari) return;
      keadaan.hasilCari = [];
    } finally {
      if (nomor === nomorCari) {
        keadaan.sedangCari = false;
        renderWatchlist();
      }
    }
  }, segera ? 0 : 160);
}

async function tambahWatchlistCepat(item) {
  try {
    const { id } = await api('/api/watchlist', {
      method: 'POST',
      body: { pasar: item.pasar, kode: item.kode },
    });
    if (!keadaan.watchlist.includes(id)) keadaan.watchlist.push(id);
    renderWatchlist();
    pilihSimbol(id);
  } catch (err) {
    if (err.message.includes('Sudah')) {
      pilihSimbol(item.id);
    } else {
      $('#galat-tambah').textContent = err.message;
    }
  }
}

for (const b of document.querySelectorAll('[data-wl-pasar]')) {
  b.addEventListener('click', () => {
    keadaan.wlFilter.pasar = b.dataset.wlPasar;
    for (const x of document.querySelectorAll('[data-wl-pasar]')) x.setAttribute('aria-pressed', String(x === b));
    if (keadaan.wlFilter.cari.trim() || keadaan.jelajahPasar) jadwalCariPasar(true);
    else renderWatchlist();
  });
}

for (const b of document.querySelectorAll('[data-jelajah-pasar]')) {
  b.addEventListener('click', async () => {
    const pasar = b.dataset.jelajahPasar;
    if (tampilan !== 'dasbor') await tampilkan('dasbor');
    keadaan.wlFilter.pasar = pasar;
    keadaan.jelajahPasar = true;
    for (const x of document.querySelectorAll('[data-wl-pasar]')) x.setAttribute('aria-pressed', String(x.dataset.wlPasar === pasar));
    $('#wl-cari')?.focus();
    jadwalCariPasar(true);
  });
}

$('#wl-cari')?.addEventListener('input', (e) => {
  keadaan.wlFilter.cari = e.target.value;
  if (!e.target.value.trim()) keadaan.jelajahPasar = false;
  jadwalCariPasar(false);
});

$('#form-cari')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = $('#wl-cari');
  const q = (input?.value ?? '').trim();
  keadaan.wlFilter.cari = q;
  if (!q) {
    keadaan.jelajahPasar = true;
    jadwalCariPasar(true);
    return;
  }
  const tombol = $('#tombol-cari');
  if (tombol) tombol.disabled = true;
  try {
    // Cek dulu apakah ada kecocokan kode persis di daftar pantau
    const tersaring = saringWatchlist(keadaan.watchlist, keadaan.kutipan, keadaan.wlFilter);
    const persisWl = tersaring.find((id) => {
      const s = uraiId(id);
      return s.kode.toLowerCase() === q.toLowerCase() || s.label.toLowerCase() === q.toLowerCase();
    });
    const { hasil } = await api(`/api/cari?q=${encodeURIComponent(q)}&pasar=${encodeURIComponent(keadaan.wlFilter.pasar)}&langsung=1`);
    keadaan.hasilCari = hasil ?? [];
    keadaan.sedangCari = false;
    renderWatchlist();
    const targetId = persisWl ?? hasil?.[0]?.id ?? tersaring[0];
    if (targetId) pilihSimbol(targetId);
  } catch (err) {
    $('#galat-tambah').textContent = err.message;
  } finally {
    if (tombol) tombol.disabled = false;
  }
});

function aturLipat(tombolSelector, formSelector, labelTutup, labelBuka, fokusSelector) {
  const tombol = $(tombolSelector);
  const form = $(formSelector);
  if (!tombol || !form) return () => {};
  const set = (terbuka) => {
    form.hidden = !terbuka;
    tombol.setAttribute('aria-expanded', String(terbuka));
    tombol.textContent = terbuka ? labelBuka : labelTutup;
    if (terbuka && fokusSelector) $(fokusSelector)?.focus();
  };
  tombol.addEventListener('click', () => set(form.hidden));
  return set;
}

const setLipatTambah = aturLipat('#toggle-tambah', '#form-tambah', '+ Tambah', 'Tutup', '#tambah-kode');
const setLipatAlert = aturLipat('#toggle-alert', '#form-alert', '+ Alert', 'Tutup', '#alert-nilai');

function perbaruiBarisWatchlist(id, lama) {
  const baris = document.querySelector(`.wl-baris[data-id="${CSS.escape(id)}"]`);
  if (!baris) return;
  const k = keadaan.kutipan[id];
  const s = uraiId(id);
  baris.dataset.basi = String(Boolean(k?.basi));
  baris.title = keteranganKutipan(k);
  baris.querySelector('.wl-nama').textContent = [k?.nama, k?.basi ? 'data lama' : k?.galat ? 'gagal memuat' : null].filter(Boolean).join(' · ');
  baris.querySelector('.wl-harga').textContent = harga(k?.harga, s.mataUang);
  const ubah = baris.querySelector('.wl-ubah');
  ubah.textContent = persen(k?.perubahanPct);
  ubah.className = `wl-ubah ${kelasArah(k?.perubahanPct)}`;
  if (lama?.harga != null && k?.harga != null && k.harga !== lama.harga) {
    const tombol = baris.querySelector('.wl-pilih');
    tombol.classList.remove('kedip-naik', 'kedip-turun');
    void tombol.offsetWidth;
    tombol.classList.add(k.harga > lama.harga ? 'kedip-naik' : 'kedip-turun');
  }
}

$('#tambah-pasar').addEventListener('change', (e) => {
  $('#tambah-kode').placeholder = { idx: 'mis. BBCA', kripto: 'mis. BTC', global: 'mis. HYPE' }[e.target.value];
});

$('#form-tambah').addEventListener('submit', async (e) => {
  e.preventDefault();
  const galat = $('#galat-tambah');
  galat.textContent = '';
  const tombol = e.target.querySelector('button');
  tombol.disabled = true;
  try {
    const { id } = await api('/api/watchlist', {
      method: 'POST',
      body: { pasar: $('#tambah-pasar').value, kode: $('#tambah-kode').value },
    });
    keadaan.watchlist.push(id);
    $('#tambah-kode').value = '';
    setLipatTambah(false);
    renderWatchlist();
    pilihSimbol(id);
  } catch (err) {
    galat.textContent = err.message;
  } finally {
    tombol.disabled = false;
  }
});

async function hapusWatchlist(id) {
  await api(`/api/watchlist?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
  keadaan.watchlist = keadaan.watchlist.filter((w) => w !== id);
  renderWatchlist();
  if (keadaan.aktif === id && keadaan.watchlist.length) pilihSimbol(keadaan.watchlist[0]);
}

// --- header simbol -------------------------------------------------------

function keteranganKutipan(k) {
  return [
    k?.basi ? `Data lama: ${k.galat}. Alert menunggu pembaruan berhasil.` : k?.galat,
    k?.waktu ? `Waktu pasar ${jamMenit(k.waktu * 1000)} WIB` : null,
  ].filter(Boolean).join(' · ');
}

function perbaruiHeader() {
  const id = keadaan.aktif;
  if (!id) return;
  const s = uraiId(id);
  const k = keadaan.kutipan[id];
  $('#sim-label').textContent = s.label;
  $('#sim-nama').textContent = k?.nama && k.nama !== s.label ? k.nama : '';
  $('#sim-data').textContent = keteranganKutipan(k);
  $('#sim-data').hidden = !$('#sim-data').textContent;
  $('#sim-harga').textContent = harga(k?.harga, s.mataUang) + (k?.harga != null ? ` ${s.mataUang}` : '');
  const ubah = $('#sim-ubah');
  ubah.textContent = k?.perubahanPct != null ? `${persen(k.perubahanPct)} ${s.pasar === 'idx' ? 'hari ini' : '24 jam'}` : '';
  ubah.className = `ubah ${kelasArah(k?.perubahanPct)}`;
  $('#alert-simbol').textContent = s.label;
  document.title = k?.harga != null ? `${s.label} ${harga(k.harga, s.mataUang)} · Pantau Pasar` : 'Pantau Pasar';
}

// --- grafik pro (TradingView & Arthara Smart Money) ----------------------

let grafik = null;
let seri = {};
let pitaSr = null;
let primOverlay = null;
let primSlip = null;

function ambilBarTampil() {
  const d = keadaan.candle;
  if (!d?.bar?.length) return [];
  if (keadaan.replay.aktif && keadaan.replay.idx != null) {
    return d.bar.slice(0, Math.max(10, Math.min(d.bar.length, keadaan.replay.idx + 1)));
  }
  return d.bar;
}

function gambarSimbolAktif() {
  return keadaan.gambarPerSimbol[keadaan.aktif] ?? [];
}

function simpanGambarSimbol(daftar) {
  if (!keadaan.aktif) return;
  keadaan.gambarPerSimbol[keadaan.aktif] = daftar;
  simpanLokal.tulis('pp:gambar', keadaan.gambarPerSimbol);
}

function apakahIndikatorTampil(kunci) {
  if (keadaan.semuaSembunyi) return false;
  if (kunci === 'volume') return !keadaan.sembunyi.volume;
  return Boolean(keadaan.opsi[kunci]) && !keadaan.sembunyi[kunci];
}

function buatOpsiEfektif() {
  const ef = {};
  for (const k of Object.keys(keadaan.opsi)) {
    ef[k] = apakahIndikatorTampil(k);
  }
  return ef;
}

function perbaruiTombolMataMaster() {
  const btn = $('#tombol-mata-semua');
  if (!btn) return;
  const mati = Boolean(keadaan.semuaSembunyi);
  btn.setAttribute('aria-pressed', String(mati));
  btn.replaceChildren(
    ikonMataSvg(mati, 15),
    el('span', { teks: mati ? 'Tampilkan' : 'Sembunyikan' }),
  );
  btn.title = mati
    ? 'Tampilkan kembali semua indikator aktif'
    : 'Sembunyikan sementara semua indikator untuk melihat candle bersih';
}

function toggleSembunyiSatu(kunci) {
  if (keadaan.semuaSembunyi) {
    // Jika mode "Sembunyikan Semua" sedang aktif lalu pengguna menyalakan satu mata, buka kunci master terlebih dulu
    keadaan.semuaSembunyi = false;
    simpanLokal.tulis('pp:semua-sembunyi', false);
    keadaan.sembunyi[kunci] = false;
  } else {
    keadaan.sembunyi[kunci] = !keadaan.sembunyi[kunci];
  }
  simpanLokal.tulis('pp:sembunyi-pro', keadaan.sembunyi);
  if (keadaan.modalIndikatorBuka) perbaruiModalIndikator();
  bangunGrafik();
}

function toggleSembunyiSemua() {
  keadaan.semuaSembunyi = !keadaan.semuaSembunyi;
  simpanLokal.tulis('pp:semua-sembunyi', keadaan.semuaSembunyi);
  bangunGrafik();
}

function perbaruiBadgeIndikator() {
  const aktifCount = KATALOG_INDIKATOR.filter((k) => keadaan.opsi[k.kunci]).length;
  const badge = $('#indikator-aktif-badge');
  if (badge) badge.textContent = String(aktifCount);
  perbaruiTombolMataMaster();
  for (const btn of document.querySelectorAll('[data-preset-cepat]')) {
    const pr = PRESET_INDIKATOR[btn.dataset.presetCepat];
    const cocok = pr && KATALOG_INDIKATOR.every((k) => Boolean(keadaan.opsi[k.kunci]) === Boolean(pr.opsi[k.kunci]));
    btn.setAttribute('aria-pressed', String(Boolean(cocok)));
  }
}

// Dibangun ulang utuh saat opsi/tema/tipe/simbol berubah; `rentang` = posisi geser yang dipertahankan.
function bangunGrafik(rentang = grafik?.timeScale().getVisibleLogicalRange()) {
  const wadah = $('#grafik');
  if (grafik) grafik.remove();
  seri = {};
  pitaSr = null;
  primOverlay = null;
  primSlip = null;

  perbaruiBadgeIndikator();
  const teks2 = token('--teks-2');
  const garis = token('--grid');
  const naik = token('--naik');
  const turun = token('--turun');
  const mataUang = keadaan.candle?.mataUang ?? 'IDR';
  const intraday = keadaan.candle?.intraday ?? false;
  const op = buatOpsiEfektif();
  const tampilVolume = apakahIndikatorTampil('volume');

  const jmlSubPanel = ['slipstream', 'rsi', 'macd', 'stochRsi', 'cmf', 'obv', 'adx'].filter((k) => op[k]).length;
  const dalamFullscreen = Boolean(document.fullscreenElement) || $('#kartu-grafik')?.classList.contains('tv-layar-penuh');
  wadah.style.height = dalamFullscreen ? '' : `${Math.min(980, 520 + jmlSubPanel * 95)}px`;

  grafik = LC.createChart(wadah, {
    autoSize: true,
    layout: {
      background: { type: 'solid', color: token('--permukaan') },
      textColor: teks2,
      fontSize: 12,
      attributionLogo: false,
      panes: { separatorColor: token('--garis'), separatorHoverColor: token('--permukaan-2') },
    },
    grid: { vertLines: { color: garis }, horzLines: { color: garis } },
    rightPriceScale: { borderVisible: false },
    timeScale: { borderVisible: false, timeVisible: intraday, secondsVisible: false, rightOffset: op.volumeProfile ? 10 : 5 },
    crosshair: { mode: LC.CrosshairMode.Normal },
    localization: { locale: 'id-ID' },
  });

  const contoh = keadaan.candle?.bar.at(-1)?.c ?? 1000;
  const desimal = desimalUntuk(contoh, mataUang);
  const formatHarga = { type: 'custom', minMove: 10 ** -desimal, formatter: (v) => harga(v, mataUang) };
  const garisTipis = { lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerRadius: 2 };
  const garisHalus = { ...garisTipis, lineWidth: 1 };

  // Seri Harga Utama menurut Tipe Grafik (Hollow, Candle Penuh, Heikin Ashi, Garis, Area)
  if (keadaan.tipeGrafik === 'line') {
    seri.utama = grafik.addSeries(LC.LineSeries, { color: token('--s1'), lineWidth: 2, priceFormat: formatHarga });
  } else if (keadaan.tipeGrafik === 'area') {
    seri.utama = grafik.addSeries(LC.AreaSeries, {
      lineColor: token('--s1'),
      topColor: 'rgba(37, 99, 235, 0.25)',
      bottomColor: 'rgba(37, 99, 235, 0.01)',
      lineWidth: 2,
      priceFormat: formatHarga,
    });
  } else {
    seri.utama = grafik.addSeries(LC.CandlestickSeries, {
      upColor: keadaan.tipeGrafik === 'hollow' ? 'rgba(0,0,0,0)' : naik,
      borderUpColor: naik,
      wickUpColor: naik,
      downColor: turun,
      borderDownColor: turun,
      wickDownColor: turun,
      priceFormat: formatHarga,
    });
  }

  // Overlay Moving Averages & Volatility Bands
  if (op.sma20) seri.sma20 = grafik.addSeries(LC.LineSeries, { ...garisHalus, color: token('--s1'), priceFormat: formatHarga });
  if (op.sma50) seri.sma50 = grafik.addSeries(LC.LineSeries, { ...garisHalus, color: token('--s2'), priceFormat: formatHarga });
  if (op.sma100) seri.sma100 = grafik.addSeries(LC.LineSeries, { ...garisHalus, color: token('--s3'), priceFormat: formatHarga });
  if (op.sma200) seri.sma200 = grafik.addSeries(LC.LineSeries, { ...garisTipis, lineWidth: 1.5, color: token('--teks'), priceFormat: formatHarga });

  if (op.emaRibbon) {
    seri.ema9 = grafik.addSeries(LC.LineSeries, { ...garisHalus, color: '#06b6d4', priceFormat: formatHarga });
    seri.ema21 = grafik.addSeries(LC.LineSeries, { ...garisHalus, color: '#f59e0b', priceFormat: formatHarga });
    seri.ema55 = grafik.addSeries(LC.LineSeries, { ...garisHalus, color: '#8b5cf6', priceFormat: formatHarga });
  }

  if (op.bollinger) {
    seri.bbAtas = grafik.addSeries(LC.LineSeries, { ...garisHalus, color: '#3b82f6', priceFormat: formatHarga });
    seri.bbTengah = grafik.addSeries(LC.LineSeries, { ...garisHalus, lineStyle: LC.LineStyle.Dashed, color: '#2563eb', priceFormat: formatHarga });
    seri.bbBawah = grafik.addSeries(LC.LineSeries, { ...garisHalus, color: '#3b82f6', priceFormat: formatHarga });
  }

  if (op.qvwap) {
    seri.qvwap = grafik.addSeries(LC.LineSeries, {
      ...garisTipis,
      color: token('--teks'),
      lastValueVisible: true,
      title: 'QVWAP',
      priceFormat: formatHarga,
    });
    seri.qvwapAtas2 = grafik.addSeries(LC.LineSeries, {
      ...garisHalus,
      lineStyle: LC.LineStyle.Dotted,
      color: '#64748b',
      lastValueVisible: false,
      priceFormat: formatHarga,
    });
    seri.qvwapBawah2 = grafik.addSeries(LC.LineSeries, {
      ...garisHalus,
      lineStyle: LC.LineStyle.Dotted,
      color: '#64748b',
      lastValueVisible: false,
      priceFormat: formatHarga,
    });
    seri.qvwapAtas1 = grafik.addSeries(LC.LineSeries, { ...garisHalus, lineStyle: LC.LineStyle.Dashed, color: 'rgba(100,116,139,0.55)', priceFormat: formatHarga });
    seri.qvwapBawah1 = grafik.addSeries(LC.LineSeries, { ...garisHalus, lineStyle: LC.LineStyle.Dashed, color: 'rgba(100,116,139,0.55)', priceFormat: formatHarga });
  }

  if (op.supertrend) {
    seri.supertrend = grafik.addSeries(LC.LineSeries, { ...garisTipis, priceFormat: formatHarga });
  }

  if (op.ichimoku) {
    seri.ichiTenkan = grafik.addSeries(LC.LineSeries, { ...garisHalus, color: '#0ea5e9', priceFormat: formatHarga });
    seri.ichiKijun = grafik.addSeries(LC.LineSeries, { ...garisHalus, color: '#ef4444', priceFormat: formatHarga });
    seri.ichiSpanA = grafik.addSeries(LC.LineSeries, { ...garisHalus, color: 'rgba(16,185,129,0.5)', priceFormat: formatHarga });
    seri.ichiSpanB = grafik.addSeries(LC.LineSeries, { ...garisHalus, color: 'rgba(239,68,68,0.5)', priceFormat: formatHarga });
  }

  if (op.sr) {
    pitaSr = new PitaSR(keadaan.candle?.sr);
    seri.utama.attachPrimitive(pitaSr);
  }

  primOverlay = new PrimitifOverlayPro();
  seri.utama.attachPrimitive(primOverlay);

  // Panel Volume + Garis MA 20 Volume (dapat disembunyikan sementara lewat ikon mata Volume)
  let idxPanel = 1;
  const faktorPanel = [5.2];
  if (tampilVolume) {
    const pv = idxPanel++;
    faktorPanel.push(1.15);
    seri.volume = grafik.addSeries(
      LC.HistogramSeries,
      { priceFormat: { type: 'custom', formatter: (v) => fmtRingkas.format(v) }, priceLineVisible: false, lastValueVisible: false },
      pv,
    );
    seri.volMa20 = grafik.addSeries(
      LC.LineSeries,
      { ...garisHalus, color: token('--teks'), priceFormat: { type: 'custom', formatter: (v) => fmtRingkas.format(v) } },
      pv,
    );
  }

  // Sub-panel osilator dinamis
  const fmtPct = { type: 'custom', minMove: 0.1, formatter: (v) => `${v > 0 ? '+' : ''}${fmtAngka(v, 0)}%` };
  const fmtOsc = { type: 'custom', minMove: 0.1, formatter: (v) => fmtAngka(v, 1) };

  if (op.slipstream) {
    const p = idxPanel++;
    faktorPanel.push(1.85);
    seri.slipHist = grafik.addSeries(
      LC.HistogramSeries,
      {
        priceFormat: fmtPct,
        priceLineVisible: false,
        lastValueVisible: false,
        autoscaleInfoProvider: () => ({ priceRange: { minValue: -45, maxValue: 45 } }),
      },
      p,
    );
    seri.slipTren = grafik.addSeries(
      LC.LineSeries,
      { ...garisTipis, color: token('--teks'), lastValueVisible: true, priceFormat: fmtPct },
      p,
    );
    seri.slipInst = grafik.addSeries(
      LC.LineSeries,
      { ...garisHalus, lineStyle: LC.LineStyle.Dashed, color: '#0284c7', priceFormat: fmtPct },
      p,
    );
    seri.slipHist.createPriceLine({ price: 0, color: teks2, lineWidth: 1, lineStyle: LC.LineStyle.Solid, axisLabelVisible: false, title: '' });
    primSlip = new PrimitifSlipstream();
    seri.slipHist.attachPrimitive(primSlip);
    seri.slipHist.priceScale().applyOptions({ scaleMargins: { top: 0.18, bottom: 0.08 } });
  }

  if (op.rsi) {
    const p = idxPanel++;
    faktorPanel.push(1.45);
    seri.rsi = grafik.addSeries(
      LC.LineSeries,
      {
        ...garisTipis,
        color: '#7c3aed',
        lastValueVisible: true,
        title: 'RSI',
        priceFormat: fmtOsc,
        autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }),
      },
      p,
    );
    seri.rsiSma = grafik.addSeries(LC.LineSeries, { ...garisHalus, color: '#f59e0b', priceFormat: fmtOsc }, p);
    for (const lv of [70, 50, 30]) {
      seri.rsi.createPriceLine({ price: lv, color: teks2, lineWidth: 1, lineStyle: LC.LineStyle.Dashed, axisLabelVisible: lv !== 50, title: '' });
    }
    seri.rsi.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: 0.08 } });
  }

  if (op.macd) {
    const p = idxPanel++;
    faktorPanel.push(1.55);
    seri.macdHist = grafik.addSeries(LC.HistogramSeries, { priceFormat: fmtOsc, priceLineVisible: false, lastValueVisible: false }, p);
    seri.macdGaris = grafik.addSeries(LC.LineSeries, { ...garisTipis, lineWidth: 1.5, color: '#2563eb', lastValueVisible: true, title: 'MACD', priceFormat: fmtOsc }, p);
    seri.macdSignal = grafik.addSeries(LC.LineSeries, { ...garisTipis, lineWidth: 1.5, color: '#f97316', priceFormat: fmtOsc }, p);
    seri.macdGaris.priceScale().applyOptions({ scaleMargins: { top: 0.1, bottom: 0.1 } });
  }

  if (op.stochRsi) {
    const p = idxPanel++;
    faktorPanel.push(1.4);
    seri.stochK = grafik.addSeries(
      LC.LineSeries,
      {
        ...garisTipis,
        lineWidth: 1.5,
        color: '#2563eb',
        lastValueVisible: true,
        title: '%K',
        priceFormat: fmtOsc,
        autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }),
      },
      p,
    );
    seri.stochD = grafik.addSeries(LC.LineSeries, { ...garisTipis, lineWidth: 1.5, color: '#f97316', priceFormat: fmtOsc }, p);
    for (const lv of [80, 20]) seri.stochK.createPriceLine({ price: lv, color: teks2, lineWidth: 1, lineStyle: LC.LineStyle.Dashed, axisLabelVisible: true, title: '' });
  }

  if (op.cmf) {
    const p = idxPanel++;
    faktorPanel.push(1.35);
    seri.cmf = grafik.addSeries(LC.LineSeries, { ...garisTipis, lineWidth: 1.6, color: '#0f9f6e', lastValueVisible: true, title: 'CMF', priceFormat: fmtPct }, p);
    seri.cmf.createPriceLine({ price: 0, color: teks2, lineWidth: 1, lineStyle: LC.LineStyle.Dashed, axisLabelVisible: false, title: '' });
  }

  if (op.obv) {
    const p = idxPanel++;
    faktorPanel.push(1.35);
    const fmtObv = { type: 'custom', formatter: (v) => fmtRingkas.format(v) };
    seri.obv = grafik.addSeries(LC.LineSeries, { ...garisTipis, lineWidth: 1.6, color: '#0284c7', lastValueVisible: true, title: 'OBV', priceFormat: fmtObv }, p);
    seri.obvEma = grafik.addSeries(LC.LineSeries, { ...garisHalus, color: '#f59e0b', priceFormat: fmtObv }, p);
  }

  if (op.adx) {
    const p = idxPanel++;
    faktorPanel.push(1.4);
    seri.adx = grafik.addSeries(LC.LineSeries, { ...garisTipis, lineWidth: 1.8, color: token('--teks'), lastValueVisible: true, title: 'ADX', priceFormat: fmtOsc }, p);
    seri.plusDi = grafik.addSeries(LC.LineSeries, { ...garisHalus, color: naik, priceFormat: fmtOsc }, p);
    seri.minusDi = grafik.addSeries(LC.LineSeries, { ...garisHalus, color: turun, priceFormat: fmtOsc }, p);
    seri.adx.createPriceLine({ price: 25, color: teks2, lineWidth: 1, lineStyle: LC.LineStyle.Dashed, axisLabelVisible: true, title: '' });
  }

  seri.utama.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.05 } });
  seri.volume?.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0 } });
  const daftarPane = grafik.panes();
  faktorPanel.forEach((f, idx) => daftarPane[idx]?.setStretchFactor(f));

  grafik.subscribeCrosshairMove((param) => {
    perbaruiDraftGambar(param);
    tulisLegenda(param);
  });
  grafik.subscribeClick(tanganiKlikGrafik);
  grafik.timeScale().subscribeVisibleLogicalRangeChange(() => {
    primOverlay?.requestUpdate?.();
    primSlip?.requestUpdate?.();
  });
  isiGrafik(rentang);
}

function segarkanHudMtf() {
  const tampilSmc = apakahIndikatorTampil('strukturPasar');
  renderHudStrukturMtf($('#hud-mtf'), tampilSmc ? keadaan.proData?.smc : null, keadaan.mtfLipat, () => {
    keadaan.mtfLipat = !keadaan.mtfLipat;
    simpanLokal.tulis('pp:mtf-lipat', keadaan.mtfLipat);
    segarkanHudMtf();
    if (primOverlay?.data) {
      primOverlay.data.mtfLipat = keadaan.mtfLipat;
      primOverlay.requestUpdate?.();
    }
  });
}

function isiGrafik(rentang) {
  const d = keadaan.candle;
  if (!grafik || !d) return;
  const bar = ambilBarTampil();
  if (!bar.length) return;

  const naik = token('--naik');
  const turun = token('--turun');
  const t = (b) => b.t + WIB;
  const pro = hitungSemuaIndikatorPro(bar, keadaan.opsi, d.intraday);
  keadaan.proData = pro;

  // Data seri utama
  if (keadaan.tipeGrafik === 'line' || keadaan.tipeGrafik === 'area') {
    seri.utama.setData(bar.map((b) => ({ time: t(b), value: b.c })));
  } else {
    const barSumber = keadaan.tipeGrafik === 'heikin' ? heikinAshi(bar) : bar;
    seri.utama.setData(barSumber.map((b) => ({ time: t(b), open: b.o, high: b.h, low: b.l, close: b.c })));
  }

  seri.volume?.setData(bar.map((b) => ({ time: t(b), value: b.v, color: (b.c >= b.o ? naik : turun) + '6e' })));
  const deretGaris = (arr) => (arr ? bar.flatMap((b, i) => (arr[i] == null ? [] : [{ time: t(b), value: arr[i] }])) : []);

  seri.volMa20?.setData(deretGaris(pro.volMa20));
  seri.sma20?.setData(deretGaris(pro.sma20));
  seri.sma50?.setData(deretGaris(pro.sma50));
  seri.sma100?.setData(deretGaris(pro.sma100));
  seri.sma200?.setData(deretGaris(pro.sma200));
  seri.ema9?.setData(deretGaris(pro.ema9));
  seri.ema21?.setData(deretGaris(pro.ema21));
  seri.ema55?.setData(deretGaris(pro.ema55));

  if (pro.bollinger) {
    seri.bbAtas?.setData(deretGaris(pro.bollinger.atas));
    seri.bbTengah?.setData(deretGaris(pro.bollinger.tengah));
    seri.bbBawah?.setData(deretGaris(pro.bollinger.bawah));
  }
  if (pro.qvwap) {
    seri.qvwap?.setData(deretGaris(pro.qvwap.vwap));
    seri.qvwapAtas1?.setData(deretGaris(pro.qvwap.atas1));
    seri.qvwapBawah1?.setData(deretGaris(pro.qvwap.bawah1));
    seri.qvwapAtas2?.setData(deretGaris(pro.qvwap.atas2));
    seri.qvwapBawah2?.setData(deretGaris(pro.qvwap.bawah2));
  }
  if (pro.supertrend && seri.supertrend) {
    seri.supertrend.setData(
      bar.flatMap((b, i) =>
        pro.supertrend.nilai[i] == null
          ? []
          : [{ time: t(b), value: pro.supertrend.nilai[i], color: pro.supertrend.arah[i] > 0 ? naik : turun }],
      ),
    );
  }
  if (pro.ichimoku) {
    seri.ichiTenkan?.setData(deretGaris(pro.ichimoku.tenkan));
    seri.ichiKijun?.setData(deretGaris(pro.ichimoku.kijun));
    seri.ichiSpanA?.setData(deretGaris(pro.ichimoku.spanA));
    seri.ichiSpanB?.setData(deretGaris(pro.ichimoku.spanB));
  }

  const opEfektif = buatOpsiEfektif();
  if (pitaSr) pitaSr.kanal = d.sr ?? [];
  primOverlay?.setData({
    bar,
    pro,
    opsi: opEfektif,
    mataUang: d.mataUang,
    gambar: gambarSimbolAktif(),
    draftGambar: keadaan.draftGambar,
    legendaLipat: keadaan.legendaLipat,
    mtfLipat: keadaan.mtfLipat,
  });

  if (pro.slipstream && seri.slipHist) {
    seri.slipHist.setData(
      bar.map((b, i) => ({
        time: t(b),
        value: pro.slipstream.netPct[i],
        color: pro.slipstream.netPct[i] >= 0 ? naik : turun,
      })),
    );
    seri.slipTren?.setData(deretGaris(pro.slipstream.trenUtama));
    seri.slipInst?.setData(deretGaris(pro.slipstream.institusional));
    primSlip?.setData({ bar, slipstream: pro.slipstream });
  }

  if (pro.rsi14) {
    seri.rsi?.setData(deretGaris(pro.rsi14));
    seri.rsiSma?.setData(deretGaris(pro.rsiSma14));
  }
  if (pro.macd && seri.macdHist) {
    seri.macdHist.setData(
      bar.flatMap((b, i) => {
        const v = pro.macd.hist[i];
        if (v == null) return [];
        const prev = i > 0 ? (pro.macd.hist[i - 1] ?? 0) : 0;
        const col = v >= 0 ? (v >= prev ? '#10b981' : '#6ee7b7') : v <= prev ? '#ef4444' : '#fca5a5';
        return [{ time: t(b), value: v, color: col }];
      }),
    );
    seri.macdGaris?.setData(deretGaris(pro.macd.garis));
    seri.macdSignal?.setData(deretGaris(pro.macd.signal));
  }
  if (pro.stochRsi) {
    seri.stochK?.setData(deretGaris(pro.stochRsi.k));
    seri.stochD?.setData(deretGaris(pro.stochRsi.d));
  }
  if (pro.cmf20) seri.cmf?.setData(deretGaris(pro.cmf20));
  if (pro.obv) {
    seri.obv?.setData(deretGaris(pro.obv.nilai));
    seri.obvEma?.setData(deretGaris(pro.obv.ema20));
  }
  if (pro.adx) {
    seri.adx?.setData(deretGaris(pro.adx.adx));
    seri.plusDi?.setData(deretGaris(pro.adx.plusDi));
    seri.minusDi?.setData(deretGaris(pro.adx.minusDi));
  }

  // Tabel HUD Struktur Pasar Multi-Timeframe (Pojok Kanan Atas)
  segarkanHudMtf();

  if (rentang) grafik.timeScale().setVisibleLogicalRange(rentang);
  else {
    const n = bar.length;
    const tampil = { '15m': 160, '1h': 180, '1d': 175, '1w': 150 }[d.tf] ?? 160;
    grafik.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - tampil), to: n + (opEfektif.volumeProfile ? 9 : 4) });
  }
  tulisLegenda();
}

function matikanSatuIndikator(kunci) {
  keadaan.opsi[kunci] = false;
  delete keadaan.sembunyi[kunci];
  simpanLokal.tulis('pp:opsi-pro', keadaan.opsi);
  simpanLokal.tulis('pp:sembunyi-pro', keadaan.sembunyi);
  bangunGrafik();
}

function tulisLegenda(param) {
  const d = keadaan.candle;
  const wadah = $('#legenda');
  const bar = ambilBarTampil();
  if (!d || !bar.length) return wadah.replaceChildren();

  let i = bar.length - 1;
  if (param?.time != null) {
    const cari = bar.findIndex((b) => b.t + WIB === param.time);
    if (cari >= 0) i = cari;
  }
  const b = bar[i];
  const sebelum = bar[i - 1];
  const selisih = sebelum ? b.c - sebelum.c : null;
  const ubahPct = sebelum ? (selisih / sebelum.c) * 100 : null;
  const h = (v) => harga(v, d.mataUang);
  const pro = keadaan.proData ?? {};
  const s = uraiId(d.id);

  const bagian = (lbl, v) => el('span', {}, `${lbl} `, el('b', { teks: v }));

  const barisOhlc = el(
    'div',
    { kelas: 'lg-baris lg-baris-utama' },
    el('strong', { teks: `${s.label} · ${d.tf.toUpperCase()}` }),
    el('span', { kelas: 'redup', teks: waktuBar(b.t, d.intraday) }),
    bagian('O', h(b.o)),
    bagian('H', h(b.h)),
    bagian('L', h(b.l)),
    bagian('C', h(b.c)),
    selisih != null
      ? el('span', { kelas: kelasArah(ubahPct), teks: `${selisih >= 0 ? '+' : ''}${h(selisih)} (${persen(ubahPct, false)})` })
      : null,
  );

  const pilIndikator = (kunciMata, label, nilaiTeks, bisaHapus = true) => {
    const tersembunyi = !apakahIndikatorTampil(kunciMata);
    return el(
      'div',
      { kelas: `tv-pil-indikator ${tersembunyi ? 'tersembunyi' : ''}` },
      el('span', { kelas: 'tv-pil-nama', teks: label }),
      tersembunyi
        ? el('em', { kelas: 'tv-pil-info-mati', teks: 'disembunyikan' })
        : nilaiTeks
          ? el('b', { teks: nilaiTeks })
          : null,
      el(
        'button',
        {
          type: 'button',
          kelas: `tv-pil-mata ${tersembunyi ? 'mati' : ''}`,
          title: tersembunyi ? `Tampilkan kembali ${label}` : `Sembunyikan sementara ${label}`,
          'aria-label': tersembunyi ? `Tampilkan ${label}` : `Sembunyikan ${label}`,
          onclick: (e) => {
            e.stopPropagation();
            toggleSembunyiSatu(kunciMata);
          },
        },
        ikonMataSvg(tersembunyi, 13),
      ),
      bisaHapus
        ? el(
            'button',
            {
              type: 'button',
              kelas: 'tv-pil-hapus',
              title: `Hapus ${label} dari grafik`,
              'aria-label': `Hapus ${label}`,
              onclick: (e) => {
                e.stopPropagation();
                matikanSatuIndikator(kunciMata);
              },
            },
            '×',
          )
        : null,
    );
  };

  const fmtPctSigned = (v) => (v == null ? '' : `${v > 0 ? '+' : ''}${fmtAngka(v, 1)}%`);
  const tumpukan = [
    pilIndikator(
      'volume',
      'Volume',
      `${fmtRingkas.format(b.v)}${pro.volMa20?.[i] != null ? ` · MA 20 ${fmtRingkas.format(pro.volMa20[i])}` : ''}`,
      false,
    ),
  ];

  if (keadaan.opsi.strukturPasar) tumpukan.push(pilIndikator('strukturPasar', 'Struktur pasar', pro.smc?.rentang?.labelRentang ?? ''));
  if (keadaan.opsi.wyckoff) {
    const aktifWy = pro.wyckoff?.kotak?.at(-1)?.jenis ?? 'Memindai';
    tumpukan.push(pilIndikator('wyckoff', 'Wyckoff', aktifWy));
  }
  if (keadaan.opsi.qvwap) tumpukan.push(pilIndikator('qvwap', 'QVWAP', pro.qvwap?.vwap[i] != null ? h(pro.qvwap.vwap[i]) : ''));
  if (keadaan.opsi.volumeProfile) {
    tumpukan.push(pilIndikator('volumeProfile', 'Volume profile', pro.volumeProfile?.poc != null ? `POC ${h(pro.volumeProfile.poc)}` : ''));
  }
  if (keadaan.opsi.sr) {
    const { resisten, support } = d.sr?.length ? srTerdekat(d.sr, b.c) : {};
    tumpukan.push(pilIndikator('sr', 'S/R Channel', [support && `S ${h(support.bawah)}`, resisten && `R ${h(resisten.atas)}`].filter(Boolean).join(' · ')));
  }
  if (keadaan.opsi.sma20) tumpukan.push(pilIndikator('sma20', 'SMA 20', pro.sma20?.[i] != null ? h(pro.sma20[i]) : ''));
  if (keadaan.opsi.sma50) tumpukan.push(pilIndikator('sma50', 'SMA 50', pro.sma50?.[i] != null ? h(pro.sma50[i]) : ''));
  if (keadaan.opsi.sma100) tumpukan.push(pilIndikator('sma100', 'SMA 100', pro.sma100?.[i] != null ? h(pro.sma100[i]) : ''));
  if (keadaan.opsi.sma200) tumpukan.push(pilIndikator('sma200', 'SMA 200', pro.sma200?.[i] != null ? h(pro.sma200[i]) : ''));
  if (keadaan.opsi.emaRibbon) {
    tumpukan.push(
      pilIndikator(
        'emaRibbon',
        'EMA 9/21/55',
        pro.ema9?.[i] != null ? `${h(pro.ema9[i])} · ${h(pro.ema21?.[i])} · ${h(pro.ema55?.[i])}` : '',
      ),
    );
  }
  if (keadaan.opsi.bollinger) {
    tumpukan.push(
      pilIndikator(
        'bollinger',
        'BB 20',
        pro.bollinger?.tengah[i] != null ? `${h(pro.bollinger.bawah[i])} – ${h(pro.bollinger.atas[i])}` : '',
      ),
    );
  }
  if (keadaan.opsi.supertrend) {
    tumpukan.push(pilIndikator('supertrend', 'Supertrend', pro.supertrend?.nilai[i] != null ? h(pro.supertrend.nilai[i]) : ''));
  }
  if (keadaan.opsi.ichimoku) {
    tumpukan.push(
      pilIndikator(
        'ichimoku',
        'Ichimoku',
        pro.ichimoku?.tenkan[i] != null ? `${h(pro.ichimoku.tenkan[i])} / ${h(pro.ichimoku.kijun?.[i])}` : '',
      ),
    );
  }
  if (keadaan.opsi.psar) tumpukan.push(pilIndikator('psar', 'PSAR', pro.psar?.nilai[i] != null ? h(pro.psar.nilai[i]) : ''));
  if (keadaan.opsi.slipstream) {
    tumpukan.push(pilIndikator('slipstream', 'Slipstream', fmtPctSigned(pro.slipstream?.netPct?.[i])));
  }
  if (keadaan.opsi.rsi) tumpukan.push(pilIndikator('rsi', 'RSI 14', pro.rsi14?.[i] != null ? fmtAngka(pro.rsi14[i], 1) : ''));
  if (keadaan.opsi.macd) tumpukan.push(pilIndikator('macd', 'MACD', pro.macd?.garis?.[i] != null ? fmtAngka(pro.macd.garis[i], 1) : ''));
  if (keadaan.opsi.stochRsi) {
    tumpukan.push(pilIndikator('stochRsi', 'Stoch RSI', pro.stochRsi?.k?.[i] != null ? fmtAngka(pro.stochRsi.k[i], 1) : ''));
  }
  if (keadaan.opsi.cmf) tumpukan.push(pilIndikator('cmf', 'CMF 20', fmtPctSigned(pro.cmf20?.[i])));
  if (keadaan.opsi.obv) tumpukan.push(pilIndikator('obv', 'OBV', pro.obv?.nilai?.[i] != null ? fmtRingkas.format(pro.obv.nilai[i]) : ''));
  if (keadaan.opsi.adx) tumpukan.push(pilIndikator('adx', 'ADX 14', pro.adx?.adx?.[i] != null ? fmtAngka(pro.adx.adx[i], 1) : ''));

  wadah.replaceChildren(
    barisOhlc,
    !keadaan.legendaLipat ? el('div', { kelas: 'tv-tumpukan-indikator' }, ...tumpukan) : null,
    el(
      'div',
      { kelas: 'tv-legenda-kontrol' },
      el(
        'button',
        {
          type: 'button',
          kelas: 'tv-lipat-legenda',
          title: keadaan.legendaLipat ? 'Tampilkan daftar indikator aktif' : 'Lipat daftar indikator aktif',
          onclick: () => {
            keadaan.legendaLipat = !keadaan.legendaLipat;
            simpanLokal.tulis('pp:legenda-lipat', keadaan.legendaLipat);
            tulisLegenda();
            if (primOverlay?.data) {
              primOverlay.data.legendaLipat = keadaan.legendaLipat;
              primOverlay.requestUpdate?.();
            }
          },
        },
        keadaan.legendaLipat ? `▾ ${tumpukan.length} indikator` : '▴',
      ),
      el(
        'button',
        {
          type: 'button',
          kelas: `tv-lipat-legenda tv-mata-semua-kecil ${keadaan.semuaSembunyi ? 'mati' : ''}`,
          title: keadaan.semuaSembunyi ? 'Tampilkan kembali semua indikator' : 'Sembunyikan sementara semua indikator',
          onclick: toggleSembunyiSemua,
        },
        ikonMataSvg(keadaan.semuaSembunyi, 12),
        el('span', { teks: keadaan.semuaSembunyi ? 'Tampilkan semua' : 'Sembunyikan semua' }),
      ),
    ),
  );
}

function waktuBar(t, intraday) {
  const iso = new Date((t + WIB) * 1000).toISOString();
  return intraday ? `${iso.slice(0, 10)} ${iso.slice(11, 16)} WIB` : iso.slice(0, 10);
}

// --- interaksi: Alat Gambar, Modal Indikator, Replay, Rentang Cepat & Fullscreen ---

function setStatusAlat(teks = '') {
  const elStatus = $('#status-alat-gambar');
  if (elStatus) elStatus.textContent = teks;
}

function pilihAlatGambar(alat) {
  keadaan.alatGambar = alat;
  keadaan.titikAwalGambar = null;
  keadaan.draftGambar = null;
  for (const b of document.querySelectorAll('#alat-gambar [data-alat]')) {
    b.setAttribute('aria-pressed', String(b.dataset.alat === alat));
  }
  const petunjuk = {
    kursor: '',
    trendline: 'Mode Garis Tren: klik titik awal lalu titik akhir di grafik (Esc untuk batal)',
    hline: 'Mode Garis Horizontal: klik level harga pada grafik',
    box: 'Mode Kotak Zona: klik sudut awal lalu sudut akhir di grafik',
    fib: 'Mode Fibonacci: klik titik ayunan awal lalu ayunan akhir',
    ukur: 'Mode Pengukur: klik candle awal lalu candle tujuan',
  };
  setStatusAlat(petunjuk[alat] ?? '');
  primOverlay?.setData({
    bar: ambilBarTampil(),
    pro: keadaan.proData ?? {},
    opsi: buatOpsiEfektif(),
    mataUang: keadaan.candle?.mataUang ?? 'IDR',
    gambar: gambarSimbolAktif(),
    draftGambar: null,
    legendaLipat: keadaan.legendaLipat,
    mtfLipat: keadaan.mtfLipat,
  });
}

function koordinatKeTitikGrafik(param) {
  const bar = ambilBarTampil();
  if (!param?.point || !seri.utama || !bar.length) return null;
  const p = seri.utama.coordinateToPrice(param.point.y);
  if (p == null || !Number.isFinite(p)) return null;
  let tAsli = param.time != null ? param.time - WIB : null;
  if (tAsli == null) {
    const log = grafik.timeScale().coordinateToLogical(param.point.x);
    if (log != null) {
      const idx = Math.max(0, Math.min(bar.length - 1, Math.round(log)));
      tAsli = bar[idx].t;
    }
  }
  return tAsli != null ? { t: tAsli, p } : null;
}

function perbaruiDraftGambar(param) {
  if (keadaan.alatGambar === 'kursor' || !keadaan.titikAwalGambar) return;
  const titik = koordinatKeTitikGrafik(param);
  if (!titik) return;
  keadaan.draftGambar = {
    jenis: keadaan.alatGambar,
    t1: keadaan.titikAwalGambar.t,
    p1: keadaan.titikAwalGambar.p,
    t2: titik.t,
    p2: titik.p,
  };
  primOverlay?.setData({
    bar: ambilBarTampil(),
    pro: keadaan.proData ?? {},
    opsi: buatOpsiEfektif(),
    mataUang: keadaan.candle?.mataUang ?? 'IDR',
    gambar: gambarSimbolAktif(),
    draftGambar: keadaan.draftGambar,
    legendaLipat: keadaan.legendaLipat,
    mtfLipat: keadaan.mtfLipat,
  });
}

function tanganiKlikGrafik(param) {
  const d = keadaan.candle;
  if (!d?.bar?.length) return;

  // 1. Bila sedang memilih titik awal Bar Replay
  if (keadaan.replay.memilihTitik && param?.time != null) {
    const idx = d.bar.findIndex((b) => b.t + WIB >= param.time);
    if (idx >= 15) {
      keadaan.replay.aktif = true;
      keadaan.replay.memilihTitik = false;
      keadaan.replay.idx = idx;
      setStatusAlat(`Replay aktif di ${waktuBar(d.bar[idx].t, d.intraday)} (${idx + 1}/${d.bar.length} bar)`);
      isiGrafik(null);
    }
    return;
  }

  // 2. Bila sedang memakai Alat Gambar
  if (keadaan.alatGambar === 'kursor') return;
  const titik = koordinatKeTitikGrafik(param);
  if (!titik) return;

  if (keadaan.alatGambar === 'hline') {
    const daftar = [...gambarSimbolAktif(), { jenis: 'hline', p1: titik.p, warna: '#2563eb' }];
    simpanGambarSimbol(daftar);
    pilihAlatGambar('kursor');
    return;
  }

  if (!keadaan.titikAwalGambar) {
    keadaan.titikAwalGambar = titik;
    setStatusAlat('Titik pertama dikunci — geser & klik titik kedua untuk menyelesaikan');
  } else {
    const baru = {
      jenis: keadaan.alatGambar,
      t1: keadaan.titikAwalGambar.t,
      p1: keadaan.titikAwalGambar.p,
      t2: titik.t,
      p2: titik.p,
      warna: '#2563eb',
    };
    simpanGambarSimbol([...gambarSimbolAktif(), baru]);
    pilihAlatGambar('kursor');
  }
}

for (const b of document.querySelectorAll('#alat-gambar [data-alat]')) {
  b.addEventListener('click', () => pilihAlatGambar(b.dataset.alat));
}
$('#alat-undo')?.addEventListener('click', () => {
  const daftar = gambarSimbolAktif();
  if (!daftar.length) return;
  simpanGambarSimbol(daftar.slice(0, -1));
  isiGrafik(grafik?.timeScale().getVisibleLogicalRange());
});
$('#alat-hapus')?.addEventListener('click', () => {
  if (!gambarSimbolAktif().length) return;
  simpanGambarSimbol([]);
  isiGrafik(grafik?.timeScale().getVisibleLogicalRange());
});

// Tipe Grafik
if ($('#pilih-tipe-grafik')) {
  $('#pilih-tipe-grafik').value = keadaan.tipeGrafik;
  $('#pilih-tipe-grafik').addEventListener('change', (e) => {
    keadaan.tipeGrafik = e.target.value;
    simpanLokal.tulis('pp:tipe-grafik', keadaan.tipeGrafik);
    bangunGrafik();
  });
}

// Modal Katalog Indikator & Preset Cepat
function perbaruiModalIndikator() {
  const wadah = $('#modal-indikator');
  if (!wadah) return;
  wadah.hidden = !keadaan.modalIndikatorBuka;
  if (!keadaan.modalIndikatorBuka) {
    wadah.replaceChildren();
    return;
  }
  renderModalIndikator({
    wadah,
    opsi: keadaan.opsi,
    sembunyi: keadaan.sembunyi,
    cari: keadaan.cariIndikator,
    onCari: (q) => {
      keadaan.cariIndikator = q;
    },
    onToggle: (kunci) => {
      keadaan.opsi[kunci] = !keadaan.opsi[kunci];
      if (keadaan.opsi[kunci]) {
        keadaan.sembunyi[kunci] = false;
        keadaan.semuaSembunyi = false;
        simpanLokal.tulis('pp:sembunyi-pro', keadaan.sembunyi);
        simpanLokal.tulis('pp:semua-sembunyi', false);
      }
      simpanLokal.tulis('pp:opsi-pro', keadaan.opsi);
      perbaruiModalIndikator();
      bangunGrafik();
    },
    onToggleSembunyi: (kunci) => {
      toggleSembunyiSatu(kunci);
    },
    onPreset: (idPreset) => {
      const pr = PRESET_INDIKATOR[idPreset];
      if (!pr) return;
      keadaan.opsi = { ...pr.opsi };
      keadaan.sembunyi = {};
      keadaan.semuaSembunyi = false;
      simpanLokal.tulis('pp:opsi-pro', keadaan.opsi);
      simpanLokal.tulis('pp:sembunyi-pro', {});
      simpanLokal.tulis('pp:semua-sembunyi', false);
      perbaruiModalIndikator();
      bangunGrafik();
    },
    onTutup: () => {
      keadaan.modalIndikatorBuka = false;
      perbaruiModalIndikator();
    },
  });
}

$('#tombol-modal-indikator')?.addEventListener('click', () => {
  keadaan.modalIndikatorBuka = !keadaan.modalIndikatorBuka;
  keadaan.cariIndikator = '';
  perbaruiModalIndikator();
  $('#modal-indikator .tv-modal-cari')?.focus();
});

$('#tombol-mata-semua')?.addEventListener('click', toggleSembunyiSemua);

for (const btn of document.querySelectorAll('[data-preset-cepat]')) {
  btn.addEventListener('click', () => {
    const pr = PRESET_INDIKATOR[btn.dataset.presetCepat];
    if (!pr) return;
    keadaan.opsi = { ...pr.opsi };
    keadaan.sembunyi = {};
    keadaan.semuaSembunyi = false;
    simpanLokal.tulis('pp:opsi-pro', keadaan.opsi);
    simpanLokal.tulis('pp:sembunyi-pro', {});
    simpanLokal.tulis('pp:semua-sembunyi', false);
    bangunGrafik();
  });
}

// Mode Bar Replay
function hentikanTimerReplay() {
  clearInterval(keadaan.replay.timer);
  keadaan.replay.timer = null;
  keadaan.replay.jalan = false;
  if ($('#replay-main')) $('#replay-main').textContent = '▶ Main';
}

function keluarReplay() {
  hentikanTimerReplay();
  keadaan.replay.aktif = false;
  keadaan.replay.memilihTitik = false;
  keadaan.replay.idx = null;
  if ($('#bar-replay')) $('#bar-replay').hidden = true;
  $('#tombol-replay')?.setAttribute('aria-pressed', 'false');
  setStatusAlat('');
  isiGrafik(null);
}

function langkahReplaySatu() {
  const d = keadaan.candle;
  if (!d?.bar?.length || !keadaan.replay.aktif) return;
  if (keadaan.replay.idx < d.bar.length - 1) {
    keadaan.replay.idx++;
    setStatusAlat(`Replay: ${waktuBar(d.bar[keadaan.replay.idx].t, d.intraday)} (${keadaan.replay.idx + 1}/${d.bar.length})`);
    isiGrafik(null);
  } else {
    hentikanTimerReplay();
    setStatusAlat('Replay mencapai candle terakhir');
  }
}

$('#tombol-replay')?.addEventListener('click', () => {
  const bar = keadaan.candle?.bar;
  if (!bar?.length) return;
  if (keadaan.replay.aktif || !$('#bar-replay')?.hidden) {
    keluarReplay();
    return;
  }
  $('#bar-replay').hidden = false;
  $('#tombol-replay').setAttribute('aria-pressed', 'true');
  keadaan.replay.aktif = true;
  keadaan.replay.idx = Math.max(20, bar.length - 45);
  setStatusAlat(`Replay aktif (${keadaan.replay.idx + 1}/${bar.length} bar) — klik 📍 Pilih Titik untuk mulai dari tanggal lain`);
  isiGrafik(null);
});
$('#replay-pilih')?.addEventListener('click', () => {
  hentikanTimerReplay();
  keadaan.replay.memilihTitik = true;
  setStatusAlat('Klik pada salah satu candle di grafik untuk memotong waktu ke titik tersebut…');
});
$('#replay-maju')?.addEventListener('click', langkahReplaySatu);
$('#replay-main')?.addEventListener('click', () => {
  if (keadaan.replay.jalan) {
    hentikanTimerReplay();
    return;
  }
  keadaan.replay.jalan = true;
  $('#replay-main').textContent = '⏸ Jeda';
  const ms = Number($('#replay-cepat')?.value) || 500;
  keadaan.replay.timer = setInterval(langkahReplaySatu, ms);
});
$('#replay-cepat')?.addEventListener('change', () => {
  if (keadaan.replay.jalan) {
    hentikanTimerReplay();
    $('#replay-main')?.click();
  }
});
$('#replay-keluar')?.addEventListener('click', keluarReplay);

// Rentang Waktu Cepat di Kaki Grafik (7H, 1B, 3B, 6B, YTD, 1T, 5T, Semua)
for (const btn of document.querySelectorAll('#pilih-rentang-cepat [data-rentang]')) {
  btn.addEventListener('click', () => {
    const bar = ambilBarTampil();
    if (!grafik || !bar.length) return;
    const kode = btn.dataset.rentang;
    const akhirTs = bar.at(-1).t;
    const thnKini = new Date((akhirTs + WIB) * 1000).getUTCFullYear();
    const ytdTs = Date.UTC(thnKini, 0, 1) / 1000 - WIB;
    const batasDetik = {
      '7D': 7 * 86400,
      '1M': 31 * 86400,
      '3M': 92 * 86400,
      '6M': 183 * 86400,
      '1Y': 366 * 86400,
      '5Y': 5 * 366 * 86400,
    }[kode];

    let idxMulai = 0;
    if (kode === 'YTD') {
      const f = bar.findIndex((b) => b.t >= ytdTs);
      idxMulai = f >= 0 ? f : 0;
    } else if (batasDetik) {
      const f = bar.findIndex((b) => b.t >= akhirTs - batasDetik);
      idxMulai = f >= 0 ? f : 0;
    }
    for (const x of document.querySelectorAll('#pilih-rentang-cepat [data-rentang]')) {
      x.setAttribute('aria-pressed', String(x === btn));
    }
    grafik.timeScale().setVisibleLogicalRange({
      from: Math.max(0, idxMulai - 2),
      to: bar.length + (keadaan.opsi.volumeProfile ? 9 : 4),
    });
  });
}

// Layar Penuh Grafik & Jam Live WIB
$('#tombol-layar-penuh')?.addEventListener('click', () => {
  const kartu = $('#kartu-grafik');
  if (!kartu) return;
  if (document.fullscreenElement) document.exitFullscreen?.();
  else if (kartu.requestFullscreen) {
    kartu.requestFullscreen().catch(() => {
      kartu.classList.toggle('tv-layar-penuh');
      bangunGrafik();
    });
  } else {
    kartu.classList.toggle('tv-layar-penuh');
    bangunGrafik();
  }
});
document.addEventListener('fullscreenchange', () => {
  if (grafik) bangunGrafik();
});

function perbaruiJamWib() {
  const elJam = $('#jam-wib');
  if (!elJam) return;
  const s = new Date().toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZone: 'Asia/Jakarta',
  });
  elJam.textContent = `${s} UTC+7`;
}
perbaruiJamWib();
setInterval(perbaruiJamWib, 1000);

let nomorMuat = 0;

async function muatCandle({ diam = false } = {}) {
  const id = keadaan.aktif;
  const tf = keadaan.tf;
  const nomor = ++nomorMuat;
  const bungkus = $('.grafik-bungkus');
  const galat = $('#galat-grafik');
  if (!diam) bungkus.classList.add('memuat');
  try {
    const d = await api(`/api/candle?id=${encodeURIComponent(id)}&tf=${tf}`);
    if (nomor !== nomorMuat) return;
    const lama = keadaan.candle;
    if (lama?.id !== d.id && keadaan.replay.aktif) keluarReplay();
    keadaan.candle = d;
    galat.hidden = true;
    if (!keadaan.kutipan[d.id] && d.bar.length) {
      $('#sim-harga').textContent = `${harga(d.bar.at(-1).c, d.mataUang)} ${d.mataUang}`;
      $('#sim-ubah').textContent = '';
    }
    if (!grafik || lama?.id !== d.id || lama?.tf !== d.tf) {
      bangunGrafik(null);
    } else if (!keadaan.replay.aktif) {
      const r = grafik.timeScale().getVisibleLogicalRange();
      isiGrafik(r && r.to < lama.bar.length - 2 ? r : null);
    }
  } catch (err) {
    if (nomor !== nomorMuat) return;
    galat.textContent = `Gagal memuat grafik: ${err.message}`;
    galat.hidden = false;
  } finally {
    if (nomor === nomorMuat) bungkus.classList.remove('memuat');
  }
}

// Harga langsung dari SSE memperbarui bar terakhir kalau waktunya masih dalam bar itu.
function perbaruiBarTerakhir(k) {
  const d = keadaan.candle;
  if (keadaan.replay.aktif || !d || d.id !== keadaan.aktif || k?.basi || k?.galat || !k?.harga || !k.waktu) return;
  const b = d.bar.at(-1);
  if (!b || k.waktu < b.t || k.waktu >= b.t + DETIK_TF[d.tf]) return;
  b.c = k.harga;
  b.h = Math.max(b.h, k.harga);
  b.l = Math.min(b.l, k.harga);
  if (keadaan.tipeGrafik === 'line' || keadaan.tipeGrafik === 'area') {
    seri.utama?.update({ time: b.t + WIB, value: b.c });
  } else if (keadaan.tipeGrafik !== 'heikin') {
    seri.utama?.update({ time: b.t + WIB, open: b.o, high: b.h, low: b.l, close: b.c });
  }
  tulisLegenda();
}

for (const tombol of document.querySelectorAll('#pilih-tf button')) {
  tombol.addEventListener('click', () => {
    keadaan.tf = tombol.dataset.tf;
    simpanLokal.tulis('pp:tf', keadaan.tf);
    if (keadaan.replay.aktif) keluarReplay();
    tandaiTf();
    simpanHash();
    muatCandle();
  });
}
function tandaiTf() {
  for (const t of document.querySelectorAll('#pilih-tf button')) t.setAttribute('aria-pressed', String(t.dataset.tf === keadaan.tf));
  perbaruiTautanCsv();
}

function perbaruiTautanCsv() {
  if (keadaan.aktif) $('#unduh-csv').href = `/api/candle.csv?id=${encodeURIComponent(keadaan.aktif)}&tf=${keadaan.tf}`;
}

// --- fundamental ---------------------------------------------------------

async function muatFundamental(id) {
  const wadah = $('#fundamental');
  wadah.classList.add('memuat');
  try {
    const f = await api(`/api/fundamental?id=${encodeURIComponent(id)}`);
    if (id !== keadaan.aktif) return;
    const mataUang = uraiId(id).mataUang;
    const isi = [];
    if (f.info.length || f.situs)
      isi.push(
        el(
          'div',
          { kelas: 'fd-info' },
          f.info.map(([k, v]) => el('span', { kelas: 'fd-chip' }, `${k} `, el('b', { teks: v }))),
          f.situs && el('a', { kelas: 'fd-chip', href: f.situs, target: '_blank', rel: 'noopener noreferrer', teks: 'Situs resmi ↗' }),
        ),
      );
    isi.push(
      el(
        'div',
        { kelas: 'fd-grid' },
        f.kelompok.map((g) =>
          el(
            'div',
            { kelas: 'fd-kelompok' },
            el('h3', { teks: g.judul }),
            el(
              'dl',
              {},
              g.baris.map(([label, nilai, format, ket]) =>
                el(
                  'div',
                  { kelas: 'fd-r' },
                  el('dt', { teks: label, title: ket || null }),
                  el('dd', { teks: nilaiFundamental(nilai, format, mataUang), kelas: format === 'pct' && label.startsWith('Pertumbuhan') ? kelasArah(nilai) : null }),
                ),
              ),
            ),
          ),
        ),
      ),
    );
    if (f.ringkasan)
      isi.push(el('details', { kelas: 'fd-ringkasan' }, el('summary', { teks: 'Profil (bahasa Inggris)' }), el('p', { teks: f.ringkasan.slice(0, 1500) })));
    wadah.replaceChildren(...isi);
  } catch (err) {
    if (id === keadaan.aktif) wadah.replaceChildren(el('p', { kelas: 'kosong', teks: err.message }));
  } finally {
    if (id === keadaan.aktif) wadah.classList.remove('memuat');
  }
}

// --- tab panel bawah (fundamental / berita / berdampingan) ---------------

function terapkanTabBawah() {
  const mode = keadaan.tabBawah;
  const panelBawah = $('#panel-bawah');
  if (panelBawah) panelBawah.dataset.mode = mode;
  const pf = $('#panel-fundamental');
  const pb = $('#panel-berita');
  if (pf) pf.hidden = mode === 'berita';
  if (pb) pb.hidden = mode === 'fundamental';
  for (const b of document.querySelectorAll('[data-tab-bawah]')) {
    b.setAttribute('aria-pressed', String(b.dataset.tabBawah === mode));
  }
}

for (const b of document.querySelectorAll('[data-tab-bawah]')) {
  b.addEventListener('click', () => {
    keadaan.tabBawah = b.dataset.tabBawah;
    simpanLokal.tulis('pp:tab-bawah', keadaan.tabBawah);
    terapkanTabBawah();
  });
}

// --- berita --------------------------------------------------------------

const LABEL_SENTIMEN = { positif: '▲ positif', negatif: '▼ negatif', netral: '• netral' };

function renderIsiBerita() {
  const wadah = $('#berita');
  const data = keadaan.beritaTerakhir;
  if (!data) return;
  const { item } = data;
  if (!item.length) {
    wadah.replaceChildren(el('p', { kelas: 'kosong', teks: 'Tidak ada berita dalam 30 hari terakhir.' }));
    return;
  }
  const hitung = { positif: 0, negatif: 0, netral: 0 };
  for (const b of item) hitung[b.sentimen.label]++;
  const tersaring = saringBerita(item, keadaan.sentimenBerita);
  const opsiSentimen = [
    ['semua', `Semua (${item.length})`, ''],
    ['positif', `▲ Positif (${hitung.positif})`, 'naik'],
    ['negatif', `▼ Negatif (${hitung.negatif})`, 'turun'],
    ['netral', `• Netral (${hitung.netral})`, ''],
  ];
  wadah.replaceChildren(
    el(
      'div',
      { kelas: 'br-saring', role: 'group', 'aria-label': 'Saring sentimen berita' },
      opsiSentimen.map(([k, label, kls]) =>
        el(
          'button',
          {
            type: 'button',
            kelas: `br-chip ${kls}`.trim(),
            'aria-pressed': String(keadaan.sentimenBerita === k),
            onclick: () => {
              keadaan.sentimenBerita = k;
              renderIsiBerita();
            },
          },
          label,
        ),
      ),
    ),
    tersaring.length
      ? el(
          'ul',
          { kelas: 'br-daftar' },
          tersaring.map((b) =>
            el(
              'li',
              {},
              el('span', {
                kelas: `br-sent ${b.sentimen.label === 'positif' ? 'naik' : b.sentimen.label === 'negatif' ? 'turun' : ''}`,
                'data-label': b.sentimen.label,
                teks: LABEL_SENTIMEN[b.sentimen.label],
                title: b.sentimen.kata.length ? `Kata kunci: ${b.sentimen.kata.join(', ')}` : 'Tidak ada kata kunci sentimen',
              }),
              el(
                'div',
                {},
                el('a', { kelas: 'br-judul', href: b.tautan, target: '_blank', rel: 'noopener noreferrer', teks: b.judul }),
                el('div', { kelas: 'br-meta', teks: [b.sumber, b.waktu ? waktuRelatif(b.waktu) : ''].filter(Boolean).join(' · ') }),
              ),
            ),
          ),
        )
      : el('p', { kelas: 'kosong', teks: 'Tidak ada berita untuk filter sentimen ini.' }),
  );
}

async function muatBerita(id) {
  const wadah = $('#berita');
  wadah.classList.add('memuat');
  const badge = $('#berita-badge');
  try {
    const { kueri, item } = await api(`/api/berita?id=${encodeURIComponent(id)}`);
    if (id !== keadaan.aktif) return;
    keadaan.beritaTerakhir = { kueri, item };
    keadaan.sentimenBerita = 'semua';
    $('#berita-kueri').textContent = `· “${kueri}”, 30 hari`;
    if (badge) {
      badge.textContent = String(item.length);
      badge.hidden = !item.length;
    }
    renderIsiBerita();
  } catch (err) {
    if (id === keadaan.aktif) {
      if (badge) badge.hidden = true;
      wadah.replaceChildren(el('p', { kelas: 'kosong', teks: `Gagal memuat berita: ${err.message}` }));
    }
  } finally {
    if (id === keadaan.aktif) wadah.classList.remove('memuat');
  }
}

// --- alert ---------------------------------------------------------------

function teksAturan(a) {
  const s = uraiId(a.id);
  const k = keadaan.kondisi[a.kondisi];
  const nilai = k?.satuan === '%' ? `${fmtAngka(a.nilai, 2)}%` : harga(a.nilai, s.mataUang);
  return `${k?.label ?? a.kondisi} ${nilai}`;
}

function renderAlert() {
  const wadah = $('#daftar-alert');
  $('#alert-count').textContent = `${keadaan.aturan.filter((a) => a.status === 'aktif').length} aktif`;
  const urut = [...keadaan.aturan].sort((a, b) => (a.status === b.status ? b.dibuat - a.dibuat : a.status === 'terpicu' ? -1 : 1));
  wadah.replaceChildren(
    ...urut.map((a) => {
      const s = uraiId(a.id);
      const status =
        a.status === 'terpicu'
          ? `Terpicu ${jamMenit(a.terpicu.waktu)} di ${harga(a.terpicu.harga, s.mataUang)}`
          : `Aktif · ${keadaan.kutipan[a.id]?.basi ? 'menunggu data baru · harga terakhir' : 'harga kini'} ${harga(keadaan.kutipan[a.id]?.harga, s.mataUang)}`;
      return el(
        'div',
        { kelas: 'al-baris', 'data-status': a.status },
        el('div', { kelas: 'al-aturan' }, el('button', { type: 'button', teks: s.label, onclick: () => pilihSimbol(a.id) }), ` ${teksAturan(a)}`),
        el('div', { kelas: 'al-status', teks: status }),
        el(
          'div',
          { kelas: 'al-aksi' },
          a.status === 'terpicu' && el('button', { type: 'button', teks: 'Aktifkan', onclick: () => aktifkanAlert(a.aid) }),
          el('button', { type: 'button', teks: 'Hapus', 'aria-label': `Hapus alert ${s.label}`, onclick: () => hapusAlert(a.aid) }),
        ),
      );
    }),
  );
}

$('#form-alert').addEventListener('submit', async (e) => {
  e.preventDefault();
  const galat = $('#galat-alert');
  galat.textContent = '';
  try {
    const a = await api('/api/alert', {
      method: 'POST',
      body: { id: keadaan.aktif, kondisi: $('#alert-kondisi').value, nilai: $('#alert-nilai').value },
    });
    // Aturan yang langsung terpenuhi datang lewat SSE; jangan dobel.
    if (!keadaan.aturan.some((x) => x.aid === a.aid)) keadaan.aturan.push(a);
    setLipatAlert(false);
    renderAlert();
    mintaIzinNotifikasi();
  } catch (err) {
    galat.textContent = err.message;
  }
});

$('#alert-kondisi').addEventListener('change', isiNilaiAlertAwal);

function isiNilaiAlertAwal() {
  const k = keadaan.kutipan[keadaan.aktif];
  const persenan = keadaan.kondisi[$('#alert-kondisi').value]?.satuan === '%';
  const input = $('#alert-nilai');
  if (persenan) input.value = 5;
  else if (k?.harga) input.value = +k.harga.toPrecision(6);
}

async function aktifkanAlert(aid) {
  const a = await api(`/api/alert/aktifkan?aid=${aid}`, { method: 'POST' });
  keadaan.aturan = keadaan.aturan.map((x) => (x.aid === aid ? a : x));
  renderAlert();
}

async function hapusAlert(aid) {
  await api(`/api/alert?aid=${aid}`, { method: 'DELETE' });
  keadaan.aturan = keadaan.aturan.filter((x) => x.aid !== aid);
  renderAlert();
}

function aturanTerpicu(a) {
  const i = keadaan.aturan.findIndex((x) => x.aid === a.aid);
  if (i >= 0) keadaan.aturan[i] = a;
  else keadaan.aturan.push(a);
  renderAlert();
  const s = uraiId(a.id);
  const judul = `${s.label} ${teksAturan(a)}`;
  const isi = `Harga ${harga(a.terpicu.harga, s.mataUang)} ${s.mataUang} (${persen(a.terpicu.perubahanPct)})`;
  tampilkanToast(judul, isi);
  bunyi();
  if ('Notification' in window && Notification.permission === 'granted') {
    const n = new Notification(`Alert: ${judul}`, { body: isi, tag: a.aid });
    n.onclick = () => {
      window.focus();
      pilihSimbol(a.id);
    };
  }
}

function tampilkanToast(judul, isi) {
  const t = el('div', { kelas: 'toast-isi' }, el('b', { teks: judul }), isi);
  $('#toast').append(t);
  setTimeout(() => t.remove(), 12_000);
}

function bunyi() {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.frequency.value = 880;
    g.gain.setValueAtTime(0.12, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
    osc.connect(g).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.5);
  } catch {}
}

function mintaIzinNotifikasi() {
  if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().then(tombolNotif);
}
function tombolNotif() {
  const b = $('#tombol-notif');
  b.hidden = !('Notification' in window) || Notification.permission !== 'default';
}
$('#tombol-notif').addEventListener('click', mintaIzinNotifikasi);

// --- pilih simbol & hash -------------------------------------------------

function pilihSimbol(id) {
  keadaan.aktif = id;
  simpanHash();
  for (const b of document.querySelectorAll('.wl-baris')) b.setAttribute('aria-current', String(b.dataset.id === id));
  perbaruiHeader();
  perbaruiTautanCsv();
  $('#alert-nilai').value = '';
  isiNilaiAlertAwal();
  $('#galat-alert').textContent = '';
  if (!keadaan.kutipan[id]?.harga) {
    api(`/api/kutipan?id=${encodeURIComponent(id)}`)
      .then((k) => {
        if (k && Object.keys(k).length) {
          keadaan.kutipan[id] = { ...keadaan.kutipan[id], ...k };
          perbaruiBarisWatchlist(id);
          if (keadaan.aktif === id) {
            perbaruiHeader();
            if (!$('#alert-nilai').value) isiNilaiAlertAwal();
          }
        }
      })
      .catch(() => {});
  }
  muatCandle();
  muatFundamental(id);
  muatBerita(id);
}

function simpanHash() {
  if (tampilan === 'dasbor') history.replaceState(null, '', `#${keadaan.aktif}@${keadaan.tf}`);
  simpanLokal.tulis('pp:aktif', keadaan.aktif);
}

// --- tampilan: dasbor / screener ------------------------------------------

// Tampilan selain dasbor dimuat malas (modul terpisah) dan punya buka()/tutup().
const MODUL_TAMPILAN = {
  makro: () => import('./makro.js'),
  screener: () => import('./screener.js'),
  investasi: () => import('./investasi.js'),
  quant: () => import('./quant.js'),
  lomba: () => import('./lomba.js'),
};
const INFO_TAMPILAN = {
  dasbor: ['Ruang pantau Anda.', 'Harga, grafik, dan kabar pasar dalam satu tempat.'],
  makro: ['Terminal Makro Global & Indonesia.', 'Suku bunga bank sentral, siklus 4-Quad dunia, risiko & dolar, komoditas, likuiditas, kalender ekonomi, serta kompas porsi cash & rotasi 11 sektor saham BEI.'],
  screener: ['Screener pasar.', 'Saring saham dan kripto berdasarkan sinyal yang ingin Anda pantau.'],
  investasi: ['Investasi & Akumulasi (1–2 Tahun).', 'Bedah model bisnis dalam tulisan, apa yang menarik, perhitungan laba & valuasi, rekam jejak growth 4 tahun, dan area cicil support.'],
  quant: ['Quant Trading (Saham IHSG).', 'Arsitektur watchlist Quant Trader, metode 5 faktor Z-Score, mekanisme 3 buku strategi, kalkulator Risk-Parity/Kelly/VaR, dan watchlist saham likuid BEI.'],
  lomba: ['Rencana & portofolio.', 'Pantau pilihan saham, posisi Anda, dan rencana keluar.'],
};
const modul = {};
let tampilan = Object.keys(MODUL_TAMPILAN).find((k) => location.hash.startsWith('#' + k)) ?? 'dasbor';

async function tampilkan(nama) {
  tampilan = nama;
  const [judul, deskripsi] = INFO_TAMPILAN[nama];
  $('#page-title').textContent = judul;
  $('#page-description').textContent = deskripsi;
  $('#dasbor').hidden = nama !== 'dasbor';
  for (const k of Object.keys(MODUL_TAMPILAN)) $('#' + k).hidden = k !== nama;
  for (const b of document.querySelectorAll('[data-tampilan]')) b.setAttribute('aria-current', b.dataset.tampilan === nama ? 'page' : 'false');
  for (const [k, m] of Object.entries(modul)) if (k !== nama) m.tutup?.();
  if (MODUL_TAMPILAN[nama]) {
    modul[nama] ??= await MODUL_TAMPILAN[nama]();
    modul[nama].buka();
  } else if (keadaan.aktif) simpanHash();
}
for (const b of document.querySelectorAll('[data-tampilan]')) b.addEventListener('click', () => tampilkan(b.dataset.tampilan));

// Dari screener: buka simbol di dasbor, atau kabari bahwa daftar pantau bertambah.
window.addEventListener('pp:buka', async (e) => {
  await tampilkan('dasbor');
  pilihSimbol(e.detail.id);
  window.scrollTo({ top: 0 });
});
// Alert dipasang dari tab lain (mis. tombol "Alert SL/TP" di Lomba): muat ulang daftar alert.
window.addEventListener('pp:alert-baru', async () => {
  keadaan.aturan = await api('/api/alert');
  renderAlert();
});
window.addEventListener('pp:watchlist', (e) => {
  if (e.detail?.id && !keadaan.watchlist.includes(e.detail.id)) {
    keadaan.watchlist.push(e.detail.id);
    renderWatchlist();
  }
});

function bacaHash() {
  const m = /^#((?:idx|kripto|global):[^@]+)(?:@(\w+))?$/.exec(decodeURIComponent(location.hash));
  if (m?.[2] && DETIK_TF[m[2]]) keadaan.tf = m[2];
  return m?.[1];
}

// --- SSE -----------------------------------------------------------------

function sambungAliran() {
  const status = $('#status');
  const es = new EventSource('/api/stream');
  es.onopen = () => {
    status.dataset.keadaan = 'tersambung';
    status.textContent = 'tersambung';
  };
  es.onerror = () => {
    status.dataset.keadaan = 'terputus';
    status.textContent = 'terputus — mencoba lagi…';
  };
  es.addEventListener('harga', (e) => {
    const { waktu, kutipan } = JSON.parse(e.data);
    for (const [id, k] of Object.entries(kutipan)) {
      const lama = keadaan.kutipan[id];
      keadaan.kutipan[id] = k;
      perbaruiBarisWatchlist(id, lama);
      if (id === keadaan.aktif) {
        perbaruiHeader();
        perbaruiBarTerakhir(k);
        if (!$('#alert-nilai').value) isiNilaiAlertAwal();
      }
    }
    const dipantau = new Set([...keadaan.watchlist, keadaan.aktif, ...keadaan.aturan.filter((a) => a.status === 'aktif').map((a) => a.id)]);
    const gagal = [...dipantau].filter((id) => keadaan.kutipan[id]?.basi || keadaan.kutipan[id]?.galat).length;
    if (waktu || gagal) {
      status.dataset.keadaan = gagal ? 'basi' : 'tersambung';
      status.textContent = gagal ? `${gagal} harga gagal diperbarui` : `diperbarui ${new Date(waktu).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Jakarta' })}`;
    }
    renderAlert();
  });
  es.addEventListener('alert', (e) => aturanTerpicu(JSON.parse(e.data)));
}

// --- pintasan keyboard (/ untuk cari, Esc untuk tutup/bersihkan) ---------

window.addEventListener('keydown', (e) => {
  const tag = document.activeElement?.tagName;
  const diInput = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || document.activeElement?.isContentEditable;
  if (e.key === '/' && !diInput && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const cari =
      tampilan === 'dasbor'
        ? $('#wl-cari')
        : Array.from(document.querySelectorAll(`#${tampilan} input[type="search"]`)).find((x) => !x.closest('[hidden]'));
    if (cari) {
      e.preventDefault();
      cari.focus();
      cari.select?.();
    }
  } else if (e.key === 'Escape') {
    if (keadaan.modalIndikatorBuka) {
      keadaan.modalIndikatorBuka = false;
      perbaruiModalIndikator();
    } else if (keadaan.alatGambar !== 'kursor') {
      pilihAlatGambar('kursor');
    } else if (document.activeElement === $('#wl-cari') && ($('#wl-cari').value || keadaan.jelajahPasar)) {
      $('#wl-cari').value = '';
      keadaan.wlFilter.cari = '';
      keadaan.hasilCari = [];
      keadaan.jelajahPasar = false;
      renderWatchlist();
    } else if (!diInput) {
      setLipatTambah(false);
      setLipatAlert(false);
    } else {
      document.activeElement?.blur?.();
    }
  }
});

// --- mulai ---------------------------------------------------------------

async function mulai() {
  terapkanTema();
  terapkanTabBawah();
  tombolNotif();
  const [status, watchlist, aturan] = await Promise.all([api('/api/status'), api('/api/watchlist'), api('/api/alert')]);
  keadaan.kondisi = status.kondisi;
  keadaan.watchlist = watchlist;
  keadaan.aturan = aturan;
  $('#alert-kondisi').replaceChildren(
    ...Object.entries(status.kondisi).map(([k, v]) => el('option', { value: k, teks: v.label[0].toUpperCase() + v.label.slice(1) + (v.satuan === '%' ? ' (%)' : '') })),
  );
  renderWatchlist();
  renderAlert();
  sambungAliran();

  const dariHash = bacaHash();
  tandaiTf();
  const awal = [dariHash, simpanLokal.baca('pp:aktif', null), watchlist[0]].find((id) => id && (watchlist.includes(id) || id === dariHash));
  if (awal) pilihSimbol(awal);
  tampilkan(tampilan);

  // Muat ulang candle secara berkala; data intraday lebih sering.
  setInterval(() => {
    if (keadaan.aktif && !document.hidden) muatCandle({ diam: true });
  }, 60_000);
}

mulai().catch((e) => {
  document.body.prepend(el('p', { kelas: 'galat', teks: `Gagal memulai: ${e.message}. Pastikan server berjalan (npm start).` }));
});

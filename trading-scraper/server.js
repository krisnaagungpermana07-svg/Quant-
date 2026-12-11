// Server lokal: menyajikan dasbor, API data pasar, aliran SSE harga, dan pemeriksa alert berkala.
// Jalankan: npm start   → http://localhost:8787

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, resolve, extname, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

import * as pasar from './src/pasar.js';
import { buatId, KERANGKA } from './src/simbol.js';
import { periksaAturan, evaluasi, KONDISI } from './src/alert.js';
import { BerkasJson } from './src/simpan.js';
import { keCsv } from './src/csv.js';
import * as kripto from './src/kripto.js';
import * as saham from './src/saham.js';
import * as whale from './src/whale.js';
import * as lomba from './src/lomba.js';
import * as diskon from './src/diskon.js';
import * as investasi from './src/investasi.js';
import * as quant from './src/quant.js';
import * as makro from './src/makro.js';
import { gabungKutipan } from './src/kutipan.js';
import { tanggalKalender, tanggalSah } from './src/validasi.js';

const AKAR = dirname(fileURLToPath(import.meta.url));
const PUBLIK = join(AKAR, 'public');
const PORT = Number(process.env.PORT) || 8787;
const HOST = process.env.HOST || '127.0.0.1'; // hanya komputer ini; ganti ke 0.0.0.0 untuk dibuka dari HP di jaringan yang sama
const INTERVAL_DETIK = Math.max(10, Number(process.env.INTERVAL_DETIK) || 30);

const WATCHLIST_AWAL = [
  'idx:^JKSE', 'idx:BBCA', 'idx:BBRI', 'idx:BMRI', 'idx:TLKM', 'idx:ASII',
  'global:BTC', 'global:ETH', 'global:SOL', 'global:XRP',
];
const berkasWatchlist = new BerkasJson(join(AKAR, 'data'), 'watchlist.json', WATCHLIST_AWAL);
const berkasAlert = new BerkasJson(join(AKAR, 'data'), 'alert.json', []);
const berkasDompet = new BerkasJson(join(AKAR, 'data'), 'dompet.json', []);
const berkasLomba = new BerkasJson(join(AKAR, 'data'), 'lomba.json', [lomba.KOMPAS100]);

let watchlist = await berkasWatchlist.baca();
// Kripto IDR (Indodax) sudah tidak dipakai di daftar pantau: "kripto:btcidr" → "global:BTC" (USDT).
{
  const baru = [...new Set(watchlist.map((id) => id.replace(/^kripto:([a-z0-9]+?)(idr|usdt)$/, (_, k) => `global:${k.toUpperCase()}`)))];
  if (baru.join() !== watchlist.join()) {
    console.log('[migrasi] kripto IDR di daftar pantau dipindah ke USDT:', watchlist.filter((id) => id.startsWith('kripto:')).join(', '));
    watchlist = baru;
    await berkasWatchlist.tulis(watchlist);
  }
}
let aturan = await berkasAlert.baca();
let dompet = await berkasDompet.baca();
let daftarLomba = (await berkasLomba.baca()).map(lomba.lengkapiDaftar);
whale.aturLabelPengguna(dompet);
let kutipan = {}; // hasil putaran terakhir, { [id]: {...} }
let waktuKutipan = null;

// --- SSE -----------------------------------------------------------------

const pendengar = new Set();

function siarkan(peristiwa, data) {
  const pesan = `event: ${peristiwa}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of pendengar) res.write(pesan);
}

setInterval(() => {
  for (const res of pendengar) res.write(': detak\n\n');
}, 25_000).unref();

// --- putaran harga + alert ----------------------------------------------

async function putaran() {
  const aktif = aturan.filter((a) => a.status === 'aktif').map((a) => a.id);
  const ids = [...new Set([...watchlist, ...aktif])];
  if (!ids.length) return;
  const baru = gabungKutipan(kutipan, await pasar.hargaBanyak(ids));
  kutipan = { ...kutipan, ...baru };
  if (Object.values(baru).some((k) => !k.basi)) waktuKutipan = Date.now();
  siarkan('harga', { waktu: waktuKutipan, kutipan: baru });

  const terpicu = evaluasi(aturan, kutipan);
  if (terpicu.length) {
    await berkasAlert.tulis(aturan);
    for (const a of terpicu) {
      console.log(`\x07[ALERT] ${a.id} ${KONDISI[a.kondisi].label} ${a.nilai} — harga ${a.terpicu.harga}`);
      siarkan('alert', a);
    }
  }
}

async function jalankanPutaran() {
  try {
    await putaran();
  } catch (e) {
    console.warn('[putaran]', e.message);
  }
  setTimeout(jalankanPutaran, INTERVAL_DETIK * 1000).unref?.();
}

// --- HTTP ----------------------------------------------------------------

const JENIS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
};

function kirimJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function bacaBadan(req) {
  let teks = '';
  for await (const potong of req) {
    teks += potong;
    if (teks.length > 10_000) throw new GalatPengguna('Badan permintaan terlalu besar');
  }
  try {
    return JSON.parse(teks || '{}');
  } catch {
    throw new GalatPengguna('JSON tidak valid');
  }
}

class GalatPengguna extends Error {}

function cariLomba(id) {
  const d = daftarLomba.find((x) => x.id === id);
  if (!d) throw new GalatPengguna('Daftar lomba tidak ditemukan');
  return d;
}

async function sajikanStatis(res, jalur) {
  let terurai;
  try {
    terurai = decodeURIComponent(jalur);
  } catch {
    return kirimJson(res, 400, { galat: 'URL tidak valid' });
  }
  const berkas = resolve(PUBLIK, '.' + (terurai === '/' ? '/index.html' : terurai));
  if (!berkas.startsWith(PUBLIK + sep)) return kirimJson(res, 403, { galat: 'Terlarang' });
  try {
    const isi = await readFile(berkas);
    res.writeHead(200, { 'Content-Type': JENIS[extname(berkas)] ?? 'application/octet-stream' });
    res.end(isi);
  } catch {
    kirimJson(res, 404, { galat: 'Tidak ditemukan' });
  }
}

const rute = {
  'GET /api/status': () => ({ interval: INTERVAL_DETIK, waktuKutipan, kerangka: Object.keys(KERANGKA), kondisi: KONDISI }),

  'GET /api/watchlist': () => watchlist,

  'POST /api/watchlist': async (req) => {
    const { pasar: jenis, kode } = await bacaBadan(req);
    const id = buatId(jenis, kode);
    if (!id) throw new GalatPengguna('Kode tidak valid. Contoh: BBCA, IHSG, BTC, ETH/USDT');
    if (watchlist.includes(id)) throw new GalatPengguna('Sudah ada di daftar pantau');
    let info;
    try {
      info = await pasar.validasi(id);
    } catch (e) {
      throw new GalatPengguna(e.message);
    }
    watchlist.push(id);
    await berkasWatchlist.tulis(watchlist);
    Object.assign(kutipan, gabungKutipan(kutipan, await pasar.hargaBanyak([id])));
    siarkan('harga', { waktu: Date.now(), kutipan: { [id]: kutipan[id] } });
    return { id, nama: info.nama };
  },

  'DELETE /api/watchlist': async (req, url) => {
    const id = url.searchParams.get('id');
    watchlist = watchlist.filter((w) => w !== id);
    await berkasWatchlist.tulis(watchlist);
    return { ok: true };
  },

  'GET /api/harga': () => ({ waktu: waktuKutipan, kutipan }),

  'GET /api/kutipan': async (req, url) => {
    const id = url.searchParams.get('id');
    if (!id) throw new GalatPengguna('Id simbol wajib diisi');
    const baru = gabungKutipan(kutipan, await pasar.hargaBanyak([id]));
    Object.assign(kutipan, baru);
    return kutipan[id] ?? {};
  },

  'GET /api/cari': async (req, url) => {
    const hasil = await pasar.cariAset(url.searchParams.get('q') ?? '', {
      pasar: url.searchParams.get('pasar') || 'semua',
      kutipan,
      langsung: url.searchParams.has('langsung'),
    });
    for (const h of hasil) {
      if (h.harga != null && !kutipan[h.id]?.harga) {
        kutipan[h.id] = { harga: h.harga, perubahanPct: h.perubahanPct, nama: h.nama, waktu: Math.floor(Date.now() / 1000) };
      }
    }
    return { hasil };
  },

  'GET /api/candle': (req, url) => pasar.candle(url.searchParams.get('id'), url.searchParams.get('tf') || '1d'),

  'GET /api/fundamental': (req, url) => pasar.fundamental(url.searchParams.get('id')),

  'GET /api/berita': (req, url) => pasar.beritaUntuk(url.searchParams.get('id')),

  'GET /api/alert': () => aturan,

  'POST /api/alert': async (req) => {
    const b = await bacaBadan(req);
    const salah = periksaAturan(b);
    if (salah) throw new GalatPengguna(salah);
    const a = {
      aid: randomUUID().slice(0, 8),
      id: b.id,
      kondisi: b.kondisi,
      nilai: Number(b.nilai),
      catatan: b.catatan ? String(b.catatan) : '',
      dibuat: Date.now(),
      status: 'aktif',
    };
    aturan.push(a);
    // Periksa segera supaya kondisi yang sudah terpenuhi langsung terlihat.
    Object.assign(kutipan, gabungKutipan(kutipan, await pasar.hargaBanyak([a.id])));
    for (const t of evaluasi([a], kutipan)) siarkan('alert', t);
    await berkasAlert.tulis(aturan);
    return a;
  },

  'POST /api/alert/aktifkan': async (req, url) => {
    const a = aturan.find((x) => x.aid === url.searchParams.get('aid'));
    if (!a) throw new GalatPengguna('Alert tidak ditemukan');
    a.status = 'aktif';
    delete a.terpicu;
    await berkasAlert.tulis(aturan);
    return a;
  },

  'DELETE /api/alert': async (req, url) => {
    aturan = aturan.filter((x) => x.aid !== url.searchParams.get('aid'));
    await berkasAlert.tulis(aturan);
    return { ok: true };
  },

  // --- makro global & indonesia ---
  'GET /api/makro': (_req, url) => makro.ringkasanMakro({ segar: url.searchParams.has('segar') }),

  // --- screener ---
  'GET /api/screener/kripto': () => kripto.screener(),
  'GET /api/screener/pasar': () => kripto.ringkasanPasar(),
  'GET /api/screener/saham': (req, url) =>
    saham.screener({
      segar: url.searchParams.has('segar'),
      revisi: url.searchParams.has('revisi'),
      kodeRevisi: url.searchParams.get('kodeRevisi') || null,
    }),
  'GET /api/screener/investasi': (req, url) => investasi.screener({ segar: url.searchParams.has('segar') }),
  'GET /api/screener/quant': (req, url) =>
    quant.screener({
      segar: url.searchParams.has('segar'),
      modal: url.searchParams.get('modal') || 100_000_000,
      slot: url.searchParams.get('slot') || 6,
      targetVol: url.searchParams.get('targetVol') || 16,
      risiko: url.searchParams.get('risiko') || 1.0,
    }),
  'GET /api/screener/diskon': (req, url) =>
    diskon.screener(url.searchParams.get('semesta') || 'top500', daftarLomba, { segar: url.searchParams.has('segar') }),
  'GET /api/kripto/detail': (req, url) => kripto.detail(url.searchParams.get('simbol')),
  'GET /api/whale': async () => ({ ...(await whale.ringkasanWhale()), transfer: whale.transferBesar() }),

  // --- lomba trading ---
  'GET /api/lomba': () => daftarLomba,
  'POST /api/lomba': async (req) => {
    const b = await bacaBadan(req);
    const nama = String(b.nama ?? '').trim().slice(0, 60);
    const kode = lomba.uraiKode(b.kode);
    if (!nama) throw new GalatPengguna('Nama lomba wajib diisi');
    if (!kode.length) throw new GalatPengguna('Tidak ada kode saham yang valid (contoh: BBCA, TLKM, GOTO)');
    if (kode.length > 300) throw new GalatPengguna('Maksimal 300 saham per daftar');
    const tgl = (v) => {
      if (v == null || v === '') return null;
      if (!tanggalKalender(v)) throw new GalatPengguna('Tanggal ketentuan lomba tidak valid');
      return v;
    };
    const mulai = tgl(b.mulai);
    const selesai = tgl(b.selesai);
    if (mulai && selesai && selesai < mulai) throw new GalatPengguna('Tanggal selesai tidak boleh sebelum tanggal mulai');
    const modal = lomba.uraiModal(b.modal);
    if (b.modal != null && b.modal !== '' && modal == null) throw new GalatPengguna('Modal harus berupa angka rupiah, mis. 100000000');
    if (modal != null && modal < 1_000_000) throw new GalatPengguna('Modal minimal Rp1.000.000');
    const isi = { nama, keterangan: String(b.keterangan ?? '').trim().slice(0, 200), kode, mulai, selesai, modal };
    const ada = daftarLomba.find((d) => d.id === b.id);
    if (ada) Object.assign(ada, isi);
    else daftarLomba.push(lomba.lengkapiDaftar({ id: randomUUID().slice(0, 8), ...isi, dibuat: Date.now() }));
    await berkasLomba.tulis(daftarLomba);
    return ada ?? daftarLomba.at(-1);
  },
  // Posisi lomba: dicatat manual saat beli, lalu dinilai dengan aturan tahan & jual di /api/lomba/rencana.
  'POST /api/lomba/posisi': async (req) => {
    const b = await bacaBadan(req);
    const d = cariLomba(b.lomba);
    let kode;
    try {
      kode = lomba.validasiSahamLomba(d, b.kode);
    } catch (e) {
      throw new GalatPengguna(e.message);
    }
    const harga = Number(b.harga);
    const lot = Number(b.lot);
    const sl = b.sl == null || b.sl === '' ? null : Number(b.sl);
    if (!tanggalSah(b.tanggal)) throw new GalatPengguna('Tanggal beli wajib diisi dan tidak boleh di masa depan');
    if (!Number.isFinite(harga) || !(harga > 0)) throw new GalatPengguna('Harga beli harus angka positif');
    if (!Number.isInteger(lot) || lot < 1) throw new GalatPengguna('Jumlah lot harus bilangan bulat, minimal 1');
    if (sl != null && (!Number.isFinite(sl) || !(sl > 0 && sl < harga))) throw new GalatPengguna('Stop loss harus di bawah harga beli');
    const p = { id: randomUUID().slice(0, 8), kode, tanggal: b.tanggal, harga, lot, sl, dibuat: Date.now() };
    d.posisi.push(p);
    if (Number.isFinite(d.kasAktual)) {
      const biayaBeli = d.biayaBeli ?? 0;
      d.kasAktual = Math.round(d.kasAktual - harga * lot * 100 * (1 + biayaBeli));
    }
    await berkasLomba.tulis(daftarLomba);
    return p;
  },
  'POST /api/lomba/posisi/jual': async (req) => {
    const b = await bacaBadan(req);
    const d = cariLomba(b.lomba);
    const p = d.posisi.find((x) => x.id === b.id);
    if (!p) throw new GalatPengguna('Posisi tidak ditemukan');
    const hargaJual = Number(b.harga);
    if (!Number.isFinite(hargaJual) || !(hargaJual > 0)) throw new GalatPengguna('Harga jual harus angka positif');
    if (!tanggalSah(b.tanggal) || b.tanggal < p.tanggal) throw new GalatPengguna('Tanggal jual tidak valid (tidak boleh sebelum tanggal beli atau di masa depan)');
    d.posisi = d.posisi.filter((x) => x !== p);
    const r = { ...p, hargaJual, tanggalJual: b.tanggal, alasanJual: String(b.alasan ?? '').slice(0, 80) };
    d.riwayat.push(r);
    if (Number.isFinite(d.kasAktual)) {
      const biayaJual = d.biayaJual ?? 0;
      d.kasAktual = Math.round(d.kasAktual + hargaJual * p.lot * 100 * (1 - biayaJual));
    }
    await berkasLomba.tulis(daftarLomba);
    return r;
  },
  'POST /api/lomba/kas': async (req) => {
    const b = await bacaBadan(req);
    const d = cariLomba(b.lomba);
    if (b.kas == null || b.kas === '') {
      delete d.kasAktual;
    } else {
      const kas = lomba.uraiModal(b.kas);
      if (kas == null || kas < 0) throw new GalatPengguna('Saldo RDN/Cash harus berupa angka positif');
      d.kasAktual = kas;
    }
    await berkasLomba.tulis(daftarLomba);
    return { ok: true, kasAktual: d.kasAktual ?? null };
  },
  'DELETE /api/lomba/posisi': async (req, url) => {
    const d = cariLomba(url.searchParams.get('lomba'));
    const id = url.searchParams.get('id');
    d.posisi = d.posisi.filter((x) => x.id !== id);
    d.riwayat = d.riwayat.filter((x) => x.id !== id);
    await berkasLomba.tulis(daftarLomba);
    return { ok: true };
  },
  'DELETE /api/lomba': async (req, url) => {
    daftarLomba = daftarLomba.filter((d) => d.id !== url.searchParams.get('id'));
    await berkasLomba.tulis(daftarLomba);
    return { ok: true };
  },
  'GET /api/lomba/rencana': async (req, url) => {
    const d = cariLomba(url.searchParams.get('id'));
    const slot = Number(url.searchParams.get('slot')) || 5;
    const gaya = url.searchParams.get('gaya') || 'otomatis';
    const revisi = url.searchParams.has('revisi');
    const kodeRevisi = url.searchParams.get('kodeRevisi') || null;
    return {
      daftar: { id: d.id, nama: d.nama },
      ...(await lomba.rencana(d, { segar: url.searchParams.has('segar'), revisi, kodeRevisi, slot, gaya })),
    };
  },

  'GET /api/dompet': () => dompet,
  'GET /api/dompet/aktivitas': (req, url) => {
    const a = url.searchParams.get('alamat');
    if (!whale.jenisAlamat(a)) throw new GalatPengguna('Alamat tidak dikenali (BTC atau 0x…)');
    return whale.aktivitasDompet(a);
  },
  'POST /api/dompet': async (req) => {
    const { alamat, nama } = await bacaBadan(req);
    const a = String(alamat ?? '').trim();
    if (!whale.jenisAlamat(a)) throw new GalatPengguna('Alamat tidak dikenali. Contoh: bc1q… (BTC) atau 0x… (Ethereum/Hyperliquid)');
    if (dompet.some((d) => d.alamat.toLowerCase() === a.toLowerCase())) throw new GalatPengguna('Dompet sudah dipantau');
    const d = { alamat: a, nama: String(nama ?? '').trim().slice(0, 40) || null, dibuat: Date.now() };
    dompet.push(d);
    whale.aturLabelPengguna(dompet);
    await berkasDompet.tulis(dompet);
    return d;
  },
  'DELETE /api/dompet': async (req, url) => {
    const a = (url.searchParams.get('alamat') ?? '').toLowerCase();
    dompet = dompet.filter((d) => d.alamat.toLowerCase() !== a);
    whale.aturLabelPengguna(dompet);
    await berkasDompet.tulis(dompet);
    return { ok: true };
  },
};

const server = createServer((req, res) => {
  tangani(req, res).catch((e) => {
    console.warn(`[${req.method} ${req.url}]`, e.message);
    if (!res.headersSent) kirimJson(res, 500, { galat: e.message });
    else res.end();
  });
});

async function tangani(req, res) {
  const url = new URL(req.url, 'http://lokal');

  if (url.pathname === '/api/stream') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    res.write(`retry: 3000\nevent: harga\ndata: ${JSON.stringify({ waktu: waktuKutipan, kutipan })}\n\n`);
    pendengar.add(res);
    req.on('close', () => pendengar.delete(res));
    return;
  }

  if (url.pathname === '/api/candle.csv') {
    try {
      const d = await pasar.candle(url.searchParams.get('id'), url.searchParams.get('tf') || '1d');
      const nama = `${d.label.replace(/[^A-Za-z0-9]+/g, '-')}_${d.tf}.csv`;
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${nama}"`,
      });
      return res.end(keCsv(d));
    } catch (e) {
      return kirimJson(res, 502, { galat: e.message });
    }
  }

  // Permintaan yang mengubah data wajib ber-Content-Type JSON: situs lain di peramban
  // tidak bisa mengirimnya ke localhost tanpa preflight CORS (yang tidak kita izinkan).
  if (req.method !== 'GET' && !String(req.headers['content-type']).startsWith('application/json')) {
    return kirimJson(res, 415, { galat: 'Content-Type harus application/json' });
  }

  const tangan = rute[`${req.method} ${url.pathname}`];
  if (!tangan) {
    if (req.method === 'GET' && !url.pathname.startsWith('/api/')) return sajikanStatis(res, url.pathname);
    return kirimJson(res, 404, { galat: 'Rute tidak dikenal' });
  }
  try {
    kirimJson(res, 200, await tangan(req, url));
  } catch (e) {
    if (e instanceof GalatPengguna) return kirimJson(res, 400, { galat: e.message });
    console.warn(`[${req.method} ${url.pathname}]`, e.message);
    kirimJson(res, 502, { galat: e.message });
  }
}

server.listen(PORT, HOST, () => {
  console.log(`Pantau Pasar berjalan di http://localhost:${PORT}  (harga diperbarui tiap ${INTERVAL_DETIK} detik)`);
  jalankanPutaran();
  whale.panaskan(); // leaderboard Hyperliquid ± 40 MB: mulai dimuat di latar sejak awal
  // Panaskan data Lomba Kompas100 & seluruh Screener di latar belakang agar saat dibuka tidak perlu menunggu lama
  const panaskanPasar = () => {
    if (daftarLomba[0]) lomba.rencana(daftarLomba[0]).catch(() => {});
    saham.screener().catch(() => {});
    diskon.screener('top500', daftarLomba).catch(() => {});
    investasi.screener().catch(() => {});
    quant.screener().catch(() => {});
    kripto.screener().catch(() => {});
    kripto.ringkasanPasar().catch(() => {});
  };
  setTimeout(panaskanPasar, 200).unref?.();
  setInterval(panaskanPasar, 25 * 60_000).unref?.();
});

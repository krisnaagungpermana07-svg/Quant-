// Akumulasi broker: Bandar Detector Stockbit untuk tiap saham dalam 3 rentang (1, 5, 20 hari bursa),
// disimpan per tanggal di data/akumulasi/YYYY-MM-DD.json, lalu diberi skor dengan aturan terbuka di bawah.
//
// Label akumulasi/distribusi (Big/Normal/Small Acc, Neutral, Small/Normal/Big Dist) berasal dari Stockbit;
// skor di sini hanya menggabungkan label lintas rentang + aliran asing + konteks harga. Belum ada uji historis
// (data broker harian baru terkumpul sejak fitur ini berjalan).

import { readFile, writeFile, readdir, mkdir, rename, rm, stat } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as stockbit from './stockbit.js';
import * as yahoo from './yahoo.js';
import { KOMPAS100 } from './lomba.js';

const AKAR = join(dirname(fileURLToPath(import.meta.url)), '..');
export const FOLDER = join(AKAR, 'data', 'akumulasi');
const KUNCI = join(FOLDER, '.kunci');
const JEDA_MS = 500; // jeda antarpermintaan ke Stockbit

export const NILAI_LABEL = {
  'Big Acc': 3,
  'Normal Acc': 2,
  Acc: 2,
  'Small Acc': 1,
  Neutral: 0,
  'Small Dist': -1,
  'Normal Dist': -2,
  Dist: -2,
  'Big Dist': -3,
};
export const RENTANG = [
  ['d1', 1],
  ['d5', 5],
  ['d20', 20],
];

// --- ringkas & skor (murni) -------------------------------------------------------------

export function ringkasDetector(d) {
  const b = d?.bandar_detector ?? {};
  const s = d?.broker_summary ?? {};
  const beli = (s.brokers_buy ?? []).map((x) => ({ kode: x.netbs_broker_code, jenis: x.type, nilai: +x.bval, lot: +x.blot, harga: +x.netbs_buy_avg_price }));
  const jual = (s.brokers_sell ?? []).map((x) => ({ kode: x.netbs_broker_code, jenis: x.type, nilai: -+x.sval, lot: -+x.slot, harga: +x.netbs_sell_avg_price }));
  const asing = (arr) => arr.filter((x) => x.jenis === 'Asing').reduce((t, x) => t + (x.nilai || 0), 0);
  return {
    dari: d?.from ?? null,
    sampai: d?.to ?? null,
    label: {
      top1: b.top1?.accdist ?? null,
      top3: b.top3?.accdist ?? null,
      top5: b.top5?.accdist ?? null,
      top10: b.top10?.accdist ?? null,
      avg: b.avg?.accdist ?? null,
      avg5: b.avg5?.accdist ?? null,
      total: b.broker_accdist ?? null,
    },
    top3Pct: b.top3?.percent ?? null,
    top5Pct: b.top5?.percent ?? null,
    nilai: b.value ?? null,
    hargaRata: b.average ?? null,
    pembeli: b.total_buyer ?? null,
    penjual: b.total_seller ?? null,
    // Dari 25 pembeli & 25 penjual teratas (perkiraan net asing; broker kecil di luar daftar tidak terhitung).
    asingNet: asing(beli) - asing(jual),
    beli: beli.slice(0, 5),
    jual: jual.slice(0, 5),
  };
}

const nilai = (label) => (label in NILAI_LABEL ? NILAI_LABEL[label] : null);

// Satu angka −3…+3 per rentang: rata-rata tertimbang label top 3 (×2), top 5, dan rata-rata 5 broker.
export function skorRentang(r) {
  if (!r) return null;
  const bagian = [[nilai(r.label?.top3), 2], [nilai(r.label?.top5), 1], [nilai(r.label?.avg5), 1]].filter(([v]) => v != null);
  if (!bagian.length) return null;
  return bagian.reduce((t, [v, w]) => t + v * w, 0) / bagian.reduce((t, [, w]) => t + w, 0);
}

export const STATUS_AKUMULASI = {
  kuat: 'Akumulasi kuat',
  akumulasi: 'Akumulasi',
  netral: 'Netral',
  distribusi: 'Distribusi',
};

// rec = { d1, d5, d20 } hasil ringkasDetector; konteks = { r20 (%), hariBeruntun }
export function nilaiAkumulasi(rec, konteks = {}) {
  const s1 = skorRentang(rec.d1);
  const s5 = skorRentang(rec.d5);
  const s20 = skorRentang(rec.d20);
  const bobot = [[s20, 0.4], [s5, 0.4], [s1, 0.2]].filter(([s]) => s != null);
  const gabung = bobot.length ? bobot.reduce((t, [s, w]) => t + s * w, 0) / bobot.reduce((t, [, w]) => t + w, 0) : 0;
  const sinyal = [];
  const tambah = (kode, b, label, ket) => sinyal.push({ kode, bobot: b, label, ket });
  const a5 = rec.d5?.asingNet;
  if (a5 > 0) tambah('asing', 5, 'Asing net beli 5 hari', 'Broker asing di daftar teratas lebih banyak membeli');
  else if (a5 < 0) tambah('asing', -5, 'Asing net jual 5 hari', 'Broker asing di daftar teratas lebih banyak menjual');
  if (s5 > 0 && rec.d5?.top3Pct >= 15) tambah('konsentrasi', 5, 'Pembelian terkonsentrasi', `3 broker teratas menyerap ${rec.d5.top3Pct.toFixed(0)}% nilai transaksi 5 hari`);
  if (s20 >= 1 && konteks.r20 != null && konteks.r20 <= 3) tambah('diam', 5, 'Dikumpulkan saat harga belum naik', `Akumulasi 20 hari, harga hanya ${konteks.r20.toFixed(1)}%`);
  if (s20 <= -1 && konteks.r20 >= 5) tambah('distribusi-naik', -5, 'Didistribusi saat harga naik', `Distribusi 20 hari sementara harga +${konteks.r20.toFixed(1)}%`);
  if (konteks.hariBeruntun >= 3) tambah('beruntun', 5, `Akumulasi ${konteks.hariBeruntun} hari berturut`, 'Label harian positif beberapa hari berturut-turut');
  const skor = Math.max(0, Math.min(100, Math.round(50 + (gabung / 3) * 40 + sinyal.reduce((t, x) => t + x.bobot, 0))));
  let status = 'netral';
  if (skor >= 70 && s5 >= 1 && (s20 ?? 0) >= 0.5) status = 'kuat';
  else if (skor >= 60) status = 'akumulasi';
  else if (skor <= 40) status = 'distribusi';
  return { skor, status, s1, s5, s20, sinyal };
}

// Berapa hari tersimpan terakhir (terbaru dulu) yang label hariannya positif berturut-turut.
export function hariBeruntun(riwayat, kode) {
  let n = 0;
  for (const hari of riwayat) {
    const s = skorRentang(hari.saham?.[kode]?.d1);
    if (s == null || s < 1) break;
    n++;
  }
  return n;
}

// --- kalender & berkas ------------------------------------------------------------------

const tanggalWib = (t) => new Date((t + 7 * 3600) * 1000).toISOString().slice(0, 10);

async function hariBursa() {
  return (await yahoo.candleHarian('^JKSE')).map((b) => tanggalWib(b.t));
}

// Tanggal awal rentang n hari bursa yang berakhir di `sampai`.
export function awalRentang(tanggalBursa, sampai, n) {
  let i = tanggalBursa.length - 1;
  while (i >= 0 && tanggalBursa[i] > sampai) i--;
  return i - (n - 1) >= 0 ? tanggalBursa[i - (n - 1)] : null;
}

const berkasTanggal = (t) => join(FOLDER, `${t}.json`);

async function bacaJson(jalur) {
  try {
    return JSON.parse(await readFile(jalur, 'utf8'));
  } catch {
    return null;
  }
}

async function tulisJson(jalur, isi) {
  await mkdir(dirname(jalur), { recursive: true });
  await writeFile(jalur + '.tmp', JSON.stringify(isi));
  await rename(jalur + '.tmp', jalur);
}

export async function daftarTanggal() {
  try {
    return (await readdir(FOLDER)).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map((f) => f.slice(0, 10)).sort();
  } catch {
    return [];
  }
}

export async function semestaKode() {
  const lomba = await bacaJson(join(AKAR, 'data', 'lomba.json'));
  return (Array.isArray(lomba) && lomba.find((d) => d.id === 'kompas100')?.kode) || KOMPAS100.kode;
}

// --- pengambilan harian ---------------------------------------------------------------------

export const progres = { jalan: false, selesai: 0, total: 0, tanggal: null, mulai: null, pesan: '', galat: null };

export async function ambilHarian({ paksa = false, catat = () => {} } = {}) {
  await mkdir(FOLDER, { recursive: true });
  try {
    const k = await stat(KUNCI);
    if (Date.now() - k.mtimeMs < 20 * 60_000) throw new Error('Pengambilan lain sedang berjalan');
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  await writeFile(KUNCI, String(process.pid));
  Object.assign(progres, { jalan: true, selesai: 0, total: 0, tanggal: null, mulai: Date.now(), pesan: 'Mulai', galat: null });
  try {
    const kode = await semestaKode();
    const tanggalBursa = await hariBursa();
    progres.total = kode.length;
    let isi = null;
    let jalur = null;
    for (const [i, k] of kode.entries()) {
      const d1 = await stockbit.bandarDetector(k);
      await new Promise((r) => setTimeout(r, JEDA_MS));
      const sampai = d1?.to;
      if (!sampai) {
        catat(`${k}: data kosong, dilewati`);
        continue;
      }
      if (!isi) {
        progres.tanggal = sampai;
        jalur = berkasTanggal(sampai);
        isi = (!paksa && (await bacaJson(jalur))) || { tanggal: sampai, semesta: kode.length, saham: {} };
        if (!paksa && kode.every((x) => isi.saham[x])) {
          progres.pesan = `Data ${sampai} sudah lengkap`;
          catat(progres.pesan);
          return { tanggal: sampai, baru: 0, lengkap: true };
        }
      }
      if (!paksa && isi.saham[k]) {
        progres.selesai = i + 1;
        continue; // sudah ada dari jalan sebelumnya (melanjutkan yang terputus)
      }
      const rec = { d1: ringkasDetector(d1) };
      for (const [nama, n] of RENTANG.slice(1)) {
        const dari = awalRentang(tanggalBursa, sampai, n);
        if (!dari) continue;
        rec[nama] = ringkasDetector(await stockbit.bandarDetector(k, { dari, sampai }));
        await new Promise((r) => setTimeout(r, JEDA_MS));
      }
      isi.saham[k] = rec;
      progres.selesai = i + 1;
      progres.pesan = `${k} (${i + 1}/${kode.length})`;
      if ((i + 1) % 10 === 0) await tulisJson(jalur, { ...isi, diambil: Date.now() });
    }
    if (isi) await tulisJson(jalur, { ...isi, diambil: Date.now() });
    progres.pesan = `Selesai: ${Object.keys(isi?.saham ?? {}).length} saham untuk ${progres.tanggal}`;
    catat(progres.pesan);
    return { tanggal: progres.tanggal, baru: progres.selesai, lengkap: true };
  } catch (e) {
    progres.galat = e.message;
    progres.pesan = `Gagal: ${e.message}`;
    catat(progres.pesan);
    throw e;
  } finally {
    progres.jalan = false;
    await rm(KUNCI, { force: true });
  }
}

// --- hasil untuk dasbor -----------------------------------------------------------------------

export async function hasil(tanggal = null) {
  const semua = await daftarTanggal();
  const pilih = tanggal && semua.includes(tanggal) ? tanggal : semua.at(-1);
  if (!pilih) return { tanggal: null, tersedia: [], baris: [] };
  const isi = await bacaJson(berkasTanggal(pilih));
  const riwayat = [];
  for (const t of semua.filter((x) => x <= pilih).reverse()) riwayat.push(t === pilih ? isi : await bacaJson(berkasTanggal(t)));
  const kode = Object.keys(isi.saham);
  const [kutipan, candle] = await Promise.all([
    yahoo.kutipanBanyakTersimpan(kode.map((k) => `${k}.JK`)).catch(() => new Map()),
    Promise.all(kode.map((k) => yahoo.candleHarian(`${k}.JK`).catch(() => []))),
  ]);
  const baris = kode.map((k, idx) => {
    const rec = isi.saham[k];
    const bar = candle[idx].filter((b) => tanggalWib(b.t) <= pilih);
    const c = bar.at(-1)?.c ?? null;
    const ret = (n) => (bar.length > n ? (c / bar.at(-1 - n).c - 1) * 100 : null);
    const konteks = { r20: ret(20), hariBeruntun: hariBeruntun(riwayat, k) };
    const q = kutipan.get(`${k}.JK`) ?? {};
    return { kode: k, id: `idx:${k}`, nama: q.longName || q.shortName || k, harga: c, r5: ret(5), ...konteks, ...rec, ...nilaiAkumulasi(rec, konteks) };
  });
  return { tanggal: pilih, diambil: isi.diambil ?? null, tersedia: semua, baris };
}

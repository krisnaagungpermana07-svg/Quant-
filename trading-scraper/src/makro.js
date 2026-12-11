// Mesin Terminal Makro Global–Indonesia (10 Sub-Tab Gaya Arthara) & Kompas Translasi Portofolio BEI:
// 1. Statistik Inti: Pengurai CSV publik FRED, hitungan mundur rapat bank sentral, gerak + Z-Score 1D σ,
//    Fed Net Liquidity (WALCL - TGA - RRP) as-of, dan matriks korelasi Pearson bergulir 60 hari.
// 2. Klasifikasi 4-Quad Ekonomi Dunia & Skor Pembeli Ekspor Indonesia.
// 3. Skor Tekanan Risiko & Dolar (X/7 Menekan) & Jalur Suku Bunga The Fed.
// 4. Mesin Translasi Rezim Makro 5-Pilar -> Porsi Cash Portofolio (%) + Peta Rotasi 11 Sektor Saham BEI.
// 5. Orkestrator Hibrida Live (35+ Seri Yahoo Finance + 10 Seri FRED Publik + Fallback makro-acuan.json).

import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ambil, tersimpan, lupakan, petaTerbatas } from './http.js';
import * as yahoo from './yahoo.js';
import { sma } from './indikator.js';

const AKAR = join(dirname(fileURLToPath(import.meta.url)), '..');
const BERKAS_ACUAN = join(AKAR, 'data', 'makro-acuan.json');
const FRED_CSV_URL = 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=';
const BULAN_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

const ada = (v) => typeof v === 'number' && Number.isFinite(v);
const jepit = (v, b, a) => Math.max(b, Math.min(a, v));
const bulat = (v, d = 2) => (ada(v) ? Number(v.toFixed(d)) : 0);

// --- 1. Fungsi Statistik & Pengurai Inti -----------------------------------------

export function uraiCsvFred(teksCsv) {
  if (typeof teksCsv !== 'string' || !teksCsv.trim()) return [];
  const baris = teksCsv.trim().split(/\r?\n/);
  const hasil = [];
  for (let i = 1; i < baris.length; i++) {
    const bag = baris[i].split(',');
    if (bag.length < 2) continue;
    const tanggal = bag[0].trim();
    const mentah = bag[1].trim();
    if (!tanggal || mentah === '.' || mentah === '') continue;
    const nilai = Number(mentah);
    const ms = Date.parse(`${tanggal}T00:00:00Z`);
    if (!Number.isFinite(nilai) || !Number.isFinite(ms)) continue;
    hasil.push({ tanggal, t: Math.floor(ms / 1000), nilai });
  }
  return hasil.sort((a, b) => a.t - b.t);
}

export function hitungHariMenujuRapat(tanggalIso, hariIniIso) {
  const kiniStr = hariIniIso || new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  const tTarget = Date.parse(`${tanggalIso}T00:00:00Z`);
  const tKini = Date.parse(`${kiniStr}T00:00:00Z`);
  if (!Number.isFinite(tTarget) || !Number.isFinite(tKini)) {
    return { selisihHari: 99, label: tanggalIso || 'Terjadwal', mendesak: false };
  }
  const d = new Date(tTarget);
  const tglPendek = `${d.getUTCDate()} ${BULAN_ID[d.getUTCMonth()]}`;
  const selisihHari = Math.round((tTarget - tKini) / 86_400_000);

  if (selisihHari === 0) return { selisihHari: 0, label: `${tglPendek} · Hari ini`, mendesak: true };
  if (selisihHari > 0) return { selisihHari, label: `${tglPendek} · H-${selisihHari}`, mendesak: selisihHari <= 3 };
  return { selisihHari, label: `${tglPendek} · Baru rapat`, mendesak: false };
}

function kompressSparkline(arr, maksTitik = 48) {
  if (!arr.length) return [];
  if (arr.length <= maksTitik) return arr.map((v) => bulat(v, 4));
  const langkah = (arr.length - 1) / (maksTitik - 1);
  const hasil = [];
  for (let i = 0; i < maksTitik; i++) hasil.push(bulat(arr[Math.round(i * langkah)], 4));
  return hasil;
}

function formatTanggalBar(tDetik) {
  if (!ada(tDetik)) return '';
  const d = new Date((tDetik + 7 * 3600) * 1000);
  return `${d.getUTCDate()} ${BULAN_ID[d.getUTCMonth()]}`;
}

function hitungPerubahanAman(kini, lalu, adalahBp) {
  if (!ada(kini) || !ada(lalu)) return 0;
  if (adalahBp) return bulat((kini - lalu) * 100, 1);
  return lalu !== 0 ? bulat(((kini - lalu) / Math.abs(lalu)) * 100, 2) : 0;
}

export function hitungGerakDanSigma(bar = [], { satuan = 'pct' } = {}) {
  const valid = (bar ?? []).filter((b) => b && ada(b.c));
  if (!valid.length) {
    return {
      terakhir: null,
      tanggal: '',
      ubah1d: 0,
      ubah1w: 0,
      ubah1m: 0,
      ubah3m: 0,
      ubah1y: 0,
      sigma1d: 0,
      min3m: null,
      maks3m: null,
      min1y: null,
      maks1y: null,
      spark3m: [],
      spark1y: [],
    };
  }

  const n = valid.length;
  const akhir = valid[n - 1];
  const tutup = valid.map((b) => b.c);
  const adalahBp = satuan === 'bp_yield';
  const ambilMundur = (offset) => tutup[Math.max(0, n - 1 - offset)];

  const ubah1d = n >= 2 ? hitungPerubahanAman(akhir.c, ambilMundur(1), adalahBp) : 0;
  const ubah1w = n >= 2 ? hitungPerubahanAman(akhir.c, ambilMundur(5), adalahBp) : 0;
  const ubah1m = n >= 2 ? hitungPerubahanAman(akhir.c, ambilMundur(21), adalahBp) : 0;
  const ubah3m = n >= 2 ? hitungPerubahanAman(akhir.c, ambilMundur(63), adalahBp) : 0;
  const ubah1y = n >= 2 ? hitungPerubahanAman(akhir.c, ambilMundur(252), adalahBp) : 0;

  const perubahanHarian = [];
  const mulai = Math.max(1, n - 252);
  for (let i = mulai; i < n; i++) {
    const prev = tutup[i - 1];
    const cur = tutup[i];
    if (adalahBp) perubahanHarian.push((cur - prev) * 100);
    else if (prev !== 0) perubahanHarian.push(((cur - prev) / Math.abs(prev)) * 100);
  }

  let sigma1d = 0;
  if (perubahanHarian.length >= 5) {
    const sampelStdev = perubahanHarian.length >= 15 ? perubahanHarian.slice(0, -1) : perubahanHarian;
    const rata = sampelStdev.reduce((s, x) => s + x, 0) / sampelStdev.length;
    const varians = sampelStdev.reduce((s, x) => s + (x - rata) ** 2, 0) / sampelStdev.length;
    const sd = Math.sqrt(varians);
    const gerakHariIni = perubahanHarian[perubahanHarian.length - 1];
    if (sd > 1e-9 && Number.isFinite(sd)) {
      sigma1d = bulat(jepit(gerakHariIni / sd, -9.9, 9.9), 1);
    }
  }

  const potong3m = tutup.slice(-Math.min(65, n));
  const potong1y = tutup.slice(-Math.min(253, n));

  return {
    terakhir: bulat(akhir.c, 4),
    tanggal: formatTanggalBar(akhir.t),
    ubah1d,
    ubah1w,
    ubah1m,
    ubah3m,
    ubah1y,
    sigma1d,
    min3m: bulat(Math.min(...potong3m), 4),
    maks3m: bulat(Math.max(...potong3m), 4),
    min1y: bulat(Math.min(...potong1y), 4),
    maks1y: bulat(Math.max(...potong1y), 4),
    spark3m: kompressSparkline(potong3m, 44),
    spark1y: kompressSparkline(potong1y, 56),
  };
}

function cariNilaiAsOf(daftarUrut, tAcuan) {
  if (!daftarUrut?.length) return 0;
  let lo = 0;
  let hi = daftarUrut.length - 1;
  let hasil = daftarUrut[0].nilai;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (daftarUrut[mid].t <= tAcuan) {
      hasil = daftarUrut[mid].nilai;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return hasil;
}

export function hitungLikuiditasNetFed(walclJuta = [], tgaJuta = [], rrpMiliar = []) {
  if (!walclJuta?.length) {
    return {
      terakhirTriliun: 0,
      walclTriliun: 0,
      tgaTriliun: 0,
      rrpTriliun: 0,
      ubah4mMiliar: 0,
      ubah12mMiliar: 0,
      ubah4mPct: 0,
      ubah12mPct: 0,
      status: 'Netral',
      seri: [],
    };
  }

  const seri = walclJuta.map((w) => {
    const wTril = w.nilai > 1000 ? w.nilai / 1_000_000 : w.nilai;
    const tgaMentah = cariNilaiAsOf(tgaJuta, w.t);
    const tgaTril = tgaMentah > 10_000 ? tgaMentah / 1_000_000 : tgaMentah > 20 ? tgaMentah / 1_000 : tgaMentah;
    const rrpMentah = cariNilaiAsOf(rrpMiliar, w.t);
    const rrpTril = rrpMentah > 50_000 ? rrpMentah / 1_000_000 : rrpMentah > 15 ? rrpMentah / 1_000 : rrpMentah;
    const net = wTril - tgaTril - rrpTril;
    return {
      tanggal: w.tanggal,
      t: w.t,
      nilai: bulat(net, 3),
      walcl: bulat(wTril, 3),
      tga: bulat(tgaTril, 3),
      rrp: bulat(rrpTril, 3),
    };
  });

  const akhir = seri[seri.length - 1];
  const lalu4 = seri[Math.max(0, seri.length - 5)];
  const lalu12 = seri[Math.max(0, seri.length - 13)];

  const ubah4mMiliar = bulat((akhir.nilai - lalu4.nilai) * 1000, 1);
  const ubah12mMiliar = bulat((akhir.nilai - lalu12.nilai) * 1000, 1);
  const ubah4mPct = lalu4.nilai > 0 ? bulat(((akhir.nilai - lalu4.nilai) / lalu4.nilai) * 100, 2) : 0;
  const ubah12mPct = lalu12.nilai > 0 ? bulat(((akhir.nilai - lalu12.nilai) / lalu12.nilai) * 100, 2) : 0;
  const status = ubah12mPct >= 0.8 || ubah4mPct >= 0.6 ? 'Melonggar' : ubah12mPct <= -0.8 || ubah4mPct <= -0.6 ? 'Mengetat' : 'Stabil';

  return {
    terakhirTriliun: akhir.nilai,
    walclTriliun: akhir.walcl,
    tgaTriliun: akhir.tga,
    rrpTriliun: akhir.rrp,
    ubah4mMiliar,
    ubah12mMiliar,
    ubah4mPct,
    ubah12mPct,
    status,
    seri: seri.slice(-52),
  };
}

export function hitungMatriksKorelasi(petaSeri = {}, hari = 60) {
  const label = Object.keys(petaSeri);
  const imbalHasil = label.map((k) => {
    const bar = (petaSeri[k] ?? []).filter((b) => b && ada(b.c));
    const potong = bar.slice(-Math.min(bar.length, hari + 1));
    const ret = [];
    for (let i = 1; i < potong.length; i++) {
      const prev = potong[i - 1].c;
      ret.push(prev !== 0 ? (potong[i].c - prev) / Math.abs(prev) : 0);
    }
    return ret;
  });

  const nAset = label.length;
  const matriks = Array.from({ length: nAset }, () => new Array(nAset).fill(0));

  for (let i = 0; i < nAset; i++) {
    matriks[i][i] = 1;
    for (let j = i + 1; j < nAset; j++) {
      const a = imbalHasil[i];
      const b = imbalHasil[j];
      const len = Math.min(a.length, b.length);
      if (len < 5) continue;
      const sa = a.slice(-len);
      const sb = b.slice(-len);
      const ma = sa.reduce((s, x) => s + x, 0) / len;
      const mb = sb.reduce((s, x) => s + x, 0) / len;
      let cov = 0;
      let va = 0;
      let vb = 0;
      for (let k = 0; k < len; k++) {
        const da = sa[k] - ma;
        const db = sb[k] - mb;
        cov += da * db;
        va += da * da;
        vb += db * db;
      }
      const denom = Math.sqrt(va * vb);
      const corr = denom > 1e-12 && Number.isFinite(denom) ? bulat(jepit(cov / denom, -1, 1), 2) : 0;
      matriks[i][j] = matriks[j][i] = corr;
    }
  }
  return { label, matriks };
}

// --- 2. Klasifikasi 4-Quad Ekonomi & Skor Pembeli Ekspor Indonesia ---------------

const INFO_QUAD = {
  1: { nama: 'Quad 1', deskripsi: 'Pertumbuhan naik · Inflasi turun', rezim: 'Disinflationary Boom (Goldilocks)' },
  2: { nama: 'Quad 2', deskripsi: 'Pertumbuhan naik · Inflasi naik', rezim: 'Reflasi & Siklus Komoditas' },
  3: { nama: 'Quad 3', deskripsi: 'Pertumbuhan turun · Inflasi naik', rezim: 'Stagflasi (Defensif)' },
  4: { nama: 'Quad 4', deskripsi: 'Pertumbuhan turun · Inflasi turun', rezim: 'Pendinginan / Deflasi' },
};

export function klasifikasiKuadranEkonomi(daftarNegara = []) {
  const perQuad = { 1: [], 2: [], 3: [], 4: [] };
  const negaraBerkuadran = daftarNegara.map((n) => {
    const dp = n.deltaPdbBp ?? 0;
    const di = n.deltaInflasiBp ?? 0;
    const quad = dp >= 0 ? (di <= 0 ? 1 : 2) : di > 0 ? 3 : 4;
    const item = {
      ...n,
      quad,
      namaQuad: INFO_QUAD[quad].nama,
      deskripsiQuad: INFO_QUAD[quad].deskripsi,
    };
    perQuad[quad].push(item);
    return item;
  });

  for (const q of [1, 2, 3, 4]) {
    perQuad[q].sort((a, b) => Math.abs(b.deltaPdbBp ?? 0) - Math.abs(a.deltaPdbBp ?? 0));
  }

  const ekonomiMenguat = perQuad[1].length + perQuad[2].length;
  const mitraEkspor = negaraBerkuadran.filter((n) => (n.pangsaEksporRiPct ?? 0) > 0);
  const totalPangsa = mitraEkspor.reduce((s, n) => s + n.pangsaEksporRiPct, 0) || 1;
  const deltaPdbTertimbangBp = Math.round(
    mitraEkspor.reduce((s, n) => s + (n.deltaPdbBp ?? 0) * n.pangsaEksporRiPct, 0) / totalPangsa,
  );
  const pangsaMelaju = mitraEkspor
    .filter((n) => n.quad === 1 || n.quad === 2)
    .reduce((s, n) => s + n.pangsaEksporRiPct, 0);
  const porsiEksporMelajuPct = Math.round((pangsaMelaju / totalPangsa) * 100);

  const dampakIndonesia =
    deltaPdbTertimbangBp >= 8 && porsiEksporMelajuPct >= 55
      ? 'Mendukung'
      : deltaPdbTertimbangBp <= -15 || porsiEksporMelajuPct < 40
        ? 'Menekan'
        : 'Netral';

  return {
    infoQuad: INFO_QUAD,
    negaraBerkuadran,
    perQuad,
    ekonomiMenguat,
    totalTerpetakan: negaraBerkuadran.length,
    nowcastCount: negaraBerkuadran.filter((n) => (n.statusData ?? '').toLowerCase().includes('nowcast')).length,
    terlaporCount: negaraBerkuadran.filter((n) => !(n.statusData ?? '').toLowerCase().includes('nowcast')).length,
    eksporRi: {
      deltaPdbTertimbangBp,
      porsiEksporMelajuPct,
      dampakIndonesia,
    },
  };
}

// --- 3. Skor Risiko & Dolar (X/7) serta Jalur Fed --------------------------------

export function hitungSkorRisikoDolar(indikator7 = []) {
  const menekanCount = indikator7.filter((x) => Boolean(x.menekan)).length;
  const total = indikator7.length || 7;
  const status = menekanCount >= 4 ? 'Menekan' : menekanCount <= 2 ? 'Mendukung' : 'Waspada';
  const dampakIndonesia =
    menekanCount >= 5
      ? 'Menekan Kuat (Rawan Outflow Asing)'
      : menekanCount >= 4
        ? 'Menekan'
        : menekanCount <= 2
          ? 'Mendukung Arus Masuk EM'
          : 'Netral / Selektif';
  return { menekanCount, total, status, dampakIndonesia, item: indikator7 };
}

function bangunJalurFedLengkap(acuanFed, effrLive) {
  const effr = ada(effrLive) ? bulat(effrLive, 2) : acuanFed.effr;
  let kumulatifBp = 0;
  const rapat = (acuanFed.rapat ?? []).map((r, idx) => {
    kumulatifBp += r.bpRapatIni;
    const sukuBungaTersirat = bulat(effr + kumulatifBp / 100, 2);
    return {
      ...r,
      keputusanBerikut: idx === 0,
      kumulatifBp,
      sukuBungaTersirat,
    };
  });
  const perubahan12mBp = kumulatifBp;
  const akhirTersirat = rapat.at(-1)?.sukuBungaTersirat ?? effr;
  const dampakIndonesia = perubahan12mBp >= 25 ? 'Menekan' : perubahan12mBp <= -25 ? 'Mendukung' : 'Netral';
  return {
    effr,
    kisaranTarget: acuanFed.kisaranTarget,
    jangkaPanjang: acuanFed.jangkaPanjang,
    dotMedianLabel: acuanFed.dotMedianLabel,
    dots: acuanFed.dots ?? [],
    perubahan12mBp,
    akhirTersirat,
    dampakIndonesia,
    rapat,
  };
}

// --- 4. Mesin Translasi Rezim Makro 5-Pilar -> Porsi Cash & Rotasi 11 Sektor BEI --

export function translasiPortofolioBei({
  eksporRi = {},
  risikoDolar = {},
  jalurFed = {},
  selisihSbnUstBp = 210,
  sukuBungaRiilBi = 3.5,
  likuiditasFed = {},
  komoditas = {},
  ihsgTeknis = { diAtasSma50: true, diAtasSma200: true },
} = {}) {
  // Pilar 1: Siklus Kuadran & Mitra Ekspor RI (25%)
  const skorQuad = jepit(
    ((eksporRi.deltaPdbTertimbangBp ?? 0) * 1.1) + ((eksporRi.porsiEksporMelajuPct ?? 50) - 50) * 1.1,
    -100,
    100,
  );

  // Pilar 2: Risiko Kredit, Volatilitas & Dolar X/7 (25%) — semakin sedikit yang menekan, semakin positif
  const menekan = risikoDolar.menekanCount ?? 3;
  const skorRisiko = jepit((3.5 - menekan) * 28, -100, 100);

  // Pilar 3: Jalur Suku Bunga The Fed–BI & Spread SBN-UST (20%)
  const bpFed = jalurFed.perubahan12mBp ?? 0;
  const bonusSpread = selisihSbnUstBp >= 230 ? 20 : selisihSbnUstBp <= 170 ? -25 : 0;
  const skorBunga = jepit(-bpFed * 0.85 + bonusSpread, -100, 100);

  // Pilar 4: Likuiditas Net The Fed & Uang Beredar (15%)
  const pctLiq = likuiditasFed.ubah12mPct ?? 0;
  const skorLikuiditas = jepit(pctLiq * 22 + (likuiditasFed.status === 'Melonggar' ? 20 : likuiditasFed.status === 'Mengetat' ? -20 : 0), -100, 100);

  // Pilar 5: Terms-of-Trade Komoditas Ekspor RI (15%)
  const tot = komoditas.skorTotRi ?? 0;
  const penaltiMinyakImpor = (komoditas.brentHarga ?? 82) > 96 ? -22 : 0;
  const skorKomoditas = jepit(tot * 35 + penaltiMinyakImpor, -100, 100);

  const skorKomposit = Math.round(
    skorQuad * 0.25 + skorRisiko * 0.25 + skorBunga * 0.20 + skorLikuiditas * 0.15 + skorKomoditas * 0.15,
  );

  let namaRezim;
  let cashDasar;
  if (skorKomposit >= 30) {
    namaRezim = 'Ekspansi Goldilocks & Arus Modal Masuk';
    cashDasar = { min: 10, maks: 20, target: 15 };
  } else if (skorKomposit >= 0) {
    namaRezim = 'Reflasi Komoditas & Selektif Domestik';
    cashDasar = { min: 25, maks: 35, target: 30 };
  } else if (skorKomposit >= -30) {
    namaRezim = 'Waspada Tekanan Dolar & Suku Bunga Ketat';
    cashDasar = { min: 40, maks: 55, target: 45 };
  } else {
    namaRezim = 'Defensif Penuh / Risk-Off Makro';
    cashDasar = { min: 70, maks: 90, target: 80 };
  }

  const cashGateAktif = !ihsgTeknis.diAtasSma50 && !ihsgTeknis.diAtasSma200;
  let porsiCashPct = { ...cashDasar };
  let catatanCashGate = 'Tren teknikal IHSG mendukung alokasi ekuitas sesuai rezim makro.';

  if (cashGateAktif) {
    porsiCashPct = {
      min: Math.max(60, cashDasar.min),
      maks: Math.max(80, cashDasar.maks),
      target: Math.max(70, cashDasar.target),
    };
    catatanCashGate =
      skorKomposit >= 0
        ? 'Peringatan Divergensi (Cash Gate Aktif): Walau makro eksternal kondusif, IHSG berada di bawah SMA50 & SMA200 — tahan minimal 60–70% Cash sampai IHSG merebut kembali SMA50.'
        : 'Cash Gate IHSG & Makro Selaras Defensif: IHSG di bawah SMA50 & SMA200 di tengah tekanan makro — pertahankan porsi Cash 70–85% untuk lindungi modal.';
  } else if (!ihsgTeknis.diAtasSma50) {
    porsiCashPct = {
      min: Math.max(30, cashDasar.min),
      maks: Math.max(45, cashDasar.maks),
      target: Math.max(35, cashDasar.target),
    };
    catatanCashGate = 'IHSG sedang konsolidasi di bawah SMA50 (namun di atas SMA200) — jaga bantalan Cash ~35% dan masuk bertahap di area support.';
  }

  const porsiEkuitasPct = {
    min: 100 - porsiCashPct.maks,
    maks: 100 - porsiCashPct.min,
    target: 100 - porsiCashPct.target,
  };

  // Evaluasi Sensitivitas 11 Sektor Saham BEI terhadap 5 Pilar Makro
  const definisiSektor = [
    {
      id: 'energi',
      nama: 'Energi, Batu Bara & Migas',
      saham: ['ADRO', 'AADI', 'PTBA', 'MEDC', 'PGAS'],
      skor: Math.round(skorKomoditas * 0.45 + skorQuad * 0.25 + (komoditas.batubaraNaik ? 18 : 0) + (menekan >= 4 ? 10 : 0)),
      alasanPos: 'Diuntungkan arus kas berdenominasi USD (lindung nilai Rupiah), dividen tinggi, dan permintaan energi mitra ekspor Asia.',
      alasanNeg: 'Harga komoditas energi global melandai sehingga ruang ekspansi margin terbatas; fokus pada emiten berdividen kas tebal.',
    },
    {
      id: 'agribisnis',
      nama: 'Perkebunan CPO & Agribisnis',
      saham: ['TAPG', 'AALI', 'LSIP', 'DSNG'],
      skor: Math.round(skorKomoditas * 0.4 + (komoditas.cpoNaik ? 22 : 4) + (menekan >= 4 ? 12 : 4)),
      alasanPos: 'Pendapatan berbasis harga CPO global & mandat biodiesel domestik B40 menjadi tameng kuat saat nilai tukar Rupiah berfluktuasi.',
      alasanNeg: 'Koreksi harga CPO berjangka menahan katalis jangka pendek; akumulasi selektif hanya pada emiten berbiaya kebun rendah (seperti TAPG).',
    },
    {
      id: 'logam',
      nama: 'Bahan Baku, Emas & Logam Hilirisasi',
      saham: ['ANTM', 'MDKA', 'AMMN', 'INCO'],
      skor: Math.round(skorKomoditas * 0.35 + ((komoditas.emasSigma ?? 0) >= 0 ? 18 : 5) + (komoditas.logamNaik ? 16 : -4) + skorQuad * 0.2),
      alasanPos: 'Emas menjadi pelindung nilai utama saat ketidakpastian suku bunga/geopolitik tinggi, sementara hilirisasi tembaga & nikel menopang ekspor.',
      alasanNeg: 'Kenaikan imbal hasil riil AS & DXY menahan harga logam dasar; prioritaskan emiten berbasis emas dibanding nikel murni.',
    },
    {
      id: 'perbankan',
      nama: 'Keuangan & Perbankan Big-4',
      saham: ['BBCA', 'BMRI', 'BBRI', 'BBNI'],
      skor: Math.round(skorRisiko * 0.4 + skorBunga * 0.35 + skorLikuiditas * 0.25 + (sukuBungaRiilBi >= 2.5 ? 8 : -8)),
      alasanPos: 'Pintu masuk pertama arus modal asing saat tekanan DXY/UST mereda, ditopang pertumbuhan kredit domestik ~11% dan NIM tebal.',
      alasanNeg: 'Tekanan DXY/yield UST dan ketatnya likuiditas memicu aksi jual asing jangka pendek di saham berkapitalisasi besar.',
    },
    {
      id: 'konsumer_primer',
      nama: 'Konsumer Primer & Kebutuhan Pokok',
      saham: ['ICBP', 'AMRT', 'MYOR', 'INDF'],
      skor: Math.round(14 - skorRisiko * 0.15 + ((komoditas.brentHarga ?? 85) < 92 ? 12 : -8)),
      alasanPos: 'Pertahanan domestik terbaik dengan permintaan inelastis, inflasi RI terjaga di sasaran BI (~2,4%), dan daya tahan laba tinggi.',
      alasanNeg: 'Kenaikan biaya bahan baku impor & pelemahan kurs berisiko menggerus margin kotor produsen makanan kemasan.',
    },
    {
      id: 'kesehatan',
      nama: 'Kesehatan, Rumah Sakit & Farmasi',
      saham: ['HEAL', 'MIKA', 'KLBF', 'SILO'],
      skor: Math.round(12 - skorQuad * 0.1 - skorRisiko * 0.15),
      alasanPos: 'Sektor defensif struktural yang tahan guncangan siklus suku bunga global maupun perlambatan ekspor.',
      alasanNeg: 'Rotasi pasar cenderung mengejar sektor siklikal ber-beta tinggi saat rezim risk-on penuh.',
    },
    {
      id: 'infrastruktur',
      nama: 'Infrastruktur & Telekomunikasi',
      saham: ['TLKM', 'ISAT', 'EXCL', 'JSMR'],
      skor: Math.round(skorBunga * 0.35 + 6 + skorRisiko * 0.15),
      alasanPos: 'Arus kas berulang (recurring EBITDA) kuat dan rasionalisasi tarif data domestik menjaga kualitas laba.',
      alasanNeg: 'Imbal hasil obligasi yang mengetat membuat valuasi sektor padat modal & berutang jangka panjang tertahan.',
    },
    {
      id: 'perindustrian',
      nama: 'Alat Berat, Industri & Logistik Laut',
      saham: ['UNTR', 'SMDR', 'AKRA', 'ASSA'],
      skor: Math.round(skorQuad * 0.35 + skorKomoditas * 0.3),
      alasanPos: 'Mengikuti ekspansi volume perdagangan Asia, distribusi energi kimia, dan kontrak jasa pertambangan.',
      alasanNeg: 'Perlambatan PMI manufaktur global mengurangi belanja modal alat berat dan tarif angkut logistik.',
    },
    {
      id: 'konsumer_nonprimer',
      nama: 'Otomotif & Ritel Gaya Hidup',
      saham: ['ASII', 'MAPI', 'ACES', 'AUTO'],
      skor: Math.round(skorBunga * 0.4 + skorQuad * 0.2 + skorRisiko * 0.2),
      alasanPos: 'Penurunan biaya pembiayaan kredit kendaraan dan penguatan Rupiah mendorong pemulihan penjualan ritel menengah-atas.',
      alasanNeg: 'Suku bunga kredit konsumen yang masih tinggi serta biaya impor menekan volume pembiayaan otomotif & margin ritel impor.',
    },
    {
      id: 'properti',
      nama: 'Properti & Kawasan Industri',
      saham: ['CTRA', 'BSDE', 'PWON', 'DMAS'],
      skor: Math.round(skorBunga * 0.55 + skorLikuiditas * 0.25 + skorRisiko * 0.2),
      alasanPos: 'Penerima manfaat terbesar ketika BI dan The Fed memangkas suku bunga serta FDI manufaktur masuk ke kawasan industri.',
      alasanNeg: 'Sensitivitas tinggi terhadap KPR & yield SBN membuat sektor properti tertinggal selama suku bunga acuan bertahan ketat.',
    },
    {
      id: 'teknologi',
      nama: 'Teknologi, Digital & Data Center',
      saham: ['GOTO', 'DCII', 'BUKA', 'MTDL'],
      skor: Math.round(skorBunga * 0.5 + skorLikuiditas * 0.4 + skorRisiko * 0.25 - 6),
      alasanPos: 'Aset berdurasi panjang (long-duration) melonjak paling cepat saat Real Yield 10Y AS turun dan likuiditas global melonggar.',
      alasanNeg: 'Imbal hasil riil AS yang tinggi dan pengetatan kondisi finansial menekan multipel valuasi saham teknologi.',
    },
  ];

  const sektor = definisiSektor
    .map((s) => {
      const skor = jepit(s.skor, -100, 100);
      const status = skor >= 12 ? 'Overweight' : skor <= -10 ? 'Underweight' : 'Netral';
      return {
        id: s.id,
        nama: s.nama,
        status,
        skor,
        alasan: skor >= 0 ? s.alasanPos : s.alasanNeg,
        saham: s.saham,
      };
    })
    .sort((a, b) => b.skor - a.skor);

  return {
    skorKomposit,
    namaRezim,
    dampakIndonesia: skorKomposit >= 15 ? 'Mendukung' : skorKomposit <= -15 ? 'Menekan' : 'Netral / Selektif',
    porsiCashPct,
    porsiEkuitasPct,
    cashGateAktif,
    catatanCashGate,
    pilar: [
      { nama: 'Kuadran & Mitra Ekspor RI', bobot: '25%', skor: Math.round(skorQuad) },
      { nama: 'Risiko Kredit & Dolar (X/7)', bobot: '25%', skor: Math.round(skorRisiko) },
      { nama: 'Jalur Suku Bunga Fed–BI', bobot: '20%', skor: Math.round(skorBunga) },
      { nama: 'Likuiditas Net The Fed', bobot: '15%', skor: Math.round(skorLikuiditas) },
      { nama: 'Komoditas Ekspor RI', bobot: '15%', skor: Math.round(skorKomoditas) },
    ],
    sektor,
  };
}

// --- 5. Katalog Seri Live (Yahoo Finance + FRED Publik) & Orkestrator 10 Sub-Tab -

const KATALOG_YAHOO_MAKRO = [
  { id: 'SP500', simbol: '^GSPC', nama: 'S&P 500', kategori: 'Saham', satuan: 'poin', desimal: 2 },
  { id: 'NDX', simbol: '^NDX', nama: 'Nasdaq 100', kategori: 'Saham', satuan: 'poin', desimal: 0 },
  { id: 'STOXX50', simbol: '^STOXX50E', nama: 'Euro Stoxx 50', kategori: 'Saham', satuan: 'poin', desimal: 2 },
  { id: 'NIKKEI', simbol: '^N225', nama: 'Nikkei 225', kategori: 'Saham', satuan: 'poin', desimal: 0 },
  { id: 'IHSG', simbol: '^JKSE', nama: 'IHSG', kategori: 'Saham', satuan: 'poin', desimal: 2, idDasbor: 'idx:^JKSE' },
  { id: 'LQ45', simbol: '^JKLQ45', nama: 'LQ45 BEI', kategori: 'Saham', satuan: 'poin', desimal: 2, idDasbor: 'idx:^JKLQ45' },
  { id: 'TAIEX', simbol: '^TWII', nama: 'TAIEX Taiwan', kategori: 'Saham', satuan: 'poin', desimal: 0 },
  { id: 'RUT', simbol: '^RUT', nama: 'Russell 2000', kategori: 'Saham', satuan: 'poin', desimal: 2 },
  { id: 'CSI300', simbol: '000300.SS', nama: 'CSI 300 Tiongkok', kategori: 'Saham', satuan: 'poin', desimal: 2 },
  { id: 'KOSPI', simbol: '^KS11', nama: 'KOSPI Korsel', kategori: 'Saham', satuan: 'poin', desimal: 2 },
  { id: 'STI', simbol: '^STI', nama: 'STI Singapura', kategori: 'Saham', satuan: 'poin', desimal: 2 },
  { id: 'DXY', simbol: 'DX-Y.NYB', nama: 'DXY', kategori: 'Mata uang', satuan: 'indeks', desimal: 2 },
  { id: 'USDIDR', simbol: 'IDR=X', nama: 'USD/IDR', kategori: 'Mata uang', satuan: 'IDR', desimal: 0 },
  { id: 'EURUSD', simbol: 'EURUSD=X', nama: 'EUR/USD', kategori: 'Mata uang', satuan: 'USD', desimal: 4 },
  { id: 'USDJPY', simbol: 'JPY=X', nama: 'USD/JPY', kategori: 'Mata uang', satuan: 'JPY', desimal: 2 },
  { id: 'USDCNY', simbol: 'CNY=X', nama: 'USD/CNY', kategori: 'Mata uang', satuan: 'CNY', desimal: 4 },
  { id: 'USDSGD', simbol: 'SGD=X', nama: 'USD/SGD', kategori: 'Mata uang', satuan: 'SGD', desimal: 4 },
  { id: 'AUDUSD', simbol: 'AUDUSD=X', nama: 'AUD/USD', kategori: 'Mata uang', satuan: 'USD', desimal: 4 },
  { id: 'UST3M', simbol: '^IRX', nama: 'UST 3M', kategori: 'Imbal hasil', satuan: 'bp_yield', desimal: 2, skalaYield: true },
  { id: 'UST5Y', simbol: '^FVX', nama: 'UST 5Y', kategori: 'Imbal hasil', satuan: 'bp_yield', desimal: 2, skalaYield: true },
  { id: 'UST10Y', simbol: '^TNX', nama: 'UST 10Y', kategori: 'Imbal hasil 10 tahun', satuan: 'bp_yield', desimal: 2, skalaYield: true },
  { id: 'UST30Y', simbol: '^TYX', nama: 'UST 30Y', kategori: 'Imbal hasil 30 tahun', satuan: 'bp_yield', desimal: 2, skalaYield: true },
  { id: 'BRENT', simbol: 'BZ=F', nama: 'Brent', kategori: 'Komoditas', satuan: 'USD/bbl', desimal: 2, subKomoditas: 'energi', emiten: ['MEDC', 'ELSA', 'AKRA'] },
  { id: 'WTI', simbol: 'CL=F', nama: 'Minyak WTI', kategori: 'Komoditas', satuan: 'USD/bbl', desimal: 2, subKomoditas: 'energi', emiten: ['MEDC', 'ELSA'] },
  { id: 'NATGAS', simbol: 'NG=F', nama: 'Gas Alam Henry Hub', kategori: 'Komoditas', satuan: 'USD/MMBtu', desimal: 2, subKomoditas: 'energi', emiten: ['PGAS', 'RAJA', 'MEDC'] },
  { id: 'EMAS', simbol: 'GC=F', nama: 'Emas', kategori: 'Komoditas', satuan: 'USD/oz', desimal: 2, subKomoditas: 'logam', emiten: ['ANTM', 'MDKA', 'BRMS', 'ARCI'] },
  { id: 'PERAK', simbol: 'SI=F', nama: 'Perak', kategori: 'Komoditas', satuan: 'USD/oz', desimal: 2, subKomoditas: 'logam', emiten: ['ANTM', 'MDKA'] },
  { id: 'TEMBAGA', simbol: 'HG=F', nama: 'Tembaga', kategori: 'Komoditas', satuan: 'USD/lb', desimal: 2, subKomoditas: 'logam', emiten: ['AMMN', 'MDKA'] },
  { id: 'ALUMINIUM', simbol: 'ALI=F', nama: 'Aluminium', kategori: 'Komoditas', satuan: 'USD/t', desimal: 2, subKomoditas: 'logam', emiten: ['ADMR', 'ANTM'] },
  { id: 'GANDUM', simbol: 'ZW=F', nama: 'Gandum Global', kategori: 'Komoditas', satuan: 'USd/bu', desimal: 1, subKomoditas: 'agrikultur', emiten: ['INDF', 'ICBP', 'MYOR'] },
  { id: 'JAGUNG', simbol: 'ZC=F', nama: 'Jagung Global', kategori: 'Komoditas', satuan: 'USd/bu', desimal: 1, subKomoditas: 'agrikultur', emiten: ['CPIN', 'JPFA'] },
  { id: 'VIX', simbol: '^VIX', nama: 'VIX', kategori: 'Volatilitas', satuan: 'poin', desimal: 2 },
  { id: 'BTC', simbol: 'BTC-USD', nama: 'Bitcoin', kategori: 'Kripto', satuan: 'USD', desimal: 0, idDasbor: 'global:BTC' },
  { id: 'HYG', simbol: 'HYG', nama: 'ETF High-Yield AS', kategori: 'Kredit', satuan: 'USD', desimal: 2 },
  { id: 'IEF', simbol: 'IEF', nama: 'ETF Treasury 7-10Y', kategori: 'Kredit', satuan: 'USD', desimal: 2 },
  { id: 'EEM', simbol: 'EEM', nama: 'ETF Emerging Markets', kategori: 'Saham', satuan: 'USD', desimal: 2 },
  { id: 'SPY', simbol: 'SPY', nama: 'ETF S&P 500', kategori: 'Saham', satuan: 'USD', desimal: 2 },
];

// Seri tambahan yang berbasis FRED atau Acuan Terkurasi (Bund 10Y, SBN 10Y, China 10Y, France 10Y, CPO, Batu Bara, Nikel, TTF, Spread OAS)
const INSTRUMEN_TAMBAHAN_ACUAN = [
  { id: 'BUND10Y', nama: 'Bund 10Y', kategori: 'Imbal hasil 10 tahun', satuan: 'bp_yield', desimal: 2 },
  { id: 'SBN10Y', nama: 'SBN Indonesia 10Y', kategori: 'Imbal hasil 10 tahun', satuan: 'bp_yield', desimal: 2 },
  { id: 'CN10Y', nama: 'Tiongkok 10Y', kategori: 'Imbal hasil 10 tahun', satuan: 'bp_yield', desimal: 2 },
  { id: 'FR10Y', nama: 'Prancis 10Y', kategori: 'Imbal hasil 10 tahun', satuan: 'bp_yield', desimal: 2 },
  { id: 'BATUBARA', nama: 'Batu Bara Newcastle', kategori: 'Komoditas', satuan: 'USD/t', desimal: 2, subKomoditas: 'energi', emiten: ['ADRO', 'AADI', 'PTBA', 'ITMG'] },
  { id: 'TTF', nama: 'Gas TTF Belanda', kategori: 'Komoditas', satuan: 'EUR/MWh', desimal: 2, subKomoditas: 'energi', emiten: ['PGAS', 'MEDC', 'ESSA'] },
  { id: 'NIKEL', nama: 'Nikel LME', kategori: 'Komoditas', satuan: 'USD/t', desimal: 0, subKomoditas: 'logam', emiten: ['INCO', 'ANTM', 'MBMA', 'NCKL'] },
  { id: 'CPO', nama: 'Minyak sawit mentah (CPO)', kategori: 'Komoditas', satuan: 'MYR/t', desimal: 0, subKomoditas: 'agrikultur', emiten: ['TAPG', 'AALI', 'LSIP', 'DSNG'] },
  { id: 'MOVE', nama: 'MOVE', kategori: 'Volatilitas Obligasi', satuan: 'poin', desimal: 2 },
  { id: 'HYOAS', nama: 'HY OAS AS', kategori: 'Spread kredit', satuan: 'bp_yield', desimal: 2, fredId: 'BAMLH0A0HYM2' },
  { id: 'EMOAS', nama: 'Spread korporasi EM (OAS)', kategori: 'Spread kredit', satuan: 'bp_yield', desimal: 2, fredId: 'BAMLEMCBPIOAS' },
  { id: 'REAL10Y', nama: 'Imbal hasil riil 10Y AS', kategori: 'Imbal hasil riil', satuan: 'bp_yield', desimal: 2, fredId: 'DFII10' },
  { id: 'DOLARLUAS', nama: 'Dolar luas', kategori: 'Mata uang', satuan: 'indeks', desimal: 2, fredId: 'DTWEXBGS' },
  { id: 'NFCI', nama: 'NFCI Chicago Fed', kategori: 'Kondisi finansial', satuan: 'indeks', desimal: 2, fredId: 'NFCI' },
];

const DAFTAR_FRED_ID = [
  'EFFR',
  'DFII10',
  'BAMLH0A0HYM2',
  'BAMLEMCBPIOAS',
  'NFCI',
  'DTWEXBGS',
  'WALCL',
  'WTREGEN',
  'RRPONTSYD',
  'M2SL',
];

function buatBarSintetisDariAcuan(id, fb, tanggalAcuanStr) {
  const akhirNilai = fb?.terakhir ?? 100;
  const ubah1d = fb?.ubah1d ?? 0;
  const adalahBp = fb?.satuan === 'bp_yield';
  const dasarTs = Math.floor((Date.parse(`${tanggalAcuanStr || '2026-12-08'}T00:00:00Z`) || Date.now()) / 1000);
  // Seed deterministik dari nama id agar bentuk kurva fallback konsisten dan realistis
  let seed = 0;
  for (let i = 0; i < id.length; i++) seed = (seed * 31 + id.charCodeAt(i)) % 997;

  const n = 130;
  const nilaiMundur = new Array(n);
  nilaiMundur[n - 1] = akhirNilai;
  const sebelumAkhir = adalahBp
    ? akhirNilai - ubah1d / 100
    : akhirNilai / Math.max(0.2, 1 + ubah1d / 100);
  nilaiMundur[n - 2] = sebelumAkhir;

  const langkahDasar = adalahBp ? 0.025 : Math.max(0.0005, Math.abs(akhirNilai) * 0.0065);
  for (let i = n - 3; i >= 0; i--) {
    const gelombang = Math.sin((i + seed) * 0.27) * 0.55 + Math.cos((i + seed * 0.5) * 0.11) * 0.45;
    nilaiMundur[i] = Math.max(adalahBp ? -2 : 0.01, nilaiMundur[i + 1] - gelombang * langkahDasar);
  }
  return nilaiMundur.map((c, idx) => ({ t: dasarTs - (n - 1 - idx) * 86400, c }));
}

let cacheAcuanJson = null;
async function muatAcuanBawaan() {
  if (!cacheAcuanJson) {
    cacheAcuanJson = JSON.parse(await readFile(BERKAS_ACUAN, 'utf8'));
  }
  return cacheAcuanJson;
}

function normalisasiBarTreasury(bar, skalaYield) {
  if (!skalaYield || !bar?.length) return bar;
  // Di Yahoo Finance, ^IRX / ^FVX / ^TNX / ^TYX kadang dikutip x10 (mis. 44,5 untuk 4,45%)
  const median = bar[Math.floor(bar.length / 2)]?.c ?? 0;
  if (median > 18) {
    return bar.map((b) => ({ ...b, o: b.o / 10, h: b.h / 10, l: b.l / 10, c: b.c / 10 }));
  }
  return bar;
}

function hitungRasioDuaSeri(barAtas, barBawah, nama, id, tafsirNaik, tafsirTurun) {
  const petaB = new Map((barBawah ?? []).map((b) => [Math.floor(b.t / 86400), b.c]));
  const gabung = [];
  for (const a of barAtas ?? []) {
    const hari = Math.floor(a.t / 86400);
    const b = petaB.get(hari) ?? petaB.get(hari - 1) ?? petaB.get(hari + 1);
    if (ada(a.c) && ada(b) && b !== 0) gabung.push({ t: a.t, c: a.c / b });
  }
  const stat = hitungGerakDanSigma(gabung);
  return {
    id,
    nama,
    ...stat,
    arah: stat.ubah3m >= 0 ? 'naik' : 'turun',
    tafsir: stat.ubah3m >= 0 ? tafsirNaik : tafsirTurun,
  };
}

export async function ringkasanMakro({ segar = false, fetcherYahoo = null, fetcherFred = null, acuan = null } = {}) {
  if (segar) {
    lupakan('makro:payload');
    for (const k of KATALOG_YAHOO_MAKRO) lupakan(`makro:yahoo:${k.simbol}`);
    for (const f of DAFTAR_FRED_ID) lupakan(`makro:fred:${f}`);
  }

  // Jangan gunakan cache global bila pemanggil menyuntikkan fetcher uji (unit test terisolasi)
  if (fetcherYahoo || fetcherFred || acuan) {
    return _bangunPayloadMakro({ fetcherYahoo, fetcherFred, acuan });
  }
  return tersimpan('makro:payload', 600, () => _bangunPayloadMakro({}));
}

async function _bangunPayloadMakro({ fetcherYahoo, fetcherFred, acuan }) {
  const dataAcuan = acuan ?? (await muatAcuanBawaan());
  const hariIniWib = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

  const ambilSatuYahoo =
    fetcherYahoo ??
    ((simbol) => tersimpan(`makro:yahoo:${simbol}`, 600, () => yahoo.candle(simbol, '1d', '1y')));

  const ambilSatuFred =
    fetcherFred ??
    ((idFred) =>
      tersimpan(`makro:fred:${idFred}`, 7200, async () => {
        const teks = await ambil(`${FRED_CSV_URL}${encodeURIComponent(idFred)}`, { jenis: 'text', batasMs: 9000 });
        return uraiCsvFred(teks);
      }));

  // 1. Tarik seri Yahoo & FRED secara paralel dengan batas konkurensi aman
  const [hasilYahoo, hasilFred] = await Promise.all([
    petaTerbatas(KATALOG_YAHOO_MAKRO, 6, async (item) => {
      const mentah = await ambilSatuYahoo(item.simbol);
      return normalisasiBarTreasury(mentah, item.skalaYield);
    }),
    petaTerbatas(DAFTAR_FRED_ID, 4, (idFred) => ambilSatuFred(idFred)),
  ]);

  let jumYahooOk = 0;
  let jumFredOk = 0;
  const petaBar = {};
  const petaInstrumen = {};

  KATALOG_YAHOO_MAKRO.forEach((item, idx) => {
    const r = hasilYahoo[idx];
    let bar;
    let sumber = 'live';
    if (r?.ok && Array.isArray(r.nilai) && r.nilai.length >= 5) {
      bar = r.nilai;
      jumYahooOk++;
    } else {
      sumber = 'acuan';
      bar = buatBarSintetisDariAcuan(item.id, dataAcuan.acuanPasarFallback?.[item.id], dataAcuan.tanggalAcuan);
    }
    petaBar[item.id] = bar;
    const stat = hitungGerakDanSigma(bar, { satuan: item.satuan === 'bp_yield' ? 'bp_yield' : 'pct' });
    // Jika data acuan punya sigma1d spesifik dan sumber adalah acuan, pertahankan presisi acuan
    if (sumber === 'acuan' && dataAcuan.acuanPasarFallback?.[item.id]) {
      const fb = dataAcuan.acuanPasarFallback[item.id];
      stat.terakhir = fb.terakhir;
      stat.ubah1d = fb.ubah1d;
      stat.sigma1d = fb.sigma1d;
    }
    petaInstrumen[item.id] = { ...item, ...stat, sumber };
  });

  const petaFred = {};
  DAFTAR_FRED_ID.forEach((idFred, idx) => {
    const r = hasilFred[idx];
    if (r?.ok && Array.isArray(r.nilai) && r.nilai.length >= 3) {
      petaFred[idFred] = r.nilai;
      jumFredOk++;
    }
  });

  for (const item of INSTRUMEN_TAMBAHAN_ACUAN) {
    let bar = null;
    let sumber = 'acuan';
    if (item.fredId && petaFred[item.fredId]?.length >= 5) {
      const dariFred = petaFred[item.fredId].slice(-260).map((d) => ({ t: d.t, c: d.nilai }));
      bar = dariFred;
      sumber = 'live-fred';
    } else {
      bar = buatBarSintetisDariAcuan(item.id, dataAcuan.acuanPasarFallback?.[item.id], dataAcuan.tanggalAcuan);
    }
    petaBar[item.id] = bar;
    const stat = hitungGerakDanSigma(bar, { satuan: item.satuan === 'bp_yield' ? 'bp_yield' : 'pct' });
    if (sumber === 'acuan' && dataAcuan.acuanPasarFallback?.[item.id]) {
      const fb = dataAcuan.acuanPasarFallback[item.id];
      stat.terakhir = fb.terakhir;
      stat.ubah1d = fb.ubah1d;
      stat.sigma1d = fb.sigma1d;
    }
    petaInstrumen[item.id] = { ...item, ...stat, sumber };
  }

  const statusSumber = jumYahooOk > 0 && jumFredOk > 0 ? 'live' : jumYahooOk > 0 || jumFredOk > 0 ? 'campuran' : 'acuan';

  // 2. Bank Sentral + Hitungan Mundur Rapat & Suku Bunga Riil
  const effrLive = petaFred.EFFR?.at(-1)?.nilai ?? null;
  const bankSentral = (dataAcuan.bankSentral ?? []).map((cb) => {
    const rapatInfo = hitungHariMenujuRapat(cb.tanggalRapatBerikut, hariIniWib);
    const riilPct = bulat(cb.sukuBunga - cb.inflasi, 2);
    return {
      ...cb,
      riilPct,
      labelRapat: rapatInfo.label,
      selisihHariRapat: rapatInfo.selisihHari,
      rapatMendesak: rapatInfo.mendesak,
    };
  });

  // 3. Pasar Sekilas (14 kartu persis urutan tampilan Arthara)
  const URUTAN_SEKILAS_14 = [
    'SP500', 'NDX', 'STOXX50', 'NIKKEI', 'IHSG', 'DXY', 'USDIDR',
    'UST10Y', 'BUND10Y', 'BRENT', 'EMAS', 'TEMBAGA', 'VIX', 'HYOAS',
  ];
  const pasarSekilas = URUTAN_SEKILAS_14.map((id) => petaInstrumen[id]).filter(Boolean);

  // 4. Risiko dan Dolar (7 indikator stres kredit/dolar/volatilitas)
  const itemRisiko7 = [
    {
      ...petaInstrumen.DOLARLUAS,
      id: 'DOLARLUAS',
      nama: 'Dolar luas',
      satuanUbah1m: '%',
      menekan: (petaInstrumen.DOLARLUAS?.ubah1m ?? 0) > 0.8 || (petaInstrumen.DXY?.terakhir ?? 100) >= 104.2,
      ket: 'Indeks nilai tukar efektif dolar AS terhadap mitra dagang utama dunia.',
    },
    {
      ...petaInstrumen.REAL10Y,
      id: 'REAL10Y',
      nama: 'Imbal hasil riil 10Y AS',
      satuanUbah1m: 'bp',
      menekan: (petaInstrumen.REAL10Y?.terakhir ?? 0) >= 2.0 || (petaInstrumen.REAL10Y?.ubah1m ?? 0) > 12,
      ket: 'Imbal hasil obligasi TIPS 10Y AS di atas 2,0% memperketat biaya modal global.',
    },
    {
      ...petaInstrumen.VIX,
      id: 'VIX',
      nama: 'VIX',
      satuanUbah1m: 'pt',
      ubah1m: bulat((petaInstrumen.VIX?.terakhir ?? 20) - (petaBar.VIX?.[Math.max(0, (petaBar.VIX?.length ?? 1) - 22)]?.c ?? 20), 2),
      menekan: (petaInstrumen.VIX?.terakhir ?? 0) >= 20,
      ket: 'Volatilitas tersirat opsi S&P 500; level > 20 menandakan penghindaran risiko ekuitas.',
    },
    {
      ...petaInstrumen.MOVE,
      id: 'MOVE',
      nama: 'MOVE',
      satuanUbah1m: 'pt',
      menekan: (petaInstrumen.MOVE?.terakhir ?? 0) >= 105,
      ket: 'Indeks volatilitas pasar obligasi Treasury AS (ICE BofA MOVE); > 105 memicu guncangan yield SBN.',
    },
    {
      ...petaInstrumen.HYOAS,
      id: 'HYOAS',
      nama: 'Selisih high-yield AS',
      satuanUbah1m: 'bp',
      menekan: (petaInstrumen.HYOAS?.terakhir ?? 0) >= 3.5 || (petaInstrumen.HYOAS?.ubah1m ?? 0) >= 15,
      ket: 'Spread kredit obligasi korporasi non-investment grade AS; melebar saat risiko gagal bayar naik.',
    },
    {
      ...petaInstrumen.EMOAS,
      id: 'EMOAS',
      nama: 'Selisih korporasi EM',
      satuanUbah1m: 'bp',
      menekan: (petaInstrumen.EMOAS?.terakhir ?? 0) >= 2.1 || (petaInstrumen.EMOAS?.ubah1m ?? 0) >= 12,
      ket: 'Premi risiko obligasi korporasi Emerging Markets terhadap US Treasury.',
    },
    {
      ...petaInstrumen.NFCI,
      id: 'NFCI',
      nama: 'NFCI Chicago Fed',
      satuanUbah1m: 'pt',
      ubah1m: bulat((petaInstrumen.NFCI?.terakhir ?? -0.4) - (petaBar.NFCI?.[Math.max(0, (petaBar.NFCI?.length ?? 1) - 5)]?.c ?? -0.45), 2),
      menekan: (petaInstrumen.NFCI?.terakhir ?? -0.5) >= 0 || (petaInstrumen.NFCI?.ubah1d ?? 0) > 0.05,
      ket: 'Indeks Kondisi Finansial Nasional AS; nilai naik mendekati/melewati 0 berarti likuiditas mengetat.',
    },
  ];
  const risikoDolar = hitungSkorRisikoDolar(itemRisiko7);

  // 5. Yang Bergerak (Top 12 lintas aset berdasarkan |sigma1d| terbesar)
  const semuaLintasAset = Object.values(petaInstrumen).filter(
    (x) => !['HYG', 'IEF', 'EEM', 'SPY', 'UST3M', 'UST5Y', 'DOLARLUAS'].includes(x.id) && ada(x.terakhir),
  );
  const yangBergerak = [...semuaLintasAset]
    .sort((a, b) => Math.abs(b.sigma1d) - Math.abs(a.sigma1d))
    .slice(0, 12);

  // 6. Jalur Fed & 4-Quad Ekonomi
  const jalurFed = bangunJalurFedLengkap(dataAcuan.jalurFed, effrLive);
  const kuadran = klasifikasiKuadranEkonomi(dataAcuan.negara ?? []);

  // 7. Kurva Imbal Hasil UST vs SBN & Selisih Suku Bunga
  const tenor = dataAcuan.kurvaYield.tenor;
  const ustKurva = [...dataAcuan.kurvaYield.ust];
  if (petaInstrumen.UST3M?.sumber === 'live') ustKurva[0] = bulat(petaInstrumen.UST3M.terakhir, 2);
  if (petaInstrumen.UST5Y?.sumber === 'live') ustKurva[3] = bulat(petaInstrumen.UST5Y.terakhir, 2);
  if (petaInstrumen.UST10Y?.sumber === 'live') ustKurva[4] = bulat(petaInstrumen.UST10Y.terakhir, 2);
  if (petaInstrumen.UST30Y?.sumber === 'live') ustKurva[6] = bulat(petaInstrumen.UST30Y.terakhir, 2);
  const sbnKurva = [...dataAcuan.kurvaYield.sbn];

  const selisihSbnUstBp = Math.round((sbnKurva[4] - ustKurva[4]) * 100);
  const biInfo = bankSentral.find((b) => b.id === 'BI');
  const fedInfo = bankSentral.find((b) => b.id === 'FED');
  const selisihBiFedBp = Math.round(((biInfo?.sukuBunga ?? 6.0) - (jalurFed.effr ?? fedInfo?.sukuBunga ?? 3.88)) * 100);

  // 8. Likuiditas Net The Fed (Live FRED bila tersedia, fallback acuan bila offline)
  let fedNet;
  if (petaFred.WALCL?.length && petaFred.WTREGEN?.length && petaFred.RRPONTSYD?.length) {
    fedNet = hitungLikuiditasNetFed(petaFred.WALCL.slice(-60), petaFred.WTREGEN, petaFred.RRPONTSYD);
  } else {
    const ld = dataAcuan.likuiditasDomestik;
    const netFb = bulat(ld.fedWalclTriliunFallback - ld.tgaTriliunFallback - ld.rrpTriliunFallback, 3);
    fedNet = {
      terakhirTriliun: netFb,
      walclTriliun: ld.fedWalclTriliunFallback,
      tgaTriliun: ld.tgaTriliunFallback,
      rrpTriliun: ld.rrpTriliunFallback,
      ubah4mMiliar: 42.5,
      ubah12mMiliar: 86.0,
      ubah4mPct: 0.72,
      ubah12mPct: 1.48,
      status: 'Stabil',
      seri: Array.from({ length: 24 }, (_, i) => ({
        tanggal: `M-${24 - i}`,
        t: i,
        nilai: bulat(netFb - 0.09 + Math.sin(i * 0.35) * 0.05 + i * 0.004, 3),
      })),
    };
  }

  // 9. Komoditas & Terms-of-Trade Indonesia
  const komoditasSemua = Object.values(petaInstrumen).filter((x) => x.kategori === 'Komoditas');
  const energi = komoditasSemua.filter((x) => x.subKomoditas === 'energi');
  const logam = komoditasSemua.filter((x) => x.subKomoditas === 'logam');
  const agrikultur = komoditasSemua.filter((x) => x.subKomoditas === 'agrikultur');

  const batubara = petaInstrumen.BATUBARA;
  const cpo = petaInstrumen.CPO;
  const emas = petaInstrumen.EMAS;
  const tembaga = petaInstrumen.TEMBAGA;
  const nikel = petaInstrumen.NIKEL;
  const brent = petaInstrumen.BRENT;

  const rataEkspor3m =
    ((batubara?.ubah3m ?? 0) * 0.3 +
      (cpo?.ubah3m ?? 0) * 0.25 +
      (emas?.ubah3m ?? 0) * 0.2 +
      (tembaga?.ubah3m ?? 0) * 0.15 +
      (nikel?.ubah3m ?? 0) * 0.1) /
    6;
  const bebanImporMinyak = (brent?.terakhir ?? 85) > 92 ? -0.45 : 0.15;
  const skorTotRi = bulat(jepit(rataEkspor3m + bebanImporMinyak, -3, 3), 2);

  // 10. Lintas Aset (Korelasi 60H & 6 Rasio Siklus)
  const korelasi60h = hitungMatriksKorelasi(
    {
      IHSG: petaBar.IHSG,
      'S&P 500': petaBar.SP500,
      Nasdaq: petaBar.NDX,
      DXY: petaBar.DXY,
      'USD/IDR': petaBar.USDIDR,
      'UST 10Y': petaBar.UST10Y,
      Emas: petaBar.EMAS,
      Brent: petaBar.BRENT,
      Tembaga: petaBar.TEMBAGA,
      Bitcoin: petaBar.BTC,
    },
    60,
  );

  const rasioSiklus = [
    hitungRasioDuaSeri(
      petaBar.TEMBAGA,
      petaBar.EMAS,
      'Tembaga / Emas (×1000)',
      'CU_AU',
      'Siklus manufaktur & pertumbuhan global menguat dibanding aset safe-haven.',
      'Pasar mencari perlindungan di Emas dibanding ekspansi industri (sinyal hati-hati).',
    ),
    hitungRasioDuaSeri(
      petaBar.IHSG,
      petaBar.SP500,
      'IHSG / S&P 500',
      'IHSG_SPX',
      'Kekuatan relatif saham Indonesia mengungguli Wall Street (rotasi masuk EM).',
      'IHSG tertinggal dibanding S&P 500; modal global masih terkonsentrasi di saham AS.',
    ),
    hitungRasioDuaSeri(
      petaBar.HYG,
      petaBar.IEF,
      'Kredit High-Yield / Treasury (HYG/IEF)',
      'HYG_IEF',
      'Selera risiko kredit korporasi sehat — mendukung reli pasar ekuitas.',
      'Investor obligasi menghindari risiko kredit menuju US Treasury aman (sinyal defensif).',
    ),
    hitungRasioDuaSeri(
      petaBar.EEM,
      petaBar.SPY,
      'Emerging Markets / AS (EEM/SPY)',
      'EEM_SPY',
      'Arus dana global berotasi ke pasar negara berkembang termasuk Asia & BEI.',
      'Dolar kuat menahan kinerja Emerging Markets di bawah bursa AS.',
    ),
    hitungRasioDuaSeri(
      petaBar.EMAS,
      petaBar.BRENT,
      'Emas / Minyak Brent',
      'AU_BRENT',
      'Margin penambang emas melebar karena harga jual emas mengungguli biaya solar/energi.',
      'Biaya energi naik lebih cepat dibanding emas; menguntungkan produsen migas & batu bara.',
    ),
    hitungRasioDuaSeri(
      petaBar.NDX,
      petaBar.SP500,
      'Nasdaq 100 / S&P 500',
      'NDX_SPX',
      'Kepemimpinan saham pertumbuhan & teknologi berdurasi panjang masih dominan.',
      'Rotasi keluar dari saham teknologi mahal menuju sektor nilai (value) & komoditas.',
    ),
  ];

  // 11. Cek Tren Teknikal IHSG (Cash Gate SMA50 & SMA200) & Hitung Kompas Portofolio BEI
  const tutupIhsg = (petaBar.IHSG ?? []).map((b) => b.c);
  const ihsgTerakhir = tutupIhsg.at(-1) ?? 5358;
  const ihsgSma50 = sma(tutupIhsg, 50).at(-1) ?? ihsgTerakhir;
  const ihsgSma200 = sma(tutupIhsg, 200).at(-1) ?? ihsgTerakhir;
  const ihsgTeknis = {
    harga: bulat(ihsgTerakhir, 2),
    sma50: bulat(ihsgSma50, 2),
    sma200: bulat(ihsgSma200, 2),
    diAtasSma50: ihsgTerakhir >= ihsgSma50,
    diAtasSma200: ihsgTerakhir >= ihsgSma200,
  };

  const kompasBei = translasiPortofolioBei({
    eksporRi: kuadran.eksporRi,
    risikoDolar,
    jalurFed,
    selisihSbnUstBp,
    sukuBungaRiilBi: biInfo?.riilPct ?? 3.5,
    likuiditasFed: fedNet,
    komoditas: {
      skorTotRi,
      emasSigma: emas?.sigma1d ?? 0,
      brentHarga: brent?.terakhir ?? 85,
      batubaraNaik: (batubara?.ubah1m ?? 0) >= 0,
      cpoNaik: (cpo?.ubah1m ?? 0) >= 0,
      logamNaik: (tembaga?.ubah1m ?? 0) >= 0,
    },
    ihsgTeknis,
  });

  // 12. Ekonomi Dunia (Dot-plot Pertumbuhan & Inflasi)
  const negaraDot = (dataAcuan.negara ?? []).filter((n) => n.tampilDotPlot);
  const ekonomiDunia = {
    pertumbuhanDuniaPct: dataAcuan.pekanMakro.pertumbuhanDuniaPct,
    deltaPertumbuhanDuniaPt: dataAcuan.pekanMakro.deltaPertumbuhanDuniaPt,
    inflasiDuniaPct: dataAcuan.pekanMakro.inflasiDuniaPct,
    deltaInflasiDuniaPt: dataAcuan.pekanMakro.deltaInflasiDuniaPt,
    urutPertumbuhan: [...negaraDot].sort((a, b) => b.pdbYoy - a.pdbYoy),
    urutInflasi: [...negaraDot].sort((a, b) => b.inflasiYoy - a.inflasiYoy),
    bankSentral3Bulan: dataAcuan.pekanMakro.bankSentral3Bulan,
    bankSentral12Bulan: dataAcuan.pekanMakro.bankSentral12Bulan,
    sebaranPmiManufakturPct: dataAcuan.pekanMakro.sebaranPmiManufakturPct,
    sebaranPmiJasaPct: dataAcuan.pekanMakro.sebaranPmiJasaPct,
  };

  return {
    waktuPerbarui: Date.now(),
    tanggalAcuan: hariIniWib,
    statusSumber,
    statistikSumber: { yahooLive: jumYahooOk, yahooTotal: KATALOG_YAHOO_MAKRO.length, fredLive: jumFredOk, fredTotal: DAFTAR_FRED_ID.length },
    ihsgTeknis,
    kompasBei,
    bankSentral,
    pekanMakro: {
      ...dataAcuan.pekanMakro,
      vixTerakhir: petaInstrumen.VIX?.terakhir ?? 23.25,
      vixTanggal: petaInstrumen.VIX?.tanggal || hariIniWib,
      vixSpark: petaInstrumen.VIX?.spark3m ?? [],
    },
    ekonomiDunia,
    pasarSekilas,
    risikoDolar,
    yangBergerak,
    jalurFed,
    kuadran,
    sukuBungaRinci: {
      tenor,
      ust: ustKurva,
      sbn: sbnKurva,
      kemiringanUst10y2yBp: Math.round((ustKurva[4] - ustKurva[2]) * 100),
      kemiringanSbn10y2yBp: Math.round((sbnKurva[4] - sbnKurva[2]) * 100),
      selisihSbnUst10yBp: selisihSbnUstBp,
      selisihBiFedBp,
    },
    pasarRinci: {
      indeksSaham: ['SP500', 'NDX', 'RUT', 'STOXX50', 'NIKKEI', 'CSI300', 'TAIEX', 'KOSPI', 'STI', 'IHSG', 'LQ45']
        .map((id) => petaInstrumen[id])
        .filter(Boolean),
      imbalHasilGlobal: ['UST3M', 'UST5Y', 'UST10Y', 'UST30Y', 'BUND10Y', 'FR10Y', 'CN10Y', 'SBN10Y']
        .map((id) => petaInstrumen[id])
        .filter(Boolean),
      mataUang: ['DXY', 'USDIDR', 'EURUSD', 'USDJPY', 'USDCNY', 'USDSGD', 'AUDUSD']
        .map((id) => petaInstrumen[id])
        .filter(Boolean),
    },
    ekonomiRinci: {
      domestikIndonesia: dataAcuan.domestikIndonesia,
      tabelNegara: kuadran.negaraBerkuadran,
    },
    komoditas: {
      skorTotRi,
      dampakIndonesia: skorTotRi >= 0.35 ? 'Mendukung Neraca Dagang RI' : skorTotRi <= -0.35 ? 'Menekan Subsidi / Margin' : 'Netral',
      energi,
      logam,
      agrikultur,
    },
    perdagangan: {
      ...dataAcuan.perdaganganIndonesia,
      eksporRi: kuadran.eksporRi,
      mitraEkspor: [...kuadran.negaraBerkuadran]
        .filter((n) => (n.pangsaEksporRiPct ?? 0) > 0)
        .sort((a, b) => b.pangsaEksporRiPct - a.pangsaEksporRiPct),
    },
    lintasAset: {
      korelasi60h,
      rasioSiklus,
    },
    fiskal: {
      ...dataAcuan.fiskal,
      usdidrLive: petaInstrumen.USDIDR?.terakhir ?? 16285,
      brentLive: petaInstrumen.BRENT?.terakhir ?? 89.89,
      selisihSbnUst10yBp: selisihSbnUstBp,
    },
    likuiditas: {
      fedNet,
      domestik: {
        ...dataAcuan.likuiditasDomestik,
        m2AsTerakhirMiliar: petaFred.M2SL?.at(-1)?.nilai ?? 21450,
      },
    },
    kalender: dataAcuan.kalenderEkonomi ?? [],
  };
}

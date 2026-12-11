// Screener "saham diskon di support": sudah turun dalam 52 minggu, tapi harganya sekarang berada di
// (atau tepat di atas) kanal support yang kuat menurut Support Resistance Channels.
//
// Harga yang jatuh ke support bisa memantul — atau menembusnya. Karena itu setiap baris diberi stop
// loss di bawah kanal, dan ada uji historis: seberapa sering kondisi yang sama dulu memantul vs jebol.

import { tersimpan, lupakan, petaTerbatas } from './http.js';
import * as yahoo from './yahoo.js';
import { srSeri } from './srchannel.js';
import { indikatorSaham, bulatFraksi } from './mingguan.js';

const HARI = 86400;
const rata = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);

// Indeks bar pertama yang waktunya ≥ t (bar urut naik).
function indeksSejak(bar, t, sampai) {
  let lo = 0;
  let hi = sampai;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (bar[m].t < t) lo = m + 1;
    else hi = m;
  }
  return lo;
}

// Analisis pada bar i (hanya memakai data sampai i). kanal = kanal S/R seperti terlihat di bar i.
export function analisisDiskon(bar, ind, i, kanal) {
  const b = bar[i];
  const c = b.c;
  const a = ind.atr14[i];
  const awal52 = indeksSejak(bar, b.t - 365 * HARI, i);
  const cukup52 = b.t - bar[0].t >= 350 * HARI; // butuh riwayat ± setahun penuh
  const potong = bar.slice(awal52, i + 1);
  const tinggi52 = Math.max(...potong.map((x) => x.h));
  const rendah52 = Math.min(...potong.map((x) => x.l));
  const r52 = cukup52 ? (c / bar[awal52].c - 1) * 100 : null;

  const di = kanal.find((k) => k.bawah <= c && c <= k.atas) ?? null;
  const bawahHarga = kanal.filter((k) => k.atas < c).sort((x, y) => y.atas - x.atas)[0] ?? null;
  const support = di ?? bawahHarga;
  const resisten = kanal.filter((k) => k.bawah > (support?.atas ?? c) && k.bawah > c).sort((x, y) => x.bawah - y.bawah)[0] ?? null;
  const jarakPct = support ? (di ? 0 : ((c - support.atas) / c) * 100) : null;

  const vol5 = rata(bar.slice(i - 4, i + 1).map((x) => x.v));
  const vol20 = rata(bar.slice(Math.max(0, i - 24), i - 4).map((x) => x.v));
  const nilai20 = rata(bar.slice(Math.max(0, i - 19), i + 1).map((x) => x.v * x.c));
  // Tanda mulai memantul: low 3 hari terakhir menyentuh kanal, dan hari ini naik tanpa tutup di bawah kanal.
  const low3 = Math.min(...bar.slice(i - 2, i + 1).map((x) => x.l));
  const pantul = !!support && low3 <= support.atas * 1.01 && c > bar[i - 1].c && c >= support.bawah;

  let sl = null;
  let target = null;
  if (support && a) {
    sl = bulatFraksi(support.bawah - 0.3 * a, 'bawah');
    target = bulatFraksi(resisten ? resisten.bawah : c + 3 * a, 'bawah');
    if (target <= c) target = null;
  }
  return {
    harga: c,
    r52,
    tinggi52,
    rendah52,
    dariPuncak: (c / tinggi52 - 1) * 100,
    dariDasar: (c / rendah52 - 1) * 100,
    support: support && { ...support, dalam: !!di, jarakPct },
    resisten: resisten && { bawah: resisten.bawah, atas: resisten.atas },
    sl,
    target,
    risikoPct: sl != null ? ((c - sl) / c) * 100 : null,
    potensiPct: target != null ? ((target - c) / c) * 100 : null,
    rr: sl != null && target != null && c > sl ? (target - c) / (c - sl) : null,
    pantul,
    rsi: ind.rsi14[i],
    vsSma200: ind.sma200[i] ? (c / ind.sma200[i] - 1) * 100 : null,
    di_bawahSma20: ind.sma20[i] != null && c < ind.sma20[i],
    volRasio: vol20 ? vol5 / vol20 : null,
    nilai20,
  };
}

// Kriteria bawaan (bisa diubah di dasbor; server memakai ini hanya untuk uji historis).
export const KRITERIA = { turunMin: 20, jarakMaks: 3, pivotMin: 2, nilaiMin: 5e9 };

export function lolos(x, k = KRITERIA) {
  return (
    x.r52 != null &&
    x.r52 <= -k.turunMin &&
    x.support != null &&
    x.support.jarakPct <= k.jarakMaks &&
    (x.support.pivot ?? 0) >= k.pivotMin &&
    (x.nilai20 ?? 0) >= k.nilaiMin
  );
}

// Uji historis: pada tiap titik (tiap 5 hari bursa, ± 8 bulan terakhir yang masih punya 20 hari ke depan)
// hitung hasil 20 hari ke depan bagi saham yang lolos kriteria — ditahan saja, dan dengan stop loss di bawah
// kanal (biaya 0,4%) — serta berapa kali supportnya jebol (penutupan di bawah kanal). Dibandingkan dengan
// semua saham, dan dengan beberapa syarat tambahan supaya terlihat syarat mana yang dulu membantu.
export const VARIAN = [
  ['dasar', 'Kriteria dasar', () => true],
  ['eps', '+ perusahaan tidak rugi (EPS > 0)', (e) => e.eps > 0],
  ['pivot3', '+ kanal ≥ 3 pivot', (e) => e.support.pivot >= 3],
  ['dalam', '+ harga di dalam kanal', (e) => e.support.dalam],
  ['rr2', '+ R/R ≥ 2', (e) => e.rr >= 2],
  ['rsi35', '+ RSI < 35', (e) => e.rsi < 35],
  ['pantul', '+ sudah memantul (naik setelah menyentuh)', (e) => e.pantul],
];

export function hasilMaju(bar, i, sl) {
  const masuk = bar[i + 1].o;
  let keluar = bar[i + 20].c;
  for (let j = i + 1; j <= i + 20; j++) {
    if (bar[j].o <= sl) {
      keluar = bar[j].o;
      break;
    }
    if (bar[j].l <= sl) {
      keluar = sl;
      break;
    }
  }
  return { r20: bar[i + 20].c / masuk - 1, r20sl: keluar / masuk - 1 - 0.004 };
}

function statistik(arr) {
  const n = arr.length;
  return {
    n,
    rata20: rata(arr.map((e) => e.r20)),
    rata20sl: rata(arr.map((e) => e.r20sl)),
    menang20: n ? arr.filter((e) => e.r20 > 0).length / n : null,
    jebol20: n ? arr.filter((e) => e.jebol).length / n : null,
  };
}

// saham: [{ bar, ind, kanalDi: Map(i → kanal), eps }]
export function ujiHistoris(saham, k = KRITERIA) {
  const peristiwa = [];
  const semua = [];
  for (const s of saham) {
    for (const [i, kanal] of s.kanalDi) {
      if (i + 20 >= s.bar.length) continue;
      semua.push({ r20: s.bar[i + 20].c / s.bar[i + 1].o - 1 });
      const x = analisisDiskon(s.bar, s.ind, i, kanal);
      if (!lolos(x, k) || x.sl == null) continue;
      const jebol = s.bar.slice(i + 1, i + 21).some((d) => d.c < x.support.bawah);
      peristiwa.push({ ...x, eps: s.eps, jebol, ...hasilMaju(s.bar, i, x.sl) });
    }
  }
  return {
    semua: { n: semua.length, rata20: rata(semua.map((e) => e.r20)), menang20: semua.length ? semua.filter((e) => e.r20 > 0).length / semua.length : null },
    varian: VARIAN.map(([kode, nama, f]) => ({ kode, nama, ...statistik(peristiwa.filter(f)) })),
  };
}

// --- data ---------------------------------------------------------------------------

async function kodeSemesta(semesta, daftarLomba) {
  if (semesta === 'top500') {
    const q = await yahoo.screenerIdx();
    return q.map((x) => x.symbol.replace(/\.JK$/, ''));
  }
  const d = daftarLomba.find((x) => x.id === semesta);
  if (!d) throw new Error('Daftar saham tidak ditemukan');
  return d.kode;
}

export async function screener(semesta, daftarLomba, { segar = false } = {}) {
  // Tautan/pengaturan lama otomatis memakai semesta baru.
  if (semesta === 'top250') semesta = 'top500';
  const kunci = `diskon:${semesta}`;
  if (segar) lupakan(kunci);
  return tersimpan(kunci, 1800, async () => {
    const kode = await kodeSemesta(semesta, daftarLomba);
    const [kutipan, hasil] = await Promise.all([
      yahoo.kutipanBanyak(kode.map((k) => `${k}.JK`)).catch(() => new Map()),
      petaTerbatas(kode, 6, (k) => yahoo.candleHarian(`${k}.JK`)),
    ]);
    const saham = [];
    const baris = [];
    const gagal = [];
    kode.forEach((k, idx) => {
      const r = hasil[idx];
      const bar = r.ok ? r.nilai : [];
      if (bar.length < 120) {
        gagal.push(k);
        return;
      }
      const ind = indikatorSaham(bar);
      const akhir = bar.length - 1;
      // Titik uji historis: tiap 5 bar dalam ± setahun terakhir, plus bar terakhir untuk hari ini.
      const titik = [akhir];
      for (let i = akhir - 20; i >= Math.max(300, akhir - 260); i -= 5) titik.push(i);
      const kanalDi = srSeri(bar, {}, titik);
      const q = kutipan.get(`${k}.JK`) ?? {};
      saham.push({ kode: k, bar, ind, eps: q.epsTrailingTwelveMonths ?? null, kanalDi: new Map([...kanalDi].filter(([i]) => i !== akhir)) });
      baris.push({
        kode: k,
        id: `idx:${k}`,
        nama: q.longName || q.shortName || k,
        per: q.trailingPE ?? null,
        pbv: q.priceToBook ?? null,
        eps: q.epsTrailingTwelveMonths ?? null,
        spark: bar.slice(-120).map((x) => x.c),
        ...analisisDiskon(bar, ind, akhir, kanalDi.get(akhir) ?? []),
      });
    });
    return { waktu: Date.now(), semesta, baris, gagal, uji: ujiHistoris(saham), kriteriaUji: KRITERIA };
  });
}

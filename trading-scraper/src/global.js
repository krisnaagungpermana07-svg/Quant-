// Kripto global (pasangan USDT): Binance lewat mirror data publik resminya (data-api.binance.vision —
// api.binance.com diblokir di Indonesia, mirror ini tidak), dengan Gate.io spot sebagai cadangan untuk
// koin yang tidak ada di Binance. Id simbol: "global:HYPE" = HYPE/USDT.

import { ambil, tersimpan } from './http.js';

const BINANCE = 'https://data-api.binance.vision/api/v3';
const GATE = 'https://api.gateio.ws/api/v4/spot';
const TOKEN_LEVERAGE = /(UP|DOWN|BULL|BEAR)$/; // token leverage lama Binance, bukan koin

// --- daftar koin -------------------------------------------------------------------

// Set koin (basis) yang diperdagangkan terhadap USDT di Binance.
export function koinBinance() {
  return tersimpan('bn:daftar', 3600, async () => {
    const harga = await ambil(`${BINANCE}/ticker/price`, { batasMs: 30000 });
    return new Set(
      harga
        .filter((x) => x.symbol.endsWith('USDT') && +x.price > 0)
        .map((x) => x.symbol.slice(0, -4))
        .filter((b) => b && !TOKEN_LEVERAGE.test(b)),
    );
  });
}

// Set koin USDT di Gate.io yang benar-benar aktif (ada volume).
export function koinGate() {
  return tersimpan('gate:spot:daftar', 3600, async () => {
    const t = await ambil(`${GATE}/tickers`, { batasMs: 30000 });
    return new Set(t.filter((x) => x.currency_pair.endsWith('_USDT') && +x.quote_volume > 1000).map((x) => x.currency_pair.slice(0, -5)));
  });
}

export async function sumber(kode) {
  const [bn, gt] = await Promise.all([koinBinance().catch(() => new Set()), koinGate().catch(() => new Set())]);
  return bn.has(kode) ? 'binance' : gt.has(kode) ? 'gate' : null;
}

// --- harga -------------------------------------------------------------------------

export const kutipanBinance = (x) => ({
  harga: +x.lastPrice,
  perubahanPct: +x.priceChangePercent,
  tertinggi: +x.highPrice,
  terendah: +x.lowPrice,
  volume: +x.volume,
  nama: x.symbol.slice(0, -4),
  waktu: Math.floor(+x.closeTime / 1000),
});

export const kutipanGate = (x) => ({
  harga: +x.last,
  perubahanPct: +x.change_percentage,
  tertinggi: +x.high_24h,
  terendah: +x.low_24h,
  volume: +x.base_volume,
  nama: x.currency_pair.slice(0, -5),
  waktu: Math.floor(Date.now() / 1000),
});

// Map kode → kutipan (24 jam bergulir). Satu permintaan untuk semua koin Binance; Gate per koin.
export async function hargaBanyak(kodes) {
  const hasil = new Map();
  const perSumber = { binance: [], gate: [] };
  for (const k of kodes) {
    const s = await sumber(k);
    if (s) perSumber[s].push(k);
  }
  if (perSumber.binance.length) {
    const simbol = JSON.stringify(perSumber.binance.map((k) => `${k}USDT`));
    const d = await tersimpan(`bn:24hr:${simbol}`, 10, () => ambil(`${BINANCE}/ticker/24hr?symbols=${encodeURIComponent(simbol)}`));
    for (const x of d) hasil.set(x.symbol.slice(0, -4), kutipanBinance(x));
  }
  for (const k of perSumber.gate) {
    const d = await tersimpan(`gate:spot:${k}`, 10, () => ambil(`${GATE}/tickers?currency_pair=${k}_USDT`));
    if (d[0]) hasil.set(k, kutipanGate(d[0]));
  }
  return hasil;
}

// --- candle --------------------------------------------------------------------------

export const barBinance = (k) => ({ t: Math.floor(k[0] / 1000), o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] });
// Gate spot: [waktu, volume kutipan, close, high, low, open, volume basis, selesai]
export const barGate = (k) => ({ t: +k[0], o: +k[5], h: +k[3], l: +k[4], c: +k[2], v: +k[6] });

function rapikan(bar) {
  const peta = new Map();
  for (const b of bar) if ([b.o, b.h, b.l, b.c].every(Number.isFinite)) peta.set(b.t, b);
  return [...peta.values()].sort((a, b) => a.t - b.t);
}

// k: kerangka dari simbol.js (interval Binance/Gate, detik per bar, jumlah hari riwayat).
// Binance dicoba dulu; bila riwayatnya tidak menutup rentang yang diminta (mis. koin yang baru
// listing di Binance tapi sudah lama di Gate.io), Gate juga diambil dan dipakai yang lebih panjang.
export async function candle(kode, k) {
  const [bn, gt] = await Promise.all([koinBinance().catch(() => new Set()), koinGate().catch(() => new Set())]);
  const calon = [bn.has(kode) && 'binance', gt.has(kode) && 'gate'].filter(Boolean);
  if (!calon.length) throw new Error(`${kode}/USDT tidak ada di Binance maupun Gate.io`);
  let terbaik = null;
  for (const src of calon) {
    const bar = await candleDari(src, kode, k);
    if (!terbaik || bar.length > terbaik.bar.length) terbaik = { sumber: src, bar };
    const cakupan = bar.length ? (Date.now() / 1000 - bar[0].t) / (k.hari * 86400) : 0;
    if (cakupan >= 0.9) break;
  }
  return terbaik;
}

async function candleDari(src, kode, k, maksPotongan = 8) {
  const kini = Date.now();
  const dari = kini - k.hari * 86400_000;
  const bar = [];
  if (src === 'binance') {
    let akhir = kini;
    for (let i = 0; i < maksPotongan && akhir > dari; i++) {
      const d = await ambil(`${BINANCE}/klines?symbol=${kode}USDT&interval=${k.binance}&limit=1000&endTime=${akhir}`);
      if (!d.length) break;
      bar.unshift(...d.map(barBinance));
      if (d.length < 1000) break;
      akhir = d[0][0] - 1;
    }
  } else {
    // Gate menolak `limit` bila memakai from/to, jadi diambil per jendela ≤ 1000 bar.
    let sampai = Math.floor(kini / 1000);
    const awal = Math.floor(dari / 1000);
    for (let i = 0; i < maksPotongan && sampai > awal; i++) {
      const mulai = Math.max(awal, sampai - 999 * k.detik);
      const d = await ambil(`${GATE}/candlesticks?currency_pair=${kode}_USDT&interval=${k.gate}&from=${mulai}&to=${sampai}`);
      if (!d.length) break;
      bar.unshift(...d.map(barGate));
      sampai = mulai - 1;
    }
  }
  return rapikan(bar).filter((b) => b.t * 1000 >= dari);
}

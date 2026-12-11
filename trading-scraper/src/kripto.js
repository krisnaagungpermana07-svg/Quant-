// Screener kripto: pasar (CoinGecko), derivatif agregat lintas bursa (CoinGecko /derivatives),
// statistik Gate.io (OI, long/short, likuidasi nyata), aliran ETF, Fear & Greed.

import { ambil, tersimpan, latar, petaTerbatas } from './http.js';
import { rsi, sma } from './indikator.js';
import { nilaiKripto } from './skor.js';
import { petaLikuidasi } from './likuidasi.js';
import { srChannel } from './srchannel.js';
import * as koinGlobal from './global.js';
import { ketersediaan, BURSA_LOKAL } from './lokal.js';
import * as whale from './whale.js';

const CG = 'https://api.coingecko.com/api/v3';
const GATE = 'https://api.gateio.ws/api/v4/futures/usdt';

// Hanya bursa besar; beberapa bursa kecil melaporkan OI/volume yang janggal besarnya.
const BURSA_UTAMA = new Set([
  'Binance (Futures)', 'Bybit (Futures)', 'OKX (Futures)', 'Hyperliquid (Futures)', 'Gate (Futures)',
  'Bitget Futures', 'KuCoin Futures', 'HTX Futures', 'BingX (Futures)', 'MEXC (Futures)', 'Deribit',
]);
const FUNDING_PER_JAM = new Set(['Hyperliquid (Futures)']); // lainnya per 8 jam

const STABIL = /^(usdt|usdc|dai|fdusd|tusd|usde|usds|pyusd|usdd|frax|busd|gusd|usdp|lusd|eurc|usd0|usdx|rlusd|usdtb|bfusd|usdf|usd1|usdg|crvusd|gho|susd|eurs|xaut|paxg)$/i;
// Token pembungkus/staking bergerak mengikuti aset dasarnya, jadi tidak berguna di screener.
// (Sengaja tidak memakai "lido", "jito", dsb.: itu juga nama token tata kelola yang sah.)
const BUNGKUS = /wrapped|staked|bridged|restaked|binance-peg|rocket pool eth|solv btc|savings|tokenized/i;
const SIMBOL_BUNGKUS = /^(weth|wbtc|steth|wsteth|cbbtc|weeth|reth|meth|lbtc|solvbtc|jitosol|bnsol|ezeth|rseth|msol|cbeth|susde|susds|sfrxeth|tbtc|wbeth|jupsol|btcb|wbnb|wtrx|wavax|wsol|lseth|oseth|sdai)$/i;

const n = (v) => (v == null || v === '' ? null : Number.isFinite(+v) ? +v : null);

// --- sumber mentah ---------------------------------------------------------

// 500 koin teratas menurut kapitalisasi (dua halaman CoinGecko); halaman kedua boleh gagal.
function pasar() {
  const halaman = (h) =>
    ambil(
      `${CG}/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=${h}&sparkline=true` +
        '&price_change_percentage=1h,24h,7d,30d',
      { batasMs: 25000 },
    );
  return tersimpan('cg:markets', 180, async () => {
    const satu = await halaman(1);
    const dua = await halaman(2).catch(() => []);
    return [...satu, ...dua];
  });
}

// Map SIMBOL → { oi, volume, funding (%/8 jam, rata-rata tertimbang OI), bursa: [...] }
export function derivatifAgregat() {
  return tersimpan('cg:derivatives', 300, async () => {
    const data = await ambil(`${CG}/derivatives`, { batasMs: 40000 });
    const per = new Map();
    for (const x of data) {
      if (x.contract_type !== 'perpetual' || !BURSA_UTAMA.has(x.market) || !x.index_id) continue;
      const sim = x.index_id.toUpperCase();
      const e = per.get(sim) ?? { oi: 0, volume: 0, fundBobot: 0, fundOi: 0, bursa: [] };
      const oi = n(x.open_interest) ?? 0;
      let f = n(x.funding_rate);
      if (f != null && FUNDING_PER_JAM.has(x.market)) f *= 8;
      if (f != null && Math.abs(f) > 1) f = null; // satuan janggal
      e.oi += oi;
      e.volume += n(x.volume_24h) ?? 0;
      if (f != null && oi > 0 && x.market !== 'Deribit') {
        e.fundBobot += f * oi;
        e.fundOi += oi;
      }
      e.bursa.push({
        bursa: x.market.replace(/ \(Futures\)| Futures/, ''),
        simbol: x.symbol,
        oi,
        funding: f,
        volume: n(x.volume_24h) ?? 0,
        harga: n(x.price),
      });
      per.set(sim, e);
    }
    for (const e of per.values()) {
      e.funding = e.fundOi ? e.fundBobot / e.fundOi : null;
      e.bursa.sort((a, b) => b.oi - a.oi);
      delete e.fundBobot;
      delete e.fundOi;
    }
    return per;
  });
}

function kontrakGate() {
  return tersimpan('gate:tickers', 600, async () => {
    const t = await ambil(`${GATE}/tickers`);
    return new Set(t.map((x) => x.contract));
  });
}

// Statistik per jam dari Gate.io (± 8 hari): OI USD, rasio long/short, likuidasi nyata.
export function statGate(kontrak, batas = 200) {
  return tersimpan(`gate:stat:${kontrak}:${batas}`, 300, async () => {
    const d = await ambil(`${GATE}/contract_stats?contract=${kontrak}&interval=1h&limit=${batas}`);
    return d.map((x) => ({
      t: x.time,
      oi: n(x.open_interest_usd),
      harga: n(x.mark_price),
      lsrAkun: n(x.lsr_account),
      lsrTaker: n(x.lsr_taker),
      lsrTop: n(x.top_lsr_size),
      likLong: n(x.long_liq_usd) ?? 0,
      likShort: n(x.short_liq_usd) ?? 0,
    }));
  });
}

function candleGate(kontrak, batas = 200) {
  return tersimpan(`gate:candle:${kontrak}:${batas}`, 300, async () => {
    const d = await ambil(`${GATE}/candlesticks?contract=${kontrak}&interval=1h&limit=${batas}`);
    return d.map((x) => ({ t: x.t, o: +x.o, h: +x.h, l: +x.l, c: +x.c }));
  });
}

// Perubahan OI 24 jam (Gate.io) untuk banyak koin; berat, jadi diisi di latar.
function oiUbahSemua(simbolDenganKontrak) {
  const kunci = 'gate:oi24';
  return latar(kunci, 600, async () => {
    const hasil = new Map();
    const r = await petaTerbatas(simbolDenganKontrak, 5, (s) => statGate(`${s}_USDT`, 25));
    simbolDenganKontrak.forEach((s, i) => {
      const d = r[i].ok ? r[i].nilai : null;
      if (d?.length >= 2 && d[0].oi > 0) hasil.set(s, ((d.at(-1).oi - d[0].oi) / d[0].oi) * 100);
    });
    return hasil;
  });
}

// --- ringkasan pasar --------------------------------------------------------

export async function ringkasanPasar() {
  const [global, fng, etf, deriv] = await Promise.allSettled([
    tersimpan('cg:global', 300, () => ambil(`${CG}/global`)),
    tersimpan('fng', 1800, () => ambil('https://api.alternative.me/fng/?limit=30')),
    aliranEtf(),
    derivatifAgregat(),
  ]);
  const g = global.value?.data;
  const d = deriv.value;
  return {
    kapitalisasi: g?.total_market_cap?.usd ?? null,
    kapitalisasiUbah24: g?.market_cap_change_percentage_24h_usd ?? null,
    volume: g?.total_volume?.usd ?? null,
    dominasiBtc: g?.market_cap_percentage?.btc ?? null,
    dominasiEth: g?.market_cap_percentage?.eth ?? null,
    fng: fng.value?.data?.map((x) => ({ t: +x.timestamp, nilai: +x.value, label: x.value_classification })).reverse() ?? null,
    etf: etf.value ?? null,
    derivatif: d
      ? ['BTC', 'ETH', 'SOL'].map((s) => ({ simbol: s, oi: d.get(s)?.oi ?? null, funding: d.get(s)?.funding ?? null }))
      : null,
  };
}

// Aliran bersih ETF spot harian (USD). CoinMarketCap untuk total BTC/ETH/SOL, The Block untuk rincian per ETF.
function aliranEtf() {
  return tersimpan('etf', 3600, async () => {
    const hasil = {};
    for (const aset of ['btc', 'eth', 'sol']) {
      try {
        const j = await ambil(`https://api.coinmarketcap.com/data-api/v3/etf/overview/netflow/chart?category=${aset}&range=30d`);
        hasil[aset] = { harian: (j.data?.points ?? []).map((p) => ({ t: Math.floor(+p.timestamp / 1000), nilai: +p.value })) };
      } catch (e) {
        hasil[aset] = { harian: [], galat: e.message };
      }
    }
    for (const [aset, slug] of [['btc', 'spot-bitcoin-etf-flows'], ['eth', 'spot-ethereum-etf-flows']]) {
      try {
        const j = await ambil(`https://www.theblock.co/api/charts/chart/crypto-markets/spot-etf/${slug}`);
        const seri = j.chart?.jsonFile?.Series ?? {};
        const akhir = Math.max(...Object.values(seri).flatMap((s) => s.Data.map((x) => x.Timestamp)));
        hasil[aset].perEtf = {
          tanggal: akhir,
          dana: Object.entries(seri)
            .map(([nama, s]) => ({ nama, nilai: s.Data.find((x) => x.Timestamp === akhir)?.Result ?? 0 }))
            .filter((x) => x.nilai !== 0)
            .sort((a, b) => Math.abs(b.nilai) - Math.abs(a.nilai)),
        };
      } catch {}
    }
    return hasil;
  });
}

// --- tabel screener ----------------------------------------------------------

function rsi4Jam(spark) {
  const per4 = [];
  for (let i = spark.length - 1; i >= 0; i -= 4) per4.unshift(spark[i]);
  return rsi(per4, 14).at(-1);
}

// Di mana koin ini bisa dibeli (bursa Indonesia) dan dari mana grafik USDT-nya bisa diambil.
function infoBursa(c, sim, kembar, lokal, indodaxPerCg, bn, gt) {
  const e = kembar ? {} : lokal.get(sim) ?? {};
  const indodax = indodaxPerCg.get(c.id) ?? (e.indodax && !e.indodax.coingecko ? e.indodax : null);
  const tersedia = Object.keys(BURSA_LOKAL).filter((b) => (b === 'indodax' ? indodax : e[b]));
  return {
    indodax,
    lokal: tersedia,
    hargaIdr: indodax?.hargaIdr ?? e.pintu?.hargaIdr ?? e.reku?.hargaIdr ?? null,
    global: kembar ? null : bn.has(sim) ? 'binance' : gt.has(sim) ? 'gate' : null,
  };
}

function kecilkan(arr, target = 42) {
  if (arr.length <= target) return arr;
  const langkah = arr.length / target;
  return Array.from({ length: target }, (_, i) => arr[Math.min(arr.length - 1, Math.round(i * langkah))]);
}

export async function screener() {
  const [koin, deriv, lokal, kontrak, bn, gt] = await Promise.all([
    pasar(),
    derivatifAgregat().catch(() => new Map()),
    ketersediaan().catch(() => new Map()),
    kontrakGate().catch(() => new Set()),
    koinGlobal.koinBinance().catch(() => new Set()),
    koinGlobal.koinGate().catch(() => new Set()),
  ]);
  // Indodax mencantumkan id CoinGecko, jadi pencocokannya pasti; bursa lain dicocokkan menurut kode.
  const indodaxPerCg = new Map([...lokal.values()].filter((e) => e.indodax?.coingecko).map((e) => [e.indodax.coingecko, e.indodax]));
  const disaring = koin.filter((c) => {
    if (STABIL.test(c.symbol) || SIMBOL_BUNGKUS.test(c.symbol) || BUNGKUS.test(c.name)) return false;
    const sp = c.sparkline_in_7d?.price ?? [];
    const stabilDolar = c.current_price > 0.97 && c.current_price < 1.03 && sp.length && Math.max(...sp) / Math.min(...sp) < 1.03;
    return !stabilDolar;
  });

  const dipakai = new Set(); // simbol kembar: hanya yang kapitalisasinya terbesar
  const gateSimbol = disaring
    .map((c) => c.symbol.toUpperCase())
    .filter((s) => kontrak.has(`${s}_USDT`))
    .slice(0, 100);
  const oiUbah = oiUbahSemua(gateSimbol) ?? new Map();
  const whaleKoin = whale.ringkasPerKoin() ?? new Map();

  const baris = [];
  for (const c of disaring) {
    const sim = c.symbol.toUpperCase();
    const kembar = dipakai.has(sim);
    dipakai.add(sim);
    const d = kembar ? null : deriv.get(sim);
    const sp = c.sparkline_in_7d?.price?.filter(Number.isFinite) ?? [];
    const harga = c.current_price;
    const tinggi = Math.max(harga, ...sp);
    const rendah = Math.min(harga, ...sp);
    const rata = sp.length ? sp.reduce((a, b) => a + b, 0) / sp.length : harga;
    const w = kembar ? null : whaleKoin.get(sim);
    const masukan = {
      p1h: c.price_change_percentage_1h_in_currency,
      p24h: c.price_change_percentage_24h_in_currency,
      p7d: c.price_change_percentage_7d_in_currency,
      p30d: c.price_change_percentage_30d_in_currency,
      volMcap: c.market_cap ? c.total_volume / c.market_cap : null,
      rsi4j: sp.length > 60 ? rsi4Jam(sp) : null,
      posisi7h: tinggi > rendah ? (harga - rendah) / (tinggi - rendah) : null,
      diAtasRata7h: harga > rata,
      funding: d?.funding ?? null,
      oi: d?.oi ?? null,
      oiUbah24: kembar ? null : oiUbah.get(sim) ?? null,
      whaleLong: w?.long ?? null,
      whaleShort: w?.short ?? null,
    };
    baris.push({
      id: c.id,
      simbol: sim,
      nama: c.name,
      gambar: c.image,
      peringkat: c.market_cap_rank,
      harga,
      mcap: c.market_cap,
      volume: c.total_volume,
      ath: c.ath_change_percentage,
      ...masukan,
      oiMcap: d?.oi && c.market_cap ? d.oi / c.market_cap : null,
      spark: kecilkan(sp),
      ...infoBursa(c, sim, kembar, lokal, indodaxPerCg, bn, gt),
      adaGate: kontrak.has(`${sim}_USDT`),
      ...nilaiKripto(masukan),
    });
  }
  return {
    waktu: Date.now(),
    oiSiap: oiUbah.size > 0,
    whaleSiap: whaleKoin.size > 0,
    baris,
  };
}

// --- detail satu koin ----------------------------------------------------------

export async function detail(simbol) {
  const sim = String(simbol).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const kontrak = `${sim}_USDT`;
  const [deriv, daftarKontrak] = await Promise.all([derivatifAgregat().catch(() => new Map()), kontrakGate().catch(() => new Set())]);
  const d = deriv.get(sim) ?? null;
  const hasil = {
    simbol: sim,
    oi: d?.oi ?? null,
    funding: d?.funding ?? null,
    volumeDerivatif: d?.volume ?? null,
    bursa: d?.bursa.slice(0, 12) ?? [],
    gate: null,
    peta: null,
    whale: whale.posisiKoin(sim),
  };
  if (!daftarKontrak.has(kontrak)) return hasil;

  // 400 candle per jam: cukup untuk SMA 200 dan jendela 300 bar indikator S/R; statistik OI hanya ± 200 jam.
  const [stat, candle] = await Promise.all([statGate(kontrak), candleGate(kontrak, 400)]);
  const hargaKini = candle.at(-1)?.c ?? stat.at(-1)?.harga;
  const perJam = new Map(candle.map((c) => [c.t, c]));
  const jam = stat
    .filter((s) => perJam.has(s.t) && s.oi != null)
    .map((s) => {
      const c = perJam.get(s.t);
      return { t: s.t, oi: s.oi, porsiLong: s.lsrTaker ? s.lsrTaker / (1 + s.lsrTaker) : 0.5, h: c.h, l: c.l, c: c.c };
    });
  const oiGate = stat.at(-1)?.oi;
  const skala = d?.oi && oiGate ? Math.max(1, d.oi / oiGate) : 1;
  const jam24 = stat.slice(-24);
  const tutup = candle.map((c) => c.c);
  hasil.gate = {
    seri: stat,
    candle,
    sma100: sma(tutup, 100),
    sma200: sma(tutup, 200),
    sr: srChannel(candle),
    likLong24: jam24.reduce((s, x) => s + x.likLong, 0),
    likShort24: jam24.reduce((s, x) => s + x.likShort, 0),
    oiUbah24: stat.length > 24 && stat.at(-25).oi ? ((stat.at(-1).oi - stat.at(-25).oi) / stat.at(-25).oi) * 100 : null,
  };
  if (hargaKini && jam.length > 24) hasil.peta = { ...petaLikuidasi(jam, { hargaKini, skala }), skala, jamModel: jam.length };
  return hasil;
}

// Satu pintu ke semua sumber: memilih Yahoo/Indodax/CoinGecko menurut id simbol, dengan cache.

import * as yahoo from './yahoo.js';
import * as indodax from './indodax.js';
import * as coingecko from './coingecko.js';
import * as global from './global.js';
import * as berita from './berita.js';
import { tersimpan, petaTerbatas } from './http.js';
import { urai, buatId, KERANGKA } from './simbol.js';
import { sma, rsi } from './indikator.js';
import { srChannel } from './srchannel.js';

function simbol(id) {
  const s = urai(id);
  if (!s) throw new Error(`Id simbol tidak valid: ${id}`);
  return s;
}

async function pasangan(s) {
  const p = (await indodax.daftarPasangan()).get(s.kode);
  if (!p) throw new Error(`Pasangan ${s.label} tidak ada di Indodax`);
  return p;
}

const semuaHargaKripto = () => tersimpan('indodax:summaries', 10, indodax.semuaHarga);
const hargaIdx = (s) => tersimpan(`yahoo:harga:${s.yahoo}`, 20, () => yahoo.harga(s.yahoo));

// Memastikan simbol benar-benar ada; mengembalikan nama untuk ditampilkan.
// Nama koin global dari CoinGecko (tidak wajib: gagal → pakai label).
const namaGlobal = async (kode) => (await coingecko.cari(kode).catch(() => null))?.nama ?? null;

export async function validasi(id) {
  const s = simbol(id);
  if (s.pasar === 'global') {
    const src = await global.sumber(s.kode);
    if (!src) throw new Error(`${s.label} tidak ada di Binance maupun Gate.io`);
    return { ...s, nama: (await namaGlobal(s.kode)) ?? s.label };
  }
  if (s.pasar === 'kripto') {
    await pasangan(s);
    const k = (await semuaHargaKripto()).get(s.kode);
    return { ...s, nama: k?.nama ?? s.label };
  }
  const h = await hargaIdx(s);
  return { ...s, nama: h.nama };
}

// { [id]: kutipan } — simbol yang gagal diberi { galat }.
export async function hargaBanyak(ids) {
  const hasil = {};
  const daftar = ids.map(urai).filter(Boolean);
  const kripto = daftar.filter((s) => s.pasar === 'kripto');
  const idx = daftar.filter((s) => s.pasar === 'idx');
  const glob = daftar.filter((s) => s.pasar === 'global');

  if (glob.length) {
    try {
      const semua = await global.hargaBanyak(glob.map((s) => s.kode));
      for (const s of glob) {
        const k = semua.get(s.kode);
        hasil[s.id] = k ? { ...k, nama: (await namaGlobal(s.kode)) ?? s.label } : { galat: 'Tidak ada di Binance/Gate.io' };
      }
    } catch (e) {
      for (const s of glob) hasil[s.id] = { galat: e.message };
    }
  }
  if (kripto.length) {
    try {
      const semua = await semuaHargaKripto();
      for (const s of kripto) hasil[s.id] = semua.get(s.kode) ?? { galat: 'Tidak ada di Indodax' };
    } catch (e) {
      for (const s of kripto) hasil[s.id] = { galat: e.message };
    }
  }
  const r = await petaTerbatas(idx, 4, hargaIdx);
  idx.forEach((s, i) => (hasil[s.id] = r[i].ok ? r[i].nilai : { galat: r[i].galat.message }));
  return hasil;
}

export async function candle(id, tf) {
  const s = simbol(id);
  const k = KERANGKA[tf];
  if (!k) throw new Error(`Kerangka waktu tidak dikenal: ${tf}`);
  const bar = await tersimpan(`candle:${id}:${tf}`, k.intraday ? 60 : 300, async () => {
    if (s.pasar === 'idx') return yahoo.candle(s.yahoo, ...k.yahoo);
    if (s.pasar === 'global') return (await global.candle(s.kode, k)).bar;
    const p = await pasangan(s);
    return indodax.candle(p.simbolTv, k.indodax, k.hari);
  });
  const tutup = bar.map((b) => b.c);
  return {
    id,
    tf,
    label: s.label,
    mataUang: s.mataUang,
    intraday: k.intraday,
    bar,
    sma20: sma(tutup, 20),
    sma50: sma(tutup, 50),
    sma100: sma(tutup, 100),
    sma200: sma(tutup, 200),
    rsi14: rsi(tutup, 14),
    sr: srChannel(bar), // Support Resistance Channels (LonesomeTheBlue), pengaturan bawaan
  };
}

export async function fundamental(id) {
  const s = simbol(id);
  if (s.pasar === 'idx') {
    if (s.indeks) throw new Error('Fundamental tidak berlaku untuk indeks');
    return tersimpan(`fund:${id}`, 6 * 3600, () => yahoo.fundamental(s.yahoo));
  }
  if (s.pasar === 'global') {
    const cg = await coingecko.cari(s.kode);
    if (!cg) throw new Error(`${s.kode} tidak ditemukan di CoinGecko`);
    return tersimpan(`fund:${cg.id}:usdt`, 3 * 3600, () => coingecko.fundamental(cg.id, 'usdt'));
  }
  const p = await pasangan(s);
  if (!p.coingecko) throw new Error(`Indodax tidak mencantumkan id CoinGecko untuk ${s.label}`);
  return tersimpan(`fund:${p.coingecko}:${s.kutip}`, 3 * 3600, () => coingecko.fundamental(p.coingecko, s.kutip));
}

export async function beritaUntuk(id) {
  const s = simbol(id);
  let kueri;
  if (s.pasar === 'idx') kueri = s.indeks ? s.label : `saham ${s.kode}`;
  else if (s.pasar === 'global') kueri = `${(await namaGlobal(s.kode)) ?? s.kode} kripto`;
  else {
    const nama = (await semuaHargaKripto().catch(() => null))?.get(s.kode)?.nama;
    kueri = `${nama || s.dasar.toUpperCase()} kripto`;
  }
  const item = await tersimpan(`berita:${kueri}`, 15 * 60, () => berita.cari(kueri));
  return { kueri, item };
}

// --- katalog & pencarian aset lintas pasar (500 IDX + KOMPAS100 + Kripto USDT) ---

const KATALOG_IDX_BAWAAN = [
  ['^JKSE', 'IHSG · Indeks Harga Saham Gabungan'],
  ['^JKLQ45', 'LQ45 · Indeks 45 Saham Likuid BEI'],
  ['^JKIDX30', 'IDX30 · Indeks 30 Saham Utama BEI'],
  ['BBCA', 'PT Bank Central Asia Tbk'],
  ['BBRI', 'PT Bank Rakyat Indonesia (Persero) Tbk'],
  ['BMRI', 'PT Bank Mandiri (Persero) Tbk'],
  ['BBNI', 'PT Bank Negara Indonesia (Persero) Tbk'],
  ['TLKM', 'PT Telkom Indonesia (Persero) Tbk'],
  ['ASII', 'PT Astra International Tbk'],
  ['AMMN', 'PT Amman Mineral Internasional Tbk'],
  ['BREN', 'PT Barito Renewables Energy Tbk'],
  ['TPIA', 'PT Chandra Asri Pacific Tbk'],
  ['BRPT', 'PT Barito Pacific Tbk'],
  ['CUAN', 'PT Petrindo Jaya Kreasi Tbk'],
  ['ADRO', 'PT Alamtri Resources Indonesia Tbk'],
  ['AADI', 'PT Adaro Andalan Indonesia Tbk'],
  ['ADMR', 'PT Adaro Minerals Indonesia Tbk'],
  ['INDY', 'PT Indika Energy Tbk'],
  ['MDKA', 'PT Merdeka Copper Gold Tbk'],
  ['MBMA', 'PT Merdeka Battery Materials Tbk'],
  ['ANTM', 'PT Aneka Tambang Tbk'],
  ['INCO', 'PT Vale Indonesia Tbk'],
  ['NCKL', 'PT Trimegah Bangun Persada Tbk'],
  ['BRMS', 'PT Bumi Resources Minerals Tbk'],
  ['BUMI', 'PT Bumi Resources Tbk'],
  ['PTBA', 'PT Bukit Asam Tbk'],
  ['ITMG', 'PT Indo Tambangraya Megah Tbk'],
  ['UNTR', 'PT United Tractors Tbk'],
  ['PGAS', 'PT Perusahaan Gas Negara Tbk'],
  ['MEDC', 'PT Medco Energi Internasional Tbk'],
  ['AKRA', 'PT AKR Corporindo Tbk'],
  ['ELSA', 'PT Elnusa Tbk'],
  ['RAJA', 'PT Rukun Raharja Tbk'],
  ['RATU', 'PT Raharja Energi Cepu Tbk'],
  ['ENRG', 'PT Energi Mega Persada Tbk'],
  ['DEWA', 'PT Darma Henwa Tbk'],
  ['HRUM', 'PT Harum Energy Tbk'],
  ['TOBA', 'PT TBS Energi Utama Tbk'],
  ['BRIS', 'PT Bank Syariah Indonesia Tbk'],
  ['BBTN', 'PT Bank Tabungan Negara (Persero) Tbk'],
  ['ARTO', 'PT Bank Jago Tbk'],
  ['BBYB', 'PT Bank Neo Commerce Tbk'],
  ['BDMN', 'PT Bank Danamon Indonesia Tbk'],
  ['BNGA', 'PT Bank CIMB Niaga Tbk'],
  ['NISP', 'PT Bank OCBC NISP Tbk'],
  ['PNBN', 'PT Bank Pan Indonesia Tbk'],
  ['BFIN', 'PT BFI Finance Indonesia Tbk'],
  ['ICBP', 'PT Indofood CBP Sukses Makmur Tbk'],
  ['INDF', 'PT Indofood Sukses Makmur Tbk'],
  ['MYOR', 'PT Mayora Indah Tbk'],
  ['CMRY', 'PT Cisarua Mountain Dairy Tbk'],
  ['AMRT', 'PT Sumber Alfaria Trijaya Tbk'],
  ['MIDI', 'PT Midi Utama Indonesia Tbk'],
  ['UNVR', 'PT Unilever Indonesia Tbk'],
  ['KLBF', 'PT Kalbe Farma Tbk'],
  ['SIDO', 'PT Industri Jamu dan Farmasi Sido Muncul Tbk'],
  ['HEAL', 'PT Medikaloka Hermina Tbk'],
  ['MIKA', 'PT Mitra Keluarga Karyasehat Tbk'],
  ['SILO', 'PT Siloam International Hospitals Tbk'],
  ['MAPI', 'PT Mitra Adiperkasa Tbk'],
  ['MAPA', 'PT Map Aktif Adiperkasa Tbk'],
  ['ACES', 'PT Aspirasi Hidup Indonesia Tbk'],
  ['ERAA', 'PT Erajaya Swasembada Tbk'],
  ['GOTO', 'PT GoTo Gojek Tokopedia Tbk'],
  ['BUKA', 'PT Bukalapak.com Tbk'],
  ['EMTK', 'PT Elang Mahkota Teknologi Tbk'],
  ['SCMA', 'PT Surya Citra Media Tbk'],
  ['ISAT', 'PT Indosat Tbk'],
  ['EXCL', 'PT XLSmart Telecom Sejahtera Tbk'],
  ['MTEL', 'PT Dayamitra Telekomunikasi Tbk'],
  ['TOWR', 'PT Sarana Menara Nusantara Tbk'],
  ['TBIG', 'PT Tower Bersama Infrastructure Tbk'],
  ['INET', 'PT Sinergi Inti Andalan Prima Tbk'],
  ['CPIN', 'PT Charoen Pokphand Indonesia Tbk'],
  ['JPFA', 'PT Japfa Comfeed Indonesia Tbk'],
  ['TAPG', 'PT Triputra Agro Persada Tbk'],
  ['LSIP', 'PT PP London Sumatra Indonesia Tbk'],
  ['AALI', 'PT Astra Agro Lestari Tbk'],
  ['DSNG', 'PT Dharma Satya Nusantara Tbk'],
  ['SSMS', 'PT Sawit Sumbermas Sarana Tbk'],
  ['BSDE', 'PT Bumi Serpong Damai Tbk'],
  ['CTRA', 'PT Ciputra Development Tbk'],
  ['PWON', 'PT Pakuwon Jati Tbk'],
  ['SMRA', 'PT Summarecon Agung Tbk'],
  ['PANI', 'PT Pantai Indah Kapuk Dua Tbk'],
  ['CBDK', 'PT Bangun Kosambi Sukses Tbk'],
  ['BKSL', 'PT Sentul City Tbk'],
  ['KIJA', 'PT Kawasan Industri Jababeka Tbk'],
  ['SSIA', 'PT Surya Semesta Internusa Tbk'],
  ['JSMR', 'PT Jasa Marga (Persero) Tbk'],
  ['SMGR', 'PT Semen Indonesia (Persero) Tbk'],
  ['INTP', 'PT Indocement Tunggal Prakarsa Tbk'],
  ['INKP', 'PT Indah Kiat Pulp & Paper Tbk'],
  ['TKIM', 'PT Pabrik Kertas Tjiwi Kimia Tbk'],
  ['ESSA', 'PT ESSA Industries Indonesia Tbk'],
  ['GGRM', 'PT Gudang Garam Tbk'],
  ['HMSP', 'PT H.M. Sampoerna Tbk'],
  ['AUTO', 'PT Astra Otoparts Tbk'],
  ['DRMA', 'PT Dharma Polimetal Tbk'],
  ['SMSM', 'PT Selamat Sempurna Tbk'],
  ['IMPC', 'PT Impack Pratama Industri Tbk'],
  ['ARCI', 'PT Archi Indonesia Tbk'],
  ['HRTA', 'PT Hartadinata Abadi Tbk'],
  ['EMAS', 'PT Merdeka Gold Resources Tbk'],
  ['PSAB', 'PT J Resources Asia Pasifik Tbk'],
  ['SMDR', 'PT Samudera Indonesia Tbk'],
  ['TMAS', 'PT Temas Tbk'],
  ['BULL', 'PT Buana Lintas Lautan Tbk'],
  ['SOLA', 'PT Xolare RCR Energy Tbk'],
  ['PNLF', 'PT Panin Financial Tbk'],
  ['BIPI', 'PT Astrindo Nusantara Infrastruktur Tbk'],
  ['BNBR', 'PT Bakrie & Brothers Tbk'],
  ['BUVA', 'PT Bukit Uluwatu Villa Tbk'],
  ['COIN', 'PT Indokripto Koin Semesta Tbk'],
  ['KPIG', 'PT MNC Land Tbk'],
  ['MINA', 'PT Sanurhasta Mitra Tbk'],
  ['WIFI', 'PT Solusi Sinergi Digital Tbk'],
  ['SGER', 'PT Sumber Global Energy Tbk'],
  ['PTRO', 'PT Petrosea Tbk'],
  ['UNIQ', 'PT Ulima Nitra Tbk'],
];

const KATALOG_KRIPTO_BAWAAN = [
  ['BTC', 'Bitcoin'],
  ['ETH', 'Ethereum'],
  ['SOL', 'Solana'],
  ['BNB', 'BNB'],
  ['XRP', 'XRP (Ripple)'],
  ['DOGE', 'Dogecoin'],
  ['ADA', 'Cardano'],
  ['TRX', 'TRON'],
  ['AVAX', 'Avalanche'],
  ['TON', 'Toncoin'],
  ['SHIB', 'Shiba Inu'],
  ['LINK', 'Chainlink'],
  ['DOT', 'Polkadot'],
  ['SUI', 'Sui'],
  ['PEPE', 'Pepe'],
  ['HYPE', 'Hyperliquid'],
  ['BCH', 'Bitcoin Cash'],
  ['LTC', 'Litecoin'],
  ['NEAR', 'NEAR Protocol'],
  ['UNI', 'Uniswap'],
  ['APT', 'Aptos'],
  ['ICP', 'Internet Computer'],
  ['FET', 'Artificial Superintelligence Alliance'],
  ['RENDER', 'Render'],
  ['ARB', 'Arbitrum'],
  ['OP', 'Optimism'],
  ['AAVE', 'Aave'],
  ['INJ', 'Injective'],
  ['SEI', 'Sei'],
  ['TIA', 'Celestia'],
  ['WIF', 'dogwifhat'],
  ['BONK', 'Bonk'],
  ['FLOKI', 'FLOKI'],
  ['ONDO', 'Ondo'],
  ['PENDLE', 'Pendle'],
  ['ENA', 'Ethena'],
  ['JUP', 'Jupiter'],
  ['PYTH', 'Pyth Network'],
  ['WLD', 'Worldcoin'],
  ['MKR', 'Maker'],
];

// Mengambil katalog gabungan (500 saham IDX + Kripto USDT) tanpa memblokir lama.
async function muatKatalogGabungan() {
  const peta = new Map();
  for (const [kode, nama] of KATALOG_IDX_BAWAAN) {
    const id = `idx:${kode}`;
    const s = urai(id);
    if (s) peta.set(id, { id, pasar: 'idx', kode, label: s.label, nama, mataUang: 'IDR' });
  }
  for (const [kode, nama] of KATALOG_KRIPTO_BAWAAN) {
    const id = `global:${kode}`;
    peta.set(id, { id, pasar: 'global', kode, label: `${kode}/USDT`, nama, mataUang: 'USDT' });
  }

  // Tambahkan 500 saham IDX dari cache/Yahoo screener (bila gagal atau lambat > 3,5 detik, gunakan yang sudah ada).
  const idxJanji = Promise.race([
    tersimpan('pasar:screenerIdx500', 600, () => yahoo.screenerIdx()).catch(() => []),
    new Promise((r) => setTimeout(() => r([]), 3500)),
  ]);
  const kriptoJanji = Promise.race([
    global.koinBinance().catch(() => new Set()),
    new Promise((r) => setTimeout(() => r(new Set()), 2500)),
  ]);
  const [daftarIdx, daftarBinance] = await Promise.all([idxJanji, kriptoJanji]);

  for (const x of daftarIdx) {
    if (!x?.symbol) continue;
    const kode = x.symbol.replace(/\.JK$/, '');
    const id = `idx:${kode}`;
    const lama = peta.get(id);
    peta.set(id, {
      id,
      pasar: 'idx',
      kode,
      label: kode,
      nama: x.longName || x.shortName || lama?.nama || kode,
      mataUang: 'IDR',
      harga: Number.isFinite(x.regularMarketPrice) ? x.regularMarketPrice : lama?.harga ?? null,
      perubahanPct: Number.isFinite(x.regularMarketChangePercent) ? x.regularMarketChangePercent : lama?.perubahanPct ?? null,
    });
  }
  for (const kode of daftarBinance) {
    const id = `global:${kode}`;
    if (!peta.has(id)) {
      peta.set(id, { id, pasar: 'global', kode, label: `${kode}/USDT`, nama: `${kode} / USDT`, mataUang: 'USDT' });
    }
  }
  return [...peta.values()];
}

function skorCocok(item, q) {
  const kode = item.kode.toLowerCase();
  const label = item.label.toLowerCase();
  const nama = (item.nama ?? '').toLowerCase();
  if (kode === q || label === q) return 100;
  if (kode.startsWith(q) || label.startsWith(q)) return 85;
  if (nama.startsWith(q) || nama.includes(` ${q}`)) return 65;
  if (kode.includes(q) || nama.includes(q)) return 45;
  return 0;
}

export async function cariAset(kueri, { pasar = 'semua', kutipan = {}, langsung = false, batas = 20 } = {}) {
  const q = String(kueri ?? '').trim().toLowerCase().replace(/\.jk$/i, '');
  const katalog = await muatKatalogGabungan();
  const saringPasar = (item) => {
    if (pasar === 'idx') return item.pasar === 'idx';
    if (pasar === 'kripto' || pasar === 'global') return item.pasar === 'global' || item.pasar === 'kripto';
    return true;
  };

  let hasil = [];
  if (!q) {
    hasil = katalog.filter(saringPasar).slice(0, batas);
  } else {
    const dinilai = [];
    for (const item of katalog) {
      if (!saringPasar(item)) continue;
      const skor = skorCocok(item, q);
      if (skor > 0) dinilai.push({ item, skor });
    }
    dinilai.sort((a, b) => b.skor - a.skor || a.item.label.localeCompare(b.item.label));
    hasil = dinilai.slice(0, batas).map((d) => d.item);

    // Bila mencari saham IDX (atau semua) dan hasilnya sedikit, cari juga langsung ke Yahoo Search (untuk emiten di luar top 500).
    if (pasar !== 'kripto' && q.length >= 2 && hasil.filter((x) => x.pasar === 'idx').length < 5) {
      const tambahan = await yahoo.cariIdx(q).catch(() => []);
      const sudah = new Set(hasil.map((x) => x.id));
      for (const t of tambahan) {
        const id = `idx:${t.kode}`;
        if (sudah.has(id)) continue;
        sudah.add(id);
        hasil.push({ id, pasar: 'idx', kode: t.kode, label: t.kode === '^JKSE' ? 'IHSG' : t.kode, nama: t.nama, mataUang: 'IDR' });
        if (hasil.length >= batas) break;
      }
    }

    // Bila pengguna menekan tombol Cari / Enter dengan kode langsung (mis. kode 4 huruf IDX atau koin kripto), pastikan kandidat kode tersebut masuk di urutan pertama.
    if (langsung && hasil.length === 0) {
      const cobaIds = [];
      if (pasar !== 'kripto') {
        const idIdx = buatId('idx', q);
        if (idIdx) cobaIds.push(idIdx);
      }
      if (pasar !== 'idx') {
        const idGlob = buatId('global', q);
        if (idGlob) cobaIds.push(idGlob);
      }
      for (const id of cobaIds) {
        try {
          const info = await validasi(id);
          hasil.push({ id: info.id, pasar: info.pasar, kode: info.kode, label: info.label, nama: info.nama, mataUang: info.mataUang });
          break;
        } catch {}
      }
    }
  }

  // Lengkapi harga dari cache kutipan aktif; bila `langsung` (atau untuk 5 hasil teratas yang belum punya harga), ambil kutipan cepat.
  const butuhKutipan = hasil
    .slice(0, langsung ? 3 : 6)
    .map((x) => x.id)
    .filter((id) => !kutipan[id]?.harga && !hasil.find((h) => h.id === id)?.harga);
  let kutipanBaru = {};
  if (butuhKutipan.length) {
    kutipanBaru = await Promise.race([
      hargaBanyak(butuhKutipan).catch(() => ({})),
      new Promise((r) => setTimeout(() => r({}), 2500)),
    ]);
  }

  return hasil.map((x) => {
    const k = kutipan[x.id] ?? kutipanBaru[x.id];
    return {
      ...x,
      nama: k?.nama || x.nama || x.label,
      harga: k?.harga ?? x.harga ?? null,
      perubahanPct: k?.perubahanPct ?? x.perubahanPct ?? null,
    };
  });
}

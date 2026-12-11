// Pelacak whale:
// - posisi terbuka trader terbesar Hyperliquid (bursa perpetual on-chain, jadi posisinya publik);
// - transfer besar on-chain: BTC ≥ 100 BTC dan USDT/USDC ≥ $1 juta, diberi label bursa bila dikenal;
// - dompet pilihan pengguna (BTC, ETH/ERC-20, Hyperliquid).

import { ambil, tersimpan, latar, petaTerbatas } from './http.js';

// --- label alamat ------------------------------------------------------------

// Hanya alamat yang labelnya sudah umum dikenal di penjelajah blok. Label tambahan datang dari
// dompet yang disimpan pengguna.
const LABEL_BAWAAN = {
  '34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo': ['Binance', 'bursa'],
  'bc1qm34lsc65zpw79lxes69zkqmk6ee3ewf0j77s3h': ['Binance', 'bursa'],
  '3M219KR5vEneNb47ewrPfWyb5jQ2DjxRP6': ['Binance', 'bursa'],
  'bc1qgdjqv0av3q56jvd82tkdjpy7gdp9ut8tlqmgrpmv24sq90ecnvqqjwvw97': ['Bitfinex', 'bursa'],
  'bc1ql49ydapnjafl5t2cp9zqpjwe6pdgmxy98859v2': ['Robinhood', 'bursa'],
  '0x28c6c06298d514db089934071355e5743bf21d60': ['Binance', 'bursa'],
  '0x21a31ee1afc51d94c2efccaa2092ad1028285549': ['Binance', 'bursa'],
  '0xdfd5293d8e347dfe59e90efd55b2956a1343963d': ['Binance', 'bursa'],
  '0xf977814e90da44bfa03b6295a0616a897441acec': ['Binance', 'bursa'],
  '0xbe0eb53f46cd790cd13851d5eff43d12404d33e8': ['Binance', 'bursa'],
  '0x5a52e96bacdabb82fd05763e25335261b270efcb': ['Binance', 'bursa'],
  '0x71660c4005ba85c37ccec55d0c4493e66fe775d3': ['Coinbase', 'bursa'],
  '0x503828976d22510aad0201ac7ec88293211d23da': ['Coinbase', 'bursa'],
  '0xa9d1e08c7793af67e9d92fe308d5697fb81d3e43': ['Coinbase', 'bursa'],
  '0x2910543af39aba0cd09dbb2d50200b3e800a63d2': ['Kraken', 'bursa'],
  '0x267be1c1d684f78cb4f6a176c4911b741e4ffdc0': ['Kraken', 'bursa'],
  '0x6cc5f688a315f3dc28a7781717a9a798a59fda7b': ['OKX', 'bursa'],
  '0x40b38765696e3d5d8d9d834d8aad4bb6e418e489': ['Robinhood', 'bursa'],
  '0x5754284f345afc66a98fbb0a0afe71e0f007b949': ['Tether Treasury', 'penerbit'],
  '0x55fe002aeff02f77364de339a1292923a15844b8': ['Circle', 'penerbit'],
  '0x0000000000000000000000000000000000000000': ['Alamat nol', 'nol'],
};
let labelPengguna = {};

export function aturLabelPengguna(dompet) {
  labelPengguna = Object.fromEntries(dompet.map((d) => [kunciAlamat(d.alamat), [d.nama || 'Dompet saya', 'pengguna']]));
}

const kunciAlamat = (a) => (a?.startsWith('0x') ? a.toLowerCase() : a);
export function label(alamat) {
  const k = kunciAlamat(alamat);
  const l = labelPengguna[k] ?? LABEL_BAWAAN[k];
  return l ? { nama: l[0], jenis: l[1] } : null;
}

export function arahTransfer(lDari, lKe) {
  if (lDari?.jenis === 'nol') return 'cetak';
  if (lKe?.jenis === 'nol') return 'bakar';
  if (lDari?.jenis === 'penerbit') return 'dari-penerbit';
  const bDari = lDari?.jenis === 'bursa';
  const bKe = lKe?.jenis === 'bursa';
  if (bDari && bKe) return 'antar-bursa';
  if (bKe) return 'masuk-bursa';
  if (bDari) return 'keluar-bursa';
  return 'dompet';
}

// --- Hyperliquid ---------------------------------------------------------------

async function hl(badan) {
  const r = await fetch('https://api.hyperliquid.xyz/info', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(badan),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new Error(`Hyperliquid HTTP ${r.status}`);
  return r.json();
}

// Akun ≥ $1 juta yang aktif trading minggu ini. Akun raksasa tanpa volume (vault/sistem) dibuang.
function daftarWhale() {
  return tersimpan('hl:leaderboard', 6 * 3600, async () => {
    const j = await ambil('https://stats-data.hyperliquid.xyz/Mainnet/leaderboard', { batasMs: 90000 });
    return j.leaderboardRows
      .map((r) => {
        const w = Object.fromEntries(r.windowPerformances);
        return {
          alamat: r.ethAddress,
          nama: r.displayName || null,
          nilaiAkun: +r.accountValue,
          pnlBulan: +w.month?.pnl || 0,
          pnlTotal: +w.allTime?.pnl || 0,
          volMinggu: +w.week?.vlm || 0,
        };
      })
      .filter((r) => r.nilaiAkun >= 1e6 && r.nilaiAkun < 5e8 && r.volMinggu > 0)
      .sort((a, b) => b.nilaiAkun - a.nilaiAkun)
      .slice(0, 60);
  });
}

// "kPEPE" di Hyperliquid = 1000 PEPE; untuk dicocokkan dengan simbol biasa cukup buang awalan k.
const simbolHl = (koin) => koin.replace(/^k(?=[A-Z])/, '');

function uraiPosisi(p) {
  const ukuran = +p.szi;
  return {
    koin: simbolHl(p.coin),
    sisi: ukuran > 0 ? 'long' : 'short',
    ukuran: Math.abs(ukuran),
    nilai: +p.positionValue,
    masuk: +p.entryPx,
    likuidasi: p.liquidationPx ? +p.liquidationPx : null,
    leverage: p.leverage?.value ?? null,
    pnl: +p.unrealizedPnl,
    roe: +p.returnOnEquity,
  };
}

function posisiSemua() {
  return latar('hl:posisi', 180, async () => {
    const whales = await daftarWhale();
    const r = await petaTerbatas(whales, 6, (w) => hl({ type: 'clearinghouseState', user: w.alamat }));
    const posisi = [];
    whales.forEach((w, i) => {
      if (!r[i].ok) return;
      for (const { position } of r[i].nilai.assetPositions ?? []) {
        if (!+position.szi) continue;
        posisi.push({ alamat: w.alamat, nama: w.nama, nilaiAkun: w.nilaiAkun, pnlBulan: w.pnlBulan, ...uraiPosisi(position) });
      }
    });
    return { waktu: Date.now(), jumlahWhale: whales.length, posisi };
  });
}

export function panaskan() {
  posisiSemua();
}

// Map SIMBOL → { long, short, nLong, nShort } dalam USD; undefined kalau belum siap.
export function ringkasPerKoin() {
  const d = posisiSemua();
  if (!d) return undefined;
  return ringkasPosisi(d.posisi);
}

// Posisi → per koin: nilai long/short, jumlah whale, harga masuk & leverage rata-rata (tertimbang nilai), PnL.
export function ringkasPosisi(posisi) {
  const peta = new Map();
  for (const p of posisi) {
    const e = peta.get(p.koin) ?? { koin: p.koin, long: 0, short: 0, nLong: 0, nShort: 0, pnl: 0, _mL: 0, _mS: 0, _lev: 0 };
    e[p.sisi] += p.nilai;
    e[p.sisi === 'long' ? 'nLong' : 'nShort']++;
    e[p.sisi === 'long' ? '_mL' : '_mS'] += p.masuk * p.nilai;
    e._lev += (p.leverage ?? 0) * p.nilai;
    e.pnl += p.pnl;
    peta.set(p.koin, e);
  }
  for (const e of peta.values()) {
    e.net = e.long - e.short;
    e.masukLong = e.long ? e._mL / e.long : null;
    e.masukShort = e.short ? e._mS / e.short : null;
    e.leverage = e.long + e.short ? e._lev / (e.long + e.short) : null;
    delete e._mL;
    delete e._mS;
    delete e._lev;
  }
  return peta;
}

// Harga tengah semua perpetual Hyperliquid (kunci memakai simbol biasa: kPEPE → PEPE).
function hargaHl() {
  return tersimpan('hl:mids', 30, async () => {
    const m = await hl({ type: 'allMids' });
    return new Map(Object.entries(m).filter(([k]) => !k.startsWith('@')).map(([k, v]) => [simbolHl(k), +v]));
  });
}

export function posisiKoin(simbol) {
  const d = posisiSemua();
  return d ? d.posisi.filter((p) => p.koin === simbol).sort((a, b) => b.nilai - a.nilai).slice(0, 30) : null;
}

export async function ringkasanWhale() {
  const d = posisiSemua();
  if (!d) return { siap: false };
  const harga = await hargaHl().catch(() => new Map());
  const perKoin = [...ringkasPosisi(d.posisi).values()]
    .map((e) => ({ ...e, harga: harga.get(e.koin) ?? null }))
    .sort((a, b) => b.long + b.short - (a.long + a.short));
  return {
    siap: true,
    waktu: d.waktu,
    jumlahWhale: d.jumlahWhale,
    perKoin: perKoin.slice(0, 40),
    posisiTerbesar: [...d.posisi].sort((a, b) => b.nilai - a.nilai).slice(0, 50),
  };
}

// --- transfer besar on-chain -----------------------------------------------------

const RPC_ETH = 'https://ethereum-rpc.publicnode.com';
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const STABIL = {
  '0xdac17f958d2ee523a2206206994597c13d831ec7': 'USDT',
  '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48': 'USDC',
};
const BATAS_STABIL = 1e6; // USD
const BATAS_BTC = 100; // BTC

const transfer = new Map(); // kunci → transfer, dibatasi 300 terbaru
let blokEthTerakhir = 0;
const blokBtcSudah = new Set();

async function rpc(method, params = []) {
  const r = await fetch(RPC_ETH, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(45000),
  });
  const j = await r.json();
  if (j.error) throw new Error(`RPC ${method}: ${j.error.message}`);
  return j.result;
}
const hex = (n) => '0x' + n.toString(16);

function simpanTransfer(kunci, t) {
  const lDari = label(t.dari);
  const lKe = label(t.ke);
  transfer.set(kunci, { ...t, labelDari: lDari?.nama ?? null, labelKe: lKe?.nama ?? null, arah: arahTransfer(lDari, lKe) });
  if (transfer.size > 300) {
    const tertua = [...transfer.entries()].sort((a, b) => a[1].waktu - b[1].waktu).slice(0, transfer.size - 300);
    for (const [k] of tertua) transfer.delete(k);
  }
}

async function pindaiStablecoin() {
  const kini = parseInt(await rpc('eth_blockNumber'), 16);
  const dari = blokEthTerakhir ? blokEthTerakhir + 1 : kini - 100; // awal: ± 20 menit terakhir
  if (dari > kini) return;
  const waktuKini = parseInt((await rpc('eth_getBlockByNumber', [hex(kini), false])).timestamp, 16);
  // Potongan 20 blok (± 3 MB log); kemajuan disimpan per potongan supaya galat tidak mengulang dari awal.
  for (let a = Math.max(dari, kini - 300); a <= kini; a += 20) {
    const b = Math.min(kini, a + 19);
    const logs = await rpc('eth_getLogs', [
      { fromBlock: hex(a), toBlock: hex(b), address: Object.keys(STABIL), topics: [TRANSFER] },
    ]);
    for (const l of logs) {
      if (l.topics.length < 3) continue;
      const jumlah = Number(BigInt(l.data)) / 1e6; // USDT & USDC sama-sama 6 desimal
      if (jumlah < BATAS_STABIL) continue;
      const blok = parseInt(l.blockNumber, 16);
      simpanTransfer(`${l.transactionHash}:${l.logIndex}`, {
        rantai: 'Ethereum',
        aset: STABIL[l.address.toLowerCase()],
        jumlah,
        nilaiUsd: jumlah,
        hash: l.transactionHash,
        tautan: `https://etherscan.io/tx/${l.transactionHash}`,
        waktu: (waktuKini - (kini - blok) * 12) * 1000, // perkiraan: 12 detik per blok
        dari: '0x' + l.topics[1].slice(26),
        ke: '0x' + l.topics[2].slice(26),
      });
    }
    blokEthTerakhir = b;
  }
}

async function pindaiBitcoin() {
  const blok = await ambil('https://mempool.space/api/v1/blocks');
  const harga = await tersimpan('btc:usd', 120, async () => (await ambil('https://mempool.space/api/v1/prices')).USD);
  const pertama = blokBtcSudah.size === 0;
  const baru = blok.filter((b) => !blokBtcSudah.has(b.id)).slice(0, pertama ? 2 : 3);
  if (pertama) for (const b of blok.slice(2)) blokBtcSudah.add(b.id); // tidak menambal blok lama
  for (const b of baru) {
    // Blok utuh ± 8 MB; transaksi besar tidak bisa disaring di sisi server tanpa API berbayar.
    const raw = await ambil(`https://blockchain.info/rawblock/${b.id}`, { batasMs: 90000 });
    for (const tx of raw.tx.slice(1)) {
      const masuk = new Set(tx.inputs.map((i) => i.prev_out?.addr).filter(Boolean));
      const keluar = tx.out.filter((o) => o.addr && !masuk.has(o.addr)); // buang kembalian ke alamat asal
      const jumlah = keluar.reduce((s, o) => s + o.value, 0) / 1e8;
      if (jumlah < BATAS_BTC) continue;
      const terbesar = [...keluar].sort((x, y) => y.value - x.value)[0];
      const dariBerlabel = [...masuk].find((a) => label(a)) ?? [...masuk][0];
      const keBerlabel = keluar.find((o) => label(o.addr))?.addr ?? terbesar.addr;
      simpanTransfer(tx.hash, {
        rantai: 'Bitcoin',
        aset: 'BTC',
        jumlah,
        nilaiUsd: harga ? jumlah * harga : null,
        hash: tx.hash,
        tautan: `https://mempool.space/tx/${tx.hash}`,
        waktu: (tx.time || b.timestamp) * 1000,
        dari: dariBerlabel,
        ke: keBerlabel,
      });
    }
    blokBtcSudah.add(b.id);
  }
}

// Dipanggil saat panel whale dibuka; pemindaian hanya berjalan selama ada yang melihat.
export function transferBesar() {
  latar('onchain', 90, async () => {
    const r = await Promise.allSettled([pindaiStablecoin(), pindaiBitcoin()]);
    for (const x of r) if (x.status === 'rejected') console.warn('[onchain]', x.reason.message);
    return true;
  });
  return [...transfer.values()].sort((a, b) => b.waktu - a.waktu).slice(0, 120);
}

// --- dompet pengguna ------------------------------------------------------------------

// Saldo token ERC-20 (Blockscout) → token bernilai ≥ batasUsd, terbesar dulu. Token tanpa harga pasar
// atau di bawah batas biasanya airdrop spam, jadi hanya dihitung jumlahnya.
export function uraiIsiToken(daftar, batasUsd = 1000) {
  const semua = (Array.isArray(daftar) ? daftar : []).map((x) => {
    const des = Number(x.token?.decimals ?? 18);
    const jumlah = Number(BigInt(x.value ?? '0')) / 10 ** (Number.isFinite(des) ? des : 18);
    const kurs = Number(x.token?.exchange_rate) || 0;
    return { aset: x.token?.symbol || '?', nama: x.token?.name || '', jumlah, nilaiUsd: kurs ? jumlah * kurs : null, scam: x.token?.reputation === 'scam' };
  });
  const berharga = semua.filter((t) => !t.scam && t.nilaiUsd >= batasUsd).sort((a, b) => b.nilaiUsd - a.nilaiUsd);
  return { token: berharga.map(({ scam, ...t }) => t), lainnya: semua.length - berharga.length };
}

export function jenisAlamat(a) {
  if (/^0x[0-9a-fA-F]{40}$/.test(a)) return 'evm';
  if (/^(bc1[a-z0-9]{25,87}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/.test(a)) return 'btc';
  return null;
}

export async function aktivitasDompet(alamat) {
  const jenis = jenisAlamat(alamat);
  if (!jenis) throw new Error('Alamat tidak dikenali (BTC atau 0x…)');
  return tersimpan(`dompet:${alamat}`, 120, () => (jenis === 'btc' ? dompetBtc(alamat) : dompetEvm(alamat)));
}

async function dompetBtc(a) {
  const [info, txs, harga] = await Promise.all([
    ambil(`https://mempool.space/api/address/${a}`),
    ambil(`https://mempool.space/api/address/${a}/txs`),
    tersimpan('btc:usd', 120, async () => (await ambil('https://mempool.space/api/v1/prices')).USD),
  ]);
  const cs = info.chain_stats;
  const ms = info.mempool_stats;
  const saldo = (cs.funded_txo_sum - cs.spent_txo_sum + ms.funded_txo_sum - ms.spent_txo_sum) / 1e8;
  return {
    alamat: a,
    jenis: 'btc',
    tautan: `https://mempool.space/address/${a}`,
    saldo: [{ aset: 'BTC', jumlah: saldo, nilaiUsd: harga ? saldo * harga : null }],
    isi: [{ aset: 'BTC', nama: 'Bitcoin', jumlah: saldo, nilaiUsd: harga ? saldo * harga : null }],
    isiLainnya: 0,
    jumlahTx: cs.tx_count + ms.tx_count,
    ...saringDebu(txs.slice(0, 25).map((tx) => {
      const keluar = tx.vin.filter((v) => v.prevout?.scriptpubkey_address === a).reduce((s, v) => s + v.prevout.value, 0);
      const masuk = tx.vout.filter((v) => v.scriptpubkey_address === a).reduce((s, v) => s + v.value, 0);
      const bersih = (masuk - keluar) / 1e8;
      return {
        waktu: tx.status.block_time ? tx.status.block_time * 1000 : Date.now(),
        aset: 'BTC',
        jumlah: Math.abs(bersih),
        nilaiUsd: harga ? Math.abs(bersih) * harga : null,
        arah: bersih >= 0 ? 'masuk' : 'keluar',
        keterangan: tx.status.confirmed ? '' : 'belum terkonfirmasi',
        tautan: `https://mempool.space/tx/${tx.txid}`,
      };
    })),
  };
}

// Transaksi bernilai < $10 disembunyikan: umumnya "debu" dari address poisoning atau airdrop spam
// (penipu mengirim nominal kecil supaya alamat mirip mereka tercampur di riwayat).
export function saringDebu(transaksi, batasUsd = 10, maks = 12) {
  const tampil = transaksi.filter((t) => t.nilaiUsd == null || t.nilaiUsd >= batasUsd);
  return { transaksi: tampil.slice(0, maks), debuDisembunyikan: transaksi.length - tampil.length };
}

async function dompetEvm(a) {
  const bs = 'https://eth.blockscout.com/api/v2/addresses/' + a;
  const [info, token, txs, akunHl, isiHl, saldoToken] = await Promise.allSettled([
    ambil(bs),
    ambil(`${bs}/token-transfers?type=ERC-20`),
    ambil(`${bs}/transactions`),
    hl({ type: 'clearinghouseState', user: a }),
    hl({ type: 'userFills', user: a }),
    ambil(`${bs}/token-balances`, { batasMs: 30000 }),
  ]);
  const aku = a.toLowerCase();
  const hargaEth = info.value?.exchange_rate ? +info.value.exchange_rate : null;
  const transaksi = [];
  for (const t of txs.value?.items?.slice(0, 25) ?? []) {
    const nilai = Number(BigInt(t.value ?? '0')) / 1e18;
    const keluar = t.from?.hash?.toLowerCase() === aku;
    transaksi.push({
      waktu: t.timestamp ? Date.parse(t.timestamp) : Date.now(), // timestamp kosong = masih pending
      aset: 'ETH',
      jumlah: nilai,
      nilaiUsd: hargaEth != null ? nilai * hargaEth : null,
      arah: keluar ? 'keluar' : 'masuk',
      lawan: keluar ? t.to?.hash : t.from?.hash,
      keterangan: [t.method || (nilai ? 'transfer' : 'panggil kontrak'), !t.timestamp && 'pending'].filter(Boolean).join(' · '),
      tautan: `https://etherscan.io/tx/${t.hash}`,
    });
  }
  // Dompet besar terus dikirimi token spam (nama sering meniru koin asli); transfer token tanpa harga pasar dilewati.
  const tokenBerharga = (token.value?.items ?? []).filter((t) => Number(t.token?.exchange_rate) > 0 && t.token?.reputation !== 'scam');
  for (const t of tokenBerharga.slice(0, 25)) {
    const des = +t.total?.decimals || 18;
    const keluar = t.from?.hash?.toLowerCase() === aku;
    const jumlah = Number(BigInt(t.total?.value ?? '0')) / 10 ** des;
    transaksi.push({
      waktu: t.timestamp ? Date.parse(t.timestamp) : Date.now(),
      aset: t.token?.symbol || 'token',
      jumlah,
      nilaiUsd: jumlah * Number(t.token.exchange_rate),
      arah: keluar ? 'keluar' : 'masuk',
      lawan: keluar ? t.to?.hash : t.from?.hash,
      keterangan: 'ERC-20',
      tautan: `https://etherscan.io/tx/${t.transaction_hash}`,
    });
  }
  for (const f of isiHl.value?.slice?.(0, 15) ?? []) {
    transaksi.push({
      waktu: f.time,
      aset: simbolHl(f.coin),
      jumlah: +f.sz,
      harga: +f.px,
      nilaiUsd: +f.sz * +f.px,
      arah: 'trade',
      keterangan: `${f.dir ?? (f.side === 'B' ? 'Beli' : 'Jual')}${+f.closedPnl ? ` · PnL ${(+f.closedPnl).toFixed(0)} USD` : ''}`,
      tautan: `https://app.hyperliquid.xyz/explorer/tx/${f.hash}`,
    });
  }
  transaksi.sort((x, y) => y.waktu - x.waktu);

  const saldoEth = info.value ? Number(BigInt(info.value.coin_balance ?? '0')) / 1e18 : null;
  const ms = akunHl.value?.marginSummary;
  const isiToken = uraiIsiToken(saldoToken.value);
  const isi = [saldoEth > 0 && { aset: 'ETH', nama: 'Ether', jumlah: saldoEth, nilaiUsd: hargaEth ? saldoEth * hargaEth : null }, ...isiToken.token].filter(Boolean);
  return {
    alamat: a,
    jenis: 'evm',
    tautan: `https://etherscan.io/address/${a}`,
    tautanHl: `https://hypurrscan.io/address/${a}`,
    saldo: [
      saldoEth != null && { aset: 'ETH', jumlah: saldoEth, nilaiUsd: hargaEth ? saldoEth * hargaEth : null },
      ms && +ms.accountValue > 0 && { aset: 'Akun Hyperliquid', jumlah: null, nilaiUsd: +ms.accountValue },
    ].filter(Boolean),
    isi,
    isiLainnya: isiToken.lainnya,
    posisiHl: (akunHl.value?.assetPositions ?? []).filter((p) => +p.position.szi).map((p) => uraiPosisi(p.position)),
    ...saringDebu(transaksi, 10, 25),
  };
}

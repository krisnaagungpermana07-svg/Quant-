// Ketersediaan koin di bursa kripto berizin di Indonesia: di mana sebuah koin bisa langsung dibeli.
// Dicocokkan menurut kode koin (BTC, HYPE, ...); Indodax juga mencantumkan id CoinGecko.

import { ambil, tersimpan } from './http.js';
import * as indodax from './indodax.js';

export const BURSA_LOKAL = {
  indodax: 'Indodax',
  tokocrypto: 'Tokocrypto',
  pintu: 'Pintu',
  reku: 'Reku',
};

// Pengurai per sumber (murni, supaya bisa diuji dengan contoh respons).
export function uraiTokocrypto(j) {
  const peta = new Map();
  for (const s of j?.data?.list ?? []) {
    if (!s.baseAsset) continue;
    const e = peta.get(s.baseAsset) ?? { pasangan: [] };
    e.pasangan.push(`${s.baseAsset}/${s.quoteAsset}`);
    peta.set(s.baseAsset, e);
  }
  return peta;
}

export function uraiPintu(j) {
  const peta = new Map();
  for (const p of j?.payload ?? []) {
    const [dasar, kutip] = String(p.pair).toUpperCase().split('/');
    if (dasar && kutip === 'IDR') peta.set(dasar, { hargaIdr: +p.latestPrice || null });
  }
  return peta;
}

export function uraiReku(j) {
  const peta = new Map();
  for (const k of Array.isArray(j) ? j : []) if (k.cd) peta.set(String(k.cd).toUpperCase(), { hargaIdr: +k.c || null, nama: k.n });
  return peta;
}

// Map KODE → { indodax?, tokocrypto?, pintu?, reku? } ; sumber yang gagal dilewati saja.
export function ketersediaan() {
  return tersimpan('lokal:ketersediaan', 3600, async () => {
    const [idx, harga, toko, pintu, reku] = await Promise.allSettled([
      indodax.daftarPasangan(),
      tersimpan('indodax:summaries', 10, indodax.semuaHarga),
      ambil('https://www.tokocrypto.com/open/v1/common/symbols', { batasMs: 20000 }).then(uraiTokocrypto),
      ambil('https://api.pintu.co.id/v2/trade/price-changes').then(uraiPintu),
      ambil('https://api.reku.id/v2/price').then(uraiReku),
    ]);
    const hasil = new Map();
    const set = (kode, bursa, isi) => {
      const e = hasil.get(kode) ?? {};
      e[bursa] = isi;
      hasil.set(kode, e);
    };
    if (idx.status === 'fulfilled') {
      for (const p of idx.value.values()) {
        if (!p.id.endsWith('idr')) continue;
        const h = harga.value?.get(p.id);
        set(p.id.slice(0, -3).toUpperCase(), 'indodax', { pair: p.id, coingecko: p.coingecko, hargaIdr: h?.harga ?? null, volIdr: h ? h.volume * h.harga : null });
      }
    }
    for (const [nama, r] of [['tokocrypto', toko], ['pintu', pintu], ['reku', reku]]) {
      if (r.status === 'fulfilled') for (const [kode, isi] of r.value) set(kode, nama, isi);
      else console.warn(`[lokal] ${nama}: ${r.reason.message}`);
    }
    return hasil;
  });
}

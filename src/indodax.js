// Kripto lewat API publik Indodax (harga dalam IDR/USDT, tanpa login).

import { ambil, tersimpan } from './http.js';

const DASAR = 'https://indodax.com';

// Daftar pasangan: id ("btcidr") → { label, coingecko, nama }.
export function daftarPasangan() {
  return tersimpan('indodax:pairs', 6 * 3600, async () => {
    const pairs = await ambil(`${DASAR}/api/pairs`);
    return new Map(
      pairs.map((p) => [
        p.id,
        { id: p.id, label: p.description, coingecko: p.coingecko_id || null, simbolTv: p.symbol },
      ]),
    );
  });
}

// Semua ticker dalam satu permintaan. Kunci hasil = id pasangan ("btcidr").
export async function semuaHarga() {
  const s = await ambil(`${DASAR}/api/summaries`);
  const hasil = new Map();
  for (const [kunci, t] of Object.entries(s.tickers ?? {})) {
    const id = kunci.replace('_', '');
    const last = Number(t.last);
    const lalu = Number(s.prices_24h?.[id]);
    const dasar = kunci.split('_')[0];
    hasil.set(id, {
      harga: last,
      perubahanPct: lalu ? ((last - lalu) / lalu) * 100 : null,
      tertinggi: Number(t.high),
      terendah: Number(t.low),
      volume: Number(t[`vol_${dasar}`]) || null,
      nama: t.name || dasar.toUpperCase(),
      waktu: Number(t.server_time) || null,
    });
  }
  return hasil;
}

// Tiap permintaan dibatasi ± 700 bar terbaru dalam jendela, jadi riwayat panjang diambil mundur per potongan.
export async function candle(simbolTv, tf, hari, maksPotongan = 8) {
  const kini = Math.floor(Date.now() / 1000);
  const dari = kini - hari * 86400;
  const peta = new Map();
  let sampai = kini;
  for (let i = 0; i < maksPotongan && sampai > dari; i++) {
    const data = await ambil(`${DASAR}/tradingview/history_v2?symbol=${simbolTv}&tf=${tf}&from=${dari}&to=${sampai}`);
    if (!Array.isArray(data)) throw new Error('Format candle Indodax berubah');
    if (!data.length) break;
    let tertua = Infinity;
    for (const b of data) {
      const bar = { t: b.Time, o: +b.Open, h: +b.High, l: +b.Low, c: +b.Close, v: +b.Volume || 0 };
      if ([bar.o, bar.h, bar.l, bar.c].every(Number.isFinite)) peta.set(bar.t, bar);
      tertua = Math.min(tertua, b.Time);
    }
    sampai = tertua - 1;
  }
  return [...peta.values()].sort((a, b) => a.t - b.t);
}

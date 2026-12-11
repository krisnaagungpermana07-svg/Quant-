// Id simbol di seluruh aplikasi: "idx:BBCA", "idx:^JKSE", "kripto:btcidr" (Indodax), "global:HYPE" (HYPE/USDT).

const ALIAS_INDEKS = {
  IHSG: '^JKSE',
  JKSE: '^JKSE',
  LQ45: '^JKLQ45',
  IDX30: '^JKIDX30',
};

const NAMA_INDEKS = { '^JKSE': 'IHSG', '^JKLQ45': 'LQ45', '^JKIDX30': 'IDX30' };

// Masukan pengguna → kode kanonik, atau null kalau bentuknya jelas salah.
export function normalKodeIdx(masukan) {
  let k = String(masukan ?? '').trim().toUpperCase().replace(/\.JK$/, '');
  if (ALIAS_INDEKS[k]) return ALIAS_INDEKS[k];
  if (/^\^[A-Z0-9]{2,10}$/.test(k)) return k;
  k = k.replace(/[^A-Z0-9-]/g, '');
  return /^[A-Z]{4}(-[A-Z0-9]+)?$/.test(k) ? k : null;
}

// "BTC", "btc/idr", "BTC_IDR", "btcidr", "eth-usdt" → "btcidr", "ethusdt".
// Tanpa mata uang kutipan dianggap IDR.
export function normalPasangan(masukan) {
  const k = String(masukan ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!k) return null;
  if (/(idr|usdt)$/.test(k) && k.length > 4) return k;
  return k + 'idr';
}

// "hype", "HYPE/USDT", "hype_usdt", "HYPEUSDT" → "HYPE"
export function normalKoinGlobal(masukan) {
  const k = String(masukan ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/USDT$/, '');
  return /^[A-Z0-9]{1,15}$/.test(k) ? k : null;
}

export function urai(id) {
  const m = /^(idx|kripto|global):(.+)$/.exec(String(id ?? ''));
  if (!m) return null;
  const [, pasar, kode] = m;
  if (pasar === 'global') {
    if (!/^[A-Z0-9]{1,15}$/.test(kode)) return null;
    return { id, pasar, kode, indeks: false, dasar: kode.toLowerCase(), kutip: 'usdt', label: `${kode}/USDT`, mataUang: 'USDT' };
  }
  if (pasar === 'idx') {
    const indeks = kode.startsWith('^');
    return {
      id,
      pasar,
      kode,
      indeks,
      yahoo: indeks ? kode : `${kode}.JK`,
      label: NAMA_INDEKS[kode] ?? kode,
      mataUang: 'IDR',
    };
  }
  const kutip = kode.endsWith('usdt') ? 'usdt' : 'idr';
  const dasar = kode.slice(0, -kutip.length);
  return {
    id,
    pasar,
    kode,
    indeks: false,
    dasar,
    kutip,
    label: `${dasar.toUpperCase()}/${kutip.toUpperCase()}`,
    mataUang: kutip.toUpperCase(),
  };
}

export function buatId(pasar, masukan) {
  if (pasar === 'idx') {
    const k = normalKodeIdx(masukan);
    return k && `idx:${k}`;
  }
  if (pasar === 'kripto') {
    const k = normalPasangan(masukan);
    return k && `kripto:${k}`;
  }
  if (pasar === 'global') {
    const k = normalKoinGlobal(masukan);
    return k && `global:${k}`;
  }
  return null;
}

// Kerangka waktu yang ditawarkan di dasbor. `hari` = rentang riwayat yang diambil.
// `detik` = panjang satu bar; binance/gate = nama interval di kedua bursa itu.
export const KERANGKA = {
  '15m': { yahoo: ['15m', '1mo'], indodax: '15', binance: '15m', gate: '15m', detik: 900, hari: 30, intraday: true },
  '1h': { yahoo: ['60m', '6mo'], indodax: '60', binance: '1h', gate: '1h', detik: 3600, hari: 180, intraday: true },
  '1d': { yahoo: ['1d', '5y'], indodax: '1D', binance: '1d', gate: '1d', detik: 86400, hari: 1826, intraday: false },
  '1w': { yahoo: ['1wk', 'max'], indodax: '1W', binance: '1w', gate: '7d', detik: 604800, hari: 3650, intraday: false },
};

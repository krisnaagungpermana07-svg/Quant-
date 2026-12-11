import { test } from 'node:test';
import assert from 'node:assert/strict';
import { barBinance, barGate, kutipanBinance } from '../src/global.js';
import { uraiTokocrypto, uraiPintu, uraiReku } from '../src/lokal.js';
import { buatId, urai, normalKoinGlobal } from '../src/simbol.js';
import { barDariChart } from '../src/yahoo.js';

test('id kripto global: HYPE/USDT', () => {
  assert.equal(buatId('global', 'hype'), 'global:HYPE');
  assert.equal(buatId('global', 'HYPE/USDT'), 'global:HYPE');
  assert.equal(buatId('global', 'pepe_usdt'), 'global:PEPE');
  assert.equal(normalKoinGlobal('  '), null);
  assert.deepEqual([urai('global:HYPE').label, urai('global:HYPE').mataUang], ['HYPE/USDT', 'USDT']);
  assert.equal(urai('global:hype!'), null);
});

// Contoh respons asli 26/9/2026 untuk HYPE/USDT harian dari kedua bursa: nilainya harus berdekatan.
test('candle Binance dan Gate diurai ke OHLCV yang sama', () => {
  const b = barBinance([1790380800000, '92.43000000', '92.70000000', '91.05000000', '92.58000000', '109632.86500000', 1790467199999, '10089305.58516000', 32766]);
  const g = barGate(['1790380800', '12109425.08344000', '92.57', '92.7', '91.04', '92.41', '131588.74300000', 'true']);
  assert.deepEqual(b, { t: 1790380800, o: 92.43, h: 92.7, l: 91.05, c: 92.58, v: 109632.865 });
  assert.deepEqual(g, { t: 1790380800, o: 92.41, h: 92.7, l: 91.04, c: 92.57, v: 131588.743 });
  for (const k of ['o', 'h', 'l', 'c']) assert.ok(Math.abs(b[k] - g[k]) / b[k] < 0.001, k);
});

test('kutipan Binance 24 jam', () => {
  const k = kutipanBinance({ symbol: 'BTCUSDT', lastPrice: '84470.00', priceChangePercent: '0.392', highPrice: '85000', lowPrice: '83000', volume: '1234.5', closeTime: 1790524482646 });
  assert.deepEqual(k, { harga: 84470, perubahanPct: 0.392, tertinggi: 85000, terendah: 83000, volume: 1234.5, nama: 'BTC', waktu: 1790524482 });
});

test('bursa lokal: Tokocrypto, Pintu, Reku', () => {
  const toko = uraiTokocrypto({ data: { list: [{ symbol: 'BTC_USDT', baseAsset: 'BTC', quoteAsset: 'USDT' }, { symbol: 'BTC_IDR', baseAsset: 'BTC', quoteAsset: 'IDR' }] } });
  assert.deepEqual(toko.get('BTC').pasangan, ['BTC/USDT', 'BTC/IDR']);
  const pintu = uraiPintu({ payload: [{ pair: 'luna/idr', latestPrice: '947.4' }, { pair: 'eth/usdt', latestPrice: '2700' }] });
  assert.deepEqual([...pintu.keys()], ['LUNA']);
  assert.equal(pintu.get('LUNA').hargaIdr, 947.4);
  const reku = uraiReku([{ n: 'Bitcoin', cd: 'BTC', c: 1510990000 }]);
  assert.deepEqual(reku.get('BTC'), { hargaIdr: 1510990000, nama: 'Bitcoin' });
  assert.equal(uraiReku(null).size, 0);
});

// Respons asli BBCA.JK 1 Okt 2026 01.05 WIB: bar 30/9 punya open/high/low/volume tapi close-nya null,
// sedangkan meta sudah berisi harga penutupan 30/9 (6.075).
test('Yahoo: close bar terakhir yang kosong diisi dari meta, bukan dibuang', () => {
  const r = {
    meta: { regularMarketPrice: 6075, regularMarketTime: 1790759697 },
    timestamp: [1790647200, 1790733600],
    indicators: { quote: [{ open: [6225, 6100], high: [6250, 6150], low: [6125, 6050], close: [6150, null], volume: [1e8, 221335700] }] },
  };
  const bar = barDariChart(r);
  assert.equal(bar.length, 2);
  assert.deepEqual(bar[1], { t: 1790733600, o: 6100, h: 6150, l: 6050, c: 6075, v: 221335700 });
  // Bar di tengah yang kosong tetap dibuang; meta hanya dipakai untuk bar terakhir.
  const tengah = { ...r, indicators: { quote: [{ open: [6225, 6100], high: [6250, 6150], low: [6125, 6050], close: [null, 6075], volume: [1, 1] }] } };
  assert.equal(barDariChart(tengah).length, 1);
  // Meta lebih tua dari bar terakhir → tidak diisi.
  assert.equal(barDariChart({ ...r, meta: { regularMarketPrice: 6075, regularMarketTime: 1790700000 } }).length, 1);
});

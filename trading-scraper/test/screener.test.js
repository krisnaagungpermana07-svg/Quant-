import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nilaiKripto, nilaiIdx } from '../src/skor.js';
import { petaLikuidasi, hargaLikuidasi } from '../src/likuidasi.js';
import { arahTransfer, jenisAlamat, label, uraiIsiToken, ringkasPosisi, saringDebu } from '../src/whale.js';

const kode = (h) => h.sinyal.map((s) => s.kode);

test('skor kripto: tren kuat + funding negatif = kandidat beli', () => {
  const h = nilaiKripto({
    p24h: 3, p7d: 12, p30d: 20, volMcap: 0.3, rsi4j: 62, posisi7h: 0.99, diAtasRata7h: true,
    funding: -0.01, oiUbah24: 8, whaleLong: 5e6, whaleShort: 1e6,
  });
  assert.deepEqual(kode(h).sort(), ['breakout', 'oi', 'squeeze', 'tren', 'vol', 'whale']);
  assert.equal(h.skor, 100);
  assert.equal(h.status, 'kandidat');
});

test('skor kripto: overbought + funding panas tidak pernah jadi kandidat', () => {
  const h = nilaiKripto({ p24h: 8, p7d: 30, p30d: 60, volMcap: 0.3, rsi4j: 82, posisi7h: 1, diAtasRata7h: true, funding: 0.05 });
  assert.ok(kode(h).includes('overbought') && kode(h).includes('funding'));
  assert.notEqual(h.status, 'kandidat'); // skor tinggi, tapi ada risiko besar
});

test('skor: RSI kosong (koin/saham baru) tidak dianggap oversold', () => {
  // null < 30 bernilai true di JavaScript — dulu membuat koin baru dicap oversold lalu galat.
  assert.equal(nilaiKripto({ rsi4j: null }).sinyal.length, 0);
  assert.equal(nilaiIdx({ rsi: null, harga: 100 }).sinyal.filter((s) => s.kode === 'oversold').length, 0);
});

test('skor kripto: data kosong = netral 50', () => {
  const h = nilaiKripto({});
  assert.equal(h.skor, 50);
  assert.equal(h.status, 'netral');
  assert.equal(h.sinyal.length, 0);
});

test('skor saham: uptrend murah berdividen vs downtrend rugi tidak likuid', () => {
  const baik = nilaiIdx({ harga: 1100, ma50: 1050, ma200: 1000, tinggi52: 1120, ubah1h: 1, volRasio: 2.5, rsi: 60, r3b: 25, per: 8, pbv: 1.2, eps: 130, divYield: 7, nilaiTransaksi: 50e9 });
  assert.equal(baik.status, 'kandidat');
  assert.ok(['uptrend', 'breakout', 'akumulasi', 'murah', 'dividen', 'momentum'].every((k) => kode(baik).includes(k)));

  const buruk = nilaiIdx({ harga: 80, ma50: 100, ma200: 150, eps: -5, nilaiTransaksi: 1e9 });
  assert.deepEqual(kode(buruk).sort(), ['downtrend', 'illikuid', 'rugi']);
  assert.equal(buruk.status, 'berisiko');
});

test('harga likuidasi long/short', () => {
  assert.equal(+hargaLikuidasi(100, 10, 'long').toFixed(4), 90.5);
  assert.equal(+hargaLikuidasi(100, 10, 'short').toFixed(4), 109.5);
});

test('peta likuidasi: posisi terlikuidasi hilang, sisanya masuk bin yang benar', () => {
  const jam = [
    { t: 0, oi: 1000, porsiLong: 0.5, h: 100, l: 100, c: 100 },
    { t: 1, oi: 2000, porsiLong: 0.5, h: 100, l: 100, c: 100 }, // +1000 dibuka di 100
    { t: 2, oi: 2000, porsiLong: 0.5, h: 101, l: 95, c: 97 }, // turun ke 95: long 25x/50x/100x (96,5 / 98,5 / 99,5) terlikuidasi
  ];
  const p = petaLikuidasi(jam, { hargaKini: 97, rentang: 0.2, jumlahBin: 40 });
  // Long yang tersisa: 5x (80,5) dan 10x (90,5) → 500 × (0,1 + 0,3) = 200
  assert.equal(Math.round(p.totalLong), 200);
  // Short 100x (100,5) tersentuh high 101; 50x (101,5), 25x (103,5), 10x (109,5) tersisa; 5x (119,5) di luar rentang.
  assert.equal(Math.round(p.totalShort), Math.round(500 * (0.2 + 0.25 + 0.3)));
  assert.ok(p.klasterLong.bawah <= 90.5 && p.klasterLong.atas > 90.5);
  // kumulatif long bertambah menjauhi harga
  const kum = p.bin.filter((b) => b.atas <= 97).map((b) => b.kumLong);
  assert.ok(kum.every((v, i) => i === 0 || v <= kum[i - 1]));
});

test('arah transfer dari label', () => {
  assert.equal(arahTransfer(null, { jenis: 'bursa' }), 'masuk-bursa');
  assert.equal(arahTransfer({ jenis: 'bursa' }, null), 'keluar-bursa');
  assert.equal(arahTransfer({ jenis: 'bursa' }, { jenis: 'bursa' }), 'antar-bursa');
  assert.equal(arahTransfer({ jenis: 'nol' }, null), 'cetak');
  assert.equal(arahTransfer(null, null), 'dompet');
  assert.equal(label('0x28C6c06298d514Db089934071355E5743bf21d60').nama, 'Binance'); // tidak peka huruf besar
});

test('jenis alamat', () => {
  assert.equal(jenisAlamat('bc1qm34lsc65zpw79lxes69zkqmk6ee3ewf0j77s3h'), 'btc');
  assert.equal(jenisAlamat('34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo'), 'btc');
  assert.equal(jenisAlamat('0x28C6c06298d514Db089934071355E5743bf21d60'), 'evm');
  assert.equal(jenisAlamat('0x123'), null);
  assert.equal(jenisAlamat('halo'), null);
});

test('isi dompet: token bernilai diurut, spam & tanpa harga hanya dihitung', () => {
  const tok = (symbol, value, decimals, exchange_rate, reputation = 'ok') => ({ value, token: { symbol, name: symbol, decimals, exchange_rate, reputation } });
  const h = uraiIsiToken([
    tok('LINK', '8412000000000000000000000', '18', '14.22'), // 8,412 jt LINK
    tok('SHIB', '39270000000000000000000000000000', '18', '0.00000595'),
    tok('SPAM', '5000000000000000000000000000', '18', '0.0000001'), // $500 → di bawah batas
    tok('AIRDROP', '1000', '0', null), // tanpa harga
    tok('PALSU', '1000000000000000000000', '18', '99', 'scam'),
  ]);
  assert.deepEqual(h.token.map((t) => t.aset), ['SHIB', 'LINK']);
  assert.ok(Math.abs(h.token[1].jumlah - 8.412e6) < 1e-3);
  assert.equal(h.lainnya, 3);
  assert.deepEqual(uraiIsiToken(null), { token: [], lainnya: 0 });
});

test('ringkasan posisi whale per koin: arah bersih dan harga masuk tertimbang nilai', () => {
  const p = (koin, sisi, nilai, masuk, leverage = 5, pnl = 0) => ({ koin, sisi, nilai, masuk, leverage, pnl });
  const r = ringkasPosisi([p('BTC', 'short', 300, 80000), p('BTC', 'short', 100, 84000), p('BTC', 'long', 100, 70000, 10, 50)]).get('BTC');
  assert.deepEqual([r.long, r.short, r.net, r.nLong, r.nShort], [100, 400, -300, 1, 2]);
  assert.equal(r.masukShort, (300 * 80000 + 100 * 84000) / 400); // 81.000
  assert.equal(r.masukLong, 70000);
  assert.equal(r.leverage, (400 * 5 + 100 * 10) / 500);
  assert.equal(r.pnl, 50);
});

test('riwayat dompet: transaksi debu < $10 disembunyikan, yang tanpa harga tetap tampil', () => {
  const r = saringDebu([{ nilaiUsd: 0 }, { nilaiUsd: 7.2 }, { nilaiUsd: 66_000_000 }, { nilaiUsd: null }, { nilaiUsd: 10 }]);
  assert.deepEqual(r.transaksi.map((t) => t.nilaiUsd), [66_000_000, null, 10]);
  assert.equal(r.debuDisembunyikan, 2);
});

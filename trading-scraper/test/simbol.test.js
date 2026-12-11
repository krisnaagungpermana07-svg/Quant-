import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buatId, urai, normalKodeIdx, normalPasangan } from '../src/simbol.js';

test('kode saham IDX dinormalkan', () => {
  assert.equal(normalKodeIdx('bbca'), 'BBCA');
  assert.equal(normalKodeIdx(' BBCA.JK '), 'BBCA');
  assert.equal(normalKodeIdx('ihsg'), '^JKSE');
  assert.equal(normalKodeIdx('LQ45'), '^JKLQ45');
  assert.equal(normalKodeIdx('BBC'), null);
  assert.equal(normalKodeIdx('BBCA; rm -rf'), null);
});

test('pasangan kripto dinormalkan, default IDR', () => {
  assert.equal(normalPasangan('BTC'), 'btcidr');
  assert.equal(normalPasangan('btc/idr'), 'btcidr');
  assert.equal(normalPasangan('ETH_USDT'), 'ethusdt');
  assert.equal(normalPasangan('usdt'), 'usdtidr');
  assert.equal(normalPasangan(''), null);
});

test('id diurai jadi info sumber', () => {
  assert.equal(buatId('idx', 'tlkm'), 'idx:TLKM');
  assert.equal(buatId('kripto', 'sol'), 'kripto:solidr');
  assert.equal(buatId('forex', 'usd'), null);

  const s = urai('idx:BBCA');
  assert.equal(s.yahoo, 'BBCA.JK');
  assert.equal(s.indeks, false);
  const i = urai('idx:^JKSE');
  assert.equal(i.yahoo, '^JKSE');
  assert.equal(i.label, 'IHSG');
  const k = urai('kripto:ethusdt');
  assert.deepEqual([k.dasar, k.kutip, k.label, k.mataUang], ['eth', 'usdt', 'ETH/USDT', 'USDT']);
  assert.equal(urai('saham:BBCA'), null);
});

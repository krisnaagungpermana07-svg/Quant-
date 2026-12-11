import { test } from 'node:test';
import assert from 'node:assert/strict';
import { screenerIdx, spark } from '../src/yahoo.js';
import { screener as screenerSaham } from '../src/saham.js';

function respons(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}
function autentikasi(url) {
  if (url.includes('fc.yahoo.com')) return new Response('', { status: 302, headers: { 'Set-Cookie': 'A=test; Path=/;' } });
  if (url.includes('getcrumb')) return new Response('crumb-test');
}

test('Yahoo: 500 saham diambil dalam dua halaman 250 tanpa duplikat', async (t) => {
  const halaman = [];
  t.mock.method(globalThis, 'fetch', async (url, opsi) => {
    const auth = autentikasi(String(url));
    if (auth) return auth;
    const b = JSON.parse(opsi.body);
    halaman.push([b.offset, b.size]);
    return respons({ finance: { result: [{ total: 950, quotes: Array.from({ length: b.size }, (_, i) => ({ symbol: `S${b.offset+i}.JK` })) }] } });
  });
  const saham = await screenerIdx();
  assert.deepEqual(halaman, [[0,250],[250,250]]);
  assert.equal(saham.length, 500);
  assert.equal(new Set(saham.map((s) => s.symbol)).size, 500);
  assert.equal(saham.at(-1).symbol, 'S499.JK');
});

test('Yahoo: kegagalan halaman kedua tidak menghasilkan daftar 250 yang tampak lengkap', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url, opsi) => {
    const auth = autentikasi(String(url));
    if (auth) return auth;
    const b = JSON.parse(opsi.body);
    if (b.offset) return respons({}, 503);
    return respons({ finance: { result: [{ quotes: Array.from({ length: 250 }, (_, i) => ({ symbol: `S${i}.JK` })) }] } });
  });
  await assert.rejects(screenerIdx(), /HTTP 503/);
});

test('Yahoo: overlap halaman tidak menduplikasi saham atau mengurangi target 500', async (t) => {
  const halaman = [];
  t.mock.method(globalThis, 'fetch', async (url, opsi) => {
    const auth = autentikasi(String(url));
    if (auth) return auth;
    const b = JSON.parse(opsi.body);
    halaman.push([b.offset,b.size]);
    return respons({ finance: { result: [{ total:950,quotes:Array.from({length:b.size},(_,i)=>({symbol:`S${b.offset === 250 && i === 0 ? 249 : b.offset+i}.JK`})) }] } });
  });
  const saham = await screenerIdx();
  assert.equal(saham.length,500);
  assert.equal(new Set(saham.map(s=>s.symbol)).size,500);
  assert.deepEqual(halaman,[[0,250],[250,250],[500,1]]);
});

test('Yahoo: berhenti saat semua emiten sumber sudah diambil', async (t) => {
  const halaman = [];
  t.mock.method(globalThis, 'fetch', async (url, opsi) => {
    const auth = autentikasi(String(url));
    if (auth) return auth;
    const b = JSON.parse(opsi.body);
    halaman.push(b.offset);
    return respons({ finance: { result: [{ total: 280, quotes: Array.from({ length: Math.min(b.size,280-b.offset) }, (_, i) => ({ symbol: `S${b.offset+i}.JK` })) }] } });
  });
  assert.equal((await screenerIdx()).length, 280);
  assert.deepEqual(halaman,[0,250]);
});

test('Yahoo spark: seluruh batch digabung dan batch gagal tidak disembunyikan', async (t) => {
  const simbol = Array.from({ length: 45 }, (_,i) => `S${i}.JK`);
  const jumlah = [];
  t.mock.method(globalThis,'fetch',async (url) => {
    const batch = new URL(url).searchParams.get('symbols').split(',');
    jumlah.push(batch.length);
    return respons({spark:{result:batch.map(symbol=>({symbol,response:[{indicators:{quote:[{close:[100,null,110]}]}}]}))}});
  });
  const data = await spark(simbol);
  assert.equal(data.size,45);
  assert.deepEqual(jumlah,[20,20,5]);
  assert.deepEqual(data.get('S44.JK'),[100,110]);
  t.mock.method(globalThis,'fetch',async ()=>respons({},503));
  await assert.rejects(spark(simbol),/HTTP 503/);
});

test('screener saham: 500 emiten, tanggal jadwal Top Pick terisi, dan { segar: true } memuat ulang', async (t) => {
  let panggilan = 0;
  t.mock.method(globalThis, 'fetch', async (url, opsi) => {
    const u = String(url);
    const auth = autentikasi(u);
    if (auth) return auth;
    if (u.includes('/screener')) {
      const b = JSON.parse(opsi.body);
      if (b.offset === 0) panggilan++;
      return respons({
        finance: {
          result: [{
            total: 900,
            quotes: Array.from({ length: b.size }, (_, i) => ({
              symbol: `S${b.offset + i}.JK`,
              regularMarketPrice: 1000 + panggilan,
              regularMarketTime: 1792746000, // 2026-10-23 WIB
              fiftyDayAverage: 900,
              twoHundredDayAverage: 800,
              fiftyTwoWeekHigh: 1020,
              regularMarketChangePercent: 2,
              regularMarketVolume: 2_000_000,
              averageDailyVolume3Month: 1_000_000,
            })),
          }],
        },
      });
    }
    const batch = new URL(u).searchParams.get('symbols').split(',');
    return respons({ spark: { result: batch.map((symbol) => ({ symbol, response: [{ indicators: { quote: [{ close: Array.from({ length: 70 }, (_, i) => 900 + i * 2) }] } }] })) } });
  });
  const d1 = await screenerSaham({ segar: true });
  assert.equal(d1.baris.length, 500);
  assert.equal(d1.topPick[0].tanggalData, '2026-10-23');
  assert.equal(d1.topPick[0].strategiEksekusi.hariCek, '2026-11-06');
  const d2 = await screenerSaham(); // dari cache
  assert.equal(panggilan, 1);
  assert.equal(d2.baris[0].harga, 1001);
  const d3 = await screenerSaham({ segar: true }); // paksa muat ulang
  assert.equal(panggilan, 2);
  assert.equal(d3.baris[0].harga, 1002);
});

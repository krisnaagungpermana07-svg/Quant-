import { test } from 'node:test';
import assert from 'node:assert/strict';
import { uraiRss, nilaiSentimen, dekode } from '../src/berita.js';
import { keCsv, waktuWib } from '../src/csv.js';

// Potongan asli RSS Google News (disingkat).
const RSS = `<?xml version="1.0"?><rss><channel>
<item><title>Outflow asing sepanjang pekan, saham BUMN terus dominasi top sell - IDNFinancials</title><link>https://news.google.com/rss/articles/abc?oc=5</link><pubDate>Fri, 25 Sep 2026 17:00:00 GMT</pubDate><description>&lt;a href="x"&gt;y&lt;/a&gt;</description><source url="https://www.idnfinancials.com">IDNFinancials</source></item>
<item><title>Laba BBCA naik 12%, dividen jumbo &amp; rekor baru - Kontan</title><link>https://news.google.com/rss/articles/def</link><pubDate>Sat, 26 Sep 2026 02:00:00 GMT</pubDate><source url="https://kontan.co.id">Kontan</source></item>
</channel></rss>`;

test('RSS diurai dan akhiran sumber dibuang dari judul', () => {
  const b = uraiRss(RSS);
  assert.equal(b.length, 2);
  assert.equal(b[0].judul, 'Outflow asing sepanjang pekan, saham BUMN terus dominasi top sell');
  assert.equal(b[0].sumber, 'IDNFinancials');
  assert.equal(b[0].tautan, 'https://news.google.com/rss/articles/abc?oc=5');
  assert.equal(b[0].waktu, Date.UTC(2026, 8, 25, 17));
  assert.equal(b[1].judul, 'Laba BBCA naik 12%, dividen jumbo & rekor baru');
});

test('dekode entitas', () => {
  assert.equal(dekode('A &amp; B &#39;x&#39; &#x2013; <![CDATA[c]]>'), "A & B 'x' – c");
});

test('sentimen kata kunci', () => {
  assert.equal(nilaiSentimen('Outflow asing sepanjang pekan, saham BUMN terus dominasi top sell').label, 'negatif');
  assert.equal(nilaiSentimen('Laba BBCA naik 12%, dividen jumbo & rekor baru').label, 'positif');
  assert.equal(nilaiSentimen('RUPS BBCA digelar pekan depan').label, 'netral');
  // kata utuh saja: "kenaikan" dihitung, "naikkan" dan "Arab" tidak memicu "naik"/"ara"/"arb"
  assert.equal(nilaiSentimen('Pemerintah naikkan tarif ekspor ke Arab').label, 'netral');
  assert.deepEqual(nilaiSentimen('Saham GOTO kena ARB').kata, ['arb']);
});

test('CSV candle memakai waktu WIB', () => {
  assert.equal(waktuWib(Date.UTC(2026, 8, 25, 2, 0) / 1000, true), '2026-09-25 09:00');
  assert.equal(waktuWib(Date.UTC(2026, 8, 25, 20, 0) / 1000, false), '2026-09-26');
  const csv = keCsv({
    bar: [{ t: Date.UTC(2026, 8, 25, 2) / 1000, o: 6225, h: 6275, l: 6200, c: 6250, v: 89447400 }],
    sma20: [null], sma50: [null], sma100: [null], sma200: [6100], rsi14: [55.5566], intraday: false, mataUang: 'IDR',
  });
  assert.equal(csv, 'waktu_wib,open,high,low,close,volume,sma20,sma50,sma100,sma200,rsi14,mata_uang\r\n2026-09-25,6225,6275,6200,6250,89447400,,,,6100,55.56,IDR\r\n');
});

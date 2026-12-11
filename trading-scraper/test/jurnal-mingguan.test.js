import { test } from 'node:test';
import assert from 'node:assert/strict';
import { indikatorSaham, rencanaDi, langkahPosisi, posisiBaru, GAYA_TAHAN, pilihTopPick, UJI_TOP_PICK } from '../src/mingguan.js';
import { nilaiIdx } from '../src/skor.js';

test('rencanaDi menghitung sinyal 5 jurnal, tp1ScaleOut, hargaBe, dan pilihTopPick memilih 2 terbaik', () => {
  const bar = Array.from({ length: 220 }, (_, i) => {
    const c = 1000 + i * 5;
    return { t: 1700000000 + i * 86400, o: c - 5, h: c + 10, l: c - 10, c, v: i === 219 ? 50_000_000 : 25_000_000 };
  });
  const ind = indikatorSaham(bar);
  const r = rencanaDi(bar, ind, 219, []);
  assert.ok(r);
  assert.ok(r.tp1ScaleOut > r.harga);
  assert.ok(r.hargaBe > r.harga);
  assert.ok(r.jurnal.jmlFilter >= 3);
  assert.ok(Array.isArray(r.jurnal.pendekatan));

  const top2 = pilihTopPick([{ kode: 'BBCA', nama: 'BCA', ...r }, { kode: 'BMRI', nama: 'Mandiri', ...r, skor: r.skor - 2 }], 2);
  assert.equal(top2.length, 2);
  assert.equal(top2[0].kode, 'BBCA');
  assert.ok(top2[0].strategiEksekusi.langkah.length >= 3);
});

test('pilihTopPick: tanpa prioritas Sniper — urut skor + bonus 4 filter + dekat puncak 52W, hindari paling bawah', () => {
  const dasar = { harga: 1000, sl: 940, atrPct: 3, rr: 2, sinyal: [], status: 'pantau' };
  const baris = [
    { kode: 'SNIP', ...dasar, skor: 75, pendekatan: ['sniper'], jurnal: { jmlFilter: 3, dekat52w: false } },
    { kode: 'TINGGI', ...dasar, skor: 80, pendekatan: [], jurnal: { jmlFilter: 3, dekat52w: false } },
    { kode: 'JURNAL', ...dasar, skor: 70, pendekatan: [], jurnal: { jmlFilter: 4, dekat52w: true } }, // 70 + 20 + 15
    { kode: 'HINDAR', ...dasar, skor: 95, status: 'hindari', pendekatan: ['sniper'], jurnal: { jmlFilter: 4, dekat52w: true } },
  ];
  const urut = pilihTopPick(baris, 4).map((b) => b.kode);
  assert.deepEqual(urut, ['JURNAL', 'TINGGI', 'SNIP', 'HINDAR']);
});

test('pilihTopPick: strategi eksekusi gaya Tahan (trailing 3 ATR) dengan statistik uji mundur, tanpa scale-out', () => {
  const b = { kode: 'AAAA', harga: 1000, sl: 940, atrPct: 3, skor: 72, status: 'beli', tp1: 1060, tp2: 1120, tanggalData: '2026-10-23', jurnal: { jmlFilter: 4, dekat52w: true } };
  const [lomba] = pilihTopPick([b], 1, UJI_TOP_PICK.lomba);
  const [scr] = pilihTopPick([b], 1);
  assert.equal(scr.strategiEksekusi.winRateHistoris, UJI_TOP_PICK.screener.winRateHistoris);
  assert.equal(lomba.strategiEksekusi.pfHistoris, UJI_TOP_PICK.lomba.pfHistoris);
  const teks = scr.strategiEksekusi.langkah.join(' ');
  assert.doesNotMatch(teks, /scale-out|BEP/i);
  assert.match(teks, /3 ATR/);
  assert.equal(scr.strategiEksekusi.jarakTrailing, 90); // 3 × ATR (3% × 1000)
  assert.equal(scr.strategiEksekusi.hariCek, '2026-11-06'); // hari bursa ke-10 bila beli Senin 26 Okt
  assert.equal(scr.strategiEksekusi.hariBatas, '2026-12-04');

  const [lombaBatas] = pilihTopPick([b], 1, UJI_TOP_PICK.lomba, { selesai: '2026-11-18' });
  assert.equal(lombaBatas.strategiEksekusi.hariBatas, '2026-11-18');
  assert.equal(lombaBatas.strategiEksekusi.wajibJualAkhirLomba, true);
  assert.match(lombaBatas.strategiEksekusi.langkah.at(-1), /Realized Value/i);
});

test('nilaiIdx: overbought tidak lagi membatalkan Kandidat, downtrend/illikuid tetap membatalkan', () => {
  const tutup = Array.from({ length: 130 }, (_, i) => 1000 + i * 8);
  const dasar = { harga: tutup.at(-1), ma50: 1700, ma200: 1400, tinggi52: tutup.at(-1), ubah1h: 2, volRasio: 2.5, r1mg: 4, r1b: 12, r3b: 25, nilaiTransaksi: 50e9, tutup, ihsgR1b: 1, ihsgR3b: 2 };
  const ob = nilaiIdx({ ...dasar, rsi: 80 });
  assert.ok(ob.sinyal.some((s) => s.kode === 'overbought'));
  assert.ok(ob.skor >= 70, `skor ${ob.skor}`);
  assert.equal(ob.status, 'kandidat');
  const ill = nilaiIdx({ ...dasar, rsi: 60, nilaiTransaksi: 1e9 });
  assert.ok(ill.skor >= 70, `skor ${ill.skor}`);
  assert.notEqual(ill.status, 'kandidat');
});

test('langkahPosisi dengan gaya scaleout menaikkan stop ke harga modal saat TP1 tersentuh', () => {
  const r = { harga: 1000, sl: 940, tp1: 1080, tp1ScaleOut: 1040, atrPct: 3 };
  const p = posisiBaru(1000, r);
  const h1 = langkahPosisi(p, { o: 1000, h: 1050, l: 995, c: 1045 }, { hariMasuk: true, aturan: GAYA_TAHAN.scaleout });
  assert.equal(h1, null);
  assert.equal(p.sudahTp1, true);
  assert.ok(p.stop >= 1005);
});

test('nilaiIdx menghasilkan tag pendekatan jurnal, rencana harga (sl, tp1ScaleOut, tp2), dan penalti lari', () => {
  const tutup = Array.from({ length: 65 }, (_, i) => 1000 + i * 6 + (i % 3 === 0 ? -4 : 2));
  const hasil = nilaiIdx({
    harga: tutup.at(-1),
    ma50: 1180,
    ma200: 1050,
    tinggi52: tutup.at(-1) * 1.02,
    ubah1h: 2.2,
    volRasio: 1.6,
    rsi: 58,
    r1mg: 3.5,
    r1b: 9.5,
    r3b: 18,
    per: 12,
    pbv: 1.4,
    eps: 120,
    divYield: 4,
    nilaiTransaksi: 25e9,
    tutup,
    ihsgR1b: 1.2,
    ihsgR3b: 3.0,
  });
  assert.ok(Array.isArray(hasil.pendekatan));
  assert.ok(hasil.pendekatan.includes('sniper') || hasil.pendekatan.includes('trend_rider'));
  assert.ok(hasil.sl < tutup.at(-1));
  assert.ok(hasil.tp1ScaleOut > tutup.at(-1));
  assert.ok(hasil.tp2 > hasil.tp1ScaleOut);

  const hasilLari = nilaiIdx({
    harga: 1500,
    ma50: 1200,
    ma200: 1000,
    tinggi52: 1520,
    ubah1h: 5,
    volRasio: 1.5,
    rsi: 70,
    r1mg: 14,
    r1b: 20,
    r3b: 30,
    nilaiTransaksi: 20e9,
    tutup,
  });
  assert.ok(hasilLari.sinyal.some((s) => s.kode === 'lari' && s.bobot < 0));
});

test('nilaiIdx dan rencanaDi mendeteksi pola Bottom Reversal (MA5/10 Golden Cross + Reclaim MA20 + MACD Histogram naik 4 hari)', () => {
  // Simulasi penurunan 45 hari dari 200 ke 124, lalu pantulan dasar ke 140 (mirip SCMA/AISA)
  const tutup = [
    ...Array.from({ length: 45 }, (_, i) => Math.round(200 - i * 1.7)),
    125, 123, 121, 124, 128, 134, 140,
  ];
  const bar = tutup.map((c, i) => ({
    t: 1700000000 + i * 86400,
    o: i > 0 ? tutup[i - 1] : c,
    h: c + 3,
    l: c - 2,
    c,
    v: 80_000_000,
  }));
  const h = nilaiIdx({
    harga: 142,
    ma50: 165,
    ma200: 210,
    tinggi52: 260,
    ubah1h: 4.4,
    volRasio: 1.4,
    rsi: 46,
    r1mg: 8,
    r1b: -15,
    r3b: -22,
    per: 8.6,
    pbv: 1.36,
    eps: 16.5,
    divYield: 7,
    nilaiTransaksi: 9e9,
    tutup,
  });
  assert.ok(h.pendekatan.includes('bottom_reversal'), `pendekatan: ${JSON.stringify(h.pendekatan)}`);
  assert.ok(h.sinyal.some((s) => s.kode === 'bottom-reversal'));
  assert.ok(!h.sinyal.some((s) => s.kode === 'downtrend'));
  assert.equal(h.status, 'kandidat');

  const ind = indikatorSaham(bar);
  const r = rencanaDi(bar, ind, bar.length - 1, []);
  assert.ok(r);
  assert.equal(r.setup, 'bottom_reversal');
  assert.ok(r.pendekatan.includes('bottom_reversal'));
  assert.notEqual(r.status, 'hindari');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  KATALOG_INDIKATOR,
  PRESET_INDIKATOR,
  heikinAshi,
  bollingerBands,
  qvwapBands,
  supertrend,
  parabolicSar,
  ichimoku,
  strukturPasar,
  deteksiWyckoff,
  hitungVolumeProfile,
  aliranSlipstream,
  stochRsi,
  cmfSeri,
  obvSeri,
  adxDmi,
  hitungSemuaIndikatorPro,
} from '../public/indikator-pro.js';

function buatDeretSiklus(n = 220) {
  // Mensimulasikan siklus lengkap: penurunan -> fase akumulasi sideways (bar 45..95) -> spring & breakout SOS -> markup -> distribusi -> pullback
  const bar = [];
  const awalTs = Date.UTC(2026, 0, 2) / 1000;
  let c = 6800;
  for (let i = 0; i < n; i++) {
    let target;
    let vol = 50_000_000;
    if (i < 45) {
      target = 6800 - i * 28 + Math.sin(i * 0.7) * 60;
      vol = 55_000_000;
    } else if (i < 95) {
      // Kotak akumulasi sekitar 5500 - 5850, dengan Spring (sapuan bawah) di i === 72
      if (i === 72) {
        target = 5410; // sapuan likuiditas bawah lalu ditarik naik
        vol = 120_000_000;
      } else {
        target = 5675 + Math.sin(i * 0.65) * 145;
        vol = target > c ? 85_000_000 : 38_000_000; // volume hijau lebih tebal
      }
    } else if (i < 145) {
      // Breakout SOS & Markup ke 6900
      target = 5850 + (i - 95) * 22 + Math.sin(i * 0.5) * 85;
      vol = i < 102 ? 140_000_000 : 75_000_000;
    } else {
      // Koreksi & ayunan struktur
      target = 6900 - (i - 145) * 12 + Math.sin(i * 0.45) * 160;
      vol = 60_000_000;
    }
    const o = i === 72 ? 5540 : +(c + (Math.cos(i) * 20)).toFixed(0);
    c = Math.max(500, Math.round(target));
    const h = Math.max(o, c) + (i === 72 ? 120 : 65);
    const l = Math.min(o, c) - (i === 72 ? 130 : 55);
    if (i === 72) c = 5610; // close kembali kuat di dalam kotak setelah spring!
    bar.push({ t: awalTs + i * 86400, o, h, l, c, v: vol });
  }
  return bar;
}

test('KATALOG_INDIKATOR & PRESET_INDIKATOR menyediakan minimal 18 indikator berkategori + preset Arthara', () => {
  assert.ok(Array.isArray(KATALOG_INDIKATOR));
  assert.ok(KATALOG_INDIKATOR.length >= 18);
  assert.ok(PRESET_INDIKATOR.arthara);
  assert.equal(PRESET_INDIKATOR.arthara.opsi.strukturPasar, true);
  assert.equal(PRESET_INDIKATOR.arthara.opsi.wyckoff, true);
  assert.equal(PRESET_INDIKATOR.arthara.opsi.qvwap, true);
  assert.equal(PRESET_INDIKATOR.arthara.opsi.volumeProfile, true);
  assert.equal(PRESET_INDIKATOR.arthara.opsi.slipstream, true);
});

test('heikinAshi, bollingerBands, qvwapBands, supertrend, parabolicSar, dan ichimoku menghasilkan seri valid', () => {
  const bar = buatDeretSiklus(180);
  const tutup = bar.map((b) => b.c);

  const ha = heikinAshi(bar);
  assert.equal(ha.length, bar.length);
  assert.ok(ha.every((b) => b.h >= Math.max(b.o, b.c) && b.l <= Math.min(b.o, b.c)));

  const bb = bollingerBands(tutup, 20, 2);
  assert.equal(bb.atas.length, bar.length);
  assert.equal(bb.atas[10], null);
  assert.ok(bb.atas[50] > bb.tengah[50] && bb.tengah[50] > bb.bawah[50]);

  const qv = qvwapBands(bar, false);
  assert.equal(qv.vwap.length, bar.length);
  const lastIdx = bar.length - 1;
  assert.ok(qv.atas2[lastIdx] >= qv.atas1[lastIdx] && qv.atas1[lastIdx] >= qv.vwap[lastIdx]);
  assert.ok(qv.vwap[lastIdx] >= qv.bawah1[lastIdx] && qv.bawah1[lastIdx] >= qv.bawah2[lastIdx]);

  const st = supertrend(bar, 10, 3);
  assert.equal(st.nilai.length, bar.length);
  assert.ok(st.arah[150] === 1 || st.arah[150] === -1);

  const psar = parabolicSar(bar);
  assert.equal(psar.nilai.length, bar.length);
  assert.ok(Number.isFinite(psar.nilai[100]));

  const ichi = ichimoku(bar);
  assert.ok(Number.isFinite(ichi.tenkan[80]) && Number.isFinite(ichi.kijun[80]));
  assert.ok(Number.isFinite(ichi.spanA[80]) && Number.isFinite(ichi.spanB[80]));
});

test('strukturPasar (SMC): mendeteksi BOS/CHoCH, zona Supply/Demand, rentang Premium/Diskon, & tabel MTF', () => {
  const bar = buatDeretSiklus(220);
  const smc = strukturPasar(bar, false);

  assert.ok(smc.garisStruktur.length >= 2, 'Harus mendeteksi garis BOS / CHoCH');
  assert.ok(smc.garisStruktur.some((g) => ['BOS', 'CHoCH', 'i-BOS', 'i-CHoCH'].includes(g.label)));
  assert.ok(smc.zona.length >= 1, 'Harus mendeteksi minimal 1 Order Block Supply/Demand');
  assert.ok(smc.rentang && smc.rentang.atas > smc.rentang.ekuilibrium && smc.rentang.ekuilibrium > smc.rentang.bawah);
  assert.ok(Array.isArray(smc.tabelMtf) && smc.tabelMtf.length >= 2);
  assert.ok(smc.keseluruhan && typeof smc.keseluruhan === 'string');

  // Pastikan garis internal i-BOS/i-CHoCH tidak pernah menduplikasi titik tembus garis BOS/CHoCH eksternal (anti-'iBBOS')
  const garisEks = smc.garisStruktur.filter((g) => !g.internal);
  const garisInt = smc.garisStruktur.filter((g) => g.internal);
  for (const ig of garisInt) {
    for (const eg of garisEks) {
      assert.ok(Math.abs(ig.idxAkhir - eg.idxAkhir) > 4, 'i-BOS tidak boleh bertumpuk pada bar tembus BOS eksternal yang sama');
    }
  }

  // Pastikan tidak ada dua zona Supply (atau dua zona Demand) yang saling tumpang tindih vertikal
  for (const jenis of ['supply', 'demand']) {
    const zJenis = smc.zona.filter((z) => z.jenis === jenis);
    for (let a = 0; a < zJenis.length; a++) {
      for (let b = a + 1; b < zJenis.length; b++) {
        const tumpang = !(zJenis[a].atas < zJenis[b].bawah || zJenis[a].bawah > zJenis[b].atas);
        assert.equal(tumpang, false, `Zona ${jenis} tidak boleh saling menimpa`);
      }
    }
  }
});

test('deteksiWyckoff: mendeteksi kotak Akumulasi/Distribusi lengkap dengan fase A/B dan penanda SOS/SOW/Sapuan', () => {
  const bar = buatDeretSiklus(220);
  const wy = deteksiWyckoff(bar);

  assert.ok(wy.kotak.length >= 1, 'Harus mendeteksi minimal 1 kotak fase Wyckoff');
  const k0 = wy.kotak[0];
  assert.ok(['Akumulasi', 'Distribusi'].includes(k0.jenis));
  assert.ok(k0.atas > k0.bawah && k0.idxAkhir > k0.idxAwal);
  assert.ok(Array.isArray(wy.penanda));
});

test('hitungVolumeProfile (VPVR): membagi volume beli/jual ke bin harga, menghitung POC serta Value Area 70%', () => {
  const bar = buatDeretSiklus(160);
  const vp = hitungVolumeProfile(bar, 24);

  assert.equal(vp.bins.length, 24);
  assert.ok(vp.poc >= vp.val && vp.poc <= vp.vah, `POC (${vp.poc}) harus di dalam Value Area [${vp.val}, ${vp.vah}]`);
  assert.ok(vp.bins.some((b) => b.adalahPoc));
});

test('aliranSlipstream & osilator sub-panel (StochRSI, CMF, OBV, ADX) menghasilkan nilai terukur', () => {
  const bar = buatDeretSiklus(180);
  const tutup = bar.map((b) => b.c);

  const slip = aliranSlipstream(bar);
  assert.equal(slip.netPct.length, bar.length);
  assert.equal(slip.trenUtama.length, bar.length);
  assert.equal(slip.institusional.length, bar.length);
  assert.ok(Array.isArray(slip.blokZona) && slip.blokZona.length >= 1);
  assert.ok(Number.isFinite(slip.ringkasan.netHariIniPct));

  const sr = stochRsi(tutup);
  assert.ok(sr.k.at(-1) >= 0 && sr.k.at(-1) <= 100);

  const cmf = cmfSeri(bar, 20);
  assert.ok(cmf.at(-1) >= -100 && cmf.at(-1) <= 100);

  const obv = obvSeri(bar);
  assert.equal(obv.nilai.length, bar.length);

  const adx = adxDmi(bar, 14);
  assert.ok(adx.adx.at(-1) >= 0 && adx.adx.at(-1) <= 100);

  const paket = hitungSemuaIndikatorPro(bar, PRESET_INDIKATOR.arthara.opsi, false);
  assert.ok(paket.qvwap && paket.smc && paket.wyckoff && paket.volumeProfile && paket.slipstream);
});

test('integrasi UI index.html, app.js, grafik-pro.js, dan app.css memuat toolbar TradingView & Smart Money Arthara', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../public/app.css', import.meta.url), 'utf8');
  const appJs = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const grafikProJs = readFileSync(new URL('../public/grafik-pro.js', import.meta.url), 'utf8');

  for (const id of [
    'id="pilih-tipe-grafik"',
    'id="tombol-modal-indikator"',
    'id="tombol-mata-semua"',
    'id="tombol-replay"',
    'id="bar-replay"',
    'id="alat-gambar"',
    'id="hud-mtf"',
    'id="pilih-rentang-cepat"',
    'id="tombol-layar-penuh"',
    'id="modal-indikator"',
  ]) {
    assert.ok(html.includes(id), `index.html harus memuat ${id}`);
  }

  for (const sel of ['.tv-toolbar', '.tv-alat-kiri', '.tv-hud-mtf', '.tv-modal-kotak', '.tv-kaki-rentang', '.tv-pil-mata', '.tv-ind-mata']) {
    assert.ok(css.includes(sel), `app.css harus mendefinisikan gaya ${sel}`);
  }

  assert.ok(appJs.includes("from './indikator-pro.js'"));
  assert.ok(appJs.includes("from './grafik-pro.js'"));
  assert.ok(appJs.includes('toggleSembunyiSatu'));
  assert.ok(appJs.includes('toggleSembunyiSemua'));
  assert.ok(grafikProJs.includes('class PenataLabel'));
  assert.ok(grafikProJs.includes('export function ikonMataSvg'));
  assert.ok(grafikProJs.includes('export class PrimitifOverlayPro'));
  assert.ok(grafikProJs.includes('export class PrimitifSlipstream'));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hitungPosisiDotPlot } from '../public/makro-grafik.js';
import {
  uraiCsvFred,
  hitungHariMenujuRapat,
  hitungGerakDanSigma,
  hitungLikuiditasNetFed,
  hitungMatriksKorelasi,
  klasifikasiKuadranEkonomi,
  hitungSkorRisikoDolar,
  translasiPortofolioBei,
  ringkasanMakro,
} from '../src/makro.js';

test('uraiCsvFred mengabaikan baris titik "." dan mengurutkan tanggal naik', () => {
  const csv = 'observation_date,DFII10\n2026-12-01,2.10\n2026-12-02,.\n2026-12-03,2.18\n';
  const r = uraiCsvFred(csv);
  assert.equal(r.length, 2);
  assert.equal(r[0].nilai, 2.1);
  assert.equal(r[1].nilai, 2.18);
});

test('hitungHariMenujuRapat menangani H-n, Hari ini, dan tanggal lewat tanpa H-negatif', () => {
  assert.equal(hitungHariMenujuRapat('2026-12-16', '2026-12-08').label, '16 Des · H-8');
  assert.equal(hitungHariMenujuRapat('2026-12-08', '2026-12-08').label, '8 Des · Hari ini');
  assert.ok(!hitungHariMenujuRapat('2026-12-01', '2026-12-08').label.includes('H--'));
});

test('hitungGerakDanSigma menghitung sigma1d terukur dan tahan terhadap deret pendek / varians nol', () => {
  const datar = Array.from({ length: 10 }, (_, i) => ({ t: 1700000000 + i * 86400, c: 100 }));
  assert.equal(hitungGerakDanSigma(datar).sigma1d, 0);
  assert.equal(hitungGerakDanSigma([{ t: 1700000000, c: 50 }]).sigma1d, 0);

  const naik = Array.from({ length: 120 }, (_, i) => ({
    t: 1700000000 + i * 86400,
    c: i === 119 ? 106 : 100 + Math.sin(i) * 0.8,
  }));
  const g = hitungGerakDanSigma(naik);
  assert.ok(g.sigma1d > 2, `Lonjakan hari terakhir harus > +2σ, dapat ${g.sigma1d}`);
  assert.ok(g.spark3m.length > 10);
});

test('hitungLikuiditasNetFed menormalkan satuan (WALCL/TGA juta, RRP miliar) ke Triliun USD secara as-of', () => {
  const walcl = Array.from({ length: 14 }, (_, i) => ({
    tanggal: `2026-09-${String(i + 1).padStart(2, '0')}`,
    t: i * 7 * 86400,
    nilai: 6_800_000 + i * 25_000,
  }));
  const tga = Array.from({ length: 14 }, (_, i) => ({
    tanggal: `2026-09-${String(i + 1).padStart(2, '0')}`,
    t: i * 7 * 86400,
    nilai: 750_000,
  }));
  const rrp = Array.from({ length: 30 }, (_, i) => ({
    tanggal: `2026-09-${String(i + 1).padStart(2, '0')}`,
    t: i * 3 * 86400,
    nilai: 300,
  }));
  const liq = hitungLikuiditasNetFed(walcl, tga, rrp);
  assert.ok(liq.terakhirTriliun > 5.5 && liq.terakhirTriliun < 6.5);
  assert.equal(liq.status, 'Melonggar');
});

test('hitungMatriksKorelasi menghasilkan matriks simetris [-1, 1] dan aman pada varians nol', () => {
  const a = Array.from({ length: 70 }, (_, i) => ({ t: i * 86400, c: 100 + Math.sin(i * 0.5) * 6 }));
  const b = Array.from({ length: 70 }, (_, i) => ({ t: i * 86400, c: 100 - Math.sin(i * 0.5) * 6 }));
  const datar = Array.from({ length: 70 }, (_, i) => ({ t: i * 86400, c: 50 }));
  const m = hitungMatriksKorelasi({ IHSG: a, DXY: b, DATAR: datar }, 60);
  assert.equal(m.matriks[0][0], 1);
  assert.ok(m.matriks[0][1] < -0.95, `Korelasi berlawanan harus < -0,95, dapat ${m.matriks[0][1]}`);
  assert.equal(m.matriks[0][2], 0);
});

test('klasifikasiKuadranEkonomi memetakan Quad 1..4 dan menghitung bobot pembeli ekspor Indonesia', () => {
  const hasil = klasifikasiKuadranEkonomi([
    { kode: 'ID', nama: 'Indonesia', deltaPdbBp: 29, deltaInflasiBp: -8, pangsaEksporRiPct: 0 },
    { kode: 'CN', nama: 'Tiongkok', deltaPdbBp: 15, deltaInflasiBp: -20, pangsaEksporRiPct: 23 },
    { kode: 'US', nama: 'Amerika Serikat', deltaPdbBp: 40, deltaInflasiBp: 25, pangsaEksporRiPct: 11 },
    { kode: 'TH', nama: 'Thailand', deltaPdbBp: -80, deltaInflasiBp: 50, pangsaEksporRiPct: 2 },
    { kode: 'MY', nama: 'Malaysia', deltaPdbBp: -30, deltaInflasiBp: -15, pangsaEksporRiPct: 4 },
  ]);
  assert.equal(hasil.perQuad[1].length, 2);
  assert.equal(hasil.perQuad[2].length, 1);
  assert.equal(hasil.perQuad[3].length, 1);
  assert.equal(hasil.perQuad[4].length, 1);
  assert.equal(hasil.eksporRi.dampakIndonesia, 'Mendukung');
});

test('hitungSkorRisikoDolar menghitung jumlah indikator yang menekan (X/7)', () => {
  const r = hitungSkorRisikoDolar([
    { id: 'DOLARLUAS', nama: 'Dolar luas', terakhir: 124.59, ubah1m: 2.6, menekan: true },
    { id: 'REAL10Y', nama: 'Imbal hasil riil 10Y AS', terakhir: 2.35, ubah1m: 26, menekan: true },
    { id: 'VIX', nama: 'VIX', terakhir: 23.25, ubah1m: 3.1, menekan: true },
    { id: 'MOVE', nama: 'MOVE', terakhir: 94.25, ubah1m: 1.5, menekan: false },
    { id: 'HYOAS', nama: 'Selisih high-yield AS', terakhir: 3.55, ubah1m: 23, menekan: true },
    { id: 'EMOAS', nama: 'Selisih korporasi EM', terakhir: 1.9, ubah1m: 4, menekan: false },
    { id: 'NFCI', nama: 'NFCI Chicago Fed', terakhir: -0.41, ubah1m: 0.06, menekan: false },
  ]);
  assert.equal(r.menekanCount, 4);
  assert.equal(r.total, 7);
  assert.equal(r.status, 'Menekan');
});

test('translasiPortofolioBei menghasilkan 11 sektor BEI dan mengaktifkan pengaman Cash >= 60% saat IHSG di bawah SMA50 & SMA200', () => {
  const bullMakroBearIhsg = translasiPortofolioBei({
    eksporRi: { deltaPdbTertimbangBp: 35, porsiEksporMelajuPct: 82, dampakIndonesia: 'Mendukung' },
    risikoDolar: { menekanCount: 1, total: 7 },
    jalurFed: { perubahan12mBp: -50 },
    selisihSbnUstBp: 260,
    sukuBungaRiilBi: 3.1,
    likuiditasFed: { ubah12mPct: 3.2, status: 'Melonggar' },
    komoditas: { skorTotRi: 1.4, emasSigma: 0.5, brentHarga: 78, batubaraNaik: true, cpoNaik: true, logamNaik: true },
    ihsgTeknis: { diAtasSma50: false, diAtasSma200: false },
  });
  assert.equal(bullMakroBearIhsg.sektor.length, 11);
  assert.equal(bullMakroBearIhsg.cashGateAktif, true);
  assert.ok(bullMakroBearIhsg.porsiCashPct.min >= 60, 'Cash minimum wajib >= 60% saat Cash Gate IHSG terkunci');
  assert.ok(bullMakroBearIhsg.catatanCashGate.length > 15);
});

test('ringkasanMakro tetap mengembalikan data lengkap 10 sub-tab saat Yahoo dan FRED gagal total (offline fallback)', async () => {
  const data = await ringkasanMakro({
    segar: true,
    fetcherYahoo: async () => {
      throw new Error('Jaringan putus');
    },
    fetcherFred: async () => {
      throw new Error('FRED timeout');
    },
  });
  assert.equal(data.statusSumber, 'acuan');
  assert.ok(data.bankSentral.length >= 10);
  assert.equal(data.pasarSekilas.length, 14);
  assert.equal(data.risikoDolar.item.length, 7);
  assert.ok(data.kuadran.negaraBerkuadran.length >= 15);
  assert.equal(data.kompasBei.sektor.length, 11);
  assert.ok(data.kalender.length >= 12);
});

test('hitungPosisiDotPlot menjepit pencilan ekstrem (mis. Turki 30,1%) di tepi kanan dengan bendera terpotongKanan', () => {
  const normal = hitungPosisiDotPlot(3.0, -1, 8);
  assert.equal(normal.terpotongKanan, false);
  assert.ok(normal.rasio > 0.4 && normal.rasio < 0.5);

  const turki = hitungPosisiDotPlot(30.1, -1, 8);
  assert.equal(turki.rasio, 1);
  assert.equal(turki.terpotongKanan, true);

  const sumber = readFileSync(new URL('../public/makro-grafik.js', import.meta.url), 'utf8');
  assert.equal(sumber.includes('innerHTML'), false, 'makro-grafik.js dilarang memakai innerHTML');
});

test('integrasi UI: index.html, app.js, makro.js, dan app.css memasang tab Makro dengan 10 sub-tab lengkap', async () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const appJs = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const makroJs = readFileSync(new URL('../public/makro.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../public/app.css', import.meta.url), 'utf8');

  assert.ok(html.includes('data-tampilan="makro"'), 'Tombol nav Makro harus ada di header');
  assert.ok(html.includes('id="makro"'), 'Kontainer #makro harus ada di index.html');
  assert.ok(appJs.includes("makro: () => import('./makro.js')"), 'app.js harus memuat malas makro.js');
  assert.equal(makroJs.includes('inner' + 'HTML'), false, 'makro.js dilarang memakai innerHTML');

  for (const sub of [
    'ringkasan',
    'suku-bunga',
    'pasar',
    'ekonomi',
    'komoditas',
    'perdagangan',
    'lintas-aset',
    'fiskal-risiko',
    'likuiditas',
    'kalender',
  ]) {
    assert.ok(makroJs.includes(`'${sub}'`), `makro.js harus memiliki sub-tab ${sub}`);
  }

  for (const kelas of ['.mk-nav-baris', '.mk-grid-cb', '.mk-grid-sekilas', '.mk-kompas-bei', '.mk-quad-layout']) {
    assert.ok(css.includes(kelas), `app.css harus mendefinisikan gaya ${kelas}`);
  }
});

test('tinjauan akhir: pengali rasio Tembaga/Emas x1000, penyaringan rapat FOMC lewat tanggal, dan deep-link history.replaceState', async () => {
  // 1. Buat bar sintetis Tembaga (~5.5) dan Emas (~3800) -> rasio x1000 harus ~1.45 (bukan ~0.0014)
  const palsuYahoo = async (simbol) => {
    const nilai = simbol === 'HG=F' ? 5.5 : simbol === 'GC=F' ? 3800 : 100;
    return Array.from({ length: 30 }, (_, i) => ({
      t: 1765000000 + i * 86400,
      o: nilai,
      h: nilai,
      l: nilai,
      c: nilai * (1 + i * 0.001),
      v: 1000,
    }));
  };
  const data = await ringkasanMakro({
    segar: true,
    hariIni: '2026-12-10',
    fetcherYahoo: palsuYahoo,
    fetcherFred: async () => [],
  });

  const cuAu = data.lintasAset.rasioSiklus.find((r) => r.id === 'CU_AU');
  assert.ok(cuAu && cuAu.terakhir > 1.0 && cuAu.terakhir < 3.0, `Rasio CU_AU (x1000) harus ~1.45, dapat ${cuAu?.terakhir}`);

  // 2. Pada tanggal 2026-12-10, rapat FOMC 2026-12-09 sudah lewat sehingga keputusanBerikut harus >= 2026-12-10
  assert.ok(data.jalurFed.rapat[0].tanggal >= '2026-12-10', `Rapat FOMC berikutnya tidak boleh di masa lalu: ${data.jalurFed.rapat[0].tanggal}`);

  // 3. makro.js harus memakai history.replaceState (tanpa location.replace yang memicu lompatan scroll)
  const makroJs = readFileSync(new URL('../public/makro.js', import.meta.url), 'utf8');
  assert.ok(makroJs.includes('history.replaceState'), 'makro.js harus memakai history.replaceState');
  assert.equal(makroJs.includes('location.replace'), false, 'makro.js tidak boleh memakai location.replace');
});

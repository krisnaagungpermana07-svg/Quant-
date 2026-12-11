import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  REFERENSI_JURNAL_QUANT,
  lolosSemestaQuant,
  hitungHurstDanVR,
  hitungOrnsteinUhlenbeck,
  hitungCapmIhsg,
  hitungMikrostrukturBei,
  standarisasiZScore,
  klasifikasiBukuDanSkor,
  hitungUkuranPosisiQuant,
  konstruksiPortofolioQuant,
  validasiFaktorHistoris,
  backtestPortofolioQuant,
} from '../src/quant.js';

function buatBarTren(n = 260, { awal = 1000, drift = 0.003, vol = 0.006, volume = 25_000_000 } = {}) {
  const bar = [];
  let c = awal;
  for (let i = 0; i < n; i++) {
    const gelombang = Math.sin(i / 9) * vol * 0.4;
    const ret = drift + gelombang;
    const o = c;
    c = Math.max(50, +(c * (1 + ret)).toFixed(2));
    const h = +(Math.max(o, c) * 1.002).toFixed(2);
    const l = +(Math.min(o, c) * 0.992).toFixed(2);
    // Close dekat high -> akumulasi positif (CLV > 0)
    bar.push({ t: 1700000000 + i * 86400, o, h, l: Math.min(l, o, c), c, v: volume });
  }
  return bar;
}

function buatBarMeanReverting(n = 260, { ekuilibrium = 2000, amplitudo = 120, volume = 20_000_000 } = {}) {
  const bar = [];
  let x = 0;
  for (let i = 0; i < n; i++) {
    // Proses AR(1) / Ornstein-Uhlenbeck kuat yang memantul bolak-balik di sekitar ekuilibrium
    const kejutan = (i % 2 === 0 ? 1 : -1) * amplitudo * (0.6 + 0.3 * Math.cos(i * 0.7));
    x = -0.45 * x + kejutan;
    const c = Math.max(200, Math.round(ekuilibrium + x));
    const o = Math.round(ekuilibrium - x * 0.2);
    const h = Math.max(o, c) + 15;
    const l = Math.min(o, c) - 15;
    bar.push({ t: 1700000000 + i * 86400, o, h, l, c, v: volume });
  }
  return bar;
}

test('REFERENSI_JURNAL_QUANT memuat minimal 6 literatur akademis quant bereputasi', () => {
  assert.ok(Array.isArray(REFERENSI_JURNAL_QUANT));
  assert.ok(REFERENSI_JURNAL_QUANT.length >= 6);
  for (const j of REFERENSI_JURNAL_QUANT) {
    assert.ok(j.id && j.singkat && j.jurnal && j.fokus && j.rumus);
  }
});

test('lolosSemestaQuant: menyaring saham gorengan tidak likuid, waran, dan harga < Rp100', () => {
  assert.equal(
    lolosSemestaQuant({ symbol: 'BBCA.JK', regularMarketPrice: 9000, averageDailyVolume3Month: 50_000_000 }),
    true,
  );
  // Harga gocap / < Rp100 ditolak karena distorsi tick size & ARB/FCA
  assert.equal(
    lolosSemestaQuant({ symbol: 'GOTO.JK', regularMarketPrice: 65, averageDailyVolume3Month: 900_000_000 }),
    false,
  );
  // ADTV di bawah Rp3 miliar/hari ditolak karena slippage tinggi
  assert.equal(
    lolosSemestaQuant({ symbol: 'ABCD.JK', regularMarketPrice: 500, averageDailyVolume3Month: 1_000_000 }),
    false,
  );
  // Waran ditolak
  assert.equal(
    lolosSemestaQuant({ symbol: 'BREN-W.JK', regularMarketPrice: 500, averageDailyVolume3Month: 50_000_000 }),
    false,
  );
});

test('hitungHurstDanVR: membedakan deret harga trending (H > 0,55, VR > 1) vs mean-reverting (H < 0,45, VR < 1)', () => {
  const tren = buatBarTren(240, { drift: 0.004, vol: 0.003 }).map((b) => b.c);
  const mr = buatBarMeanReverting(240).map((b) => b.c);

  const hTren = hitungHurstDanVR(tren);
  const hMr = hitungHurstDanVR(mr);

  assert.ok(hTren.hurst > 0.55, `Hurst tren harus > 0.55, dapat ${hTren.hurst}`);
  assert.ok(hTren.vr5 > 1.05, `VR(5) tren harus > 1.05, dapat ${hTren.vr5}`);
  assert.equal(hTren.karakter, 'trending');

  assert.ok(hMr.hurst < 0.45, `Hurst mean-reverting harus < 0.45, dapat ${hMr.hurst}`);
  assert.ok(hMr.vr5 < 0.85, `VR(5) mean-reverting harus < 0.85, dapat ${hMr.vr5}`);
  assert.equal(hMr.karakter, 'mean_reverting');
});

test('hitungOrnsteinUhlenbeck: menghitung Z-Score 20H, RSI(2), dan Half-Life mean reversion saat oversold', () => {
  const bar = buatBarMeanReverting(180, { ekuilibrium: 2000, amplitudo: 80 });
  // Tekan 3 candle terakhir turun tajam agar oversold (Z_20 <= -1.5) namun dalam rezim mean-reverting
  bar[bar.length - 3].c = 1910;
  bar[bar.length - 2].c = 1850;
  bar[bar.length - 1].c = 1790;

  const ou = hitungOrnsteinUhlenbeck(bar.map((b) => b.c), 20);
  assert.ok(ou.zScore20 <= -1.5, `Z-score harus oversold <= -1.5, dapat ${ou.zScore20}`);
  assert.ok(ou.rsi2 != null && ou.rsi2 <= 15, `RSI(2) harus rendah <= 15, dapat ${ou.rsi2}`);
  assert.ok(ou.halfLife != null && ou.halfLife > 0 && ou.halfLife < 20, `Half-life OU harus terhingga, dapat ${ou.halfLife}`);
  assert.ok(ou.mean20 > 1850);
});

test('hitungCapmIhsg: menghitung Beta, Jensen Alpha tahunan, Information Ratio, dan Volatilitas Idiosinkratik', () => {
  const barIhsg = buatBarTren(200, { awal: 7000, drift: 0.0005, vol: 0.008 });
  // Saham dengan outperformance konsisten + sensitivitas ~1.2x terhadap IHSG
  const barSaham = [barIhsg[0]];
  let harga = 2000;
  for (let i = 1; i < barIhsg.length; i++) {
    const rM = (barIhsg[i].c - barIhsg[i - 1].c) / barIhsg[i - 1].c;
    const rI = 0.0012 + 1.2 * rM + (i % 3 === 0 ? 0.002 : -0.001);
    const o = harga;
    harga = +(harga * (1 + rI)).toFixed(2);
    barSaham.push({ t: barIhsg[i].t, o, h: harga * 1.01, l: o * 0.99, c: harga, v: 30_000_000 });
  }

  const capm = hitungCapmIhsg(barSaham, barIhsg, 126);
  assert.ok(capm.beta > 1.0 && capm.beta < 1.45, `Beta sekitar 1.2, dapat ${capm.beta}`);
  assert.ok(capm.alphaTahunanPct > 15, `Jensen Alpha harus positif kuat, dapat ${capm.alphaTahunanPct}`);
  assert.ok(capm.informationRatio > 1.0, `IR harus > 1, dapat ${capm.informationRatio}`);
  assert.ok(capm.volTahunanPct > 0 && capm.volIdioTahunanPct > 0);
});

test('hitungMikrostrukturBei: menghitung ADTV, Amihud Illiquidity, CMF 20H, dan friksi biaya BEI + fraksi tick', () => {
  const bar = buatBarTren(60, { awal: 1500, drift: 0.002, volume: 20_000_000 });
  const ms = hitungMikrostrukturBei(bar, 20);
  assert.ok(ms.adtvRp > 25_000_000_000, `ADTV harus > Rp25M, dapat ${ms.adtvRp}`);
  assert.ok(ms.amihud >= 0 && ms.amihud < 0.5, `Amihud saham likuid harus kecil, dapat ${ms.amihud}`);
  assert.ok(ms.cmf20 > 0, `Candle tutup dekat high harus memberi CMF > 0, dapat ${ms.cmf20}`);
  // Di harga ~1500-1700 fraksi BEI = Rp5 (~0,3%) + fee broker PP 0,40% => biayaFriksiPct ~ 0,7%
  assert.ok(ms.biayaFriksiPct > 0.5 && ms.biayaFriksiPct < 1.2, `Friksi BEI wajar, dapat ${ms.biayaFriksiPct}`);
  assert.ok(ms.ambangAlphaPct > ms.biayaFriksiPct * 2);
});

test('standarisasiZScore: menstandarkan lintas saham dan memotong outlier di [-3, +3]', () => {
  const input = [10, 12, 11, 13, 12, 11, 100, null];
  const res = standarisasiZScore(input, 3);
  assert.equal(res.z.length, input.length);
  assert.equal(res.z[7], null);
  assert.ok(res.z[6] <= 3 && res.z[6] > 2, `Outlier ekstrem dipotong <= 3, dapat ${res.z[6]}`);
  assert.ok(res.z[0] < 0);
});

test('klasifikasiBukuDanSkor + hitungUkuranPosisiQuant + konstruksiPortofolioQuant bekerja end-to-end dengan fraksi BEI', () => {
  const mentah = [
    {
      id: 'idx:LSIP',
      kode: 'LSIP',
      nama: 'PP London Sumatra Indonesia Tbk',
      harga: 1505,
      ubah1h: 2.4,
      atr14: 45,
      sma20: 1440,
      sma50: 1360,
      sma200: 1180,
      skorMomMentah: 2.1,
      skorMrMentah: -0.4,
      skorFlowMentah: 0.35,
      skorQvMentah: 14,
      skorLvolMentah: -22,
      zScore20: 1.2,
      rsi2: 78,
      rsi14: 64,
      halfLife: null,
      hurst: 0.61,
      vr5: 1.22,
      fipKontinu: true,
      cmf20: 0.28,
      amihud: 0.04,
      adtvRp: 45_000_000_000,
      biayaFriksiPct: 0.73,
      ambangAlphaPct: 1.83,
      beta: 0.92,
      alphaTahunanPct: 24.5,
      volTahunanPct: 26.0,
      volIdioTahunanPct: 22.0,
      informationRatio: 1.35,
      per: 7.8,
      pbv: 0.85,
      roe: 12.5,
      eps: 192,
      spark: [1350, 1400, 1450, 1505],
    },
    {
      id: 'idx:BBCA',
      kode: 'BBCA',
      nama: 'Bank Central Asia Tbk',
      harga: 9100,
      ubah1h: -1.1,
      atr14: 150,
      sma20: 9450,
      sma50: 9500,
      sma200: 8900,
      skorMomMentah: 0.2,
      skorMrMentah: 1.85,
      skorFlowMentah: 0.08,
      skorQvMentah: 18,
      skorLvolMentah: -16,
      zScore20: -1.85,
      rsi2: 9,
      rsi14: 34,
      halfLife: 5.4,
      hurst: 0.43,
      vr5: 0.84,
      fipKontinu: false,
      cmf20: 0.05,
      amihud: 0.005,
      adtvRp: 650_000_000_000,
      biayaFriksiPct: 0.67,
      ambangAlphaPct: 1.68,
      beta: 0.85,
      alphaTahunanPct: 8.2,
      volTahunanPct: 18.0,
      volIdioTahunanPct: 12.0,
      informationRatio: 0.6,
      per: 19.5,
      pbv: 4.1,
      roe: 21.5,
      eps: 465,
      spark: [9500, 9400, 9250, 9100],
    },
    {
      id: 'idx:BMRI',
      kode: 'BMRI',
      nama: 'Bank Mandiri (Persero) Tbk',
      harga: 6200,
      ubah1h: 0.8,
      atr14: 110,
      sma20: 6150,
      sma50: 6050,
      sma200: 5800,
      skorMomMentah: 0.9,
      skorMrMentah: 0.1,
      skorFlowMentah: 0.18,
      skorQvMentah: 20,
      skorLvolMentah: -18,
      zScore20: 0.35,
      rsi2: 55,
      rsi14: 54,
      halfLife: 8.2,
      hurst: 0.51,
      vr5: 1.01,
      fipKontinu: true,
      cmf20: 0.16,
      amihud: 0.008,
      adtvRp: 520_000_000_000,
      biayaFriksiPct: 0.8,
      ambangAlphaPct: 2.0,
      beta: 0.98,
      alphaTahunanPct: 14.0,
      volTahunanPct: 20.0,
      volIdioTahunanPct: 14.0,
      informationRatio: 0.9,
      per: 10.5,
      pbv: 2.1,
      roe: 20.0,
      eps: 590,
      spark: [6000, 6080, 6150, 6200],
    },
    {
      id: 'idx:RUGI',
      kode: 'RUGI',
      nama: 'Emiten Distressed Gorengan Tbk',
      harga: 310,
      ubah1h: -4.2,
      atr14: 24,
      sma20: 350,
      sma50: 390,
      sma200: 460,
      skorMomMentah: -2.2,
      skorMrMentah: -1.5,
      skorFlowMentah: -0.42,
      skorQvMentah: -12,
      skorLvolMentah: -68,
      zScore20: -1.4,
      rsi2: 22,
      rsi14: 29,
      halfLife: null,
      hurst: 0.58,
      vr5: 1.18,
      fipKontinu: false,
      cmf20: -0.35,
      amihud: 1.8,
      adtvRp: 4_000_000_000,
      biayaFriksiPct: 1.05,
      ambangAlphaPct: 2.6,
      beta: 1.65,
      alphaTahunanPct: -35.0,
      volTahunanPct: 68.0,
      volIdioTahunanPct: 60.0,
      informationRatio: -1.1,
      per: null,
      pbv: 5.5,
      roe: -18.0,
      eps: -25,
      spark: [420, 380, 340, 310],
    },
  ];

  const rezim = { kode: 'risk_on', eksposurMaksPct: 100 };
  const dinilai = klasifikasiBukuDanSkor(mentah, rezim);

  const lsip = dinilai.find((x) => x.kode === 'LSIP');
  const bbca = dinilai.find((x) => x.kode === 'BBCA');
  const rugi = dinilai.find((x) => x.kode === 'RUGI');

  assert.equal(lsip.buku, 'momentum');
  assert.equal(bbca.buku, 'mean_reversion');
  assert.equal(rugi.buku, 'hindari');
  assert.ok(lsip.sl < lsip.harga && lsip.tp1 > lsip.harga);
  assert.ok(bbca.sl < bbca.harga && bbca.tp1 > bbca.harga);

  // Uji kalkulator sizing Quant pada modal Rp100 juta
  const ukuran = hitungUkuranPosisiQuant(lsip, {
    modal: 100_000_000,
    targetVolTahunanPct: 16,
    risikoPerTransaksiPct: 1.0,
    maksBobotPct: 25,
  });
  assert.ok(ukuran.lotDisarankan >= 1);
  assert.ok(ukuran.nilaiPosisiRp <= 25_000_000 + 1505 * 100);
  assert.ok(ukuran.var95HarianRp > 0);
  assert.ok(ukuran.fraksiKellySeperempat >= 0);

  // Uji konstruksi portofolio Inverse-Volatility Risk Parity
  const port = konstruksiPortofolioQuant(dinilai, rezim, {
    modal: 100_000_000,
    slot: 3,
    targetVolTahunanPct: 16,
    risikoPerTransaksiPct: 1.2,
  });
  assert.ok(port.item.length >= 2);
  assert.ok(port.totalInvestasiRp <= 100_000_000);
  assert.ok(port.kasCadanganRp >= 0);
  assert.equal(port.totalInvestasiRp + port.kasCadanganRp, 100_000_000);
});

test('validasiFaktorHistoris: menghitung Information Coefficient (IC) Spearman tanpa bocoran masa depan', () => {
  const barIhsg = buatBarTren(220, { awal: 7000, drift: 0.0005, vol: 0.004 });
  const semesta = [0.0045, 0.003, 0.0018, 0.0005, -0.001, -0.0025].map((drift, idx) => ({
    kode: `SHM${idx}`,
    bar: buatBarTren(220, { awal: 1000 + idx * 200, drift, vol: 0.003 }),
    roe: 18 - idx * 3,
    per: 8 + idx * 3,
    pbv: 1 + idx * 0.5,
    eps: 100 - idx * 25,
  }));

  const v = validasiFaktorHistoris(semesta, barIhsg);
  assert.ok(v.jumlahPeriode >= 5, `Harus menguji beberapa periode historis, dapat ${v.jumlahPeriode}`);
  assert.ok(v.icRata > 0.2, `Pada pasar berpola tren konsisten, IC faktor harus positif, dapat ${v.icRata}`);
  assert.ok(v.q5Return20hPct > v.q1Return20hPct, `Quintile teratas Q5 (${v.q5Return20hPct}%) harus mengungguli Q1 (${v.q1Return20hPct}%)`);
});

test('backtestPortofolioQuant: mensimulasikan kurva ekuitas harian tanpa lookahead, biaya BEI, dan Cash Gate saat bear market', () => {
  // 1. Rezim Bull: saham ber-ATR wajar (>1,8%) & tren kuat menghasilkan return positif bersih biaya BEI
  const barIhsgBull = buatBarTren(360, { awal: 7000, drift: 0.0012, vol: 0.005 });
  const semestaBull = [0.0055, 0.0045, 0.0035, 0.001, -0.001, -0.002].map((drift, idx) => {
    const bar = [];
    let c = 1500 + idx * 300;
    for (let i = 0; i < 360; i++) {
      const o = c;
      c = Math.max(150, +(c * (1 + drift + Math.sin(i / 6) * 0.008)).toFixed(2));
      const h = +(Math.max(o, c) * 1.018).toFixed(2);
      const l = +(Math.min(o, c) * 0.988).toFixed(2);
      bar.push({ t: barIhsgBull[i].t, o, h, l, c, v: 25_000_000 });
    }
    return { kode: `BULL${idx}`, nama: `Emiten Bull ${idx}`, bar };
  });

  const btBull = backtestPortofolioQuant(semestaBull, barIhsgBull);
  assert.ok(btBull.utama.hari > 100);
  assert.ok(btBull.utama.kurva.length === btBull.utama.hari);
  assert.ok(btBull.utama.totalReturnPct > 0, `Strategi harus untung di rezim bull, dapat ${btBull.utama.totalReturnPct}%`);
  assert.ok(btBull.utama.jumlahTransaksi >= 1);

  // 2. Rezim Bear Parah: Cash Gate wajib menahan modal (0 transaksi baru saat IHSG < SMA50 & breadth 0%)
  const barIhsgBear = buatBarTren(320, { awal: 7500, drift: -0.003, vol: 0.006 });
  const semestaBear = [0, 1, 2, 3, 4].map((idx) => ({
    kode: `BEAR${idx}`,
    nama: `Emiten Bear ${idx}`,
    bar: buatBarTren(320, { awal: 2000, drift: -0.004, vol: 0.015, volume: 20_000_000 }),
  }));

  const btBear = backtestPortofolioQuant(semestaBear, barIhsgBear);
  assert.equal(btBear.utama.totalReturnPct, 0, 'Cash Gate harus menjaga modal tetap 0% rugi saat pasar bear sistemik');
  assert.ok(btBear.utama.ihsgReturnPct < -20, 'IHSG jatuh dalam pada skenario bear');
  assert.ok(btBear.utama.alphaVsIhsgPct > 20, 'Alpha vs IHSG harus positif besar berkat Cash Gate');
});

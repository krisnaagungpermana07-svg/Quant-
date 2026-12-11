// Saham IDX lewat Yahoo Finance (kode + ".JK", indeks "^JKSE").
// Endpoint chart tidak butuh login; quoteSummary (fundamental) butuh cookie + crumb.

import { ambil, tersimpan, petaTerbatas, GalatHttp, UA } from './http.js';

const CHART = 'https://query1.finance.yahoo.com/v8/finance/chart/';

async function chart(simbol, interval, rentang) {
  const url = `${CHART}${encodeURIComponent(simbol)}?interval=${interval}&range=${rentang}&includePrePost=false`;
  let j;
  try {
    j = await ambil(url);
  } catch (e) {
    if (e instanceof GalatHttp && e.status === 404) throw new Error(`Kode ${simbol} tidak ditemukan di Yahoo Finance`);
    throw e;
  }
  const r = j.chart?.result?.[0];
  if (!r) throw new Error(j.chart?.error?.description || `Tidak ada data untuk ${simbol}`);
  return r;
}

// Bar OHLCV urut naik, tanpa bar kosong (jeda siang/hari libur) dan tanpa waktu kembar.
export function barDariChart(r) {
  const q = r.indicators?.quote?.[0] ?? {};
  const ts = r.timestamp ?? [];
  const peta = new Map();
  const m = r.meta ?? {};
  const akhir = ts.length - 1;
  for (let i = 0; i < ts.length; i++) {
    let [o, h, l, c] = [q.open?.[i], q.high?.[i], q.low?.[i], q.close?.[i]];
    // Setelah bursa tutup, Yahoo kadang mengosongkan close bar terakhir (open/high/low/volume tetap ada)
    // padahal harga penutupannya sudah ada di meta. Tanpa ini bar hari itu terbuang dan data tampak mundur sehari.
    if (i === akhir && c == null && [o, h, l].every(Number.isFinite) && Number.isFinite(m.regularMarketPrice) && m.regularMarketTime >= ts[i]) {
      c = m.regularMarketPrice;
      h = Math.max(h, c);
      l = Math.min(l, c);
    }
    if ([o, h, l, c].some((v) => v == null || !Number.isFinite(v))) continue;
    peta.set(ts[i], { t: ts[i], o, h, l, c, v: q.volume?.[i] ?? 0 });
  }
  return [...peta.values()].sort((a, b) => a.t - b.t);
}

// Candle harian 2 tahun, di-cache 30 menit dan dipakai bersama tab Lomba & screener diskon.
export const candleHarian = (simbol) => tersimpan(`yahoo:harian2y:${simbol}`, 1800, () => candle(simbol, '1d', '2y'));

export async function candle(simbol, interval, rentang) {
  return barDariChart(await chart(simbol, interval, rentang));
}

export async function harga(simbol) {
  const m = (await chart(simbol, '1d', '1d')).meta;
  const tutupKemarin = m.chartPreviousClose ?? m.previousClose;
  const last = m.regularMarketPrice;
  return {
    harga: last,
    perubahanPct:
      m.regularMarketChangePercent ?? (tutupKemarin ? ((last - tutupKemarin) / tutupKemarin) * 100 : null),
    tertinggi: m.regularMarketDayHigh ?? null,
    terendah: m.regularMarketDayLow ?? null,
    volume: m.regularMarketVolume ?? null,
    tutupKemarin: tutupKemarin ?? null,
    nama: m.longName || m.shortName || simbol,
    waktu: m.regularMarketTime ?? null,
    tinggi52: m.fiftyTwoWeekHigh ?? null,
    rendah52: m.fiftyTwoWeekLow ?? null,
  };
}

// --- crumb ---------------------------------------------------------------

let sesi = null; // { cookie, crumb }

async function ambilSesi() {
  const r1 = await fetch('https://fc.yahoo.com', { headers: { 'User-Agent': UA }, redirect: 'manual' });
  const cookie = r1.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
  if (!cookie) throw new Error('Yahoo tidak memberi cookie');
  const r2 = await fetch('https://query2.finance.yahoo.com/v1/test/getcrumb', {
    headers: { 'User-Agent': UA, Cookie: cookie },
  });
  const crumb = (await r2.text()).trim();
  if (!r2.ok || !crumb || crumb.includes('<')) throw new Error('Yahoo tidak memberi crumb');
  return { cookie, crumb };
}

// Jalankan permintaan ber-crumb; kalau crumb kedaluwarsa (401/403) minta sesi baru sekali.
async function denganSesi(fn) {
  for (let coba = 0; ; coba++) {
    sesi ??= await ambilSesi();
    try {
      return await fn(sesi);
    } catch (e) {
      if (e instanceof GalatHttp && (e.status === 401 || e.status === 403) && coba === 0) {
        sesi = null;
        continue;
      }
      throw e;
    }
  }
}

async function quoteSummary(simbol, modul) {
  try {
    return await denganSesi(async ({ cookie, crumb }) => {
      const url =
        `https://query2.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(simbol)}` +
        `?modules=${modul.join(',')}&crumb=${encodeURIComponent(crumb)}`;
      const j = await ambil(url, { headers: { Cookie: cookie } });
      const r = j.quoteSummary?.result?.[0];
      if (!r) throw new Error(j.quoteSummary?.error?.description || 'Fundamental kosong');
      return r;
    });
  } catch (e) {
    if (e instanceof GalatHttp && e.status === 404) throw new Error(`Fundamental ${simbol} tidak tersedia`);
    throw e;
  }
}

// Saham Bursa Efek Indonesia terbesar menurut kapitalisasi pasar, lengkap dengan MA50/MA200, PER, PBV, dst.
export const JUMLAH_EMITEN = 500;

export function screenerIdx(jumlah = JUMLAH_EMITEN) {
  if (!Number.isInteger(jumlah) || jumlah < 1) throw new Error('Jumlah emiten harus bilangan bulat positif');
  return denganSesi(async ({ cookie, crumb }) => {
    const hasil = new Map();
    const url = `https://query2.finance.yahoo.com/v1/finance/screener?crumb=${encodeURIComponent(crumb)}&formatted=false`;
    let offset = 0;
    while (hasil.size < jumlah) {
      const size = Math.min(250, jumlah - hasil.size);
      const badan = {
        size,
        offset,
        sortField: 'intradaymarketcap',
        sortType: 'DESC',
        quoteType: 'EQUITY',
        query: { operator: 'AND', operands: [{ operator: 'eq', operands: ['exchange', 'JKT'] }] },
        userId: '',
        userIdType: 'guid',
      };
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'User-Agent': UA, Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify(badan),
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) throw new GalatHttp(url, res.status, '');
      const j = await res.json();
      const halaman = j.finance?.result?.[0];
      const q = halaman?.quotes;
      if (!Array.isArray(q)) throw new Error(j.finance?.error?.description || 'Screener Yahoo kosong');
      const sebelumnya = hasil.size;
      for (const x of q) if (x.symbol) hasil.set(x.symbol, x);
      offset += q.length;
      if (q.length < size || (Number.isFinite(halaman.total) && offset >= halaman.total)) break;
      if (hasil.size === sebelumnya) throw new Error('Halaman screener Yahoo mengulang data; daftar belum lengkap');
    }
    return [...hasil.values()].slice(0, jumlah);
  });
}

// Pencarian simbol saham IDX langsung ke Yahoo Finance (mencakup saham di luar top 500).
export function cariIdx(kueri) {
  const q = String(kueri ?? '').trim();
  if (!q) return Promise.resolve([]);
  return tersimpan(`yahoo:cari:${q.toLowerCase()}`, 600, async () => {
    const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=20&newsCount=0`;
    const j = await ambil(url, { batasMs: 8000 }).catch(() => null);
    const daftar = j?.quotes ?? [];
    return daftar
      .filter((x) => typeof x.symbol === 'string' && (x.symbol.endsWith('.JK') || x.symbol === '^JKSE' || x.symbol === '^JKLQ45' || x.symbol === '^JKIDX30'))
      .map((x) => ({
        kode: x.symbol.replace(/\.JK$/, ''),
        nama: x.longname || x.shortname || x.symbol.replace(/\.JK$/, ''),
      }));
  });
}

// Kutipan banyak simbol sekaligus (nama, PER, PBV, dividen, kapitalisasi). → Map simbol → objek kutipan Yahoo
export async function kutipanBanyak(simbol) {
  const hasil = new Map();
  for (let i = 0; i < simbol.length; i += 50) {
    const potong = simbol.slice(i, i + 50);
    const j = await denganSesi(({ cookie, crumb }) =>
      ambil(
        `https://query2.finance.yahoo.com/v7/finance/quote?symbols=${potong.map(encodeURIComponent).join(',')}&crumb=${encodeURIComponent(crumb)}`,
        { headers: { Cookie: cookie }, batasMs: 20000 },
      ),
    );
    for (const q of j.quoteResponse?.result ?? []) hasil.set(q.symbol, q);
  }
  return hasil;
}

// Harga penutupan banyak simbol sekaligus (maks. 20 per permintaan). → Map simbol → number[]
export async function spark(simbol, rentang = '6mo', interval = '1d') {
  const hasil = new Map();
  const potongan = [];
  for (let i = 0; i < simbol.length; i += 20) potongan.push(simbol.slice(i, i + 20));
  const halaman = await petaTerbatas(potongan, 3, async (potong) => {
    const j = await ambil(
      `https://query1.finance.yahoo.com/v7/finance/spark?symbols=${potong.map(encodeURIComponent).join(',')}&range=${rentang}&interval=${interval}`,
      { batasMs: 20000 },
    );
    if (!Array.isArray(j.spark?.result)) throw new Error(j.spark?.error?.description || 'Riwayat harga Yahoo kosong');
    return j.spark.result;
  });
  for (const h of halaman) {
    if (!h.ok) throw h.galat;
    for (const r of h.nilai) {
      const tutup = r.response?.[0]?.indicators?.quote?.[0]?.close ?? [];
      hasil.set(r.symbol, tutup.filter((v) => v != null && Number.isFinite(v)));
    }
  }
  return hasil;
}

const n = (o) => {
  const v = o?.raw ?? o;
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
};

// Rasio dikelompokkan untuk ditampilkan; `ket` = rumus/penjelasan singkat (tooltip).
export async function fundamental(simbol) {
  const r = await quoteSummary(simbol, [
    'price',
    'summaryDetail',
    'defaultKeyStatistics',
    'financialData',
    'assetProfile',
  ]);
  const sd = r.summaryDetail ?? {};
  const ks = r.defaultKeyStatistics ?? {};
  const fd = r.financialData ?? {};
  const ap = r.assetProfile ?? {};
  const der = n(fd.debtToEquity); // Yahoo memberi dalam persen (45 = 0,45x)

  return {
    jenis: 'saham',
    nama: r.price?.longName || r.price?.shortName || simbol,
    info: [
      ['Sektor', ap.sector],
      ['Industri', ap.industry],
      ['Karyawan', ap.fullTimeEmployees?.toLocaleString?.('id-ID')],
      ['Laporan terakhir', n(ks.mostRecentQuarter) && tanggal(n(ks.mostRecentQuarter))],
    ].filter(([, v]) => v),
    situs: ap.website ?? null,
    ringkasan: ap.longBusinessSummary ?? null,
    kelompok: [
      {
        judul: 'Valuasi',
        baris: [
          ['Kapitalisasi pasar', n(sd.marketCap) ?? n(r.price?.marketCap), 'ringkas', 'Harga × jumlah saham beredar'],
          ['PER', n(sd.trailingPE), 'kali', 'Price to Earnings = harga ÷ laba per saham (12 bulan terakhir)'],
          ['PBV', n(ks.priceToBook), 'kali', 'Price to Book Value = harga ÷ nilai buku ekuitas per saham'],
          ['P/S', n(sd.priceToSalesTrailing12Months), 'kali', 'Kapitalisasi pasar ÷ pendapatan 12 bulan terakhir'],
          ['EV', n(ks.enterpriseValue), 'ringkas', 'Enterprise value = kapitalisasi + utang − kas'],
        ],
      },
      {
        judul: 'Per saham',
        baris: [
          ['EPS', n(ks.trailingEps), 'angka', 'Earnings per share = laba bersih ÷ jumlah saham beredar'],
          ['Nilai buku/saham', n(ks.bookValue), 'angka', 'Total ekuitas ÷ jumlah saham beredar'],
          ['Imbal hasil dividen', n(sd.dividendYield) ?? n(sd.trailingAnnualDividendYield), 'pct', 'Dividen per saham setahun ÷ harga'],
          ['Payout ratio', n(sd.payoutRatio), 'pct', 'Dividen ÷ laba bersih'],
          ['Saham beredar', n(ks.sharesOutstanding), 'ringkas', 'Jumlah lembar saham beredar'],
        ],
      },
      {
        judul: 'Profitabilitas',
        baris: [
          ['ROE', n(fd.returnOnEquity), 'pct', 'Return on Equity = laba bersih ÷ ekuitas rata-rata'],
          ['ROA', n(fd.returnOnAssets), 'pct', 'Return on Assets = laba bersih ÷ total aset rata-rata'],
          ['Margin laba bersih', n(ks.profitMargins) ?? n(fd.profitMargins), 'pct', 'Laba bersih ÷ pendapatan'],
          ['Margin operasi', n(fd.operatingMargins), 'pct', 'Laba operasi ÷ pendapatan'],
        ],
      },
      {
        judul: 'Pendapatan & neraca',
        baris: [
          ['Pendapatan (TTM)', n(fd.totalRevenue), 'ringkas', 'Pendapatan 12 bulan terakhir'],
          ['Pertumbuhan pendapatan', n(fd.revenueGrowth), 'pct', 'Pendapatan kuartal terakhir vs kuartal sama tahun lalu (YoY)'],
          ['Pertumbuhan laba', n(fd.earningsGrowth), 'pct', 'Laba kuartal terakhir vs kuartal sama tahun lalu (YoY)'],
          ['Kas', n(fd.totalCash), 'ringkas', 'Kas dan setara kas'],
          ['Total utang', n(fd.totalDebt), 'ringkas', 'Utang berbunga jangka pendek + panjang'],
          ['DER', der == null ? null : der / 100, 'kali', 'Debt to Equity = total utang ÷ ekuitas (sering kosong untuk bank)'],
          ['Current ratio', n(fd.currentRatio), 'kali', 'Aset lancar ÷ liabilitas lancar'],
        ],
      },
      {
        judul: 'Harga',
        baris: [
          ['Tertinggi 52 minggu', n(sd.fiftyTwoWeekHigh), 'angka', null],
          ['Terendah 52 minggu', n(sd.fiftyTwoWeekLow), 'angka', null],
          ['Beta', n(sd.beta), 'angka', 'Kepekaan harga terhadap pasar; 1 = bergerak searah pasar'],
          ['Rekomendasi analis', fd.recommendationKey && fd.recommendationKey !== 'none' ? fd.recommendationKey.replace('_', ' ') : null, 'teks', 'Konsensus analis menurut Yahoo'],
        ],
      },
    ],
  };
}

function tanggal(detik) {
  return new Date(detik * 1000).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
}

// Ringkasan laporan keuangan + riwayat laba/pendapatan 4 tahun untuk screener investasi (di-cache 2 jam).
export function fundamentalInvestasi(simbol) {
  return tersimpan(`yahoo:fund-inv2:${simbol}`, 7200, async () => {
    const r = await quoteSummary(simbol, [
      'financialData',
      'defaultKeyStatistics',
      'summaryDetail',
      'earnings',
      'incomeStatementHistory',
      'assetProfile',
    ]);
    const fd = r.financialData ?? {};
    const ks = r.defaultKeyStatistics ?? {};
    const sd = r.summaryDetail ?? {};
    const ap = r.assetProfile ?? {};
    const der = n(fd.debtToEquity);

    let tahunan = (r.earnings?.financialsChart?.yearly ?? [])
      .map((y) => ({ tahun: y.date, pendapatan: n(y.revenue), laba: n(y.earnings) }))
      .filter((y) => y.tahun && (y.pendapatan != null || y.laba != null));

    if (!tahunan.length && Array.isArray(r.incomeStatementHistory?.incomeStatementHistory)) {
      tahunan = r.incomeStatementHistory.incomeStatementHistory
        .map((row) => ({
          tahun: row.endDate?.fmt ? Number(String(row.endDate.fmt).slice(0, 4)) : null,
          pendapatan: n(row.totalRevenue),
          laba: n(row.netIncome),
        }))
        .filter((y) => y.tahun && (y.pendapatan != null || y.laba != null))
        .sort((a, b) => a.tahun - b.tahun);
    }

    return {
      sektor: ap.sector ?? null,
      industri: ap.industry ?? null,
      karyawan: n(ap.fullTimeEmployees),
      situs: ap.website ?? null,
      ringkasanBisnis: ap.longBusinessSummary ?? null,
      mataUangKeuangan: fd.financialCurrency ?? 'IDR',
      pendapatanTtm: n(fd.totalRevenue),
      labaKotor: n(fd.grossProfits),
      labaBersihTtm: n(ks.netIncomeToCommon),
      roe: n(fd.returnOnEquity) != null ? n(fd.returnOnEquity) * 100 : null,
      roa: n(fd.returnOnAssets) != null ? n(fd.returnOnAssets) * 100 : null,
      marginBersih: (n(ks.profitMargins) ?? n(fd.profitMargins)) != null ? (n(ks.profitMargins) ?? n(fd.profitMargins)) * 100 : null,
      marginOperasi: n(fd.operatingMargins) != null ? n(fd.operatingMargins) * 100 : null,
      labaYoy: n(fd.earningsGrowth) != null ? n(fd.earningsGrowth) * 100 : null,
      pendapatanYoy: n(fd.revenueGrowth) != null ? n(fd.revenueGrowth) * 100 : null,
      kas: n(fd.totalCash),
      utang: n(fd.totalDebt),
      der: der != null ? der / 100 : null,
      currentRatio: n(fd.currentRatio),
      divYield: n(sd.dividendYield) != null ? n(sd.dividendYield) * 100 : n(sd.trailingAnnualDividendYield) != null ? n(sd.trailingAnnualDividendYield) * 100 : null,
      payoutRatio: n(sd.payoutRatio) != null ? n(sd.payoutRatio) * 100 : null,
      targetAnalis: n(fd.targetMeanPrice) ?? n(fd.targetMedianPrice) ?? null,
      tahunan,
    };
  });
}

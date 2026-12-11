// Screener saham IDX: seluruh emiten bursa dari screener Yahoo + penutupan 6 bulan (spark) untuk RSI & return.

import { tersimpan, lupakan } from './http.js';
import { sma, rsi } from './indikator.js';
import { pilihTopPick } from './mingguan.js';
import { sesiBursa, kunciTopPick, revisiTopPick, barSelesai, tanggalWib as tanggalWibDetik } from './rencanaTerkunci.js';
import { nilaiIdx } from './skor.js';
import * as yahoo from './yahoo.js';

const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const ret = (tutup, hari) => (tutup.length > hari ? ((tutup.at(-1) - tutup.at(-1 - hari)) / tutup.at(-1 - hari)) * 100 : null);
const tanggalWib = (ms = Date.now()) => new Date(ms + 7 * 3600_000).toISOString().slice(0, 10);

export async function screener({ segar = false, revisi = false, kodeRevisi = null } = {}) {
  const kunci = 'screener:idx';
  if (segar || revisi) lupakan(kunci);
  if (revisi) await revisiTopPick('screener:idx', { kode: kodeRevisi });
  return tersimpan(kunci, 600, async () => {
    const q = await yahoo.screenerIdx(process.env.NODE_TEST_CONTEXT ? yahoo.JUMLAH_EMITEN : 900);
    const tutup = await yahoo.spark(['^JKSE', ...q.map((x) => x.symbol)], '6mo', '1d');
    const kini = Date.now();
    const sesi = sesiBursa(kini);
    const waktuPasarDetik = q.map((x) => n(x.regularMarketTime)).find(Boolean);
    const tanggalKeputusan = waktuPasarDetik ? tanggalWibDetik(waktuPasarDetik) : tanggalWib(kini);

    const ihsgSpark = tutup.get('^JKSE') ?? [];
    const ihsgTutup = sesi.berjalan && ihsgSpark.length > 52 ? ihsgSpark.slice(0, -1) : ihsgSpark;
    const ihsgHarga = ihsgTutup.at(-1) ?? null;
    const ihsgSma50 = ihsgTutup.length >= 50 ? sma(ihsgTutup, 50).at(-1) : null;
    const ihsgVsSma50 = ihsgHarga && ihsgSma50 ? ((ihsgHarga - ihsgSma50) / ihsgSma50) * 100 : null;
    const ihsgR1b = ret(ihsgTutup, 21);
    const ihsgR3b = ret(ihsgTutup, 63);
    const pasar = {
      ihsg: ihsgHarga,
      ihsgTanggal: tanggalKeputusan,
      ihsgVsSma50,
      ihsgR1b,
      ihsgR3b,
      lemah: ihsgVsSma50 != null && ihsgVsSma50 <= 0,
    };

    // Normalisasi rasio volume saat jam bursa berjalan agar pagi hari tidak dianggap volume sepi.
    const menitSejakBuka = sesi.berjalan ? Math.max(30, sesi.menit - 9 * 60 - (sesi.menit >= 13 * 60 + 30 ? 90 : sesi.menit > 12 * 60 ? sesi.menit - 12 * 60 : 0)) : 330;
    const faktorSesi = sesi.berjalan ? Math.min(1, Math.max(0.2, menitSejakBuka / 330)) : 1;

    const baris = q
      .filter((x) => n(x.regularMarketPrice))
      .map((x) => {
        const c = tutup.get(x.symbol) ?? [];
        const cSelesai = sesi.berjalan && c.length > 25 ? c.slice(0, -1) : c;
        const harga = x.regularMarketPrice;
        const hargaAcuan = cSelesai.at(-1) ?? harga;
        const ubahSelesai = cSelesai.length >= 2 ? ((cSelesai.at(-1) - cSelesai.at(-2)) / cSelesai.at(-2)) * 100 : n(x.regularMarketChangePercent);
        const avgVol = n(x.averageDailyVolume3Month);
        const volRasioLive = avgVol ? (n(x.regularMarketVolume) ?? 0) / (avgVol * faktorSesi) : null;
        const masukan = {
          harga,
          ma50: n(x.fiftyDayAverage),
          ma200: n(x.twoHundredDayAverage),
          tinggi52: n(x.fiftyTwoWeekHigh),
          ubah1h: n(x.regularMarketChangePercent),
          volRasio: volRasioLive,
          rsi: cSelesai.length > 20 ? rsi(cSelesai, 14).at(-1) : null,
          r1mg: ret(cSelesai, 5), // 1 minggu bursa dari candle yang sudah tutup
          r1b: ret(cSelesai, 21),
          r3b: ret(cSelesai, 63),
          per: n(x.trailingPE),
          pbv: n(x.priceToBook),
          eps: n(x.epsTrailingTwelveMonths),
          divYield: n(x.dividendYield) ?? (n(x.trailingAnnualDividendYield) != null ? x.trailingAnnualDividendYield * 100 : null),
          nilaiTransaksi: avgVol ? avgVol * harga : null,
        };
        // Sinyal & rencana harga dievaluasi dari penutupan harian yang sudah selesai agar konsisten sepanjang hari.
        const penilaian = nilaiIdx({
          ...masukan,
          harga: hargaAcuan,
          ubah1h: sesi.berjalan && ubahSelesai != null ? ubahSelesai : masukan.ubah1h,
          tutup: cSelesai,
          ihsgR1b,
          ihsgR3b,
        });
        const kode = x.symbol.replace(/\.JK$/, '');
        return {
          id: `idx:${kode}`,
          kode,
          nama: x.longName || x.shortName || kode,
          tanggalData: tanggalKeputusan,
          mcap: n(x.marketCap),
          rendah52: n(x.fiftyTwoWeekLow),
          ...masukan,
          spark: c.slice(-60),
          ...penilaian,
          ditundaPasar: Boolean(pasar.lemah && penilaian.status === 'kandidat'),
        };
      });

    const kandidatTop = baris.map((b) => ({
      ...b,
      status: b.status === 'kandidat' ? (pasar.lemah ? 'pantau' : 'beli') : b.status === 'berisiko' ? 'hindari' : b.status,
    }));
    const petaBaris = new Map(baris.map((b) => [b.kode, b]));
    const kandidatHariIni = pilihTopPick(kandidatTop.filter((b) => b.status !== 'hindari'), 8);
    const terkunci = await kunciTopPick('screener:idx', {
      kandidat: kandidatHariIni,
      tanggalKeputusan,
      ambilBar: (k) => yahoo.candleHarian(`${k}.JK`),
    });
    const topPick = terkunci.topPick.map((t) => {
      const kiniBaris = petaBaris.get(t.kode);
      return {
        ...t,
        tanggalData: t.tanggalData ?? t.tanggalKeputusan ?? tanggalKeputusan,
        spark: kiniBaris?.spark ?? [],
        ubah1h: kiniBaris?.ubah1h ?? null,
      };
    });
    const kodeTerkunci = new Set(topPick.map((t) => t.kode));
    const kandidatTerbaru = kandidatHariIni
      .filter((k) => !kodeTerkunci.has(k.kode))
      .slice(0, 3)
      .map((k) => {
        const kiniBaris = petaBaris.get(k.kode);
        return {
          ...k,
          tanggalKeputusan,
          spark: kiniBaris?.spark ?? [],
          ubah1h: kiniBaris?.ubah1h ?? null,
        };
      });

    return { waktu: Date.now(), tanggalKeputusan, pasar, topPick, kandidatTerbaru, riwayatTopPick: terkunci.riwayat, baris };
  });
}

// Tab Lomba: daftar saham per lomba trading (mis. Kompas100) + rencana beli untuk pekan bursa berikutnya
// dan uji mundur aturan yang sama pada minggu-minggu sebelumnya.

import { tersimpan, lupakan, petaTerbatas } from './http.js';
import * as yahoo from './yahoo.js';
import { sma, rsi } from './indikator.js';
import { srSeri } from './srchannel.js';
import {
  indikatorSaham, rencanaDi, urutPilihan, pilihTopPick, UJI_TOP_PICK, ujiMundur, ujiHarian, evaluasiPosisi, jadwalTahan, seninDari,
  GAYA_TAHAN, BATAS_POSISI_TAHAN, gayaUntuk, BIAYA_BELI, BIAYA_JUAL,
} from './mingguan.js';
import { barSelesai, kunciTopPick, revisiTopPick } from './rencanaTerkunci.js';

// Konstituen KOMPAS100 periode efektif 2 November 2026 – 29 Januari 2027
// (Lampiran Pengumuman BEI No. Peng-00204/BEI.POP/10-2026 tanggal 26 Oktober 2026, Evaluasi Minor).
// Ketentuan ICLUB Trading Competition 2026 (FEB UI × Phintraco Sekuritas):
// - Preliminary Round: 4–18 November 2026 (11 hari bursa)
// - Virtual Cash Balance (Modal Awal): IDR 1.000.000.000 (Rp1 miliar)
// - Saham diperbolehkan: khusus konstituen Indeks KOMPAS100 (di luar indeks kena penalti poin/transaksi; tanpa waran & right)
// - Kriteria Penilaian (Scoring): Realized Value (saldo kas akhir setelah posisi dijual/direalisasi pada 18 Nov 2026)
// - Update Leaderboard: 9 & 16 November 2026 (IG Story @iclubmss), Pengumuman Finalis Top 10: 20 November 2026
// - Final Round: 23–27 November 2026 (aturan & indeks diumumkan 21 Nov 2026, modal Rp1 miliar, penilaian Realized Value)
export const MODAL_KOMPAS100 = 1_000_000_000;
const MODAL_LAMA_KOMPAS100 = 100_000_000;

// Data resmi Evaluasi Minor BEI No. Peng-00204/BEI.POP/10-2026: [freeFloat, bobotPascaEvaluasi, statusSaham, statusBobot]
const DATA_BEI_KOMPAS100 = {
  AADI: [0.1818, 0.011654804622771825, 'Turun', 'Naik'],
  ACES: [0.3966, 0.0017017405034621474, 'Tetap', 'Naik'],
  ADMR: [0.119, 0.0044837529932131243, 'Tetap', 'Naik'],
  ADRO: [0.2663, 0.013634194026773927, 'Naik', 'Naik'],
  AKRA: [0.3269, 0.0063107349732921076, 'Naik', 'Naik'],
  AMMN: [0.2276, 0.047499059676899512, 'Tetap', 'Naik'],
  AMRT: [0.4081, 0.013334088003005373, 'Turun', 'Naik'],
  ANTM: [0.348, 0.01730349025580831, 'Turun', 'Naik'],
  ARCI: [0.1585, 0.0030306407061929772, 'Naik', 'Naik'],
  ARTO: [0.272, 0.0016588572305066189, 'Tetap', 'Naik'],
  ASII: [0.4295, 0.0563728950643742, 'Turun', 'Naik'],
  BBCA: [0.4246, 0.09, 'Turun', 'Naik'],
  BBNI: [0.3858, 0.035391411059172595, 'Turun', 'Naik'],
  BBRI: [0.4249, 0.09, 'Turun', 'Turun'],
  BBTN: [0.3515, 0.0034691965165694148, 'Naik', 'Naik'],
  BBYB: [0.4832, 0.000772388328103398, 'Naik', 'Naik'],
  BFIN: [0.4434, 0.0039596050739961865, 'Tetap', 'Naik'],
  BIPI: [0.3295, 0.0014223807044036769, 'Turun', 'Turun'],
  BKSL: [0.1803, 0.0010133937303780341, 'Naik', 'Tetap'],
  BMRI: [0.3731, 0.09, 'Turun', 'Turun'],
  BNBR: [0.2876, 0.0029244528961464146, 'Naik', 'Naik'],
  BRIS: [0.0933, 0.0031818879003472147, 'Tetap', 'Naik'],
  BRMS: [0.5122, 0.022856998839290776, 'Turun', 'Naik'],
  BRPT: [0.2696, 0.026516079112037638, 'Naik', 'Naik'],
  BSDE: [0.1906, 0.0014699762367903007, 'Naik', 'Naik'],
  BUKA: [0.287, 0.0023513545312405389, 'Turun', 'Tetap'],
  BULL: [0.6666, 0.0021822657348292132, 'Naik', 'Naik'],
  BUMI: [0.4311, 0.016211668114613564, 'Turun', 'Naik'],
  BUVA: [0.3427, 0.0022531822179634267, 'Turun', 'Naik'],
  CBDK: [0.1191, 0.0016528056216041375, 'Turun', 'Naik'],
  CMRY: [0.1856, 0.0045170841979272442, 'Naik', 'Naik'],
  COIN: [0.4313, 0.0018114449950169568, 'Naik', 'Naik'],
  CPIN: [0.1541, 0.0050076153508155329, 'Turun', 'Turun'],
  CTRA: [0.4277, 0.0033211195781872619, 'Turun', 'Naik'],
  CUAN: [0.1858, 0.0075480584557178019, 'Turun', 'Naik'],
  DEWA: [0.4986, 0.0038132986652734944, 'Naik', 'Naik'],
  DSNG: [0.3307, 0.003434981676194067, 'Turun', 'Naik'],
  ELSA: [0.4272, 0.001499261294343442, 'Turun', 'Naik'],
  EMAS: [0.2573, 0.017742894773368656, 'Naik', 'Naik'],
  EMTK: [0.2236, 0.0034823707626114738, 'Tetap', 'Naik'],
  ENRG: [0.4012, 0.0088657601676334647, 'Turun', 'Turun'],
  ERAA: [0.3983, 0.0026845254443230975, 'Turun', 'Tetap'],
  ESSA: [0.5151, 0.0033294795924438776, 'Turun', 'Turun'],
  EXCL: [0.2935, 0.00700514700771865, 'Naik', 'Naik'],
  GGRM: [0.1645, 0.0038625506013610592, 'Tetap', 'Naik'],
  GOTO: [0.6462, 0.013424517580649267, 'Turun', 'Turun'],
  HEAL: [0.4187, 0.0023436940537748595, 'Turun', 'Tetap'],
  HRTA: [0.2834, 0.0015594326103878684, 'Turun', 'Naik'],
  HRUM: [0.1716, 0.0012337419605875492, 'Turun', 'Tetap'],
  ICBP: [0.1944, 0.0099102739350721211, 'Tetap', 'Naik'],
  IMPC: [0.2085, 0.006922777992551467, 'Turun', 'Turun'],
  INCO: [0.2039, 0.0060280691440875236, 'Naik', 'Naik'],
  INDF: [0.4849, 0.020550491621735018, 'Naik', 'Naik'],
  INDY: [0.2781, 0.0022802213357175738, 'Naik', 'Naik'],
  INET: [0.395, 0.0011914246841883147, 'Turun', 'Naik'],
  INKP: [0.3966, 0.011065846656833947, 'Turun', 'Naik'],
  ISAT: [0.1624, 0.0069449094835111738, 'Turun', 'Naik'],
  ITMG: [0.2934, 0.0061108100697958656, 'Turun', 'Turun'],
  JPFA: [0.4058, 0.0061712306038465567, 'Tetap', 'Naik'],
  JSMR: [0.2488, 0.0032495642138245652, 'Turun', 'Naik'],
  KIJA: [0.5492, 0.0010582431570093447, 'Turun', 'Naik'],
  KLBF: [0.38, 0.0093315703897380239, 'Turun', 'Naik'],
  KPIG: [0.6803, 0.0015956658859882708, 'Naik', 'Naik'],
  LSIP: [0.4025, 0.0028899102076788393, 'Naik', 'Naik'],
  MAPA: [0.3038, 0.0036907785014733958, 'Naik', 'Naik'],
  MAPI: [0.1248, 0.0020980025460516222, 'Turun', 'Turun'],
  MBMA: [0.2647, 0.0075393930773700229, 'Naik', 'Naik'],
  MDKA: [0.4695, 0.018751632129058733, 'Turun', 'Naik'],
  MEDC: [0.2189, 0.005812760967606424, 'Tetap', 'Naik'],
  MIKA: [0.165, 0.0023573283816811178, 'Tetap', 'Naik'],
  MINA: [0.415, 0.00044049291229693511, 'Turun', 'Tetap'],
  MYOR: [0.1393, 0.0031427943994164877, 'Tetap', 'Naik'],
  NCKL: [0.1288, 0.0046480819928907766, 'Naik', 'Naik'],
  PANI: [0.1046, 0.0061269354489135192, 'Naik', 'Naik'],
  PGAS: [0.4261, 0.010310038208763632, 'Turun', 'Naik'],
  PGEO: [0.1117, 0.0034313401422689433, 'Naik', 'Naik'],
  PNLF: [0.3214, 0.0012597174304037927, 'Tetap', 'Naik'],
  PSAB: [0.0748, 0.000634472278361136, 'Naik', 'Tetap'],
  PTBA: [0.3276, 0.0087441355608906673, 'Tetap', 'Naik'],
  PTRO: [0.2761, 0.0062286572921299091, 'Turun', 'Naik'],
  PWON: [0.3089, 0.0030347810928805529, 'Turun', 'Naik'],
  RAJA: [0.2279, 0.0016774573521310889, 'Turun', 'Naik'],
  RATU: [0.3093, 0.0015417978573513702, 'Turun', 'Tetap'],
  RMKE: [0.4067, 0.0019834086267207941, 'Tetap', 'Naik'],
  SCMA: [0.1223, 0.00087789528497679928, 'Turun', 'Naik'],
  SGER: [0.208, 0.0018896521733552949, 'Tetap', 'Naik'],
  SMGR: [0.4801, 0.0032589836403100468, 'Tetap', 'Naik'],
  SMIL: [0.154, 0.00044775964202581819, 'Tetap', 'Tetap'],
  SMRA: [0.4722, 0.0014539313389079005, 'Turun', 'Tetap'],
  SSIA: [0.513, 0.0022949808485337323, 'Turun', 'Naik'],
  TAPG: [0.1167, 0.0031733160061499979, 'Naik', 'Naik'],
  TINS: [0.3436, 0.007159426062718857, 'Turun', 'Naik'],
  TLKM: [0.4002, 0.06354426253414415, 'Turun', 'Naik'],
  TOBA: [0.2895, 0.00072997559262973142, 'Turun', 'Tetap'],
  TOWR: [0.2736, 0.0049006254030574811, 'Naik', 'Naik'],
  TPIA: [0.2542, 0.021469550427738036, 'Naik', 'Naik'],
  UNTR: [0.3243, 0.02141639288068143, 'Turun', 'Turun'],
  UNVR: [0.1406, 0.0055297416320609924, 'Naik', 'Naik'],
  WIFI: [0.3771, 0.0016189143777598836, 'Naik', 'Naik'],
  WIRG: [0.9278, 0.00037929313258841844, 'Naik', 'Tetap'],
};

export function infoKonstituen(kode) {
  const d = DATA_BEI_KOMPAS100[String(kode ?? '').toUpperCase()];
  if (!d) return null;
  return { freeFloat: d[0], bobot: d[1], statusSaham: d[2], statusBobot: d[3] };
}

export const KOMPAS100 = {
  id: 'kompas100',
  nama: 'Lomba Trading Kompas100 (ICLUB 2026)',
  keterangan: 'ICLUB FEB UI × Phintraco Sekuritas · Preliminary 4–18 Nov 2026 · KOMPAS100 BEI (2 Nov 2026 – 29 Jan 2027) · Skor: Realized Value (Cash)',
  kode: Object.keys(DATA_BEI_KOMPAS100),
  mulai: '2026-11-04',
  selesai: '2026-11-18',
  modal: MODAL_KOMPAS100,
  penilaian: 'realized',
  leaderboard: ['2026-11-09', '2026-11-16'],
  pengumumanFinalis: '2026-11-20',
  babakFinal: { mulai: '2026-11-23', selesai: '2026-11-27', aturanIndeks: '2026-11-21', modal: MODAL_KOMPAS100 },
  posisi: [],
  riwayat: [],
};

// Daftar tersimpan dari versi lama belum punya modal/jadwal ICLUB 2026.
// Untuk Kompas100: migrasi modal default lama (Rp100 juta) ke Rp1 miliar dan isi jadwal Preliminary 4–18 Nov 2026.
export function lengkapiDaftar(d) {
  if (d.id === KOMPAS100.id) {
    if (d.modal === undefined || d.modal === MODAL_LAMA_KOMPAS100) d.modal = MODAL_KOMPAS100;
    d.mulai ??= KOMPAS100.mulai;
    d.selesai ??= KOMPAS100.selesai;
    d.penilaian ??= KOMPAS100.penilaian;
    d.leaderboard ??= KOMPAS100.leaderboard;
    d.pengumumanFinalis ??= KOMPAS100.pengumumanFinalis;
    d.babakFinal ??= KOMPAS100.babakFinal;
  } else if (d.modal === undefined) {
    d.modal = null;
  }
  d.posisi ??= [];
  d.riwayat ??= [];
  return d;
}

// Validasi 1 kode saham untuk transaksi lomba: tolak waran/right (-W, -R) dan tolak saham di luar daftar lomba
// agar tidak terkena penalti pengurangan poin.
export function validasiSahamLomba(daftar, teksKode) {
  const mentah = String(teksKode ?? '').trim().toUpperCase().replace(/\.JK$/, '');
  if (/-[WR]\d*$/.test(mentah) || !/^[A-Z]{4}$/.test(mentah)) {
    throw new Error('Kode saham tidak valid (hanya saham utama 4 huruf di BEI; waran dan right tidak diperbolehkan)');
  }
  if (Array.isArray(daftar?.kode) && daftar.kode.length > 0 && !daftar.kode.includes(mentah)) {
    throw new Error(`Saham ${mentah} berada di luar daftar ${daftar.nama || 'lomba'} — transaksi di luar indeks dikenai penalti pengurangan poin`);
  }
  return mentah;
}

// Hitung jumlah hari bursa (Senin–Jumat) inklusif dari tanggal `dari` s.d. `sampai`.
export function hitungHariBursa(dari, sampai) {
  if (!dari || !sampai || dari > sampai) return 0;
  const d = new Date(dari + 'T00:00:00Z');
  const akhir = new Date(sampai + 'T00:00:00Z');
  let n = 0;
  while (d <= akhir) {
    const w = d.getUTCDay();
    if (w !== 0 && w !== 6) n++;
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return n;
}

// Isian modal: angka atau teks berangka ("100.000.000", "Rp 100000000"). Kosong → null.
export function uraiModal(v) {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[^\d]/g, ''));
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n);
}

// Teks tempelan bebas ("BBCA, BBRI.JK tlkm\nGOTO") → kode unik yang valid.
export function uraiKode(teks) {
  const semua = String(Array.isArray(teks) ? teks.join(' ') : teks ?? '')
    .toUpperCase()
    .split(/[^A-Z0-9.]+/)
    .map((k) => k.replace(/\.JK$/, ''))
    .filter((k) => /^[A-Z]{4}$/.test(k));
  return [...new Set(semua)];
}

const tanggalWib = (t) => new Date((t + 7 * 3600) * 1000).toISOString().slice(0, 10);

const tambahHari = (tgl, n) => {
  const d = new Date(tgl + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

// Pekan bursa yang direncanakan: Senin–Jumat berikutnya bila sekarang akhir pekan, selain itu pekan berjalan.
export function pekanRencana(kini = Date.now()) {
  const hariIni = tanggalWib(Math.floor(kini / 1000));
  const dow = new Date(hariIni + 'T00:00:00Z').getUTCDay(); // 0 = Minggu
  const akhirPekan = dow === 0 || dow === 6;
  const senin = akhirPekan ? tambahHari(hariIni, dow === 6 ? 2 : 1) : seninDari(hariIni);
  return { senin, jumat: tambahHari(senin, 4), berjalan: !akhirPekan, hariIni };
}

// Minggu-minggu lampau untuk uji mundur, dari kalender IHSG: keputusan di hari bursa terakhir
// minggu sebelumnya, eksekusi di hari-hari bursa minggu itu. Pekan berjalan (belum selesai) tidak dipakai.
export function mingguUji(tanggalBursa, jumlah, kini = Date.now()) {
  const { berjalan, hariIni } = pekanRencana(kini);
  const peta = new Map();
  for (const t of tanggalBursa) {
    const s = seninDari(t);
    if (!peta.has(s)) peta.set(s, []);
    peta.get(s).push(t);
  }
  const pekan = [...peta.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const hasil = [];
  for (let k = 1; k < pekan.length; k++) {
    if (berjalan && pekan[k][0] === seninDari(hariIni)) continue;
    hasil.push({ akhir: pekan[k - 1][1].at(-1), hari: pekan[k][1] });
  }
  return hasil.slice(-jumlah);
}

const kunciCache = (daftar) => `lomba:${daftar.kode.join(',')}`;
const HARI_UJI = 250; // uji harian: ± 52 minggu bursa terakhir

// Filter yang sama dengan uji harian: IHSG harus benar-benar di atas SMA 50.
// Skor teknis tetap tersedia; kandidat belum boleh masuk menjadi Pantau.
export function terapkanFilterPasar(baris, pasar) {
  const mendukung = Number.isFinite(pasar.ihsgVsSma50) && pasar.ihsgVsSma50 > 0;
  return baris.map((b) => !mendukung && b.status === 'beli' ? {
    ...b,
    status: 'pantau',
    ditundaPasar: true,
    sinyal: [{ kode: 'filter-pasar', bobot: 0, label: 'Tunggu pasar mendukung', ket: 'Posisi baru hanya saat IHSG ditutup di atas SMA 50.' }, ...(b.sinyal ?? [])],
  } : b);
}

// Bagian berat (unduh 2 tahun × semua saham, indikator, kanal S/R, rencana, uji mingguan) di-cache 30 menit.
// Uji harian per jumlah slot dan penilaian posisi dihitung di atasnya pada tiap permintaan.
function muatData(daftar, { segar = false, jumlahMingguUji = 52 } = {}) {
  if (segar) lupakan(kunciCache(daftar));
  return tersimpan(kunciCache(daftar), 1800, async () => {
    const [ihsgPenuh, kutipan, hasilCandle] = await Promise.all([
      yahoo.candleHarian('^JKSE'),
      yahoo.kutipanBanyak(daftar.kode.map((k) => `${k}.JK`)).catch(() => new Map()),
      petaTerbatas(daftar.kode, 16, (k) => yahoo.candleHarian(`${k}.JK`)),
    ]);
    // Sinyal hanya dari candle yang sudah tutup: selama sesi berjalan candle hari ini dibuang,
    // sehingga rencana tidak berubah-ubah sepanjang hari bursa.
    const kini = Date.now();
    const ihsg = barSelesai(ihsgPenuh, kini);
    // Filter pasar: hari dianggap "kuat" bila IHSG ditutup di atas SMA 50.
    const ihsgSma50 = sma(ihsg.map((b) => b.c), 50);
    const tanggalIhsg = ihsg.map((b) => tanggalWib(b.t));
    const pasarKuat = new Map(tanggalIhsg.map((t, i) => [t, ihsgSma50[i] != null ? ihsg[i].c > ihsgSma50[i] : false]));
    const minggu = mingguUji(tanggalIhsg, jumlahMingguUji).map((m) => ({ ...m, pasarKuat: pasarKuat.get(m.akhir) ?? null }));
    const hariUji = tanggalIhsg.slice(-(HARI_UJI + 1)); // hari pertama = hari keputusan saja

    const saham = [];
    const baris = [];
    const gagal = [];
    daftar.kode.forEach((kode, idx) => {
      const r = hasilCandle[idx];
      const barPenuh = r.ok ? r.nilai : [];
      const bar = barSelesai(barPenuh, kini);
      if (bar.length < 60) {
        gagal.push({ kode, alasan: r.ok ? 'riwayat kurang dari 60 hari' : r.galat.message });
        return;
      }
      const ind = indikatorSaham(bar);
      const tanggalBar = bar.map((b) => tanggalWib(b.t));
      const indeksTanggal = new Map(tanggalBar.map((t, j) => [t, j]));
      const akhir = bar.length - 1;
      const titik = [akhir, ...[...minggu.map((m) => m.akhir), ...hariUji].map((t) => indeksTanggal.get(t)).filter((j) => j != null)];
      const kanalDi = srSeri(bar, {}, titik);
      const q = kutipan.get(`${kode}.JK`) ?? {};
      saham.push({
        kode,
        bar,
        ind,
        kanalDi,
        indeksTanggal,
        tanggalBar,
        barPenuh,
        tanggalPenuh: barPenuh.map((b) => tanggalWib(b.t)),
        hargaKutipan: q.regularMarketPrice ?? null,
      });

      const rc = rencanaDi(bar, ind, akhir, kanalDi.get(akhir) ?? []);
      const infoBei = infoKonstituen(kode);
      baris.push({
        kode,
        id: `idx:${kode}`,
        nama: q.longName || q.shortName || kode,
        tanggalData: tanggalBar[akhir],
        ubah1h: ((bar[akhir].c - bar[akhir - 1].c) / bar[akhir - 1].c) * 100,
        per: q.trailingPE ?? null,
        pbv: q.priceToBook ?? null,
        divYield: q.dividendYield ?? null,
        mcap: q.marketCap ?? null,
        bobotIndeks: infoBei?.bobot ?? null,
        freeFloat: infoBei?.freeFloat ?? null,
        statusSahamIndeks: infoBei?.statusSaham ?? null,
        statusBobotIndeks: infoBei?.statusBobot ?? null,
        spark: bar.slice(-60).map((b) => b.c),
        ...(rc ?? { harga: bar[akhir].c, status: 'netral', skor: 50, sinyal: [], setup: null }),
        kanal: kanalDi.get(akhir) ?? [],
        jadwal: {
          scaleout: jadwalTahan(tanggalBar[akhir], rc, GAYA_TAHAN.scaleout, daftar.selesai),
          tahan: jadwalTahan(tanggalBar[akhir], rc, GAYA_TAHAN.tahan, daftar.selesai),
          mingguan: jadwalTahan(tanggalBar[akhir], rc, GAYA_TAHAN.mingguan, daftar.selesai),
        },
      });
    });

    // Kondisi pasar: IHSG terhadap SMA 50/200 dan berapa banyak saham daftar yang di atas SMA-nya.
    const tutupIhsg = ihsg.map((b) => b.c);
    const n = tutupIhsg.length - 1;
    const s50 = sma(tutupIhsg, 50)[n];
    const s200 = sma(tutupIhsg, 200)[n];
    const persen = (f) => (saham.length ? (saham.filter(f).length / saham.length) * 100 : null);
    const pasar = {
      ihsg: tutupIhsg[n],
      ihsgTanggal: tanggalIhsg[n],
      ihsgVsSma50: ((tutupIhsg[n] - s50) / s50) * 100,
      ihsgVsSma200: s200 ? ((tutupIhsg[n] - s200) / s200) * 100 : null,
      ihsgRsi: rsi(tutupIhsg, 14)[n],
      ihsgR5: ((tutupIhsg[n] - tutupIhsg[n - 5]) / tutupIhsg[n - 5]) * 100,
      diAtasSma50: persen((s) => s.bar.at(-1).c > s.ind.sma50.at(-1)),
      diAtasSma200: persen((s) => s.ind.sma200.at(-1) != null && s.bar.at(-1).c > s.ind.sma200.at(-1)),
    };
    pasar.lemah = !(Number.isFinite(pasar.ihsgVsSma50) && pasar.ihsgVsSma50 > 0);

    const urut = urutPilihan(terapkanFilterPasar(baris, pasar));
    const uji = ujiMundur(saham, minggu);
    return {
      waktu: Date.now(),
      tanggalKeputusan: tanggalIhsg[n],
      pasar,
      saham,
      hariUji,
      pasarKuat,
      harian: new Map(), // slot → hasil ujiHarian
      pilihan: urut.filter((b) => b.status === 'beli').slice(0, 10),
      baris: urut,
      gagal,
      ujiMundur: {
        ringkasan: uji.ringkasan,
        ringkasanFilter: uji.ringkasanFilter,
        minggu: uji.minggu.map((m) => ({ ...m, transaksi: m.transaksi.map((t) => ({ kode: t.kode, hasil: t.hasil, alasan: t.alasan })) })),
      },
    };
  });
}

// Data harian satu saham di luar daftar (posisi boleh saham apa saja).
function dataSaham(kode) {
  return tersimpan(`lomba-saham:${kode}`, 1800, async () => {
    const bar = await yahoo.candle(`${kode}.JK`, '1d', '2y');
    const tanggalBar = bar.map((b) => tanggalWib(b.t));
    return {
      kode,
      bar,
      barPenuh: bar,
      ind: indikatorSaham(bar),
      kanalDi: new Map(),
      indeksTanggal: new Map(tanggalBar.map((t, j) => [t, j])),
      tanggalBar,
      tanggalPenuh: tanggalBar,
    };
  });
}

// Posisi terbuka dinilai dengan aturan gaya tahan yang dipakai; ringkasan portofolio dihitung terhadap modal
// lomba. Akun simulasi lomba (Phintraco Sekuritas SIMULATION) menghitung RDN Balance, Shares Value, Market Value,
// dan Total Equity tanpa potongan fee broker (0%), kecuali ditentukan lain pada daftar.biayaBeli / daftar.biayaJual.
export async function nilaiPortofolio(daftar, saham, aturan = GAYA_TAHAN.tahan) {
  const biayaBeli = daftar.biayaBeli ?? 0;
  const biayaJual = daftar.biayaJual ?? 0;
  const peta = new Map(saham.map((s) => [s.kode, s]));
  const setKode = new Set(daftar.kode ?? []);
  const dalamUji = Boolean(process.env.NODE_TEST_CONTEXT);
  const hariIniWib = tanggalWib(Math.floor(Date.now() / 1000));

  const posisi = await Promise.all(
    (daftar.posisi ?? []).map(async (p) => {
      let s = peta.get(p.kode);
      let galat = null;
      if (!s) s = await dataSaham(p.kode).catch((e) => ((galat = e.message), null));
      const lembar = p.lot * 100;
      const biaya = p.harga * lembar * (1 + biayaBeli);
      const luarDaftar = setKode.size > 0 && !setKode.has(p.kode);
      if (!s) return { ...p, luarDaftar, status: 'menunggu', ket: galat, biaya, nilai: p.harga * lembar };

      // Gunakan barPenuh (termasuk candle hari berjalan yang sedang buka) + harga live agar posisi yang baru dibeli
      // hari ini tidak tertahan di status "Menunggu data".
      const barDasar = s.barPenuh?.length ? s.barPenuh : s.bar;
      const tglDasar = s.tanggalPenuh?.length ? s.tanggalPenuh : s.tanggalBar;
      const barPos = [...barDasar];
      const tglPos = [...tglDasar];

      let live = null;
      if (!dalamUji) {
        live = await tersimpan(`lomba-live:${p.kode}`, 30, () => yahoo.harga(`${p.kode}.JK`)).catch(() => null);
      }
      const hargaLive = live?.harga ?? s.hargaKutipan ?? barPos.at(-1)?.c ?? p.harga;

      if (tglPos.length > 0 && tglPos.at(-1) < p.tanggal && p.tanggal <= hariIniWib) {
        barPos.push({
          t: Math.floor(Date.now() / 1000),
          o: p.harga,
          h: Math.max(p.harga, hargaLive, live?.tertinggi ?? hargaLive),
          l: Math.min(p.harga, hargaLive, live?.terendah ?? hargaLive),
          c: hargaLive,
          v: live?.volume ?? 0,
        });
        tglPos.push(p.tanggal);
      } else if (live && Number.isFinite(live.harga) && barPos.length > 0) {
        const akhirBar = barPos.at(-1);
        const tglLive = live.waktu ? tanggalWib(live.waktu) : hariIniWib;
        if (tglPos.at(-1) < tglLive && tglLive <= hariIniWib) {
          barPos.push({
            t: live.waktu || Math.floor(Date.now() / 1000),
            o: live.tutupKemarin ?? akhirBar.c,
            h: Math.max(live.harga, live.tertinggi ?? live.harga),
            l: Math.min(live.harga, live.terendah ?? live.harga),
            c: live.harga,
            v: live.volume ?? 0,
          });
          tglPos.push(tglLive);
        } else {
          barPos[barPos.length - 1] = {
            ...akhirBar,
            h: Math.max(akhirBar.h, live.harga, live.tertinggi ?? live.harga),
            l: Math.min(akhirBar.l, live.harga, live.terendah ?? live.harga),
            c: live.harga,
          };
        }
      }

      const indPos = barPos.length === s.bar.length && barPos.at(-1) === s.bar.at(-1) ? s.ind : indikatorSaham(barPos);
      const kanalDi = (i) => s.kanalDi.get(i) ?? srSeri(barPos, {}, [i]).get(i) ?? [];
      const ev = evaluasiPosisi(barPos, indPos, tglPos, kanalDi, p, aturan, daftar.selesai ?? null);
      const hargaKini = ev.hargaKini ?? hargaLive;
      return { ...p, ...ev, luarDaftar, biaya, nilai: hargaKini * lembar * (1 - biayaJual), untungRp: hargaKini * lembar * (1 - biayaJual) - biaya };
    }),
  );
  const riwayat = (daftar.riwayat ?? []).map((r) => {
    const lembar = r.lot * 100;
    const untungRp = r.hargaJual * lembar * (1 - biayaJual) - r.harga * lembar * (1 + biayaBeli);
    const luarDaftar = setKode.size > 0 && !setKode.has(r.kode);
    return { ...r, luarDaftar, untungRp, hasilPct: (untungRp / (r.harga * lembar * (1 + biayaBeli))) * 100 };
  });
  const jumlah = (arr, f) => arr.reduce((s, x) => s + f(x), 0);
  const terealisasiCatatan = jumlah(riwayat, (r) => r.untungRp);
  const biayaTerbuka = jumlah(posisi, (p) => p.biaya);
  const nilaiTerbuka = jumlah(posisi, (p) => p.nilai);
  const modal = daftar.modal ?? null;
  const kasAktual = Number.isFinite(daftar.kasAktual) ? daftar.kasAktual : null;
  const kas = kasAktual != null ? kasAktual : modal != null ? modal + terealisasiCatatan - biayaTerbuka : null;
  const realizedValue = kas != null ? kas + biayaTerbuka : modal != null ? modal + terealisasiCatatan : null;
  const terealisasi = modal != null && realizedValue != null ? realizedValue - modal : terealisasiCatatan;
  const ekuitas = kas != null ? kas + nilaiTerbuka : null;
  return {
    modal,
    biayaBeli,
    biayaJual,
    kas,
    kasAktual,
    danaTertahan: biayaTerbuka,
    nilaiSaham: nilaiTerbuka,
    realizedValue,
    realizedHasilPct: modal ? (terealisasi / modal) * 100 : null,
    wajibCashOut: posisi.length > 0,
    ekuitas,
    hasilPct: modal ? ((ekuitas - modal) / modal) * 100 : null,
    terealisasi,
    belumTerealisasi: nilaiTerbuka - biayaTerbuka,
    posisi: posisi.sort((a, b) => (a.status === 'jual') - (b.status === 'jual') || a.tanggal.localeCompare(b.tanggal)).reverse(),
    riwayat: [...riwayat].sort((a, b) => b.tanggalJual.localeCompare(a.tanggalJual)),
  };
}

// gaya: 'tahan' | 'mingguan' | 'otomatis' (≤ 5 posisi → tahan, selebihnya mingguan; lihat GAYA_TAHAN).
export async function rencana(daftar, { segar = false, revisi = false, kodeRevisi = null, slot = 5, gaya = 'otomatis' } = {}) {
  const D = await muatData(daftar, { segar });
  const s = Math.min(10, Math.max(1, Math.round(slot) || 5));
  const g = GAYA_TAHAN[gaya] ? gaya : gayaUntuk(s);
  const uji = (x) => {
    const kunci = `${x}:${s}`;
    if (!D.harian.has(kunci)) D.harian.set(kunci, ujiHarian(D.saham, D.hariUji, D.pasarKuat, { slot: s, gaya: x }));
    return { ...D.harian.get(kunci), dari: D.hariUji[1], sampai: D.hariUji.at(-1) };
  };
  if (revisi) {
    await revisiTopPick(`lomba:${daftar.id}`, {
      kode: kodeRevisi,
      pertahankanKode: kodeRevisi ? [] : (daftar.posisi ?? []).map((p) => p.kode),
    });
  }
  // Top Pick dikunci: rencana yang sudah keluar dipantau sampai selesai; pilihan baru hanya mengisi slot kosong.
  const petaSaham = new Map(D.saham.map((x) => [x.kode, x]));
  const petaBaris = new Map(D.baris.map((b) => [b.kode, b]));
  const kandidatHariIni = pilihTopPick(D.baris.filter((b) => b.status !== 'hindari'), 8, UJI_TOP_PICK.lomba, {
    selesai: daftar.selesai ?? null,
  });
  const terkunci = await kunciTopPick(`lomba:${daftar.id}`, {
    kandidat: kandidatHariIni,
    tanggalKeputusan: D.tanggalKeputusan,
    ambilBar: async (k) => petaSaham.get(k)?.barPenuh ?? (await yahoo.candleHarian(`${k}.JK`)),
  });
  const topPick = terkunci.topPick.map((t) => {
    const kini = petaBaris.get(t.kode);
    return { ...t, spark: kini?.spark ?? [], ubah1h: kini?.ubah1h ?? null };
  });
  const kodeTerkunci = new Set(topPick.map((t) => t.kode));
  const kandidatTerbaru = kandidatHariIni
    .filter((k) => !kodeTerkunci.has(k.kode))
    .slice(0, 3)
    .map((k) => {
      const kini = petaBaris.get(k.kode);
      return { ...k, tanggalKeputusan: D.tanggalKeputusan, spark: kini?.spark ?? [], ubah1h: kini?.ubah1h ?? null };
    });
  const pekan = pekanRencana();
  const totalHariBursa = daftar.mulai && daftar.selesai ? hitungHariBursa(daftar.mulai, daftar.selesai) : null;
  const dariSisa = daftar.mulai && pekan.hariIni < daftar.mulai ? daftar.mulai : pekan.hariIni;
  const sisaHariBursa = daftar.selesai ? hitungHariBursa(dariSisa, daftar.selesai) : null;
  return {
    waktu: D.waktu,
    tanggalKeputusan: D.tanggalKeputusan,
    pekan,
    ketentuan: {
      modal: daftar.modal ?? null,
      mulai: daftar.mulai ?? null,
      selesai: daftar.selesai ?? null,
      jumlahSaham: daftar.kode.length,
      penilaian: daftar.penilaian ?? 'realized',
      leaderboard: daftar.leaderboard ?? [],
      pengumumanFinalis: daftar.pengumumanFinalis ?? null,
      babakFinal: daftar.babakFinal ?? null,
      totalHariBursa,
      sisaHariBursa,
    },
    gaya: { dipakai: g, otomatis: !GAYA_TAHAN[gaya], batasPosisiTahan: BATAS_POSISI_TAHAN, aturan: GAYA_TAHAN },
    pasar: D.pasar,
    topPick,
    kandidatTerbaru,
    riwayatTopPick: terkunci.riwayat,
    pilihan: D.pilihan,
    baris: D.baris,
    gagal: D.gagal,
    ujiMundur: D.ujiMundur,
    ujiHarian: { scaleout: uji('scaleout'), tahan: uji('tahan'), mingguan: uji('mingguan') },
    portofolio: await nilaiPortofolio(daftar, D.saham, GAYA_TAHAN[g]),
  };
}

// Rencana Top Pick yang dikunci: sekali dikeluarkan, Area Beli / SL / TP tidak dihitung ulang.
// Rencana dipantau harian dari candle yang sudah tutup sampai selesai (kena SL, TP + trailing, batas hari),
// kedaluwarsa (tidak menyentuh area beli dalam jendela masuk), atau batal (dibuka di bawah SL).
// Pilihan baru hanya mengisi slot yang kosong, supaya rencana tidak berganti-ganti di tengah jalan.

import { fileURLToPath } from 'node:url';
import { BerkasJson } from './simpan.js';
import { GAYA_TAHAN, langkahPosisi, posisiBaru, BIAYA_BELI, BIAYA_JUAL } from './mingguan.js';

const WIB_DETIK = 7 * 3600;
const TUTUP_BURSA_MENIT = 16 * 60 + 15; // sesi II BEI selesai 16:00 WIB; beri jeda 15 menit untuk data penutupan

export const tanggalWib = (t) => new Date((t + WIB_DETIK) * 1000).toISOString().slice(0, 10);

export function sesiBursa(kini = Date.now()) {
  const d = new Date(kini + WIB_DETIK * 1000);
  const hari = d.getUTCDay();
  const menit = d.getUTCHours() * 60 + d.getUTCMinutes();
  const hariKerja = hari >= 1 && hari <= 5;
  return {
    hariIni: d.toISOString().slice(0, 10),
    menit,
    hariKerja,
    berjalan: hariKerja && menit >= 9 * 60 && menit < TUTUP_BURSA_MENIT,
  };
}

// Buang candle hari ini bila bursa belum tutup: sinyal hanya dari candle yang sudah final,
// sehingga rencana yang sama berlaku sepanjang hari bursa.
export function barSelesai(bar, kini = Date.now()) {
  if (!bar?.length) return bar ?? [];
  const s = sesiBursa(kini);
  return tanggalWib(bar.at(-1).t) === s.hariIni && s.menit < TUTUP_BURSA_MENIT ? bar.slice(0, -1) : bar;
}

const hasilBersih = (keluar, masuk) => (keluar * (1 - BIAYA_JUAL)) / (masuk * (1 + BIAYA_BELI)) - 1;

// Jalankan satu rencana terkunci di atas candle harian yang sudah tutup (urut naik).
// Masuk: hari bursa pertama setelah keputusan yang menyentuh area beli (dibuka ≤ batas atas → harga buka;
// selain itu batas atas area beli). Dikelola dengan aturan Scale-Out 50/50 (TP1 → stop ke harga modal).
export function simulasiRencana(r, bar, { jendelaMasuk = 2, aturan = GAYA_TAHAN.scaleout } = {}) {
  const sesudah = (bar ?? []).filter((b) => tanggalWib(b.t) > r.tanggalKeputusan);
  let p = null;
  let tanggalMasuk = null;
  const selesai = (h, tgl) => {
    const sisa = hasilBersih(h.harga, p.masuk);
    const hasil = p.sudahTp1 && p.hargaTp1 ? 0.5 * hasilBersih(p.hargaTp1, p.masuk) + 0.5 * sisa : sisa;
    return {
      status: 'selesai',
      alasan: h.alasan,
      tanggalMasuk,
      hargaMasuk: p.masuk,
      tanggalKeluar: tgl,
      hargaKeluar: h.harga,
      sudahTp1: p.sudahTp1,
      hargaTp1: p.hargaTp1,
      hariDitahan: p.hariDitahan,
      hasilPct: hasil * 100,
    };
  };
  for (let k = 0; k < sesudah.length; k++) {
    const b = sesudah[k];
    const tgl = tanggalWib(b.t);
    if (!p) {
      if (k >= jendelaMasuk) break;
      if (b.o <= r.sl) return { status: 'batal', alasan: 'dibuka di bawah stop loss', tanggalKeluar: tgl };
      let masuk = null;
      if (b.o <= r.areaBeli[1]) masuk = b.o;
      else if (b.l <= r.areaBeli[1]) masuk = r.areaBeli[1];
      if (masuk == null) continue;
      p = posisiBaru(masuk, r);
      tanggalMasuk = tgl;
      const h = langkahPosisi(p, b, { hariMasuk: true, aturan });
      if (h) return selesai(h, tgl);
      continue;
    }
    const h = langkahPosisi(p, b, { aturan });
    if (h) return selesai(h, tgl);
  }
  if (!p) {
    if (sesudah.length >= jendelaMasuk) return { status: 'kedaluwarsa', alasan: `tidak menyentuh area beli dalam ${jendelaMasuk} hari bursa`, tanggalKeluar: tanggalWib(sesudah[jendelaMasuk - 1].t) };
    return { status: 'menunggu', sisaHari: jendelaMasuk - sesudah.length };
  }
  const akhir = sesudah.at(-1);
  return {
    status: 'aktif',
    tanggalMasuk,
    hargaMasuk: p.masuk,
    sudahTp1: p.sudahTp1,
    hargaTp1: p.hargaTp1,
    stopKini: p.stop,
    hariDitahan: p.hariDitahan,
    jualBesok: p.keluarBesok,
    hargaTerakhir: akhir.c,
    hasilBerjalanPct: (p.sudahTp1 && p.hargaTp1 ? 0.5 * hasilBersih(p.hargaTp1, p.masuk) + 0.5 * hasilBersih(akhir.c, p.masuk) : hasilBersih(akhir.c, p.masuk)) * 100,
  };
}

const SELESAI = new Set(['selesai', 'kedaluwarsa', 'batal']);

// Simpan hanya yang dibutuhkan untuk menjalankan dan menampilkan rencana; level harga tidak berubah lagi.
function bekukan(k, tanggalKeputusan) {
  const tp1 = k.tp1 ?? k.tp1ScaleOut ?? null;
  const tp1ScaleOut = k.tp1ScaleOut ?? k.tp1 ?? null;
  return {
    kode: k.kode,
    id: k.id ?? `idx:${k.kode}`,
    nama: k.nama ?? k.kode,
    tanggalKeputusan,
    dikunci: Date.now(),
    setup: k.setup ?? null,
    skor: k.skor ?? null,
    harga: k.harga,
    areaBeli: k.areaBeli,
    sl: k.sl,
    tp1ScaleOut,
    hargaBe: k.hargaBe ?? Math.round(k.harga * 1.006),
    tp1,
    tp2: k.tp2,
    potensiPct: k.potensiPct ?? (tp1 && k.harga ? ((tp1 - k.harga) / k.harga) * 100 : null),
    rr: k.rr ?? null,
    atrPct: k.atrPct,
    risikoPct: k.risikoPct ?? ((k.harga - k.sl) / k.harga) * 100,
    ditundaPasar: Boolean(k.ditundaPasar),
    pendekatan: k.pendekatan ?? [],
    pendekatanUtama: k.pendekatanUtama ?? null,
    jurnal: k.jurnal ?? null,
    strategiEksekusi: k.strategiEksekusi ?? null,
    sinyal: (k.sinyal ?? []).filter((s) => s.bobot > 0).slice(0, 4),
  };
}

// Peringatan dari candle hari berjalan (belum final): hanya info, tidak mengubah status rencana.
function peringatanHariIni(ev, r, barBerjalan) {
  if (!barBerjalan) return null;
  if (ev.status === 'menunggu' && barBerjalan.l <= r.areaBeli[1] && barBerjalan.l > r.sl) return `Hari ini harga sudah masuk Area Beli (terendah ${barBerjalan.l}).`;
  if (ev.status === 'aktif') {
    if (barBerjalan.l <= ev.stopKini) return `Hari ini harga sudah menyentuh stop ${Math.round(ev.stopKini)} — jalankan stop.`;
    if (!ev.sudahTp1 && barBerjalan.h >= r.tp1ScaleOut) return `Hari ini harga sudah menyentuh TP1 ${r.tp1ScaleOut} — jual 50% lalu geser stop ke harga modal.`;
  }
  return null;
}

// simpanan: { aktif: [rencana], riwayat: [rencana + hasilAkhir] }; kandidat: urutan Top Pick hari ini.
// barPerKode: Map kode → candle harian (boleh termasuk candle hari berjalan; dipotong di sini).
export function perbaruiTerkunci(simpanan, { kandidat = [], tanggalKeputusan, barPerKode = new Map(), maks = 2, jendelaMasuk = 2, kini = Date.now() } = {}) {
  const aktif = [];
  const riwayat = [...(simpanan?.riwayat ?? [])];
  for (const r of simpanan?.aktif ?? []) {
    const penuh = barPerKode.get(r.kode);
    if (!penuh) {
      aktif.push({ ...r, evaluasi: { status: 'menunggu', sisaHari: null, ket: 'data harga belum tersedia' } });
      continue;
    }
    const selesaiBar = barSelesai(penuh, kini);
    const ev = simulasiRencana(r, selesaiBar, { jendelaMasuk });
    if (SELESAI.has(ev.status)) {
      riwayat.unshift({ ...r, hasilAkhir: ev });
      continue;
    }
    const berjalan = selesaiBar.length < penuh.length ? penuh.at(-1) : null;
    aktif.push({ ...r, evaluasi: { ...ev, hargaKini: penuh.at(-1)?.c ?? null, peringatan: peringatanHariIni(ev, r, berjalan) } });
  }
  const dipegang = new Set(aktif.map((r) => r.kode));
  const sudahDipakai = new Set([...aktif, ...riwayat].filter((r) => r.tanggalKeputusan === tanggalKeputusan).map((r) => r.kode));
  if (tanggalKeputusan) {
    for (const k of kandidat) {
      if (aktif.length >= maks) break;
      if (!k?.kode || dipegang.has(k.kode) || sudahDipakai.has(k.kode)) continue;
      if (![k.harga, k.sl, k.tp1ScaleOut, k.tp2, k.atrPct].every(Number.isFinite) || !Array.isArray(k.areaBeli)) continue;
      aktif.push({ ...bekukan(k, tanggalKeputusan), evaluasi: { status: 'menunggu', sisaHari: jendelaMasuk } });
      dipegang.add(k.kode);
    }
  }
  return {
    simpanan: { aktif: aktif.map(({ evaluasi, ...r }) => r), riwayat: riwayat.slice(0, 60) },
    topPick: aktif.map((r, i) => ({ ...r, peringkat: i + 1 })),
    riwayat: riwayat.slice(0, 60),
  };
}

export function ringkasRiwayat(riwayat = []) {
  const selesai = riwayat.filter((r) => r.hasilAkhir?.status === 'selesai');
  const menang = selesai.filter((r) => r.hasilAkhir.hasilPct > 0).length;
  return {
    selesai: selesai.length,
    menang,
    winRate: selesai.length ? menang / selesai.length : null,
    rataHasilPct: selesai.length ? selesai.reduce((s, r) => s + r.hasilAkhir.hasilPct, 0) / selesai.length : null,
    kedaluwarsa: riwayat.filter((r) => r.hasilAkhir?.status === 'kedaluwarsa').length,
    batal: riwayat.filter((r) => r.hasilAkhir?.status === 'batal').length,
    direvisi: riwayat.filter((r) => r.hasilAkhir?.status === 'direvisi').length,
    daftar: riwayat.slice(0, 15).map((r) => ({ kode: r.kode, tanggalKeputusan: r.tanggalKeputusan, ...r.hasilAkhir })),
  };
}

// --- penyimpanan (data/rencana-terkunci.json) -------------------------------------------------

const berkas = new BerkasJson(fileURLToPath(new URL('../data/', import.meta.url)), 'rencana-terkunci.json', {});
let antre = Promise.resolve();

// Revisi manual/otomatis: pindahkan rencana terkunci lama (semua atau 1 kode tertentu) ke riwayat
// agar slot kosong diisi oleh kandidat Top Pick penutupan terbaru.
export function revisiTopPick(kunci, { kode = null, pertahankanKode = [] } = {}) {
  const dalamTes = Boolean(process.env.NODE_TEST_CONTEXT);
  const tahan = new Set(pertahankanKode);
  const kerja = antre.then(async () => {
    const semua = dalamTes ? {} : await berkas.baca();
    const lama = semua[kunci] ?? { aktif: [], riwayat: [] };
    const tglKini = tanggalWib(Math.floor(Date.now() / 1000));
    const tetap = [];
    const riwayat = [...(lama.riwayat ?? [])];
    for (const r of lama.aktif ?? []) {
      const harusRevisi = kode ? r.kode === kode : !tahan.has(r.kode);
      if (harusRevisi) {
        riwayat.unshift({
          ...r,
          hasilAkhir: {
            status: 'direvisi',
            alasan: 'diganti ke Top Pick penutupan terbaru',
            tanggalKeluar: tglKini,
          },
        });
      } else {
        tetap.push(r);
      }
    }
    semua[kunci] = { aktif: tetap, riwayat: riwayat.slice(0, 60) };
    if (!dalamTes) await berkas.tulis(semua);
    return semua[kunci];
  });
  antre = kerja.catch(() => {});
  return kerja;
}

// kunci: 'screener:idx' | 'lomba:<id>'. ambilBar(kode) → candle harian (async).
export function kunciTopPick(kunci, { kandidat, tanggalKeputusan, ambilBar, maks = 2 }) {
  const dalamTes = Boolean(process.env.NODE_TEST_CONTEXT);
  const kerja = antre.then(async () => {
    const semua = dalamTes ? {} : await berkas.baca();
    const lama = semua[kunci] ?? { aktif: [], riwayat: [] };
    const barPerKode = new Map();
    await Promise.all(
      (lama.aktif ?? []).map(async (r) => {
        try {
          barPerKode.set(r.kode, await ambilBar(r.kode));
        } catch (e) {
          console.warn(`[rencana-terkunci] ${r.kode}: ${e.message}`);
        }
      }),
    );
    const h = perbaruiTerkunci(lama, { kandidat, tanggalKeputusan, barPerKode, maks });
    if (!dalamTes && JSON.stringify(h.simpanan) !== JSON.stringify(lama)) {
      semua[kunci] = h.simpanan;
      await berkas.tulis(semua);
    }
    return { topPick: h.topPick, riwayat: ringkasRiwayat(h.riwayat) };
  });
  antre = kerja.catch(() => {});
  return kerja;
}

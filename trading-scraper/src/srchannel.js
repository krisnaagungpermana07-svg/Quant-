/*
 * This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
 * If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Port JavaScript dari indikator TradingView "Support Resistance Channels" (SRchannel), Pine Script v6,
 * © LonesomeTheBlue, dirilis di bawah MPL 2.0. Logika dipertahankan baris demi baris; perbedaan yang
 * disengaja ditandai "BEDA:" di bawah. Berkas ini tetap berlisensi MPL 2.0 (terpisah dari kode lain).
 */

// Nilai bawaan sama dengan input indikator aslinya.
export const BAWAAN = {
  periode: 10, // Pivot Period
  sumber: 'High/Low', // Source: 'High/Low' | 'Close/Open'
  lebarMaksPct: 5, // Maximum Channel Width %
  kekuatanMin: 1, // Minimum Strength
  jumlahMaks: 6, // Maximum Number of S/R
  lookback: 290, // Loopback Period
};

// ta.pivothigh / ta.pivotlow: nilai bar tengah (i - prd) bila ia puncak/lembah di antara prd bar kiri & kanan.
// Untuk nilai kembar (sering di saham IDX yang harganya berfraksi), yang dipakai bar paling kiri:
// harus lebih ekstrem dari semua bar kiri, dan minimal sama dengan bar kanan.
export function pivotTinggi(src, i, prd) {
  const c = i - prd;
  if (c - prd < 0) return NaN;
  const v = src[c];
  for (let k = 1; k <= prd; k++) if (!(v > src[c - k]) || !(v >= src[c + k])) return NaN;
  return v;
}

export function pivotRendah(src, i, prd) {
  const c = i - prd;
  if (c - prd < 0) return NaN;
  const v = src[c];
  for (let k = 1; k <= prd; k++) if (!(v < src[c - k]) || !(v <= src[c + k])) return NaN;
  return v;
}

// bar: [{ h, l, o, c }] urut naik. Hasil: kanal S/R pada bar terakhir, terkuat lebih dulu.
export function srChannel(bar, opsi = {}) {
  return bar.length ? srSeri(bar, opsi, [bar.length - 1]).get(bar.length - 1) : [];
}

// Kanal "seperti terlihat pada bar i" untuk tiap i di `indeks`, dalam satu kali jalan. Indikator ini
// dihitung bar demi bar, jadi snapshot di bar i hanya memakai data sampai i (aman untuk uji mundur).
// Hasil: Map i → kanal.
export function srSeri(bar, opsi = {}, indeks = []) {
  const { periode: prd, sumber, lebarMaksPct, kekuatanMin, jumlahMaks, lookback } = { ...BAWAAN, ...opsi };
  const ingin = new Set(indeks);
  const hasil = new Map();
  const maxnumsr = jumlahMaks - 1;
  const n = bar.length;
  const high = bar.map((b) => b.h);
  const low = bar.map((b) => b.l);
  const src1 = sumber === 'High/Low' ? high : bar.map((b) => Math.max(b.c, b.o));
  const src2 = sumber === 'High/Low' ? low : bar.map((b) => Math.min(b.c, b.o));

  const pivotvals = []; // indeks 0 = pivot terbaru (array.unshift)
  const pivotlocs = [];
  const suportresistance = new Array(20).fill(0); // [atas0, bawah0, atas1, bawah1, ...]
  // TAMBAHAN (tidak digambar di aslinya): rincian kekuatan tiap kanal — skor total seperti di Pine
  // (20 per pivot + jumlah bar yang menyentuh kanal), jumlah pivot, dan jumlah sentuhan.
  const rincian = new Array(10).fill(null);

  // Yang digambar (get_level/get_color): kanal dengan batas atas ≠ 0, maksimal jumlahMaks,
  // diwarnai menurut penutupan bar i.
  const gambar = (i) => {
    const tutup = bar[i].c;
    const kanal = [];
    for (let x = 0; x <= Math.min(9, maxnumsr); x++) {
      const atas = suportresistance[x * 2];
      const bawah = suportresistance[x * 2 + 1];
      if (atas === 0) continue;
      const jenis = atas > tutup && bawah > tutup ? 'resisten' : atas < tutup && bawah < tutup ? 'support' : 'di-kanal';
      kanal.push({ atas, bawah, jenis, peringkat: x + 1, ...rincian[x] });
    }
    return kanal;
  };

  for (let i = 0; i < n; i++) {
    const ph = pivotTinggi(src1, i, prd);
    const pl = pivotRendah(src2, i, prd);
    const adaPh = Number.isFinite(ph) && ph !== 0; // bool(ph) di Pine: bukan na dan bukan 0
    const adaPl = Number.isFinite(pl) && pl !== 0;
    if (!adaPh && !adaPl) {
      if (ingin.has(i)) hasil.set(i, gambar(i));
      continue;
    }

    // BEDA: Pine memberi na untuk ta.highest(300)/ta.lowest(300) sebelum ada 300 bar (lebar kanal jadi na
    // dan semua kanal hanya selebar satu pivot). Di sini dipakai bar yang tersedia bila kurang dari 300.
    let tertinggi = -Infinity;
    let terendah = Infinity;
    for (let k = Math.max(0, i - 299); k <= i; k++) {
      if (high[k] > tertinggi) tertinggi = high[k];
      if (low[k] < terendah) terendah = low[k];
    }
    const cwidth = ((tertinggi - terendah) * lebarMaksPct) / 100;

    // get/keep Pivot levels
    pivotvals.unshift(adaPh ? ph : pl);
    pivotlocs.unshift(i);
    for (let x = pivotvals.length - 1; x >= 0; x--) {
      if (i - pivotlocs[x] > lookback) {
        pivotvals.pop();
        pivotlocs.pop();
        continue;
      }
      break;
    }

    // find/create SR channel of a pivot point
    const getSrVals = (ind) => {
      let lo = pivotvals[ind];
      let hi = lo;
      let numpp = 0;
      for (let y = 0; y < pivotvals.length; y++) {
        const cpp = pivotvals[y];
        const wdth = cpp <= hi ? hi - cpp : cpp - lo;
        if (wdth <= cwidth) {
          if (cpp <= hi) lo = Math.min(lo, cpp);
          else hi = Math.max(hi, cpp);
          numpp += 20; // tiap pivot bernilai 20
        }
      }
      return [hi, lo, numpp];
    };

    const supres = []; // [kekuatan, atas, bawah] per pivot
    const stren = new Array(10).fill(0);
    const jumlahPivot = [];
    const sentuhan = [];
    for (let x = 0; x < pivotvals.length; x++) {
      const [hi, lo, strength] = getSrVals(x);
      supres.push(strength, hi, lo);
      jumlahPivot.push(strength / 20);
    }

    // tambah kekuatan: jumlah bar (dalam lookback) yang high atau low-nya masuk kanal
    for (let x = 0; x < pivotvals.length; x++) {
      const h = supres[x * 3 + 1];
      const l = supres[x * 3 + 2];
      let s = 0;
      for (let y = 0; y <= lookback && i - y >= 0; y++) {
        const hy = high[i - y];
        const ly = low[i - y];
        if ((hy <= h && hy >= l) || (ly <= h && ly >= l)) s++;
      }
      supres[x * 3] += s;
      sentuhan.push(s);
    }

    // reset SR levels, lalu ambil kanal terkuat berulang kali
    suportresistance.fill(0);
    rincian.fill(null);
    let src = 0;
    for (let x = 0; x < pivotvals.length; x++) {
      let stv = -1;
      let stl = -1;
      for (let y = 0; y < pivotvals.length; y++) {
        if (supres[y * 3] > stv && supres[y * 3] >= kekuatanMin * 20) {
          stv = supres[y * 3];
          stl = y;
        }
      }
      if (stl >= 0) {
        const hh = supres[stl * 3 + 1];
        const ll = supres[stl * 3 + 2];
        suportresistance[src * 2] = hh;
        suportresistance[src * 2 + 1] = ll;
        stren[src] = supres[stl * 3];
        rincian[src] = { kekuatan: supres[stl * 3], pivot: jumlahPivot[stl], sentuhan: sentuhan[stl] };
        // pivot yang sudah tercakup kanal ini tidak dipakai lagi
        for (let y = 0; y < pivotvals.length; y++) {
          const a = supres[y * 3 + 1];
          const b = supres[y * 3 + 2];
          if ((a <= hh && a >= ll) || (b <= hh && b >= ll)) supres[y * 3] = -1;
        }
        src++;
        if (src >= 10) break;
      }
    }

    // Pengurutan menurut kekuatan, disalin apa adanya dari aslinya (termasuk stren[x] yang tidak ikut
    // ditukar). Karena kanal sudah terambil dari yang terkuat, loop ini praktis tidak pernah menukar.
    for (let x = 0; x <= 8; x++) {
      for (let y = x + 1; y <= 9; y++) {
        if (stren[y] > stren[x]) {
          stren[y] = stren[x];
          for (const k of [0, 1]) {
            const tmp = suportresistance[y * 2 + k];
            suportresistance[y * 2 + k] = suportresistance[x * 2 + k];
            suportresistance[x * 2 + k] = tmp;
          }
          [rincian[x], rincian[y]] = [rincian[y], rincian[x]];
        }
      }
    }
    if (ingin.has(i)) hasil.set(i, gambar(i));
  }
  return hasil;
}

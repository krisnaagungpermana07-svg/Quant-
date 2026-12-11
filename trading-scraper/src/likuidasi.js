// Perkiraan peta likuidasi (liquidation map).
//
// Tidak ada bursa yang membuka posisi tiap trader, jadi peta ini adalah MODEL, sama seperti
// yang dipakai situs-situs peta likuidasi: tiap kali open interest naik dalam satu jam, anggap
// posisi baru sebesar kenaikan itu dibuka di harga rata-rata jam tersebut, dibagi long/short
// menurut rasio taker, dan disebar ke beberapa tingkat leverage. Posisi dianggap hilang kalau
// harga sudah menyentuh harga likuidasinya, atau berkurang proporsional ketika OI turun.
// Yang tersisa = tumpukan harga likuidasi yang masih "menunggu" disentuh.

export const LEVERAGE = [
  [5, 0.1],
  [10, 0.3],
  [25, 0.25],
  [50, 0.2],
  [100, 0.15],
];
const MARGIN_PEMELIHARAAN = 0.005;

export function hargaLikuidasi(masuk, lev, sisi) {
  return sisi === 'long'
    ? masuk * (1 - 1 / lev + MARGIN_PEMELIHARAAN)
    : masuk * (1 + 1 / lev - MARGIN_PEMELIHARAAN);
}

// jam: [{ t, oi (USD), porsiLong (0–1), h, l, c }] urut naik waktu.
// skala: pengali untuk menaikkan OI satu bursa ke OI agregat semua bursa.
export function petaLikuidasi(jam, { hargaKini, rentang = 0.12, jumlahBin = 48, skala = 1 } = {}) {
  let posisi = [];
  for (let i = 1; i < jam.length; i++) {
    const a = jam[i - 1];
    const b = jam[i];
    // Posisi lama yang tersentuh rentang harga jam ini terlikuidasi.
    posisi = posisi.filter((p) => (p.sisi === 'long' ? b.l > p.liq : b.h < p.liq));
    const d = b.oi - a.oi;
    if (d > 0) {
      const masuk = (b.h + b.l + b.c) / 3;
      const pl = Math.min(0.8, Math.max(0.2, b.porsiLong ?? 0.5));
      for (const [lev, bobot] of LEVERAGE) {
        posisi.push({ sisi: 'long', liq: hargaLikuidasi(masuk, lev, 'long'), nilai: d * bobot * pl, lev });
        posisi.push({ sisi: 'short', liq: hargaLikuidasi(masuk, lev, 'short'), nilai: d * bobot * (1 - pl), lev });
      }
    } else if (d < 0 && a.oi > 0) {
      const sisa = Math.max(0, 1 + d / a.oi);
      for (const p of posisi) p.nilai *= sisa;
    }
  }

  const bawah = hargaKini * (1 - rentang);
  const atas = hargaKini * (1 + rentang);
  const lebar = (atas - bawah) / jumlahBin;
  const bin = Array.from({ length: jumlahBin }, (_, i) => ({
    bawah: bawah + i * lebar,
    atas: bawah + (i + 1) * lebar,
    long: 0,
    short: 0,
  }));
  for (const p of posisi) {
    if (p.liq < bawah || p.liq >= atas) continue;
    // Long hanya berarti di bawah harga kini, short di atasnya.
    if ((p.sisi === 'long' && p.liq > hargaKini) || (p.sisi === 'short' && p.liq < hargaKini)) continue;
    bin[Math.floor((p.liq - bawah) / lebar)][p.sisi] += p.nilai * skala;
  }

  // Kumulatif: long dijumlah dari harga kini ke bawah, short dari harga kini ke atas.
  // (Long hanya ada di bawah harga kini dan short di atasnya, jadi cukup dijumlah searah.)
  let k = 0;
  for (let i = jumlahBin - 1; i >= 0; i--) bin[i].kumLong = k += bin[i].long;
  k = 0;
  for (const b of bin) b.kumShort = k += b.short;
  const terbesar = (sisi) => bin.reduce((m, b) => (b[sisi] > (m?.[sisi] ?? 0) ? b : m), null);
  return {
    hargaKini,
    bin,
    totalLong: bin.reduce((s, b) => s + b.long, 0),
    totalShort: bin.reduce((s, b) => s + b.short, 0),
    klasterLong: terbesar('long'),
    klasterShort: terbesar('short'),
  };
}

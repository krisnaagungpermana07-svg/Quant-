// Indikator teknikal atas deret harga penutupan. Keluaran sepanjang masukan; null sampai cukup data.

export function sma(nilai, periode) {
  const hasil = new Array(nilai.length).fill(null);
  let jumlah = 0;
  for (let i = 0; i < nilai.length; i++) {
    jumlah += nilai[i];
    if (i >= periode) jumlah -= nilai[i - periode];
    if (i >= periode - 1) hasil[i] = jumlah / periode;
  }
  return hasil;
}

// ATR Wilder: true range = maks(h − l, |h − c kemarin|, |l − c kemarin|); rata-rata awal sederhana, lalu dihaluskan.
export function atr(bar, periode = 14) {
  const hasil = new Array(bar.length).fill(null);
  if (bar.length <= periode) return hasil;
  const tr = bar.map((b, i) => (i === 0 ? b.h - b.l : Math.max(b.h - b.l, Math.abs(b.h - bar[i - 1].c), Math.abs(b.l - bar[i - 1].c))));
  let a = tr.slice(1, periode + 1).reduce((s, x) => s + x, 0) / periode;
  hasil[periode] = a;
  for (let i = periode + 1; i < bar.length; i++) {
    a = (a * (periode - 1) + tr[i]) / periode;
    hasil[i] = a;
  }
  return hasil;
}

// RSI Wilder: rata-rata awal = rata-rata sederhana 14 perubahan pertama, lalu dihaluskan (n−1)/n.
export function rsi(nilai, periode = 14) {
  const hasil = new Array(nilai.length).fill(null);
  if (nilai.length <= periode) return hasil;
  let naik = 0;
  let turun = 0;
  for (let i = 1; i <= periode; i++) {
    const d = nilai[i] - nilai[i - 1];
    if (d > 0) naik += d;
    else turun -= d;
  }
  naik /= periode;
  turun /= periode;
  const hitung = () => (turun === 0 ? 100 : 100 - 100 / (1 + naik / turun));
  hasil[periode] = hitung();
  for (let i = periode + 1; i < nilai.length; i++) {
    const d = nilai[i] - nilai[i - 1];
    naik = (naik * (periode - 1) + Math.max(d, 0)) / periode;
    turun = (turun * (periode - 1) + Math.max(-d, 0)) / periode;
    hasil[i] = hitung();
  }
  return hasil;
}

// EMA (Exponential Moving Average): bibit awal = SMA periode pertama yang valid, lalu k = 2 / (periode + 1).
export function ema(nilai, periode) {
  const n = Array.isArray(nilai) ? nilai.length : 0;
  const hasil = new Array(n).fill(null);
  if (n < periode || periode <= 0) return hasil;
  const k = 2 / (periode + 1);
  let jum = 0;
  let hitungValid = 0;
  let e = null;
  for (let i = 0; i < n; i++) {
    const v = nilai[i];
    if (!Number.isFinite(v)) continue;
    if (e === null) {
      jum += v;
      hitungValid++;
      if (hitungValid === periode) {
        e = jum / periode;
        hasil[i] = e;
      }
    } else {
      e = v * k + e * (1 - k);
      hasil[i] = e;
    }
  }
  return hasil;
}

// MACD (12, 26, 9): garis = EMA(cepat) - EMA(lambat), signal = EMA(garis, sinyal), hist = garis - signal.
export function macd(nilai, cepat = 12, lambat = 26, sinyal = 9) {
  const n = Array.isArray(nilai) ? nilai.length : 0;
  const eCepat = ema(nilai, cepat);
  const eLambat = ema(nilai, lambat);
  const garis = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    if (eCepat[i] != null && eLambat[i] != null) garis[i] = eCepat[i] - eLambat[i];
  }
  const signal = ema(garis, sinyal);
  const hist = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    if (garis[i] != null && signal[i] != null) hist[i] = garis[i] - signal[i];
  }
  return { garis, signal, hist };
}

// Frog-in-the-Pan (Da, Gurun, Warachka 2014 — RFS): mengukur kontinuitas tren 20 hari terakhir vs lonjakan ekstrem.
export function frogInThePan(tutup, jendela = 20) {
  const bersih = Array.isArray(tutup) ? tutup.filter((x) => Number.isFinite(x) && x > 0) : [];
  if (bersih.length < 6) return { rasioHijau: 0, lonjakanMaks: 0, kontinu: false };
  const mulai = Math.max(1, bersih.length - jendela);
  let hijau = 0;
  let total = 0;
  let lonjakanMaks = 0;
  for (let i = mulai; i < bersih.length; i++) {
    const ret = (bersih[i] - bersih[i - 1]) / bersih[i - 1];
    total++;
    if (ret >= -0.002) hijau++;
    if (ret > lonjakanMaks) lonjakanMaks = ret;
  }
  const rasioHijau = total > 0 ? +(hijau / total).toFixed(2) : 0;
  const naikBersih = bersih.at(-1) > bersih[mulai - 1];
  return {
    rasioHijau,
    lonjakanMaks: +lonjakanMaks.toFixed(4),
    kontinu: naikBersih && rasioHijau >= 0.45 && lonjakanMaks <= 0.14,
  };
}


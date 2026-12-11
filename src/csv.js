// Ekspor candle ke CSV standar (koma, titik desimal) — terbaca di Excel, Google Sheets, dan pandas.

const WIB = 7 * 3600;

export function waktuWib(detik, intraday) {
  const iso = new Date((detik + WIB) * 1000).toISOString();
  return intraday ? `${iso.slice(0, 10)} ${iso.slice(11, 16)}` : iso.slice(0, 10);
}

export function keCsv({ bar, sma20, sma50, sma100, sma200, rsi14, intraday, mataUang }) {
  const angka = (v, d = 4) => (v == null ? '' : String(+v.toFixed(d)));
  const baris = [`waktu_wib,open,high,low,close,volume,sma20,sma50,sma100,sma200,rsi14,mata_uang`];
  bar.forEach((b, i) => {
    baris.push(
      [
        waktuWib(b.t, intraday),
        angka(b.o, 8), angka(b.h, 8), angka(b.l, 8), angka(b.c, 8),
        angka(b.v, 8),
        angka(sma20[i]), angka(sma50[i]), angka(sma100?.[i]), angka(sma200?.[i]), angka(rsi14[i], 2),
        mataUang,
      ].join(','),
    );
  });
  return baris.join('\r\n') + '\r\n';
}

// Dana sudah termasuk biaya beli, sehingga pembulatan lot tidak melampaui kas.
export function lotDariDana(dana, harga, biayaBeli) {
  if (![dana, harga, biayaBeli].every(Number.isFinite) || dana <= 0 || harga <= 0 || biayaBeli < 0) return 0;
  return Math.floor(dana / (harga * 100 * (1 + biayaBeli)));
}

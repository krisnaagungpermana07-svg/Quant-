// Harga terakhir tetap bisa dilihat ketika sumber gagal, tetapi bukan sinyal aktif.
export function gabungKutipan(lama, baru, waktu = Date.now()) {
  return Object.fromEntries(Object.entries(baru).map(([id, k]) => {
    if (!k?.galat && Number.isFinite(k?.harga)) {
      return [id, { ...k, basi: false, diambil: waktu }];
    }
    return [id, {
      ...(lama[id] ?? {}),
      basi: true,
      galat: k?.galat || 'Harga tidak tersedia',
    }];
  }));
}

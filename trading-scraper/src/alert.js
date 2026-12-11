// Aturan alert harga. Tiap aturan sekali picu: setelah terpicu statusnya "terpicu"
// sampai diaktifkan lagi dari dasbor.

export const KONDISI = {
  di_atas: { label: 'harga ≥', satuan: 'harga' },
  di_bawah: { label: 'harga ≤', satuan: 'harga' },
  naik_pct: { label: 'naik harian ≥', satuan: '%' },
  turun_pct: { label: 'turun harian ≥', satuan: '%' },
};

export function periksaAturan(masukan) {
  const { id, kondisi, catatan } = masukan ?? {};
  const nilai = Number(masukan?.nilai);
  if (!/^(idx|kripto|global):/.test(id ?? '')) return 'Simbol tidak valid';
  if (!KONDISI[kondisi]) return 'Kondisi tidak dikenal';
  if (!Number.isFinite(nilai) || nilai <= 0) return 'Nilai harus angka positif';
  if (catatan != null && String(catatan).length > 200) return 'Catatan terlalu panjang';
  return null;
}

// Kutipan = { harga, perubahanPct }.
export function terpenuhi(aturan, kutipan) {
  if (!kutipan || kutipan.basi || kutipan.galat || !Number.isFinite(kutipan.harga)) return false;
  const p = kutipan.perubahanPct;
  switch (aturan.kondisi) {
    case 'di_atas':
      return kutipan.harga >= aturan.nilai;
    case 'di_bawah':
      return kutipan.harga <= aturan.nilai;
    case 'naik_pct':
      return Number.isFinite(p) && p >= aturan.nilai;
    case 'turun_pct':
      return Number.isFinite(p) && p <= -aturan.nilai;
    default:
      return false;
  }
}

// Kembalikan aturan yang baru terpicu (dan tandai di tempat).
export function evaluasi(daftarAturan, kutipanPerId, waktu = Date.now()) {
  const baru = [];
  for (const a of daftarAturan) {
    if (a.status !== 'aktif') continue;
    const k = kutipanPerId[a.id];
    if (terpenuhi(a, k)) {
      a.status = 'terpicu';
      a.terpicu = { waktu, harga: k.harga, perubahanPct: k.perubahanPct ?? null };
      baru.push(a);
    }
  }
  return baru;
}

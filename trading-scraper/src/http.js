// Pengambil HTTP bersama: User-Agent peramban, batas waktu, dan cache dalam memori.

export const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128 Safari/537.36';

export class GalatHttp extends Error {
  constructor(url, status, isi) {
    super(`HTTP ${status} dari ${new URL(url).host}`);
    this.status = status;
    this.isi = isi;
  }
}

export async function ambil(url, { headers = {}, batasMs = 15000, jenis = 'json' } = {}) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: '*/*', ...headers },
    signal: AbortSignal.timeout(batasMs),
  });
  if (!res.ok) throw new GalatHttp(url, res.status, (await res.text()).slice(0, 300));
  return jenis === 'json' ? res.json() : res.text();
}

// Cache TTL dengan dua perilaku penting:
// - permintaan serentak untuk kunci yang sama berbagi satu fetch;
// - nilai kedaluwarsa tidak dikembalikan saat sumber gagal; pemanggil menerima galat.
//   Harga terakhir untuk tampilan disimpan terpisah oleh server dan ditandai basi.
const simpanan = new Map();

export async function tersimpan(kunci, ttlDetik, muat) {
  const ada = simpanan.get(kunci);
  const kini = Date.now();
  if (ada?.nilai !== undefined && ada.kedaluwarsa > kini) return ada.nilai;
  if (ada?.janji) return ada.janji;

  const janji = muat()
    .then((nilai) => {
      simpanan.set(kunci, { nilai, kedaluwarsa: Date.now() + ttlDetik * 1000 });
      return nilai;
    })
    .catch((e) => {
      simpanan.delete(kunci);
      throw e;
    });
  simpanan.set(kunci, { ...ada, janji });
  return janji;
}

// Buang isi cache supaya permintaan berikutnya memuat ulang (tombol "Muat ulang").
export function lupakan(kunci) {
  simpanan.delete(kunci);
}

// Data berat dimuat di latar. Nilai kedaluwarsa tidak dipakai untuk skor/sinyal;
// undefined berarti data belum siap atau sedang diperbarui.
const latarSimpanan = new Map();

export function latar(kunci, ttlDetik, muat) {
  const e = latarSimpanan.get(kunci) ?? { nilai: undefined, kedaluwarsa: 0, jalan: null };
  latarSimpanan.set(kunci, e);
  if (!e.jalan && e.kedaluwarsa <= Date.now()) {
    e.jalan = muat()
      .then((nilai) => {
        e.nilai = nilai;
        e.kedaluwarsa = Date.now() + ttlDetik * 1000;
      })
      .catch((err) => {
        console.warn(`[latar] ${kunci}: ${err.message}`);
        e.nilai = undefined;
        e.kedaluwarsa = Date.now() + 60_000; // coba lagi semenit kemudian
      })
      .finally(() => (e.jalan = null));
  }
  return e.kedaluwarsa > Date.now() ? e.nilai : undefined;
}

// Jalankan fn atas tiap butir dengan paling banyak `n` sekaligus.
export async function petaTerbatas(butir, n, fn) {
  const hasil = new Array(butir.length);
  let i = 0;
  const pekerja = Array.from({ length: Math.min(n, butir.length) }, async () => {
    while (i < butir.length) {
      const k = i++;
      hasil[k] = await fn(butir[k], k).then(
        (nilai) => ({ ok: true, nilai }),
        (galat) => ({ ok: false, galat }),
      );
    }
  });
  await Promise.all(pekerja);
  return hasil;
}

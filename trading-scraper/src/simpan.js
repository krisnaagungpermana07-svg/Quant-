// Penyimpanan JSON sederhana di folder data/ (watchlist dan alert).

import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

export class BerkasJson {
  constructor(folder, nama, awal) {
    this.folder = folder;
    this.jalur = join(folder, nama);
    this.awal = awal;
    this.antre = Promise.resolve();
  }

  async baca() {
    try {
      return JSON.parse(await readFile(this.jalur, 'utf8'));
    } catch (e) {
      if (e.code !== 'ENOENT') console.warn(`[simpan] ${this.jalur} rusak (${e.message}); memakai isi awal`);
      return structuredClone(this.awal);
    }
  }

  // Tulis lewat berkas sementara lalu rename, supaya berkas tidak setengah jadi kalau proses mati.
  tulis(isi) {
    const teks = JSON.stringify(isi, null, 2);
    const kerja = this.antre.then(async () => {
      await mkdir(this.folder, { recursive: true });
      const sementara = this.jalur + '.tmp';
      await writeFile(sementara, teks);
      await rename(sementara, this.jalur);
    });
    this.antre = kerja.catch(() => {}); // tulisan gagal tidak memblokir tulisan berikutnya
    return kerja;
  }
}

// Komponen tampilan bersama Screener & Lomba: tabel yang bisa diurutkan, sparkline, chip sinyal,
// batang skor, dan ubin statistik.

import { el } from './util.js';

export function chipSinyal(s) {
  const arah = s.bobot > 0 ? 'plus' : s.bobot < 0 ? 'minus' : 'info';
  const ikon = s.bobot > 0 ? '▲' : s.bobot < 0 ? '▼' : 'ⓘ';
  return el('span', { kelas: `chip-sinyal ${arah}`, title: `${s.ket} (${s.bobot > 0 ? '+' : ''}${s.bobot})` }, `${ikon} ${s.label}`);
}

export function batangSkor(skor) {
  return el(
    'span',
    { kelas: 'skor', title: `Skor ${skor}/100` },
    el('span', { kelas: 'skor-isi', style: `--p:${skor}%` }),
    el('b', { teks: String(skor) }),
  );
}

// Sparkline SVG kecil; warna mengikuti arah awal→akhir.
export function spark(nilai, lebar = 88, tinggi = 24) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${lebar} ${tinggi}`);
  svg.setAttribute('width', lebar);
  svg.setAttribute('height', tinggi);
  svg.setAttribute('class', 'spark');
  svg.setAttribute('aria-hidden', 'true');
  if (!nilai?.length) return svg;
  const min = Math.min(...nilai);
  const max = Math.max(...nilai);
  const r = max - min || 1;
  const titik = nilai.map((v, i) => `${((i / (nilai.length - 1)) * lebar).toFixed(1)},${(tinggi - 2 - ((v - min) / r) * (tinggi - 4)).toFixed(1)}`);
  const p = document.createElementNS(ns, 'polyline');
  p.setAttribute('points', titik.join(' '));
  p.setAttribute('class', nilai.at(-1) >= nilai[0] ? 'spark-naik' : 'spark-turun');
  svg.append(p);
  return svg;
}

export function tabel({ kolom, baris, urut, onUrut, onPilih, pilihan }) {
  const kepala = el(
    'tr',
    {},
    kolom.map((k) => {
      const aktif = urut.kolom === k.kunci;
      return el(
        'th',
        { kelas: k.kelas, scope: 'col', title: k.judul, 'aria-sort': aktif ? (urut.arah > 0 ? 'ascending' : 'descending') : null },
        k.nilai
          ? el('button', { type: 'button', kelas: 'th-urut', onclick: () => onUrut(k.kunci) }, k.label, aktif ? (urut.arah > 0 ? ' ▲' : ' ▼') : '')
          : k.label,
      );
    }),
  );
  const isi = baris.map((b) =>
    el(
      'tr',
      {
        tabindex: onPilih ? '0' : null,
        'aria-selected': pilihan && pilihan(b) ? 'true' : null,
        onclick: onPilih ? () => onPilih(b) : null,
        onkeydown: onPilih ? (e) => e.key === 'Enter' && onPilih(b) : null,
      },
      kolom.map((k) => el('td', { kelas: k.kelas }, k.tampil(b))),
    ),
  );
  return el('div', { kelas: 'tabel-gulir' }, el('table', { kelas: 'tabel' }, el('thead', {}, kepala), el('tbody', {}, isi)));
}

export function urutkan(baris, kolom, urut) {
  const k = kolom.find((x) => x.kunci === urut.kolom);
  if (!k?.nilai) return baris;
  return [...baris].sort((a, b) => {
    const va = k.nilai(a);
    const vb = k.nilai(b);
    if (va == null && vb == null) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    return (typeof va === 'string' ? va.localeCompare(vb) : va - vb) * urut.arah;
  });
}

export const gantiUrut = (urut, kunci) => {
  if (urut.kolom === kunci) urut.arah *= -1;
  else Object.assign(urut, { kolom: kunci, arah: -1 });
};

export function ubin(label, nilai, sub, ekstra) {
  return el('div', { kelas: 'ubin' }, el('div', { kelas: 'ubin-label', teks: label }), el('div', { kelas: 'ubin-nilai' }, nilai), sub && el('div', { kelas: 'ubin-sub' }, sub), ekstra);
}

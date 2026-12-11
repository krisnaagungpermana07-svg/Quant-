// Mesin Visualisasi SVG Murni Gaya Arthara untuk Terminal Makro Global–Indonesia:
// Seluruh elemen dibangun murni menggunakan document.createElementNS & el() berbasis node DOM.

import { el, fmtAngka, token, alfa } from './util.js';

const NS = 'http://www.w3.org/2000/svg';
let idGradienUnik = 0;

function svgEl(tag, atribut = {}, ...anak) {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(atribut)) {
    if (v == null || v === false) continue;
    node.setAttribute(k, String(v));
  }
  for (const a of anak.flat()) {
    if (a == null || a === false) continue;
    if (typeof a === 'string') node.appendChild(document.createTextNode(a));
    else node.appendChild(a);
  }
  return node;
}

// Fungsi murni penentu posisi horizontal pada dot-plot dunia (menjepit pencilan ekstrem seperti Turki 30,1%)
export function hitungPosisiDotPlot(nilai, minSkala = -0.5, maksSkala = 8.0) {
  const rentang = maksSkala - minSkala || 1;
  const mentah = ((nilai ?? 0) - minSkala) / rentang;
  if (mentah > 1) return { rasio: 1, terpotongKanan: true, terpotongKiri: false };
  if (mentah < 0) return { rasio: 0, terpotongKanan: false, terpotongKiri: true };
  return { rasio: Number(mentah.toFixed(4)), terpotongKanan: false, terpotongKiri: false };
}

// 1. Step-Area Sparkline untuk Kartu Bank Sentral (Suku Bunga Acuan 12 Rapat Terakhir)
export function svgStepSparkline(nilaiArr = [], { lebar = 220, tinggi = 42, warna = '#0284c7' } = {}) {
  const data = nilaiArr.length >= 2 ? nilaiArr : [5, 5];
  const min = Math.min(...data);
  const maks = Math.max(...data);
  const pad = maks === min ? 0.5 : (maks - min) * 0.25;
  const lo = min - pad;
  const hi = maks + pad;

  const xKe = (i) => Number(((i / (data.length - 1)) * lebar).toFixed(1));
  const yKe = (v) => Number((tinggi - 4 - ((v - lo) / (hi - lo || 1)) * (tinggi - 10)).toFixed(1));

  let dGaris = `M ${xKe(0)} ${yKe(data[0])}`;
  for (let i = 1; i < data.length; i++) {
    const x = xKe(i);
    const yPrev = yKe(data[i - 1]);
    const yCur = yKe(data[i]);
    dGaris += ` L ${x} ${yPrev} L ${x} ${yCur}`;
  }
  const dArea = `${dGaris} L ${lebar} ${tinggi} L 0 ${tinggi} Z`;
  const gid = `mk-step-grad-${++idGradienUnik}`;

  return svgEl(
    'svg',
    { viewBox: `0 0 ${lebar} ${tinggi}`, class: 'mk-svg-step', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
    svgEl(
      'defs',
      {},
      svgEl(
        'linearGradient',
        { id: gid, x1: '0', y1: '0', x2: '0', y2: '1' },
        svgEl('stop', { offset: '0%', 'stop-color': warna, 'stop-opacity': '0.22' }),
        svgEl('stop', { offset: '100%', 'stop-color': warna, 'stop-opacity': '0.01' }),
      ),
    ),
    svgEl('path', { d: dArea, fill: `url(#${gid})` }),
    svgEl('path', { d: dGaris, fill: 'none', stroke: warna, 'stroke-width': '1.8' }),
  );
}

// 2. Area Sparkline Halus (Pasar Sekilas, Risiko & Dolar, Yang Bergerak, Rasio Lintas Aset)
export function svgSparklineArea(nilaiArr = [], { lebar = 160, tinggi = 48, warna = '#64748b', titikAkhir = true } = {}) {
  const data = nilaiArr.length >= 2 ? nilaiArr : [100, 100];
  const min = Math.min(...data);
  const maks = Math.max(...data);
  const rentang = maks - min || 1;
  const xKe = (i) => Number((2 + (i / (data.length - 1)) * (lebar - 6)).toFixed(1));
  const yKe = (v) => Number((tinggi - 5 - ((v - min) / rentang) * (tinggi - 10)).toFixed(1));

  const titik = data.map((v, i) => `${xKe(i)},${yKe(v)}`);
  const dGaris = `M ${titik.join(' L ')}`;
  const dArea = `${dGaris} L ${xKe(data.length - 1)},${tinggi - 1} L ${xKe(0)},${tinggi - 1} Z`;
  const gid = `mk-area-grad-${++idGradienUnik}`;
  const xAkhir = xKe(data.length - 1);
  const yAkhir = yKe(data[data.length - 1]);

  return svgEl(
    'svg',
    { viewBox: `0 0 ${lebar} ${tinggi}`, class: 'mk-svg-spark', 'aria-hidden': 'true' },
    svgEl(
      'defs',
      {},
      svgEl(
        'linearGradient',
        { id: gid, x1: '0', y1: '0', x2: '0', y2: '1' },
        svgEl('stop', { offset: '0%', 'stop-color': warna, 'stop-opacity': '0.20' }),
        svgEl('stop', { offset: '100%', 'stop-color': warna, 'stop-opacity': '0.01' }),
      ),
    ),
    svgEl('path', { d: dArea, fill: `url(#${gid})` }),
    svgEl('path', { d: dGaris, fill: 'none', stroke: warna, 'stroke-width': '1.5', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }),
    titikAkhir ? svgEl('circle', { cx: xAkhir, cy: yAkhir, r: '2.4', fill: warna }) : null,
  );
}

// 3. Grafik Batang Mini (Ringkasan Makro Global Mingguan)
export function svgBatangMini(itemArr = [], { lebar = 280, tinggi = 112, maksY = null, akhiranY = '' } = {}) {
  const garis = token('--garis') || '#e2e8f0';
  const teks3 = token('--teks-3') || '#94a3b8';
  const teks2 = token('--teks-2') || '#64748b';
  const padKiri = 8;
  const padKanan = 34;
  const padAtas = 10;
  const padBawah = 22;
  const wPlot = lebar - padKiri - padKanan;
  const hPlot = tinggi - padAtas - padBawah;

  const puncakData = Math.max(1, ...itemArr.map((x) => Math.abs(x.nilai ?? 0)));
  const atasY = maksY ?? Math.ceil((puncakData * 1.2) / 5) * 5;
  const langkahGrid = [0, 0.333, 0.666, 1];

  const elemenGrid = langkahGrid.map((r) => {
    const y = Number((padAtas + hPlot * (1 - r)).toFixed(1));
    const v = Math.round(atasY * r);
    return [
      svgEl('line', { x1: padKiri, y1: y, x2: padKiri + wPlot, y2: y, stroke: garis, 'stroke-width': r === 0 ? '1.2' : '0.8' }),
      svgEl('text', { x: lebar - 4, y: y + 3, 'text-anchor': 'end', fill: teks3, 'font-size': '9.5' }, `${v}${akhiranY}`),
    ];
  });

  const lebarSlot = wPlot / Math.max(1, itemArr.length);
  const lebarBatang = Math.min(34, Math.max(14, lebarSlot * 0.42));

  const batang = itemArr.map((it, idx) => {
    const hBar = Math.max(2, (Math.min(atasY, Math.abs(it.nilai ?? 0)) / (atasY || 1)) * hPlot);
    const xTengah = padKiri + lebarSlot * (idx + 0.5);
    const x = Number((xTengah - lebarBatang / 2).toFixed(1));
    const y = Number((padAtas + hPlot - hBar).toFixed(1));
    const fill = it.warna || '#8b8d93';
    return [
      svgEl('rect', { x, y, width: lebarBatang, height: Number(hBar.toFixed(1)), rx: '2.5', fill }),
      svgEl('text', { x: Number(xTengah.toFixed(1)), y: tinggi - 6, 'text-anchor': 'middle', fill: teks2, 'font-size': '10' }, it.label),
    ];
  });

  return svgEl('svg', { viewBox: `0 0 ${lebar} ${tinggi}`, class: 'mk-svg-batang' }, ...elemenGrid.flat(), ...batang.flat());
}

// 4. Gauge Busur 270 Derajat (Pabrik Ekspansi / Porsi Ekonomi PMI)
export function svgGaugeSetengah(persenNilai = 64.7, labelSub = 'zona positif') {
  const p = Math.max(0, Math.min(100, persenNilai));
  const naik = token('--naik') || '#0f9f6e';
  const turun = token('--turun') || '#dc2626';
  const teks = token('--teks') || '#0f172a';
  const cx = 110;
  const cy = 62;
  const r = 44;

  const kutub = (sudutDerajat) => {
    const rad = (sudutDerajat * Math.PI) / 180;
    return [Number((cx + r * Math.cos(rad)).toFixed(2)), Number((cy + r * Math.sin(rad)).toFixed(2))];
  };
  const busur = (a1, a2) => {
    const [x1, y1] = kutub(a1);
    const [x2, y2] = kutub(a2);
    const besar = Math.abs(a2 - a1) > 180 ? 1 : 0;
    return `M ${x1} ${y1} A ${r} ${r} 0 ${besar} 1 ${x2} ${y2}`;
  };

  // Busur dari 140° ke 400° (rentang 260°): zona merah kontraksi (<45%), abu netral (45-55%), hijau ekspansi (>55%)
  const sudutDariPct = (v) => 140 + (v / 100) * 260;
  const sAktual = sudutDariPct(p);

  return svgEl(
    'svg',
    { viewBox: '0 0 220 112', class: 'mk-svg-gauge' },
    svgEl('path', { d: busur(140, 257), fill: 'none', stroke: turun, 'stroke-width': '8.5', 'stroke-linecap': 'round' }),
    svgEl('path', { d: busur(257, 283), fill: 'none', stroke: '#94a3b8', 'stroke-width': '8.5' }),
    svgEl('path', { d: busur(283, 400), fill: 'none', stroke: alfa(naik, 0.28), 'stroke-width': '8.5', 'stroke-linecap': 'round' }),
    p > 55
      ? svgEl('path', { d: busur(283, Math.max(286, sAktual)), fill: 'none', stroke: naik, 'stroke-width': '8.5', 'stroke-linecap': 'round' })
      : null,
    svgEl('text', { x: cx, y: cy + 2, 'text-anchor': 'middle', fill: teks, 'font-size': '14.5', 'font-weight': '700' }, `${fmtAngka(p, 1)}%`),
    svgEl(
      'text',
      { x: cx, y: cy + 17, 'text-anchor': 'middle', fill: p >= 50 ? naik : turun, 'font-size': '10.5', 'font-weight': '600' },
      labelSub,
    ),
  );
}

// 5. Dot-Plot Horizontal Ekonomi Dunia (Pertumbuhan Dunia & Inflasi Dunia vs Garis Rata-Rata Dunia)
export function svgDotPlotDunia(
  daftarNegara = [],
  kunciNilai = 'pdbYoy',
  rataDunia = 3.4,
  { minSkala = -0.5, maksSkala = 8.2, labelRata = 'Dunia', garisAcuanKedua = 2.0, ticks = [0, 2.5, 5, 7.5] } = {},
) {
  const posRata = hitungPosisiDotPlot(rataDunia, minSkala, maksSkala).rasio * 100;
  const posAcuan2 = hitungPosisiDotPlot(garisAcuanKedua, minSkala, maksSkala).rasio * 100;

  return el(
    'div',
    { kelas: 'mk-dotplot' },
    el(
      'div',
      { kelas: 'mk-dotplot-kepala' },
      el('span', {
        kelas: 'mk-dotplot-label-rata',
        style: `left:${posRata.toFixed(1)}%`,
        teks: `${labelRata} ${fmtAngka(rataDunia, 1)}%`,
      }),
    ),
    el(
      'div',
      { kelas: 'mk-dotplot-badan' },
      ...daftarNegara.map((n) => {
        const nilai = n[kunciNilai] ?? 0;
        const pos = hitungPosisiDotPlot(nilai, minSkala, maksSkala);
        const adalahId = n.kode === 'ID';
        return el(
          'div',
          { kelas: `mk-dotplot-baris ${adalahId ? 'sorot-id' : ''}` },
          el('span', { kelas: 'mk-dotplot-negara', teks: n.namaSingkat || n.nama }),
          el(
            'div',
            { kelas: 'mk-dotplot-jalur' },
            el('span', { kelas: 'mk-dotplot-garis-target', style: `left:${posAcuan2.toFixed(1)}%` }),
            el('span', { kelas: 'mk-dotplot-garis-rata', style: `left:${posRata.toFixed(1)}%` }),
            el(
              'span',
              {
                kelas: `mk-dotplot-titik ${pos.terpotongKanan ? 'terpotong' : ''} ${adalahId ? 'titik-id' : ''}`,
                style: `left:${(pos.rasio * 100).toFixed(1)}%`,
                title: `${n.nama}: ${fmtAngka(nilai, 1)}%`,
              },
              pos.terpotongKanan ? '▶' : '',
            ),
          ),
          el('b', { kelas: 'mk-dotplot-angka', teks: `${fmtAngka(nilai, 1)}%` }),
        );
      }),
    ),
    el(
      'div',
      { kelas: 'mk-dotplot-kaki' },
      el('span', {}),
      el(
        'div',
        { kelas: 'mk-dotplot-sumbu' },
        ...ticks.map((tk) => {
          const p = hitungPosisiDotPlot(tk, minSkala, maksSkala).rasio * 100;
          return el('span', { style: `left:${p.toFixed(1)}%`, teks: `${fmtAngka(tk, 1)}%` });
        }),
      ),
      el('span', {}),
    ),
  );
}

// 6. Step-Chart Jalur Kontrak Berjangka The Fed (EFFR + Median Dot FOMC + Garis Jangka Panjang)
export function svgJalurFed(jalurFed) {
  const lebar = 480;
  const tinggi = 215;
  const padKiri = 14;
  const padKanan = 52;
  const padAtas = 18;
  const padBawah = 28;
  const wPlot = lebar - padKiri - padKanan;
  const hPlot = tinggi - padAtas - padBawah;

  const garis = token('--garis') || '#e2e8f0';
  const teks2 = token('--teks-2') || '#64748b';
  const teks = token('--teks') || '#0f172a';
  const aksen = token('--aksen') || '#0284c7';

  const rapat = jalurFed.rapat ?? [];
  const semuaNilai = [
    jalurFed.effr ?? 3.89,
    jalurFed.jangkaPanjang ?? 3.2,
    ...rapat.map((r) => r.sukuBungaTersirat),
    ...(jalurFed.dots ?? []).map((d) => d.nilai),
  ];
  const minY = Math.floor((Math.min(...semuaNilai) - 0.25) * 2) / 2;
  const maksY = Math.ceil((Math.max(...semuaNilai) + 0.25) * 2) / 2;

  const nTitik = rapat.length + 1;
  const xKe = (idx) => Number((padKiri + (idx / Math.max(1, nTitik - 1)) * wPlot).toFixed(1));
  const yKe = (v) => Number((padAtas + hPlot - ((v - minY) / (maksY - minY || 1)) * hPlot).toFixed(1));

  const deret = [jalurFed.effr, ...rapat.map((r) => r.sukuBungaTersirat)];
  let dStep = `M ${xKe(0)} ${yKe(deret[0])}`;
  const lingkaranRapat = [];
  for (let i = 1; i < deret.length; i++) {
    const x = xKe(i);
    const yPrev = yKe(deret[i - 1]);
    const yCur = yKe(deret[i]);
    dStep += ` L ${x} ${yPrev} L ${x} ${yCur}`;
    lingkaranRapat.push(svgEl('circle', { cx: x, cy: yCur, r: '2.6', fill: '#ffffff', stroke: '#64748b', 'stroke-width': '1.4' }));
  }
  const dArea = `${dStep} L ${xKe(deret.length - 1)} ${padAtas + hPlot} L ${xKe(0)} ${padAtas + hPlot} Z`;
  const gid = `mk-fed-grad-${++idGradienUnik}`;

  const ticksY = [];
  for (let v = minY; v <= maksY + 0.001; v += 0.5) {
    const y = yKe(v);
    ticksY.push(
      svgEl('line', { x1: padKiri, y1: y, x2: padKiri + wPlot, y2: y, stroke: garis, 'stroke-width': '0.8' }),
      svgEl('text', { x: lebar - 6, y: y + 3, 'text-anchor': 'end', fill: teks2, 'font-size': '10' }, `${fmtAngka(v, 1)}%`),
    );
  }

  const yLr = yKe(jalurFed.jangkaPanjang ?? 3.2);
  const labelBawah = [0, 2, 4, 6, rapat.length - 1]
    .filter((idx, pos, arr) => idx >= 0 && idx < rapat.length && arr.indexOf(idx) === pos)
    .map((idx) =>
      svgEl(
        'text',
        { x: xKe(idx + 1), y: tinggi - 8, 'text-anchor': 'middle', fill: teks2, 'font-size': '9.5' },
        rapat[idx].label.replace(/^\d+\s+/, ''),
      ),
    );

  const dotsFomc = (jalurFed.dots ?? []).map((d) =>
    svgEl('circle', {
      cx: xKe(Math.min(deret.length - 1, Math.max(0, d.indeks ?? 1))),
      cy: yKe(d.nilai),
      r: '3.4',
      fill: '#ffffff',
      stroke: aksen,
      'stroke-width': '1.8',
    }),
  );

  const akhirV = deret.at(-1) ?? jalurFed.effr;

  return svgEl(
    'svg',
    { viewBox: `0 0 ${lebar} ${tinggi}`, class: 'mk-svg-fed' },
    svgEl(
      'defs',
      {},
      svgEl(
        'linearGradient',
        { id: gid, x1: '0', y1: '0', x2: '0', y2: '1' },
        svgEl('stop', { offset: '0%', 'stop-color': '#64748b', 'stop-opacity': '0.22' }),
        svgEl('stop', { offset: '100%', 'stop-color': '#64748b', 'stop-opacity': '0.02' }),
      ),
    ),
    ...ticksY,
    svgEl('path', { d: dArea, fill: `url(#${gid})` }),
    svgEl('line', {
      x1: padKiri,
      y1: yLr,
      x2: padKiri + wPlot,
      y2: yLr,
      stroke: aksen,
      'stroke-width': '1.4',
      'stroke-dasharray': '4 3',
    }),
    svgEl('path', { d: dStep, fill: 'none', stroke: '#475569', 'stroke-width': '1.8' }),
    ...lingkaranRapat,
    ...dotsFomc,
    svgEl(
      'text',
      { x: xKe(deret.length - 1) + 6, y: yKe(akhirV) - 4, fill: teks, 'font-size': '11.5', 'font-weight': '700' },
      `${fmtAngka(akhirV, 2)}%`,
    ),
    ...labelBawah,
  );
}

// 7. Peta Sebaran 4-Quad Ekonomi Dunia (Sumbu Y = Δ PDB YoY bp, Sumbu X = Δ Inflasi bp)
// Quad 1 (Kiri-Atas Hijau): Pertumbuhan naik, Inflasi turun
// Quad 2 (Kanan-Atas Biru): Pertumbuhan naik, Inflasi naik
// Quad 4 (Kiri-Bawah Merah Muda): Pertumbuhan turun, Inflasi turun
// Quad 3 (Kanan-Bawah Abu): Pertumbuhan turun, Inflasi naik
export function svgPetaKuadran(negaraBerkuadran = [], kodeSorot = 'ID') {
  const lebar = 520;
  const tinggi = 380;
  const midX = lebar / 2;
  const midY = tinggi / 2 + 12;
  const maksInflasiBp = 135;
  const maksPdbBp = 210;

  const teks = token('--teks') || '#0f172a';
  const teks2 = token('--teks-2') || '#64748b';
  const naik = token('--naik') || '#0f9f6e';

  const xKe = (diBp) => {
    const j = Math.max(-maksInflasiBp, Math.min(maksInflasiBp, diBp ?? 0));
    return Number((midX + (j / maksInflasiBp) * (midX - 28)).toFixed(1));
  };
  const yKe = (dpBp) => {
    const j = Math.max(-maksPdbBp, Math.min(maksPdbBp, dpBp ?? 0));
    return Number((midY - (j / maksPdbBp) * (midY - 26)).toFixed(1));
  };

  const hitungQ = (q) => negaraBerkuadran.filter((n) => n.quad === q).length;
  const warnaTitik = { 1: '#0f9f6e', 2: '#0284c7', 3: '#64748b', 4: '#e11d48' };

  // Penata label sederhana 2D agar nama negara di peta 4-Quad tidak saling bertumpuk
  const kotakTerpakai = [];
  const bolehTulisLabel = (x, y, panjangHuruf) => {
    const w = panjangHuruf * 5.6 + 8;
    const h = 13;
    const kandidat = [
      [x + 7, y - 6],
      [x - w - 5, y - 6],
      [x - w / 2, y - 15],
      [x - w / 2, y + 6],
    ];
    for (const [rx, ry] of kandidat) {
      if (rx < 6 || rx + w > lebar - 6 || ry < 26 || ry + h > tinggi - 8) continue;
      const bentrok = kotakTerpakai.some(
        (k) => !(rx + w + 3 < k.x1 || rx - 3 > k.x2 || ry + h + 2 < k.y1 || ry - 2 > k.y2),
      );
      if (!bentrok) {
        kotakTerpakai.push({ x1: rx, y1: ry, x2: rx + w, y2: ry + h });
        return { x: Number((rx + 2).toFixed(1)), y: Number((ry + 10).toFixed(1)) };
      }
    }
    return null;
  };

  // Urutkan agar negara sorotan (Indonesia) dan mitra ekspor utama mendapat prioritas label terlebih dulu
  const urutPrioritas = [...negaraBerkuadran].sort((a, b) => {
    if (a.kode === kodeSorot) return -1;
    if (b.kode === kodeSorot) return 1;
    return (b.pangsaEksporRiPct ?? 0) - (a.pangsaEksporRiPct ?? 0);
  });

  const nodeNegara = urutPrioritas.map((n) => {
    const cx = xKe(n.deltaInflasiBp);
    const cy = yKe(n.deltaPdbBp);
    const sorot = n.kode === kodeSorot;
    const col = warnaTitik[n.quad] || '#0284c7';
    const labelNama = `${n.bendera || ''} ${n.namaSingkat || n.nama}`.trim();
    const posLabel = bolehTulisLabel(cx, cy, labelNama.length);
    const tip = `${n.nama} (${n.namaQuad}) · Δ Pertumbuhan ${n.deltaPdbBp > 0 ? '+' : ''}${n.deltaPdbBp} bp · Δ Inflasi ${n.deltaInflasiBp > 0 ? '+' : ''}${n.deltaInflasiBp} bp · PDB ${fmtAngka(n.pdbYoy, 1)}% · Inflasi ${fmtAngka(n.inflasiYoy, 1)}%${n.pangsaEksporRiPct ? ` · ${fmtAngka(n.pangsaEksporRiPct, 1)}% ekspor RI` : ''}`;

    return svgEl(
      'g',
      { class: `mk-quad-node ${sorot ? 'sorot' : ''}` },
      svgEl('title', {}, tip),
      sorot ? svgEl('circle', { cx, cy, r: '11', fill: alfa(naik, 0.18), stroke: naik, 'stroke-width': '1.5' }) : null,
      svgEl('circle', {
        cx,
        cy,
        r: sorot ? '4.8' : '3.6',
        fill: n.statusData?.includes('terlapor') ? '#ffffff' : col,
        stroke: col,
        'stroke-width': '1.8',
      }),
      posLabel
        ? svgEl(
            'text',
            {
              x: posLabel.x,
              y: posLabel.y,
              fill: sorot ? teks : teks2,
              'font-size': sorot ? '10.5' : '9.5',
              'font-weight': sorot ? '700' : '500',
            },
            labelNama,
          )
        : null,
    );
  });

  return svgEl(
    'svg',
    { viewBox: `0 0 ${lebar} ${tinggi}`, class: 'mk-svg-quad' },
    // Latar 4 Kuadran persis palet lembut Arthara
    svgEl('rect', { x: '0', y: '0', width: midX, height: midY, fill: 'rgba(16, 185, 129, 0.10)' }),
    svgEl('rect', { x: midX, y: '0', width: lebar - midX, height: midY, fill: 'rgba(14, 165, 233, 0.08)' }),
    svgEl('rect', { x: '0', y: midY, width: midX, height: tinggi - midY, fill: 'rgba(244, 63, 94, 0.08)' }),
    svgEl('rect', { x: midX, y: midY, width: lebar - midX, height: tinggi - midY, fill: 'rgba(148, 163, 184, 0.08)' }),
    // Garis Sumbu Tengah (0, 0)
    svgEl('line', { x1: midX, y1: '0', x2: midX, y2: tinggi, stroke: 'rgba(148,163,184,0.55)', 'stroke-width': '1' }),
    svgEl('line', { x1: '0', y1: midY, x2: lebar, y2: midY, stroke: 'rgba(148,163,184,0.55)', 'stroke-width': '1' }),
    // Pil Sudut Kuadran
    svgEl('text', { x: '12', y: '18', fill: '#0f9f6e', 'font-size': '10.5', 'font-weight': '700' }, `● Quad 1 (${hitungQ(1)}) · Disinflasi Ekspansif`),
    svgEl('text', { x: lebar - 12, y: '18', 'text-anchor': 'end', fill: '#0284c7', 'font-size': '10.5', 'font-weight': '700' }, `● Quad 2 (${hitungQ(2)}) · Reflasi`),
    svgEl('text', { x: '12', y: tinggi - 10, fill: '#e11d48', 'font-size': '10', 'font-weight': '600' }, `● Quad 4 (${hitungQ(4)}) · Deflasi / Melambat`),
    svgEl('text', { x: lebar - 12, y: tinggi - 10, 'text-anchor': 'end', fill: teks2, 'font-size': '10', 'font-weight': '600' }, `● Quad 3 (${hitungQ(3)}) · Stagflasi`),
    // Petunjuk Sumbu
    svgEl('text', { x: midX + 5, y: '32', fill: teks2, 'font-size': '9' }, '↑ Δ Pertumbuhan naik (+bp)'),
    svgEl('text', { x: lebar - 8, y: midY - 5, 'text-anchor': 'end', fill: teks2, 'font-size': '9' }, 'Δ Inflasi naik (+bp) →'),
    svgEl('text', { x: '8', y: midY - 5, fill: teks2, 'font-size': '9' }, '← Δ Inflasi turun'),
    ...nodeNegara,
  );
}

// 8. Grafik Kurva Imbal Hasil Obligasi (SBN Indonesia vs US Treasury lintas tenor)
export function svgKurvaImbalHasil(tenor = [], ust = [], sbn = []) {
  const lebar = 540;
  const tinggi = 220;
  const padKiri = 36;
  const padKanan = 24;
  const padAtas = 20;
  const padBawah = 28;
  const wPlot = lebar - padKiri - padKanan;
  const hPlot = tinggi - padAtas - padBawah;

  const garis = token('--garis') || '#e2e8f0';
  const teks2 = token('--teks-2') || '#64748b';
  const semua = [...ust, ...sbn].filter((v) => typeof v === 'number');
  const minY = Math.floor((Math.min(...semua, 3) - 0.4) * 2) / 2;
  const maksY = Math.ceil((Math.max(...semua, 7.5) + 0.4) * 2) / 2;

  const xKe = (i) => Number((padKiri + (i / Math.max(1, tenor.length - 1)) * wPlot).toFixed(1));
  const yKe = (v) => Number((padAtas + hPlot - ((v - minY) / (maksY - minY || 1)) * hPlot).toFixed(1));

  const gridY = [];
  for (let v = minY; v <= maksY + 0.01; v += 1) {
    const y = yKe(v);
    gridY.push(
      svgEl('line', { x1: padKiri, y1: y, x2: padKiri + wPlot, y2: y, stroke: garis, 'stroke-width': '0.9' }),
      svgEl('text', { x: padKiri - 6, y: y + 3, 'text-anchor': 'end', fill: teks2, 'font-size': '10' }, `${fmtAngka(v, 1)}%`),
    );
  }

  const titikSbn = sbn.map((v, i) => `${xKe(i)},${yKe(v)}`);
  const titikUst = ust.map((v, i) => `${xKe(i)},${yKe(v)}`);
  const poligonSpread = `M ${titikSbn.join(' L ')} L ${[...titikUst].reverse().join(' L ')} Z`;

  return svgEl(
    'svg',
    { viewBox: `0 0 ${lebar} ${tinggi}`, class: 'mk-svg-yield' },
    ...gridY,
    svgEl('path', { d: poligonSpread, fill: 'rgba(16, 185, 129, 0.10)' }),
    svgEl('path', { d: `M ${titikSbn.join(' L ')}`, fill: 'none', stroke: '#0f9f6e', 'stroke-width': '2.2' }),
    svgEl('path', { d: `M ${titikUst.join(' L ')}`, fill: 'none', stroke: '#0284c7', 'stroke-width': '2.2', 'stroke-dasharray': '5 3' }),
    ...tenor.flatMap((lbl, i) => [
      svgEl('circle', { cx: xKe(i), cy: yKe(sbn[i]), r: '3.4', fill: '#0f9f6e' }),
      svgEl('text', { x: xKe(i), y: yKe(sbn[i]) - 7, 'text-anchor': 'middle', fill: '#0f9f6e', 'font-size': '9.5', 'font-weight': '600' }, `${fmtAngka(sbn[i], 2)}%`),
      svgEl('circle', { cx: xKe(i), cy: yKe(ust[i]), r: '3.4', fill: '#0284c7' }),
      svgEl('text', { x: xKe(i), y: yKe(ust[i]) + 14, 'text-anchor': 'middle', fill: '#0284c7', 'font-size': '9.5', 'font-weight': '600' }, `${fmtAngka(ust[i], 2)}%`),
      svgEl('text', { x: xKe(i), y: tinggi - 7, 'text-anchor': 'middle', fill: teks2, 'font-size': '10', 'font-weight': '600' }, lbl),
    ]),
  );
}

// 9. Heatmap Matriks Korelasi Lintas Aset (10 x 10, 60 Hari Bursa)
export function svgHeatmapKorelasi(labelArr = [], matriks = []) {
  return el(
    'div',
    { kelas: 'tabel-gulir' },
    el(
      'table',
      { kelas: 'tabel mk-tabel-korelasi' },
      el(
        'thead',
        {},
        el('tr', {}, el('th', { teks: 'Aset (60H)' }), ...labelArr.map((l) => el('th', { kelas: 'angka', teks: l }))),
      ),
      el(
        'tbody',
        {},
        ...labelArr.map((barisLbl, r) =>
          el(
            'tr',
            {},
            el('td', {}, el('b', { teks: barisLbl })),
            ...labelArr.map((_, c) => {
              const val = matriks[r]?.[c] ?? 0;
              const diag = r === c;
              const intensitas = Math.min(0.45, Math.abs(val) * 0.45);
              const warnaLatar = diag
                ? 'transparent'
                : val > 0.08
                  ? `rgba(16, 185, 129, ${intensitas.toFixed(2)})`
                  : val < -0.08
                    ? `rgba(239, 68, 68, ${intensitas.toFixed(2)})`
                    : 'transparent';
              return el('td', {
                kelas: 'angka mk-sel-kor',
                style: `background:${warnaLatar}`,
                teks: diag ? '1,00' : fmtAngka(val, 2),
              });
            }),
          ),
        ),
      ),
    ),
  );
}

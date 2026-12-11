// Renderer Canvas2D LightweightCharts v5 + Komponen UI TradingView / Arthara:
// 1. PenataLabel: mesin tata letak anti-tabrakan 2D (bounding-box collision & priority nudging)
//    agar tidak ada satu pun label indikator yang saling menimpa atau tertutup candle/VPVR.
// 2. PrimitifOverlayPro: menggambar QVWAP ±1σ/±2σ, Awan Bollinger & Ichimoku Kumo, Kotak Fase Wyckoff,
//    Struktur Pasar SMC (BOS/CHoCH, Supply/Demand OB, Dealing Range), Volume Profile (VPVR + POC),
//    Parabolic SAR, serta Alat Gambar Interaktif.
// 3. PrimitifSlipstream: sub-panel Aliran Slipstream dengan header adaptif & blok zona Beli/Jual.
// 4. ikonMataSvg, Modal Katalog Indikator Berkategori, & Tabel Floating HUD Multi-Timeframe (1D/1W/1M).

import { el, harga, fmtAngka, persen, token, alfa } from './util.js';
import { KATALOG_INDIKATOR, PRESET_INDIKATOR } from './indikator-pro.js';

const WIB = 7 * 3600;
const FONT_UI = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const NS_SVG = 'http://www.w3.org/2000/svg';

// Ikon SVG Mata (Terbuka = tampil, Dicoret = disembunyikan sementara) tanpa innerHTML
export function ikonMataSvg(tersembunyi = false, ukuran = 14) {
  const svg = document.createElementNS(NS_SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(ukuran));
  svg.setAttribute('height', String(ukuran));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  const tambah = (tag, atribut) => {
    const node = document.createElementNS(NS_SVG, tag);
    for (const [k, v] of Object.entries(atribut)) node.setAttribute(k, v);
    svg.appendChild(node);
  };

  if (tersembunyi) {
    tambah('path', { d: 'M17.94 17.94A10.4 10.4 0 0 1 12 19c-6.7 0-10.5-7-10.5-7a18.6 18.6 0 0 1 5.06-5.94' });
    tambah('path', { d: 'M9.9 5.24A9.6 9.6 0 0 1 12 5c6.7 0 10.5 7 10.5 7a18.7 18.7 0 0 1-2.4 3.45' });
    tambah('path', { d: 'M14.12 14.12a3 3 0 1 1-4.24-4.24' });
    tambah('line', { x1: '2', y1: '2', x2: '22', y2: '22' });
  } else {
    tambah('path', { d: 'M1.5 12s3.8-7 10.5-7 10.5 7 10.5 7-3.8 7-10.5 7S1.5 12 1.5 12Z' });
    tambah('circle', { cx: '12', cy: '12', r: '3.2' });
  }
  return svg;
}

// --- Mesin Anti-Tabrakan Label 2D (Bounding-Box Collision Resolver) --------------

class PenataLabel {
  constructor(lebarKanvas, tinggiKanvas, batasKananAman, dasarPermukaan) {
    this.W = lebarKanvas;
    this.H = tinggiKanvas;
    this.batasKanan = batasKananAman;
    this.dasarPermukaan = dasarPermukaan || '#ffffff';
    this.kotak = [];
  }

  // Daftarkan area terlarang (mis. HUD HTML kiri-atas legenda & kanan-atas tabel MTF)
  blokirArea(x1, y1, x2, y2) {
    if (x2 > x1 && y2 > y1) this.kotak.push({ x1, y1, x2, y2 });
  }

  _bentrok(x1, y1, x2, y2, margin = 4) {
    for (const k of this.kotak) {
      if (!(x2 + margin < k.x1 || x1 - margin > k.x2 || y2 + margin < k.y1 || y1 - margin > k.y2)) {
        return true;
      }
    }
    return false;
  }

  ukur(ctx, teks, font, padX = 5, padY = 2.5, tinggiTeks = 10) {
    ctx.save();
    ctx.font = font;
    const w = Math.ceil(ctx.measureText(teks).width) + padX * 2;
    ctx.restore();
    const h = tinggiTeks + padY * 2;
    return { w, h };
  }

  // Mencoba menempatkan label/badge; bila bentrok dan memiliki kandidat geserY, pilih posisi bebas terdekat.
  // Mengembalikan koordinat kotak yang berhasil digambar, atau null jika dilewati agar grafik tetap bersih.
  pasang(
    ctx,
    teks,
    x,
    y,
    {
      latar = null,
      latarDasar = true,
      warna = '#0f172a',
      garis = null,
      font = `600 10px ${FONT_UI}`,
      tinggiTeks = 10,
      padX = 5,
      padY = 2.5,
      radius = 4,
      align = 'center',
      geserY = [0],
      margin = 4,
      batasKananKhusus = null,
      paksa = false,
    } = {},
  ) {
    if (!teks || x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    const maksKanan = batasKananKhusus ?? this.batasKanan;
    const { w, h } = this.ukur(ctx, teks, font, padX, padY, tinggiTeks);

    let rxDasar = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    // Jepit lembut ke dalam area aman kanvas agar teks tidak terpotong di tepi kiri/kanan
    rxDasar = Math.max(4, Math.min(maksKanan - w, rxDasar));
    if (rxDasar < 2 || rxDasar + w > this.W - 2) return null;

    let posisiTerpilih = null;
    for (const dy of geserY) {
      const ry = y + dy - h / 2;
      if (ry < 4 || ry + h > this.H - 4) continue;
      if (paksa || !this._bentrok(rxDasar, ry, rxDasar + w, ry + h, margin)) {
        posisiTerpilih = { x1: rxDasar, y1: ry, x2: rxDasar + w, y2: ry + h };
        break;
      }
    }
    if (!posisiTerpilih) return null;

    this.kotak.push(posisiTerpilih);
    const { x1, y1 } = posisiTerpilih;

    ctx.save();
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x1, y1, w, h, radius);
    else ctx.rect(x1, y1, w, h);

    // Lapis permukaan solid tipis agar ekor candle / garis grid tidak menembus huruf
    if (latarDasar) {
      ctx.fillStyle = alfa(this.dasarPermukaan, 0.9);
      ctx.fill();
    }
    if (latar) {
      ctx.fillStyle = latar;
      ctx.fill();
    }
    if (garis) {
      ctx.strokeStyle = garis;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.font = font;
    ctx.fillStyle = warna;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(teks, x1 + padX, y1 + h / 2 + 0.5);
    ctx.restore();
    return posisiTerpilih;
  }
}

// --- 1. Primitif Canvas Utama (Overlay Smart Money, Volume Profile, & Gambar Pengguna) ---

export class PrimitifOverlayPro {
  constructor() {
    this.data = null; // { bar, pro, opsi, mataUang, gambar, draftGambar, legendaLipat, mtfLipat }
    this.chart = null;
    this.series = null;
    this.requestUpdate = null;
    this._bawah = { zOrder: () => 'bottom', renderer: () => ({ draw: (t) => this._gambarBawah(t) }) };
    this._atas = { zOrder: () => 'top', renderer: () => ({ draw: (t) => this._gambarAtas(t) }) };
  }

  attached({ chart, series, requestUpdate }) {
    this.chart = chart;
    this.series = series;
    this.requestUpdate = requestUpdate;
  }

  detached() {
    this.chart = null;
    this.series = null;
    this.requestUpdate = null;
  }

  setData(data) {
    this.data = data;
    this.requestUpdate?.();
  }

  paneViews() {
    return [this._bawah, this._atas];
  }

  _xUntukBar(bar, idx) {
    if (!this.chart || !bar.length) return null;
    const ts = this.chart.timeScale();
    const jepitIdx = Math.max(0, Math.min(bar.length - 1, idx));
    const x = ts.timeToCoordinate(bar[jepitIdx].t + WIB);
    if (x != null) return x;
    return ts.logicalToCoordinate(jepitIdx);
  }

  _xUntukWaktu(bar, tAsli) {
    if (!this.chart || !bar.length) return null;
    const ts = this.chart.timeScale();
    const x = ts.timeToCoordinate(tAsli + WIB);
    if (x != null) return x;
    let lo = 0;
    let hi = bar.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (bar[mid].t < tAsli) lo = mid + 1;
      else hi = mid;
    }
    return ts.logicalToCoordinate(lo);
  }

  _y(p) {
    return this.series && p != null && Number.isFinite(p) ? this.series.priceToCoordinate(p) : null;
  }

  _lebarVp(W, opsi, pro) {
    return opsi.volumeProfile && pro.volumeProfile?.bins?.length ? Math.min(92, Math.round(W * 0.125)) : 0;
  }

  _gambarPitaPoligon(ctx, bar, atasArr, bawahArr, warnaIsi, batasResetSet = null) {
    const ts = this.chart.timeScale();
    const rentang = ts.getVisibleLogicalRange();
    const dari = Math.max(0, Math.floor(rentang?.from ?? 0) - 2);
    const sampai = Math.min(bar.length - 1, Math.ceil(rentang?.to ?? bar.length - 1) + 2);
    if (sampai <= dari) return;

    let segAtas = [];
    let segBawah = [];
    const tutupSegmen = () => {
      if (segAtas.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(segAtas[0][0], segAtas[0][1]);
        for (let i = 1; i < segAtas.length; i++) ctx.lineTo(segAtas[i][0], segAtas[i][1]);
        for (let i = segBawah.length - 1; i >= 0; i--) ctx.lineTo(segBawah[i][0], segBawah[i][1]);
        ctx.closePath();
        ctx.fillStyle = warnaIsi;
        ctx.fill();
      }
      segAtas = [];
      segBawah = [];
    };

    for (let i = dari; i <= sampai; i++) {
      if (batasResetSet?.has(bar[i].t)) tutupSegmen();
      const ya = this._y(atasArr[i]);
      const yb = this._y(bawahArr[i]);
      const x = this._xUntukBar(bar, i);
      if (ya == null || yb == null || x == null) {
        tutupSegmen();
        continue;
      }
      segAtas.push([x, ya]);
      segBawah.push([x, yb]);
    }
    tutupSegmen();
  }

  // Lapisan BAWAH candle: khusus poligon latar, kotak zona, histogram VPVR, & garis putus-putus (TANPA TEKS agar huruf tidak pernah tertimpa candle!)
  _gambarBawah(target) {
    const d = this.data;
    if (!this.chart || !this.series || !d?.bar?.length) return;
    const { bar, pro, opsi } = d;
    const warnaNaik = token('--naik') || '#0f9f6e';
    const warnaTurun = token('--turun') || '#dc2626';
    const warnaTeks2 = token('--teks-2') || '#64748b';

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const W = mediaSize.width;
      const H = mediaSize.height;
      const lebarVp = this._lebarVp(W, opsi, pro);
      const batasKananZona = lebarVp > 0 ? W - lebarVp - 4 : W;

      // 1. Pita QVWAP ±1σ & ±2σ + Garis Vertikal Batas Kuartal
      if (opsi.qvwap && pro.qvwap) {
        const qv = pro.qvwap;
        const setReset = new Set(qv.batasReset);
        this._gambarPitaPoligon(ctx, bar, qv.atas2, qv.bawah2, 'rgba(100, 116, 139, 0.075)', setReset);
        this._gambarPitaPoligon(ctx, bar, qv.atas1, qv.bawah1, 'rgba(100, 116, 139, 0.105)', setReset);

        ctx.save();
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        for (const tR of qv.batasReset) {
          const x = this._xUntukWaktu(bar, tR);
          if (x != null && x >= 0 && x <= W) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, H);
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // 2. Awan Bollinger Bands
      if (opsi.bollinger && pro.bollinger) {
        this._gambarPitaPoligon(ctx, bar, pro.bollinger.atas, pro.bollinger.bawah, 'rgba(37, 99, 235, 0.065)');
      }

      // 3. Awan Ichimoku Kumo
      if (opsi.ichimoku && pro.ichimoku) {
        const { spanA, spanB } = pro.ichimoku;
        const ts = this.chart.timeScale();
        const rentang = ts.getVisibleLogicalRange();
        const dari = Math.max(0, Math.floor(rentang?.from ?? 0) - 1);
        const sampai = Math.min(bar.length - 1, Math.ceil(rentang?.to ?? bar.length - 1) + 1);
        for (let i = dari; i < sampai; i++) {
          if (spanA[i] == null || spanB[i] == null || spanA[i + 1] == null || spanB[i + 1] == null) continue;
          const x1 = this._xUntukBar(bar, i);
          const x2 = this._xUntukBar(bar, i + 1);
          const ya1 = this._y(spanA[i]);
          const yb1 = this._y(spanB[i]);
          const ya2 = this._y(spanA[i + 1]);
          const yb2 = this._y(spanB[i + 1]);
          if ([x1, x2, ya1, yb1, ya2, yb2].some((v) => v == null)) continue;
          ctx.beginPath();
          ctx.moveTo(x1, ya1);
          ctx.lineTo(x2, ya2);
          ctx.lineTo(x2, yb2);
          ctx.lineTo(x1, yb1);
          ctx.closePath();
          ctx.fillStyle = spanA[i] >= spanB[i] ? alfa(warnaNaik, 0.10) : alfa(warnaTurun, 0.10);
          ctx.fill();
        }
      }

      // 4. Kotak Fase Wyckoff (Latar & Garis Pembagi A | B)
      if (opsi.wyckoff && pro.wyckoff?.kotak?.length) {
        for (const k of pro.wyckoff.kotak) {
          const x1 = this._xUntukBar(bar, k.idxAwal);
          const x2 = this._xUntukBar(bar, k.idxAkhir);
          const yAtas = this._y(k.atas);
          const yBawah = this._y(k.bawah);
          if ([x1, x2, yAtas, yBawah].some((v) => v == null)) continue;
          const kiri = Math.max(0, Math.min(x1, x2));
          const kanan = Math.min(batasKananZona, Math.max(x1, x2));
          if (kanan <= 4 || kiri >= batasKananZona) continue;
          const atas = Math.min(yAtas, yBawah);
          const tinggi = Math.max(4, Math.abs(yBawah - yAtas));
          const warnaPokok = k.jenis === 'Akumulasi' ? warnaNaik : warnaTurun;

          ctx.save();
          ctx.fillStyle = alfa(warnaPokok, 0.065);
          ctx.fillRect(kiri, atas, kanan - kiri, tinggi);
          ctx.strokeStyle = alfa(warnaPokok, 0.45);
          ctx.lineWidth = 1;
          ctx.strokeRect(kiri, atas, kanan - kiri, tinggi);

          const xFaseB = this._xUntukBar(bar, k.idxFaseB);
          if (xFaseB != null && xFaseB > kiri + 22 && xFaseB < kanan - 22) {
            ctx.setLineDash([3, 3]);
            ctx.strokeStyle = alfa(warnaPokok, 0.38);
            ctx.beginPath();
            ctx.moveTo(xFaseB, atas);
            ctx.lineTo(xFaseB, atas + tinggi);
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // 5. Blok Zona Order Block Supply & Demand + Garis Dealing Range (berhenti rapi sebelum VPVR!)
      if (opsi.strukturPasar && pro.smc) {
        for (const z of pro.smc.zona ?? []) {
          const x1 = this._xUntukBar(bar, z.idxAwal);
          const yAtas = this._y(z.atas);
          const yBawah = this._y(z.bawah);
          if (x1 == null || yAtas == null || yBawah == null) continue;
          const kiri = Math.max(0, x1);
          if (kiri >= batasKananZona - 8) continue;
          const atas = Math.min(yAtas, yBawah);
          const tinggi = Math.max(4, Math.abs(yBawah - yAtas));
          const warnaOb = z.jenis === 'supply' ? warnaTurun : warnaNaik;

          ctx.save();
          ctx.fillStyle = alfa(warnaOb, 0.11);
          ctx.fillRect(kiri, atas, batasKananZona - kiri, tinggi);
          ctx.strokeStyle = alfa(warnaOb, 0.42);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(kiri, atas);
          ctx.lineTo(batasKananZona, atas);
          ctx.moveTo(kiri, atas + tinggi);
          ctx.lineTo(batasKananZona, atas + tinggi);
          ctx.stroke();
          ctx.restore();
        }

        const rt = pro.smc.rentang;
        if (rt) {
          const xMulai = Math.max(0, this._xUntukBar(bar, Math.max(0, bar.length - 95)) ?? 0);
          const garisBatas = (nilaiHarga, warna, putus = false) => {
            const y = this._y(nilaiHarga);
            if (y == null || y < 6 || y > H - 6 || xMulai >= batasKananZona) return;
            ctx.save();
            ctx.strokeStyle = alfa(warna, 0.38);
            ctx.lineWidth = 1;
            if (putus) ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(xMulai, y);
            ctx.lineTo(batasKananZona, y);
            ctx.stroke();
            ctx.restore();
          };
          garisBatas(rt.atas, warnaTurun, false);
          garisBatas(rt.ekuilibrium, warnaTeks2, true);
          garisBatas(rt.bawah, warnaNaik, false);
        }
      }

      // 6. Histogram Volume Profile Visible Range (VPVR) + Garis POC di sisi kanan
      if (lebarVp > 0 && pro.volumeProfile?.bins?.length) {
        const vp = pro.volumeProfile;
        ctx.save();
        for (const bn of vp.bins) {
          const y1 = this._y(bn.atas);
          const y2 = this._y(bn.bawah);
          if (y1 == null || y2 == null) continue;
          const atas = Math.min(y1, y2);
          const tinggi = Math.max(1.5, Math.abs(y2 - y1) - 1);
          const wTot = bn.rasioMaks * lebarVp;
          if (wTot < 1) continue;
          const porsiBeli = bn.volTotal > 0 ? bn.volBeli / bn.volTotal : 0.5;
          const wBeli = wTot * porsiBeli;
          const wJual = wTot - wBeli;

          ctx.fillStyle = bn.adalahPoc
            ? 'rgba(234, 88, 12, 0.65)'
            : bn.dalamVa
              ? 'rgba(245, 158, 11, 0.38)'
              : 'rgba(148, 163, 184, 0.22)';
          ctx.fillRect(W - wJual, atas, wJual, tinggi);

          ctx.fillStyle = bn.adalahPoc
            ? 'rgba(16, 185, 129, 0.68)'
            : bn.dalamVa
              ? 'rgba(16, 185, 129, 0.38)'
              : 'rgba(56, 189, 248, 0.22)';
          ctx.fillRect(W - wTot, atas, wBeli, tinggi);
        }

        const yPoc = this._y(vp.poc);
        if (yPoc != null) {
          ctx.strokeStyle = 'rgba(234, 88, 12, 0.72)';
          ctx.lineWidth = 1.25;
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.moveTo(0, yPoc);
          ctx.lineTo(W, yPoc);
          ctx.stroke();
        }
        ctx.restore();
      }
    });
  }

  // Lapisan ATAS candle: titik PSAR, garis BOS/CHoCH, gambar pengguna, & SELURUH TEKS terkoordinasi lewat PenataLabel 2D!
  _gambarAtas(target) {
    const d = this.data;
    if (!this.chart || !this.series || !d?.bar?.length) return;
    const { bar, pro, opsi, gambar = [], draftGambar = null } = d;
    const warnaNaik = token('--naik') || '#0f9f6e';
    const warnaTurun = token('--turun') || '#dc2626';
    const warnaTeks2 = token('--teks-2') || '#64748b';
    const warnaPermukaan = token('--permukaan') || '#ffffff';

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const W = mediaSize.width;
      const H = mediaSize.height;
      const lebarVp = this._lebarVp(W, opsi, pro);
      const batasKananAman = lebarVp > 0 ? W - lebarVp - 8 : W - 8;
      const penata = new PenataLabel(W, H, batasKananAman, warnaPermukaan);

      // Lindungi area HTML Legenda Kiri-Atas & Tabel HUD MTF Kanan-Atas agar label kanvas tidak bertabrakan dengan HUD HTML
      penata.blokirArea(0, 0, Math.min(310, W * 0.42), d.legendaLipat ? 52 : 138);
      if (opsi.strukturPasar && pro.smc?.tabelMtf?.length) {
        penata.blokirArea(Math.max(0, W - (d.mtfLipat ? 210 : 420)), 0, W, d.mtfLipat ? 38 : 118);
      }

      // 1. Titik-titik Parabolic SAR (non-teks)
      if (opsi.psar && pro.psar) {
        const ts = this.chart.timeScale();
        const rentang = ts.getVisibleLogicalRange();
        const dari = Math.max(0, Math.floor(rentang?.from ?? 0) - 1);
        const sampai = Math.min(bar.length - 1, Math.ceil(rentang?.to ?? bar.length - 1) + 1);
        ctx.save();
        for (let i = dari; i <= sampai; i++) {
          const v = pro.psar.nilai[i];
          if (v == null) continue;
          const x = this._xUntukBar(bar, i);
          const y = this._y(v);
          if (x == null || y == null) continue;
          ctx.beginPath();
          ctx.arc(x, y, 2.2, 0, Math.PI * 2);
          ctx.fillStyle = pro.psar.arah[i] > 0 ? warnaNaik : warnaTurun;
          ctx.fill();
        }
        ctx.restore();
      }

      // 2. Gambar Interaktif Pengguna (Prioritas #1 — milik pengguna sendiri, selalu tampil penuh)
      const semuaGambar = draftGambar ? [...gambar, draftGambar] : gambar;
      for (const g of semuaGambar) {
        this._lukisSatuGambar(ctx, penata, bar, g, W, H, d.mataUang);
      }

      // 3. Prioritas #2: Badge Utama Wyckoff (Judul Kotak Akumulasi/Distribusi + SOS, SOW, Spring, UT, LPS)
      if (opsi.wyckoff && pro.wyckoff) {
        for (const k of pro.wyckoff.kotak ?? []) {
          const x1 = this._xUntukBar(bar, k.idxAwal);
          const x2 = this._xUntukBar(bar, k.idxAkhir);
          const yAtas = this._y(k.atas);
          const yBawah = this._y(k.bawah);
          if ([x1, x2, yAtas, yBawah].some((v) => v == null)) continue;
          const kiri = Math.max(6, Math.min(x1, x2));
          const kanan = Math.min(batasKananAman, Math.max(x1, x2));
          if (kanan - kiri < 36) continue;
          const atas = Math.min(yAtas, yBawah);
          const warnaPokok = k.jenis === 'Akumulasi' ? warnaNaik : warnaTurun;

          penata.pasang(ctx, k.jenis, kiri + 4, atas - 10, {
            latar: warnaPokok,
            latarDasar: false,
            warna: '#ffffff',
            font: `600 9.5px ${FONT_UI}`,
            tinggiTeks: 9.5,
            padX: 6,
            padY: 2.5,
            align: 'left',
            geserY: [0, -12, 14],
          });
        }

        for (const p of pro.wyckoff.penanda ?? []) {
          const x = this._xUntukBar(bar, p.idx);
          const y = this._y(p.harga);
          if (x == null || y == null || x < 4 || x > batasKananAman) continue;
          const warna = p.arah > 0 ? warnaNaik : warnaTurun;
          const yTarget = p.arah > 0 ? y + 15 : y - 15;
          // Catatan: Spring & LPS berada di ekor bawah candle (arah > 0 tapi di low), SOS berada di high atas!
          const diAtasCandle = p.kode === 'SOS' || p.kode === 'UT';
          const yIdeal = diAtasCandle ? y - 14 : y + 14;
          const daftarGeser = diAtasCandle ? [0, -13, -25, 16] : [0, 13, 25, -16];

          penata.pasang(ctx, p.kode, x, yIdeal ?? yTarget, {
            latar: alfa(warna, 0.14),
            latarDasar: true,
            warna,
            garis: alfa(warna, 0.72),
            font: `700 9.5px ${FONT_UI}`,
            tinggiTeks: 9.5,
            padX: 5.5,
            padY: 2,
            align: 'center',
            geserY: daftarGeser,
          });
        }
      }

      // 4. Prioritas #3: Label POC Volume Profile + Label Zona Supply/Demand & Dealing Range di tepi kanan
      if (lebarVp > 0 && pro.volumeProfile?.poc != null) {
        const yPoc = this._y(pro.volumeProfile.poc);
        if (yPoc != null) {
          penata.pasang(ctx, `POC ${harga(pro.volumeProfile.poc, d.mataUang)}`, batasKananAman, yPoc, {
            latar: 'rgba(234, 88, 12, 0.9)',
            latarDasar: false,
            warna: '#ffffff',
            font: `600 9.5px ${FONT_UI}`,
            tinggiTeks: 9.5,
            padX: 5.5,
            padY: 2,
            align: 'right',
            geserY: [0, -13, 13],
          });
        }
      }

      if (opsi.strukturPasar && pro.smc) {
        for (const z of pro.smc.zona ?? []) {
          const x1 = this._xUntukBar(bar, z.idxAwal);
          const yAtas = this._y(z.atas);
          const yBawah = this._y(z.bawah);
          if (x1 == null || yAtas == null || yBawah == null || x1 >= batasKananAman - 24) continue;
          const atas = Math.min(yAtas, yBawah);
          const tinggi = Math.max(4, Math.abs(yBawah - yAtas));
          const isSupply = z.jenis === 'supply';
          const warnaOb = isSupply ? warnaTurun : warnaNaik;

          penata.pasang(ctx, isSupply ? 'Supply' : 'Demand', batasKananAman - 4, atas + tinggi / 2, {
            latar: alfa(warnaOb, 0.10),
            latarDasar: true,
            warna: warnaOb,
            font: `600 9.5px ${FONT_UI}`,
            tinggiTeks: 9.5,
            padX: 5,
            padY: 1.5,
            align: 'right',
            geserY: [0, -11, 11],
          });
        }

        const rt = pro.smc.rentang;
        if (rt) {
          const pasangLabelRentang = (nilaiHarga, teks, warna, arahGeser) => {
            const y = this._y(nilaiHarga);
            if (y == null || y < 10 || y > H - 10) return;
            penata.pasang(ctx, teks, batasKananAman - 4, y, {
              latar: null,
              latarDasar: true,
              warna,
              font: `500 9.5px ${FONT_UI}`,
              tinggiTeks: 9.5,
              padX: 4.5,
              padY: 1.5,
              align: 'right',
              geserY: arahGeser,
            });
          };
          pasangLabelRentang(rt.atas, rt.labelAtas, warnaTurun, [-9, 9, -20]);
          pasangLabelRentang(rt.ekuilibrium, `Ekuilibrium ${harga(rt.ekuilibrium, d.mataUang)}`, warnaTeks2, [-9, 9]);
          pasangLabelRentang(rt.bawah, rt.labelBawah, warnaNaik, [9, -9, 20]);
        }

        // 5. Prioritas #4: Garis Struktur Eksternal (BOS & CHoCH utama) diikuti Internal (i-BOS & i-CHoCH)
        const daftarGaris = [...(pro.smc.garisStruktur ?? [])].sort((a, b) => Number(a.internal) - Number(b.internal));
        for (const g of daftarGaris) {
          const x1 = this._xUntukBar(bar, g.idxAwal);
          const x2 = this._xUntukBar(bar, g.idxAkhir);
          const y = this._y(g.harga);
          if (x1 == null || x2 == null || y == null || y < 8 || y > H - 8) continue;
          const kiri = Math.max(0, Math.min(x1, x2));
          const kanan = Math.min(batasKananAman, Math.max(x1, x2));
          if (kanan < 8 || kiri > batasKananAman - 8 || kanan - kiri < 10) continue;

          const warna = g.arah > 0 ? warnaNaik : warnaTurun;
          const xMid = (kiri + kanan) / 2;
          const yTeks = g.arah > 0 ? y - 8 : y + 9;
          // Internal label hanya dipasang jika 100% bebas bentrok (geserY: [0]); eksternal boleh bergeser tipis
          const terpasang = penata.pasang(ctx, g.label, xMid, yTeks, {
            latar: null,
            latarDasar: true,
            warna: alfa(warna, g.internal ? 0.86 : 0.98),
            font: g.internal ? `500 9px ${FONT_UI}` : `600 9.5px ${FONT_UI}`,
            tinggiTeks: g.internal ? 9 : 9.5,
            padX: 3.5,
            padY: 1,
            align: 'center',
            geserY: g.internal ? [0] : [0, g.arah > 0 ? -11 : 11],
            margin: 5,
          });

          // Jika garis internal i-BOS/i-CHoCH bertabrakan dengan label lain, lewati garis tipisnya juga agar tidak semrawut
          if (g.internal && !terpasang) continue;

          ctx.save();
          ctx.strokeStyle = alfa(warna, g.internal ? 0.55 : 0.88);
          ctx.lineWidth = g.internal ? 1 : 1.3;
          if (g.internal) ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(kiri, y);
          ctx.lineTo(kanan, y);
          ctx.stroke();
          ctx.restore();
        }

        // 6. Prioritas #5: Label minor Sapuan SMC & penanda fase A / B Wyckoff (hanya muncul bila ruang benar-benar lega)
        for (const sp of pro.smc.sapuan ?? []) {
          const x = this._xUntukBar(bar, sp.idx);
          const y = this._y(sp.harga);
          if (x == null || y == null || x < 10 || x > batasKananAman - 10) continue;
          const diBawah = sp.jenis === 'bawah';
          penata.pasang(ctx, 'Sapuan', x, diBawah ? y + 11 : y - 11, {
            latar: null,
            latarDasar: true,
            warna: alfa(diBawah ? warnaNaik : warnaTurun, 0.88),
            font: `500 9px ${FONT_UI}`,
            tinggiTeks: 9,
            padX: 3.5,
            padY: 1,
            align: 'center',
            geserY: [0],
            margin: 6,
          });
        }
      }

      if (opsi.wyckoff && pro.wyckoff?.kotak?.length) {
        for (const k of pro.wyckoff.kotak) {
          const x1 = this._xUntukBar(bar, k.idxAwal);
          const x2 = this._xUntukBar(bar, k.idxAkhir);
          const xFaseB = this._xUntukBar(bar, k.idxFaseB);
          const yBawah = this._y(k.bawah);
          if ([x1, x2, xFaseB, yBawah].some((v) => v == null)) continue;
          const kiri = Math.max(0, Math.min(x1, x2));
          const kanan = Math.min(batasKananAman, Math.max(x1, x2));
          if (xFaseB <= kiri + 24 || xFaseB >= kanan - 24) continue;
          const warnaPokok = k.jenis === 'Akumulasi' ? warnaNaik : warnaTurun;
          penata.pasang(ctx, 'A', (kiri + xFaseB) / 2, yBawah + 10, {
            latarDasar: true,
            warna: alfa(warnaPokok, 0.85),
            font: `600 9px ${FONT_UI}`,
            tinggiTeks: 9,
            padX: 3,
            padY: 1,
            geserY: [0],
          });
          penata.pasang(ctx, 'B', (xFaseB + kanan) / 2, yBawah + 10, {
            latarDasar: true,
            warna: alfa(warnaPokok, 0.85),
            font: `600 9px ${FONT_UI}`,
            tinggiTeks: 9,
            padX: 3,
            padY: 1,
            geserY: [0],
          });
        }
      }
    });
  }

  _lukisSatuGambar(ctx, penata, bar, g, W, H, mataUang) {
    const warna = g.warna || '#2563eb';
    if (g.jenis === 'hline') {
      const y = this._y(g.p1);
      if (y == null) return;
      ctx.save();
      ctx.strokeStyle = warna;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
      ctx.restore();
      penata.pasang(ctx, `Level ${harga(g.p1, mataUang)}`, 74, y, {
        latar: warna,
        latarDasar: false,
        warna: '#ffffff',
        font: `600 10px ${FONT_UI}`,
        align: 'left',
        paksa: true,
      });
      return;
    }

    const x1 = this._xUntukWaktu(bar, g.t1);
    const y1 = this._y(g.p1);
    const x2 = this._xUntukWaktu(bar, g.t2);
    const y2 = this._y(g.p2);
    if ([x1, y1, x2, y2].some((v) => v == null)) return;

    ctx.save();
    if (g.jenis === 'trendline') {
      ctx.strokeStyle = warna;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      for (const [px, py] of [
        [x1, y1],
        [x2, y2],
      ]) {
        ctx.beginPath();
        ctx.arc(px, py, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.stroke();
      }
    } else if (g.jenis === 'box') {
      const rx = Math.min(x1, x2);
      const ry = Math.min(y1, y2);
      const rw = Math.abs(x2 - x1);
      const rh = Math.abs(y2 - y1);
      ctx.fillStyle = alfa(warna, 0.14);
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = warna;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(rx, ry, rw, rh);
    } else if (g.jenis === 'fib') {
      const levels = [
        [0, '#64748b'],
        [0.236, '#ef4444'],
        [0.382, '#f59e0b'],
        [0.5, '#10b981'],
        [0.618, '#0ea5e9'],
        [0.786, '#8b5cf6'],
        [1, '#64748b'],
      ];
      const kiri = Math.min(x1, x2);
      const kanan = Math.max(x1, x2, kiri + 90);
      const p50 = g.p1 + (g.p2 - g.p1) * 0.5;
      const p618 = g.p1 + (g.p2 - g.p1) * 0.618;
      const y50 = this._y(p50);
      const y618 = this._y(p618);
      if (y50 != null && y618 != null) {
        ctx.fillStyle = 'rgba(14, 165, 233, 0.10)';
        ctx.fillRect(kiri, Math.min(y50, y618), kanan - kiri, Math.abs(y618 - y50));
      }
      for (const [lv, col] of levels) {
        const pLv = g.p1 + (g.p2 - g.p1) * lv;
        const yLv = this._y(pLv);
        if (yLv == null) continue;
        ctx.strokeStyle = col;
        ctx.lineWidth = lv === 0.5 || lv === 0.618 ? 1.6 : 1;
        ctx.beginPath();
        ctx.moveTo(kiri, yLv);
        ctx.lineTo(kanan, yLv);
        ctx.stroke();
        penata.pasang(ctx, `${(lv * 100).toFixed(1)}% (${harga(pLv, mataUang)})`, kiri + 4, yLv - 8, {
          latarDasar: true,
          warna: col,
          font: `600 9.5px ${FONT_UI}`,
          tinggiTeks: 9.5,
          align: 'left',
          geserY: [0],
          paksa: lv === 0 || lv === 0.5 || lv === 0.618 || lv === 1,
        });
      }
    } else if (g.jenis === 'ukur') {
      const naik = g.p2 >= g.p1;
      const col = naik ? '#0f9f6e' : '#dc2626';
      const rx = Math.min(x1, x2);
      const ry = Math.min(y1, y2);
      const rw = Math.abs(x2 - x1);
      const rh = Math.abs(y2 - y1);
      ctx.fillStyle = alfa(col, 0.15);
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(rx, ry, rw, rh);

      const selisih = g.p2 - g.p1;
      const pctUbah = g.p1 ? (selisih / g.p1) * 100 : 0;
      const idx1 = bar.findIndex((b) => b.t >= g.t1);
      const idx2 = bar.findIndex((b) => b.t >= g.t2);
      const jmlBar = idx1 >= 0 && idx2 >= 0 ? Math.abs(idx2 - idx1) : 0;
      const label = `${persen(pctUbah)} (${selisih >= 0 ? '+' : ''}${harga(selisih, mataUang)}) · ${jmlBar} bar`;
      penata.pasang(ctx, label, rx + rw / 2, Math.max(14, ry - 12), {
        latar: col,
        latarDasar: false,
        warna: '#ffffff',
        font: `700 10px ${FONT_UI}`,
        align: 'center',
        paksa: true,
      });
    }
    ctx.restore();
  }
}

// --- 2. Primitif Latar Sub-Panel Aliran Slipstream (Zona Beli / Jual) ------------

export class PrimitifSlipstream {
  constructor() {
    this.data = null; // { bar, slipstream }
    this.chart = null;
    this.series = null;
    this.requestUpdate = null;
    this._bawah = { zOrder: () => 'bottom', renderer: () => ({ draw: (t) => this._gambar(t) }) };
  }

  attached({ chart, series, requestUpdate }) {
    this.chart = chart;
    this.series = series;
    this.requestUpdate = requestUpdate;
  }

  detached() {
    this.chart = null;
    this.series = null;
  }

  setData(data) {
    this.data = data;
    this.requestUpdate?.();
  }

  paneViews() {
    return [this._bawah];
  }

  _gambar(target) {
    const d = this.data;
    if (!this.chart || !d?.bar?.length || !d?.slipstream) return;
    const { bar, slipstream } = d;
    const ts = this.chart.timeScale();
    const warnaNaik = token('--naik') || '#0f9f6e';
    const warnaTurun = token('--turun') || '#dc2626';
    const warnaPermukaan = token('--permukaan') || '#ffffff';

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const W = mediaSize.width;
      const H = mediaSize.height;
      let xAkhirLabelZona = -99;

      for (const bz of slipstream.blokZona ?? []) {
        const x1 = ts.timeToCoordinate(bar[bz.idxAwal].t + WIB) ?? ts.logicalToCoordinate(bz.idxAwal);
        const x2 = ts.timeToCoordinate(bar[bz.idxAkhir].t + WIB) ?? ts.logicalToCoordinate(bz.idxAkhir);
        if (x1 == null || x2 == null) continue;
        const kiri = Math.max(0, Math.min(x1, x2));
        const kanan = Math.min(W, Math.max(x1, x2));
        if (kanan - kiri < 8) continue;
        const beli = bz.jenis === 'beli';
        const col = beli ? warnaNaik : warnaTurun;

        ctx.fillStyle = alfa(col, 0.075);
        ctx.fillRect(kiri, 0, kanan - kiri, H);

        // Pastikan label 'Beli'/'Jual' berada di bawah pita header (y=31) dan tidak pernah saling bertumpuk
        if (kanan - kiri >= 42 && kiri + 6 > xAkhirLabelZona + 14) {
          ctx.font = `600 9.5px ${FONT_UI}`;
          ctx.fillStyle = alfa(col, 0.85);
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(beli ? 'Beli' : 'Jual', kiri + 6, 31);
          xAkhirLabelZona = kiri + 34;
        }
      }

      // Pita header bersih di bagian atas panel Aliran Slipstream agar tidak pernah bertabrakan dengan histogram
      ctx.save();
      ctx.fillStyle = alfa(warnaPermukaan, 0.86);
      ctx.fillRect(0, 0, W, 21);

      ctx.font = `600 10.5px ${FONT_UI}`;
      ctx.fillStyle = token('--teks') || '#0f172a';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('Aliran Slipstream', 10, 11);

      const rg = slipstream.ringkasan;
      if (rg && W > 340) {
        const fmtP = (v) => `${v > 0 ? '+' : ''}${fmtAngka(v, 1)}%`;
        const teksLengkap = `Net bar ini ${fmtP(rg.netHariIniPct)}  ·  Biasanya ${fmtP(rg.biasanyaPct)}  ·  Pemain besar ${fmtP(rg.pemainBesarPct)}  ·  Kumulatif ${fmtP(rg.momentumKumulatifPct)}`;
        const teksRingkas = `Net ${fmtP(rg.netHariIniPct)} · Kumulatif ${fmtP(rg.momentumKumulatifPct)}`;
        ctx.font = `600 10px ${FONT_UI}`;
        const teksMeta = W > 640 ? teksLengkap : teksRingkas;
        ctx.fillStyle = rg.momentumKumulatifPct >= 0 ? warnaNaik : warnaTurun;
        ctx.textAlign = 'right';
        ctx.fillText(teksMeta, W - 10, 11);
      }
      ctx.restore();
    });
  }
}

// --- 3. Floating HUD Multi-Timeframe Structure (Pojok Kanan Atas Grafik) ---------

export function renderHudStrukturMtf(wadah, smc, terlipat, onToggleLipat) {
  if (!wadah) return;
  if (!smc?.tabelMtf?.length) {
    wadah.hidden = true;
    wadah.replaceChildren();
    return;
  }
  wadah.hidden = false;
  if (terlipat) {
    wadah.replaceChildren(
      el(
        'button',
        {
          type: 'button',
          kelas: 'tv-mtf-mini',
          title: 'Buka tabel Struktur Pasar Multi-Timeframe',
          onclick: onToggleLipat,
        },
        `Struktur: ${smc.keseluruhan} ▾`,
      ),
    );
    return;
  }

  wadah.replaceChildren(
    el(
      'table',
      { kelas: 'tv-mtf-tabel' },
      el(
        'thead',
        {},
        el(
          'tr',
          {},
          el('th', { teks: 'Periode' }),
          el('th', { teks: 'Struktur' }),
          el('th', { teks: 'Rentang' }),
          el(
            'th',
            {},
            el('span', { teks: 'Zona terdekat ' }),
            el(
              'button',
              {
                type: 'button',
                kelas: 'tv-mtf-lipat',
                title: 'Kecilkan tabel',
                onclick: onToggleLipat,
              },
              '⌜⌝',
            ),
          ),
        ),
      ),
      el(
        'tbody',
        {},
        ...smc.tabelMtf.map((r) =>
          el(
            'tr',
            {},
            el('td', {}, el('b', { teks: r.periode })),
            el('td', { kelas: r.arah > 0 ? 'naik' : r.arah < 0 ? 'turun' : '', teks: r.struktur }),
            el('td', { teks: r.rentang }),
            el('td', { kelas: r.zonaTerdekat.includes('Demand') ? 'naik' : 'turun', teks: r.zonaTerdekat }),
          ),
        ),
        el(
          'tr',
          { kelas: 'tv-mtf-total' },
          el('td', {}, el('b', { teks: 'Keseluruhan' })),
          el(
            'td',
            {
              colspan: '3',
              kelas: smc.arahKeseluruhan > 0 ? 'naik' : smc.arahKeseluruhan < 0 ? 'turun' : '',
            },
            el('b', { teks: smc.keseluruhan }),
          ),
        ),
      ),
    ),
  );
}

// --- 4. Modal Katalog Indikator ala TradingView (Lengkap dengan Ikon Mata) -------

const LABEL_KATEGORI = {
  smart_money: 'Smart Money, Wyckoff & Volume Institusional (Gaya Arthara)',
  overlay: 'Overlay Tren, Moving Average & Volatilitas Harga',
  osilator: 'Sub-Panel Osilator, Momentum & Arus Dana',
};

function bangunIsiDaftarIndikator(opsi, sembunyi, cari, onToggle, onToggleSembunyi) {
  const q = (cari ?? '').trim().toLowerCase();
  const tersaring = KATALOG_INDIKATOR.filter(
    (k) => !q || k.nama.toLowerCase().includes(q) || k.singkat.toLowerCase().includes(q) || k.ket.toLowerCase().includes(q),
  );

  const grup = ['smart_money', 'overlay', 'osilator'].map((kat) => [
    LABEL_KATEGORI[kat],
    tersaring.filter((k) => k.kategori === kat),
  ]);

  const hasil = grup
    .filter(([, items]) => items.length > 0)
    .map(([judulKat, items]) =>
      el(
        'div',
        { kelas: 'tv-kat-grup' },
        el('div', { kelas: 'tv-kat-judul', teks: judulKat }),
        ...items.map((item) => {
          const nyala = Boolean(opsi[item.kunci]);
          const sedangSembunyi = Boolean(sembunyi?.[item.kunci]);
          return el(
            'div',
            { kelas: `tv-ind-baris ${nyala ? 'aktif' : ''} ${nyala && sedangSembunyi ? 'tersembunyi' : ''}` },
            el(
              'button',
              {
                type: 'button',
                kelas: 'tv-ind-pilih',
                onclick: () => onToggle(item.kunci),
              },
              el(
                'div',
                { kelas: 'tv-ind-teks' },
                el(
                  'div',
                  { kelas: 'tv-ind-judul' },
                  el('b', { teks: item.nama }),
                  el('span', {
                    kelas: 'tv-ind-panel-badge',
                    teks: item.panel === 'utama' ? 'Overlay Grafik' : 'Panel Bawah',
                  }),
                ),
                el('small', { kelas: 'redup', teks: item.ket }),
              ),
            ),
            el(
              'div',
              { kelas: 'tv-ind-aksi' },
              nyala && onToggleSembunyi
                ? el(
                    'button',
                    {
                      type: 'button',
                      kelas: `tv-ind-mata ${sedangSembunyi ? 'mati' : ''}`,
                      title: sedangSembunyi ? `Tampilkan kembali ${item.nama}` : `Sembunyikan sementara ${item.nama}`,
                      'aria-label': sedangSembunyi ? `Tampilkan ${item.nama}` : `Sembunyikan ${item.nama}`,
                      onclick: (e) => {
                        e.stopPropagation();
                        onToggleSembunyi(item.kunci);
                      },
                    },
                    ikonMataSvg(sedangSembunyi, 15),
                  )
                : null,
              el(
                'button',
                {
                  type: 'button',
                  kelas: `tv-ind-status ${nyala ? 'nyala' : ''}`,
                  onclick: () => onToggle(item.kunci),
                },
                nyala ? (sedangSembunyi ? 'Disembunyikan' : '✓ Aktif') : '+ Pasang',
              ),
            ),
          );
        }),
      ),
    );

  if (!tersaring.length) {
    hasil.push(el('p', { kelas: 'kosong', teks: 'Tidak ada indikator yang cocok dengan kata kunci tersebut.' }));
  }
  return hasil;
}

export function renderModalIndikator({ wadah, opsi, sembunyi = {}, cari, onCari, onToggle, onToggleSembunyi, onPreset, onTutup }) {
  if (!wadah) return;
  const wadahDaftar = el('div', { kelas: 'tv-modal-daftar' }, ...bangunIsiDaftarIndikator(opsi, sembunyi, cari, onToggle, onToggleSembunyi));

  const inputCari = el('input', {
    type: 'search',
    kelas: 'tv-modal-cari',
    placeholder: 'Cari indikator (mis. Wyckoff, Struktur Pasar, QVWAP, Slipstream, MACD, Bollinger, Ichimoku)…',
    value: cari ?? '',
    oninput: (e) => {
      const val = e.target.value;
      onCari?.(val);
      wadahDaftar.replaceChildren(...bangunIsiDaftarIndikator(opsi, sembunyi, val, onToggle, onToggleSembunyi));
    },
  });

  wadah.replaceChildren(
    el(
      'div',
      {
        kelas: 'tv-modal-latar',
        onclick: (e) => {
          if (e.target === e.currentTarget) onTutup();
        },
      },
      el(
        'div',
        { kelas: 'tv-modal-kotak', role: 'dialog', 'aria-label': 'Katalog Indikator Grafik' },
        el(
          'div',
          { kelas: 'tv-modal-kepala' },
          el('h3', { teks: '📈 Indikator, Strategi & Smart Money' }),
          el('button', { type: 'button', kelas: 'tv-modal-tutup', onclick: onTutup, 'aria-label': 'Tutup' }, '✕'),
        ),
        el(
          'div',
          { kelas: 'tv-preset-baris' },
          Object.entries(PRESET_INDIKATOR).map(([idPreset, pr]) =>
            el(
              'button',
              {
                type: 'button',
                kelas: 'tv-preset-btn',
                onclick: () => onPreset(idPreset),
              },
              pr.label,
            ),
          ),
        ),
        inputCari,
        wadahDaftar,
      ),
    ),
  );
}

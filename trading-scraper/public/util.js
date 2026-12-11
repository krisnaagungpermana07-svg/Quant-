// Fungsi bersama dasbor & screener: pembuat elemen, pemanggil API, format angka Indonesia.
// Teks dari sumber luar selalu lewat textContent (opsi `teks`), tidak pernah innerHTML.

export const $ = (s) => document.querySelector(s);

export function el(tag, atribut = {}, ...anak) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(atribut)) {
    if (v == null || v === false) continue;
    if (k === 'kelas') e.className = v;
    else if (k === 'teks') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && typeof v !== 'string') e[k] = v;
    else e.setAttribute(k, v);
  }
  for (const a of anak.flat()) if (a != null && a !== false) e.append(a);
  return e;
}

export async function api(jalur, opsi = {}) {
  const ubah = opsi.method && opsi.method !== 'GET';
  const res = await fetch(jalur, {
    ...opsi,
    headers: ubah ? { 'Content-Type': 'application/json' } : undefined, // diwajibkan server (anti-CSRF)
    body: opsi.body ? JSON.stringify(opsi.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.galat || `HTTP ${res.status}`);
  return data;
}

export const simpanLokal = {
  baca(k, awal) {
    try {
      return JSON.parse(localStorage.getItem(k)) ?? awal;
    } catch {
      return awal;
    }
  },
  tulis(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {}
  },
};

// --- format --------------------------------------------------------------

export function uraiId(id) {
  const [pasar, kode] = id.split(':');
  if (pasar === 'idx') {
    const indeks = { '^JKSE': 'IHSG', '^JKLQ45': 'LQ45', '^JKIDX30': 'IDX30' };
    return { pasar, kode, label: indeks[kode] ?? kode, mataUang: 'IDR' };
  }
  if (pasar === 'global') return { pasar, kode, label: `${kode}/USDT`, mataUang: 'USDT' };
  const kutip = kode.endsWith('usdt') ? 'usdt' : 'idr';
  const dasar = kode.slice(0, -kutip.length);
  return { pasar, kode, label: `${dasar.toUpperCase()}/${kutip.toUpperCase()}`, mataUang: kutip.toUpperCase() };
}

export function desimalUntuk(v, mataUang) {
  const a = Math.abs(v);
  if (mataUang === 'USDT') return a >= 1 ? 2 : a >= 0.01 ? 4 : 8;
  return a >= 100 ? 0 : a >= 1 ? 2 : a >= 0.01 ? 4 : 8;
}

const fmtCache = new Map();
export function fmtAngka(v, desimal) {
  if (!fmtCache.has(desimal))
    fmtCache.set(desimal, new Intl.NumberFormat('id-ID', { maximumFractionDigits: desimal, minimumFractionDigits: 0 }));
  return fmtCache.get(desimal).format(v);
}
export const fmtRingkas = new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 2 });

export function harga(v, mataUang = 'IDR') {
  if (v == null || !Number.isFinite(v)) return '–';
  return fmtAngka(v, desimalUntuk(v, mataUang));
}
// Dibulatkan dulu supaya −0,001% tampil "0%", bukan "▼ -0%".
const bulat2 = (v) => Math.round(v * 100) / 100 || 0;
export function persen(v, pakaiTanda = true) {
  if (v == null || !Number.isFinite(v)) return '–';
  const r = bulat2(v);
  const tanda = pakaiTanda ? (r > 0 ? '▲ +' : r < 0 ? '▼ ' : '') : '';
  return tanda + fmtAngka(r, 2) + '%';
}
export const kelasArah = (v) => (bulat2(v) > 0 ? 'naik' : bulat2(v) < 0 ? 'turun' : '');

export function nilaiFundamental(v, format, mataUang) {
  if (v == null || v === '') return '–';
  switch (format) {
    case 'ringkas': return fmtRingkas.format(v);
    case 'pct': return fmtAngka(v * 100, 2) + '%';
    case 'kali': return fmtAngka(v, 2) + '×';
    case 'angka': return Math.abs(v) >= 10000 || Math.abs(v) < 1 ? harga(v, mataUang) : fmtAngka(v, 2);
    default: return String(v);
  }
}

export function waktuRelatif(ms) {
  const d = (Date.now() - ms) / 1000;
  if (d < 90) return 'baru saja';
  if (d < 3600) return `${Math.round(d / 60)} menit lalu`;
  if (d < 86400) return `${Math.round(d / 3600)} jam lalu`;
  if (d < 86400 * 30) return `${Math.round(d / 86400)} hari lalu`;
  return new Date(ms).toLocaleDateString('id-ID');
}
export const jamMenit = (ms) => new Date(ms).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export const token = (nama) => getComputedStyle(document.documentElement).getPropertyValue(nama).trim();

// "#rrggbb" + alfa → "rgba(...)"
export function alfa(hex, a) {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

// --- Support Resistance Channels -------------------------------------------------
// Pita horizontal selebar grafik seperti box.new(..., extend = extend.both) di indikator aslinya.
// Amber = resisten (seluruh kanal di atas harga), violet = support (di bawah), abu-abu = harga di dalam kanal.
// Sengaja bukan merah/hijau seperti indikator aslinya, supaya pita tidak tertukar dengan candle.

export const WARNA_SR = { resisten: '--sr-res', support: '--sr-sup', 'di-kanal': '--teks-3' };

export class PitaSR {
  constructor(kanal) {
    this.kanal = kanal ?? [];
    this._tampilan = [{ zOrder: () => 'bottom', renderer: () => ({ draw: (target) => this._gambar(target) }) }];
  }

  attached({ series }) {
    this.series = series;
  }

  detached() {
    this.series = null;
  }

  updateAllViews() {}

  paneViews() {
    return this._tampilan;
  }

  _gambar(target) {
    if (!this.series) return;
    target.useBitmapCoordinateSpace(({ context: ctx, bitmapSize, verticalPixelRatio: vr }) => {
      for (const k of this.kanal) {
        const y1 = this.series.priceToCoordinate(k.atas);
        const y2 = this.series.priceToCoordinate(k.bawah);
        if (y1 == null || y2 == null) continue;
        let atas = Math.round(Math.min(y1, y2) * vr);
        let bawah = Math.round(Math.max(y1, y2) * vr);
        // Kanal satu-level (atas = bawah) tetap digambar sebagai pita tipis 4 px, bukan garis,
        // supaya tidak tertukar dengan garis SMA.
        const minTinggi = Math.round(4 * vr);
        const tipis = bawah - atas < minTinggi;
        if (tipis) {
          const tengah = (atas + bawah) / 2;
          atas = Math.round(tengah - minTinggi / 2);
          bawah = atas + minTinggi;
        }
        const warna = token(WARNA_SR[k.jenis]);
        ctx.fillStyle = alfa(warna, tipis ? 0.35 : 0.16);
        ctx.fillRect(0, atas, bitmapSize.width, Math.max(1, bawah - atas));
        ctx.fillStyle = alfa(warna, 0.6);
        const tebal = Math.max(1, Math.round(vr));
        ctx.fillRect(0, atas, bitmapSize.width, tebal);
        ctx.fillRect(0, bawah - tebal + 1, bitmapSize.width, tebal);
      }
    });
  }
}

// Resisten terdekat di atas harga dan support terdekat di bawahnya (untuk legenda).
export function srTerdekat(kanal, harga) {
  const resisten = kanal.filter((k) => k.bawah > harga).sort((a, b) => a.bawah - b.bawah)[0] ?? null;
  const support = kanal.filter((k) => k.atas < harga).sort((a, b) => b.atas - a.atas)[0] ?? null;
  const di = kanal.find((k) => k.bawah <= harga && harga <= k.atas) ?? null;
  return { resisten, support, di };
}

export function saringWatchlist(watchlist = [], kutipan = {}, filter = {}) {
  const pasar = filter.pasar ?? 'semua';
  const cari = (filter.cari ?? '').trim().toLowerCase();
  return watchlist.filter((id) => {
    if (pasar === 'idx' && !id.startsWith('idx:')) return false;
    if (pasar === 'kripto' && !(id.startsWith('global:') || id.startsWith('kripto:'))) return false;
    if (!cari) return true;
    const s = uraiId(id);
    const nama = (kutipan[id]?.nama ?? '').toLowerCase();
    return s.label.toLowerCase().includes(cari) || s.kode.toLowerCase().includes(cari) || nama.includes(cari);
  });
}

export function saringBerita(item = [], sentimen = 'semua') {
  if (!sentimen || sentimen === 'semua') return item;
  return item.filter((b) => b?.sentimen?.label === sentimen);
}


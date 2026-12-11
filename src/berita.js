// Berita dari RSS Google News (bahasa Indonesia) + penanda sentimen berbasis kata kunci.
// Sentimen ini perkiraan kasar dari judul, bukan analisis — cukup untuk memindai cepat.

import { ambil } from './http.js';

export async function cari(kueri, batas = 20) {
  const url =
    `https://news.google.com/rss/search?q=${encodeURIComponent(kueri + ' when:30d')}` + '&hl=id&gl=ID&ceid=ID:id';
  const xml = await ambil(url, { jenis: 'text' });
  return uraiRss(xml)
    .sort((a, b) => b.waktu - a.waktu)
    .slice(0, batas)
    .map((b) => ({ ...b, sentimen: nilaiSentimen(b.judul) }));
}

const ENTITAS = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function dekode(s) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&(\w+);/g, (m, e) => ENTITAS[e] ?? m)
    .trim();
}

export function uraiRss(xml) {
  const hasil = [];
  for (const [, item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const tag = (nama) => {
      const m = new RegExp(`<${nama}[^>]*>([\\s\\S]*?)</${nama}>`).exec(item);
      return m ? dekode(m[1]) : '';
    };
    const sumber = tag('source');
    let judul = tag('title');
    // Google News menambahkan " - Nama Sumber" di akhir judul.
    if (sumber && judul.endsWith(` - ${sumber}`)) judul = judul.slice(0, -(sumber.length + 3));
    const waktu = Date.parse(tag('pubDate')) || 0;
    if (judul) hasil.push({ judul, tautan: tag('link'), sumber, waktu });
  }
  return hasil;
}

// Frasa diperiksa sebagai kata utuh (tanpa beda besar-kecil huruf).
const POSITIF = [
  'naik', 'kenaikan', 'menguat', 'penguatan', 'melonjak', 'lonjakan', 'melesat', 'meroket', 'terbang',
  'reli', 'rally', 'rebound', 'pulih', 'bangkit', 'tumbuh', 'bertumbuh', 'pertumbuhan', 'laba naik',
  'untung', 'keuntungan', 'cuan', 'rekor', 'tertinggi', 'positif', 'bullish', 'akumulasi', 'borong',
  'net buy', 'inflow', 'dividen', 'buyback', 'ekspansi', 'surplus', 'melampaui', 'upgrade',
  'hijau', 'tembus', 'optimis', 'optimistis', 'menanjak', 'breakout', 'layak beli', 'ara',
  'menghijau', 'melambung', 'melaju', 'moncer', 'perkasa', 'beli bersih', 'aliran masuk', 'dana masuk',
  'surge', 'surges', 'soar', 'soars', 'jump', 'jumps', 'gain', 'gains', 'rise', 'rises', 'record',
  'beat', 'beats', 'profit', 'rallies', 'upbeat',
];
const NEGATIF = [
  'turun', 'penurunan', 'melemah', 'pelemahan', 'anjlok', 'merosot', 'ambles', 'ambrol', 'longsor',
  'jatuh', 'terjun', 'tertekan', 'koreksi', 'terkoreksi', 'rontok', 'tergelincir', 'tumbang', 'ambruk',
  'terpuruk', 'memerah', 'lesu', 'jual bersih', 'aliran keluar', 'dana keluar',
  'rugi', 'kerugian', 'merugi', 'boncos', 'negatif',
  'bearish', 'net sell', 'top sell', 'outflow', 'aksi jual', 'distribusi', 'arb', 'suspensi', 'suspend',
  'delisting', 'pailit', 'pkpu', 'gagal bayar', 'default', 'gugatan', 'digugat', 'fraud', 'korupsi',
  'penipuan', 'diretas', 'peretasan', 'hack', 'defisit', 'terendah', 'pesimis', 'waspada', 'risiko',
  'crash', 'plunge', 'plunges', 'drop', 'drops', 'fall', 'falls', 'slump', 'loss', 'losses', 'sell-off',
  'selloff', 'downgrade', 'lawsuit', 'fears',
];

const pola = (daftar) =>
  new RegExp(`(?<![\\p{L}\\p{N}])(${daftar.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}\\p{N}])`, 'giu');
const RE_POS = pola(POSITIF);
const RE_NEG = pola(NEGATIF);

export function nilaiSentimen(teks) {
  const t = teks.toLowerCase();
  const pos = t.match(RE_POS) ?? [];
  const neg = t.match(RE_NEG) ?? [];
  const skor = pos.length - neg.length;
  return {
    label: skor > 0 ? 'positif' : skor < 0 ? 'negatif' : 'netral',
    skor,
    kata: [...new Set([...pos, ...neg])],
  };
}

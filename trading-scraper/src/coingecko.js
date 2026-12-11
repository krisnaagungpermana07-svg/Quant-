// Fundamental kripto lewat CoinGecko (API publik, batas ± 30 permintaan/menit — di-cache lama).

import { ambil, tersimpan } from './http.js';

// Kode koin ("HYPE") → { id, nama } di CoinGecko; bila kodenya dipakai banyak koin, ambil yang kapitalisasinya terbesar.
export function cari(kode) {
  return tersimpan(`cg:cari:${kode}`, 86400, async () => {
    const j = await ambil(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(kode)}`);
    const cocok = (j.coins ?? []).filter((c) => c.symbol?.toUpperCase() === kode.toUpperCase());
    cocok.sort((a, b) => (a.market_cap_rank ?? 1e9) - (b.market_cap_rank ?? 1e9));
    return cocok[0] ? { id: cocok[0].id, nama: cocok[0].name } : null;
  });
}

const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export async function fundamental(idCoingecko, mataUang = 'idr') {
  const j = await ambil(
    `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(idCoingecko)}` +
      '?localization=false&tickers=false&community_data=false&developer_data=false&sparkline=false',
  );
  const md = j.market_data ?? {};
  const mu = mataUang === 'usdt' ? 'usd' : 'idr';
  const beredar = n(md.circulating_supply);
  const maks = n(md.max_supply);
  const pct = (v) => (v == null ? null : v / 100);

  return {
    jenis: 'kripto',
    nama: j.name,
    info: [
      ['Peringkat', md.market_cap_rank ? `#${md.market_cap_rank}` : null],
      // Kategori "... Holdings/Portfolio" = portofolio investor, bukan sifat koinnya.
      ['Kategori', (j.categories ?? []).filter((k) => k && !/holdings|portfolio/i.test(k)).slice(0, 3).join(', ')],
      ['Algoritma', j.hashing_algorithm],
      ['Lahir', j.genesis_date],
    ].filter(([, v]) => v),
    situs: j.links?.homepage?.find(Boolean) ?? null,
    ringkasan: bersihkanHtml(j.description?.en ?? ''),
    kelompok: [
      {
        judul: 'Pasar',
        baris: [
          ['Kapitalisasi pasar', n(md.market_cap?.[mu]), 'ringkas', 'Harga × pasokan beredar'],
          ['FDV', n(md.fully_diluted_valuation?.[mu]), 'ringkas', 'Fully diluted valuation = harga × pasokan maksimum/total'],
          ['Volume 24 jam', n(md.total_volume?.[mu]), 'ringkas', 'Nilai transaksi 24 jam di semua bursa'],
          ['Volume ÷ kapitalisasi', md.market_cap?.[mu] ? n(md.total_volume?.[mu]) / md.market_cap[mu] : null, 'pct', 'Ukuran likuiditas: makin tinggi makin aktif diperdagangkan'],
        ],
      },
      {
        judul: 'Pasokan',
        baris: [
          ['Beredar', beredar, 'ringkas', 'Koin yang sudah beredar di pasar'],
          ['Total', n(md.total_supply), 'ringkas', 'Koin yang sudah tercipta dikurangi yang dibakar'],
          ['Maksimum', maks, 'ringkas', 'Batas pasokan menurut protokol (kosong = tak terbatas)'],
          ['Beredar ÷ maksimum', beredar && maks ? beredar / maks : null, 'pct', 'Seberapa banyak pasokan yang sudah dilepas'],
        ],
      },
      {
        judul: 'Harga',
        baris: [
          ['Tertinggi sepanjang masa', n(md.ath?.[mu]), 'angka', md.ath_date?.[mu] ? `ATH pada ${md.ath_date[mu].slice(0, 10)}` : null],
          ['Jarak dari ATH', pct(n(md.ath_change_percentage?.[mu])), 'pct', null],
          ['Perubahan 7 hari', pct(n(md.price_change_percentage_7d)), 'pct', 'Dalam USD'],
          ['Perubahan 30 hari', pct(n(md.price_change_percentage_30d)), 'pct', 'Dalam USD'],
          ['Perubahan 1 tahun', pct(n(md.price_change_percentage_1y)), 'pct', 'Dalam USD'],
        ],
      },
    ],
  };
}

function bersihkanHtml(s) {
  return s
    .replace(/<[^>]+>/g, '')
    .replace(/\r?\n\s*\r?\n/g, '\n\n')
    .trim();
}

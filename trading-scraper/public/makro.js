// Pengendali Tab Makro Global–Indonesia (10 Sub-Tab Gaya Arthara) & Kompas Translasi Portofolio BEI.
// Murni memakai konstruktor DOM el() dan SVG tanpa penyisipan string HTML mentah.

import { $, el, api, simpanLokal, fmtAngka, persen } from './util.js';
import {
  svgStepSparkline,
  svgSparklineArea,
  svgBatangMini,
  svgGaugeSetengah,
  svgDotPlotDunia,
  svgJalurFed,
  svgPetaKuadran,
  svgKurvaImbalHasil,
  svgHeatmapKorelasi,
} from './makro-grafik.js';

export const DAFTAR_SUBTAB_MAKRO = [
  { id: 'ringkasan', label: 'Ringkasan' },
  { id: 'suku-bunga', label: 'Suku bunga' },
  { id: 'pasar', label: 'Pasar' },
  { id: 'ekonomi', label: 'Ekonomi' },
  { id: 'komoditas', label: 'Komoditas' },
  { id: 'perdagangan', label: 'Perdagangan' },
  { id: 'lintas-aset', label: 'Lintas aset' },
  { id: 'fiskal-risiko', label: 'Fiskal & risiko' },
  { id: 'likuiditas', label: 'Likuiditas' },
  { id: 'kalender', label: 'Kalender ekonomi' },
];

const st = {
  aktif: false,
  memuat: false,
  data: null,
  galat: null,
  subtab: simpanLokal.baca('pp:makro-subtab', 'ringkasan'),
  lensa: simpanLokal.baca('pp:makro-lensa', 'global'), // 'global' | 'indonesia'
  semuaBankSentral: false,
  bukaMatriksSektor: false,
  filterKalenderNegara: 'semua',
  filterKalenderDampak: 'semua',
  filterKalenderStatus: 'semua',
};

function bukaSahamDiDasbor(kodeAtauId) {
  const id = kodeAtauId.includes(':') ? kodeAtauId : `idx:${kodeAtauId}`;
  window.dispatchEvent(new CustomEvent('pp:buka', { detail: { id } }));
}

function chipSaham(kode) {
  return el(
    'button',
    {
      type: 'button',
      kelas: 'mk-chip-saham',
      title: `Buka grafik Smart Money ${kode} di Dasbor`,
      onclick: () => bukaSahamDiDasbor(kode),
    },
    kode,
  );
}

function formatNilaiInstrumen(it) {
  if (!it || it.terakhir == null) return '–';
  const d = it.desimal ?? (Math.abs(it.terakhir) >= 1000 ? 0 : 2);
  const suf = it.satuan === 'bp_yield' ? '%' : '';
  return `${fmtAngka(it.terakhir, d)}${suf}`;
}

function formatUbah1d(it) {
  if (!it || it.ubah1d == null) return '0,00%';
  const panah = it.ubah1d > 0 ? '▲ ' : it.ubah1d < 0 ? '▼ ' : '';
  if (it.satuan === 'bp_yield') {
    return `${panah}${fmtAngka(Math.abs(it.ubah1d), 1)} bp`;
  }
  return `${panah}${fmtAngka(Math.abs(it.ubah1d), 2)}%`;
}

function formatSigma(sigma) {
  const s = sigma ?? 0;
  return `${s > 0 ? '+' : ''}${fmtAngka(s, 1)}σ`;
}

// Kelas warna kotak perubahan 1D berdasarkan intensitas deviasi standar σ (persis Arthara)
// Catatan: untuk VIX, spread kredit (HYOAS/EMOAS), dan USD/IDR, kenaikan tajam berwarna hijau/merah sesuai konvensi gerak angka,
// sementara lencana dampak menjelaskan efeknya bagi risiko.
function kelasKotakSigma(ubah1d, sigma1d) {
  const arah = (ubah1d ?? 0) >= 0 ? 'naik' : 'turun';
  const abs = Math.abs(sigma1d ?? 0);
  const level = abs >= 1.5 ? 'kuat' : abs >= 0.6 ? 'sedang' : 'lembut';
  return `mk-kotak-sigma ${arah}-${level}`;
}

function lencanaDampakIndonesia(teksDampak) {
  const t = teksDampak || 'Netral';
  const jenis = t.includes('Mendukung') ? 'positif' : t.includes('Menekan') ? 'negatif' : 'netral';
  return el('span', { kelas: `mk-lencana-ri ${jenis}` }, 'Untuk Indonesia ', el('b', { teks: t }));
}

function batangSigmaDivergen(sigma) {
  const s = Math.max(-4, Math.min(4, sigma ?? 0));
  const lebarPct = (Math.abs(s) / 4) * 50;
  const kiriPct = s >= 0 ? 50 : 50 - lebarPct;
  return el(
    'div',
    { kelas: 'mk-bar-sigma', title: `Deviasi harian: ${formatSigma(sigma)}` },
    el('span', { kelas: 'mk-bar-sigma-tengah' }),
    el('span', {
      kelas: `mk-bar-sigma-isi ${s >= 0 ? 'naik' : 'turun'}`,
      style: `left:${kiriPct.toFixed(1)}%;width:${Math.max(2, lebarPct).toFixed(1)}%`,
    }),
  );
}

// --- Panel Kompas Translasi Portofolio BEI (Porsi Cash & Rotasi 11 Sektor) --------

function renderKompasPortofolioBei(d) {
  const kb = d.kompasBei;
  if (!kb) return null;
  const ow = kb.sektor.filter((s) => s.status === 'Overweight').slice(0, 3);
  const uw = kb.sektor.filter((s) => s.status === 'Underweight').slice(-3).reverse();

  return el(
    'section',
    { kelas: 'kartu mk-kompas-bei' },
    el(
      'div',
      { kelas: 'mk-kompas-kepala' },
      el(
        'div',
        {},
        el('div', { kelas: 'mk-kompas-label', teks: 'KOMPAS TRANSLASI MAKRO → PORTOFOLIO SAHAM BEI' }),
        el(
          'div',
          { kelas: 'mk-kompas-judul-baris' },
          el('h3', { teks: kb.namaRezim }),
          el(
            'span',
            { kelas: `chip-status ${kb.skorKomposit >= 15 ? 'st-kandidat' : kb.skorKomposit <= -15 ? 'st-berisiko' : 'st-pantau'}` },
            `Skor Makro ${kb.skorKomposit > 0 ? '+' : ''}${kb.skorKomposit}/100`,
          ),
          lencanaDampakIndonesia(kb.dampakIndonesia),
        ),
      ),
      el(
        'button',
        {
          type: 'button',
          kelas: 'tv-btn-kecil',
          onclick: () => {
            st.bukaMatriksSektor = !st.bukaMatriksSektor;
            renderMakro();
          },
        },
        st.bukaMatriksSektor ? 'Sembunyikan 11 Sektor ▴' : 'Matriks Lengkap 11 Sektor BEI ▾',
      ),
    ),

    el(
      'div',
      { kelas: 'mk-kompas-grid' },
      // Kartu Alokasi Cash vs Ekuitas
      el(
        'div',
        { kelas: `mk-alokasi-kotak ${kb.cashGateAktif ? 'siaga-cash' : ''}` },
        el(
          'div',
          { kelas: 'mk-alokasi-angka' },
          el(
            'div',
            {},
            el('span', { kelas: 'redup kecil', teks: 'Rekomendasi Porsi Cash' }),
            el('strong', { kelas: 'mk-angka-besar', teks: `${kb.porsiCashPct.target}%` }),
            el('small', { kelas: 'redup', teks: ` (${kb.porsiCashPct.min}–${kb.porsiCashPct.maks}%)` }),
          ),
          el(
            'div',
            { style: 'text-align:right' },
            el('span', { kelas: 'redup kecil', teks: 'Alokasi Saham BEI' }),
            el('strong', { kelas: 'mk-angka-besar', teks: `${kb.porsiEkuitasPct.target}%` }),
            el('small', { kelas: 'redup', teks: ` (${kb.porsiEkuitasPct.min}–${kb.porsiEkuitasPct.maks}%)` }),
          ),
        ),
        el(
          'div',
          { kelas: 'mk-bar-alokasi' },
          el('span', { kelas: 'mk-bar-ekuitas', style: `width:${kb.porsiEkuitasPct.target}%`, title: `Saham BEI ${kb.porsiEkuitasPct.target}%` }),
          el('span', { kelas: 'mk-bar-cash', style: `width:${kb.porsiCashPct.target}%`, title: `Cash / Pasar Uang ${kb.porsiCashPct.target}%` }),
        ),
        el('p', { kelas: 'mk-catatan-cash', teks: kb.catatanCashGate }),
      ),

      // 5 Pilar Pendorong Makro
      el(
        'div',
        { kelas: 'mk-pilar-kotak' },
        el('div', { kelas: 'redup kecil', style: 'font-weight:600;margin-bottom:4px', teks: ' Kontribusi 5 Pilar Makro' }),
        ...kb.pilar.map((p) =>
          el(
            'div',
            { kelas: 'mk-pilar-baris' },
            el('span', { teks: `${p.nama} (${p.bobot})` }),
            el('b', { kelas: p.skor > 8 ? 'naik' : p.skor < -8 ? 'turun' : '', teks: `${p.skor > 0 ? '+' : ''}${p.skor}` }),
          ),
        ),
      ),

      // Ringkasan Cepat Sektor Unggulan vs Hindari
      el(
        'div',
        { kelas: 'mk-rotasi-ringkas' },
        el(
          'div',
          { kelas: 'mk-rotasi-grup' },
          el('span', { kelas: 'mk-badge-ow', teks: '▲ Fokus Overweight BEI' }),
          ...(ow.length ? ow : kb.sektor.slice(0, 2)).map((s) =>
            el(
              'div',
              { kelas: 'mk-rotasi-mini' },
              el('b', { teks: s.nama }),
              el('div', { kelas: 'mk-chip-deret' }, ...s.saham.slice(0, 4).map(chipSaham)),
            ),
          ),
        ),
        el(
          'div',
          { kelas: 'mk-rotasi-grup' },
          el('span', { kelas: 'mk-badge-uw', teks: '▼ Kurangi / Underweight' }),
          ...(uw.length ? uw : kb.sektor.slice(-2)).map((s) =>
            el(
              'div',
              { kelas: 'mk-rotasi-mini' },
              el('span', { teks: s.nama }),
              el('small', { kelas: 'redup', teks: ` (${s.skor > 0 ? '+' : ''}${s.skor})` }),
            ),
          ),
        ),
      ),
    ),

    st.bukaMatriksSektor ? renderTabel11SektorBei(kb.sektor) : null,
  );
}

function renderTabel11SektorBei(daftarSektor) {
  return el(
    'div',
    { kelas: 'tabel-gulir', style: 'margin-top:14px' },
    el(
      'table',
      { kelas: 'tabel' },
      el(
        'thead',
        {},
        el(
          'tr',
          {},
          el('th', { teks: 'Sektor BEI' }),
          el('th', { teks: 'Status Rotasi' }),
          el('th', { kelas: 'angka', teks: 'Skor Makro' }),
          el('th', { teks: 'Alasan Transmisi Makro' }),
          el('th', { teks: 'Saham Likuid Acuan (Klik ke Grafik)' }),
        ),
      ),
      el(
        'tbody',
        {},
        ...daftarSektor.map((s) =>
          el(
            'tr',
            {},
            el('td', {}, el('b', { teks: s.nama })),
            el(
              'td',
              {},
              el('span', {
                kelas: `chip-status ${s.status === 'Overweight' ? 'st-kandidat' : s.status === 'Underweight' ? 'st-berisiko' : 'st-netral'}`,
                teks: s.status,
              }),
            ),
            el('td', { kelas: `angka ${s.skor > 0 ? 'naik' : s.skor < 0 ? 'turun' : ''}`, teks: `${s.skor > 0 ? '+' : ''}${s.skor}` }),
            el('td', { style: 'white-space:normal;min-width:260px;max-width:440px', teks: s.alasan }),
            el('td', {}, el('div', { kelas: 'mk-chip-deret' }, ...s.saham.map(chipSaham))),
          ),
        ),
      ),
    ),
  );
}

// --- SUB-TAB 1: RINGKASAN (Seluruh 8 Blok Gaya Arthara) --------------------------

function renderSubtabRingkasan(d) {
  const fokusId = st.lensa === 'indonesia';
  const daftarCb = st.semuaBankSentral
    ? d.bankSentral
    : fokusId
      ? [
          ...d.bankSentral.filter((x) => ['BI', 'FED', 'PBOC', 'BOJ', 'RBA'].includes(x.id)),
        ]
      : d.bankSentral.filter((x) => x.utama);

  const pm = d.pekanMakro;
  const ed = d.ekonomiDunia;
  const rd = d.risikoDolar;
  const jf = d.jalurFed;
  const kq = d.kuadran;

  return el(
    'div',
    { kelas: 'mk-tumpuk' },
    // 1. Kartu Suku Bunga Bank Sentral
    el(
      'section',
      { kelas: 'kartu' },
      el(
        'div',
        { kelas: 'kartu-kepala' },
        el('h2', { teks: 'Bank sentral: suku bunga saat ini dan keputusan berikutnya' }),
        el('span', { kelas: 'spasi' }),
        el(
          'button',
          {
            type: 'button',
            kelas: 'tv-btn-kecil',
            onclick: () => {
              st.semuaBankSentral = !st.semuaBankSentral;
              renderMakro();
            },
          },
          st.semuaBankSentral ? 'Tampilkan 5 Utama' : `Lihat Semua (${d.bankSentral.length})`,
        ),
      ),
      el(
        'div',
        { kelas: 'mk-grid-cb' },
        ...daftarCb.map((cb) =>
          el(
            'div',
            { kelas: `mk-kartu-cb ${cb.id === 'BI' ? 'sorot-id' : ''}` },
            el(
              'div',
              { kelas: 'mk-cb-kepala' },
              el('span', { kelas: 'mk-bendera', teks: cb.bendera }),
              el(
                'div',
                {},
                el('b', { teks: cb.negara }),
                el('div', { kelas: 'redup kecil', teks: cb.kode }),
              ),
            ),
            el(
              'div',
              { kelas: 'mk-cb-angka-baris' },
              el('strong', { kelas: 'mk-cb-bunga', teks: cb.teksSukuBunga }),
              el('span', { kelas: 'redup kecil', teks: cb.namaSukuBunga }),
            ),
            el(
              'div',
              { kelas: 'mk-cb-pil-deret' },
              el('span', { kelas: 'mk-pil-abu', teks: `${cb.rekorPerubahan} (${cb.perubahan12mBp >= 0 ? '+' : ''}${cb.perubahan12mBp}bp 12M)` }),
              el(
                'span',
                { kelas: `mk-pil-info ${cb.riilPct >= 0 ? 'biru' : 'kuning'}` },
                `riil ${cb.riilPct >= 0 ? '+' : ''}${fmtAngka(cb.riilPct, 2)}%`,
              ),
              el(
                'span',
                { kelas: `mk-pil-info ${cb.rapatMendesak ? 'kuning' : 'biru'}` },
                `${cb.rapatMendesak ? '⚠ ' : '📅 '}${cb.labelRapat}`,
              ),
              el('span', { kelas: 'mk-pil-abu', teks: cb.biasObligasi }),
            ),
            svgStepSparkline(cb.riwayat, { warna: cb.id === 'BI' ? '#0f9f6e' : '#0284c7' }),
          ),
        ),
      ),
    ),

    // 2. Ringkasan Makro Global Mingguan (6 Mini Chart)
    el(
      'section',
      { kelas: 'kartu' },
      el(
        'div',
        { kelas: 'kartu-kepala' },
        el('h2', { teks: 'Ringkasan makro global mingguan' }),
        el('span', { kelas: 'redup kecil', teks: pm.labelPekan }),
      ),
      el('div', { kelas: 'mk-pita-judul', teks: pm.judulRingkas }),
      el(
        'div',
        { kelas: 'mk-grid-6' },
        el(
          'div',
          { kelas: 'mk-kotak-mini' },
          el(
            'div',
            { kelas: 'mk-mini-kepala' },
            el('b', { teks: 'Perubahan suku bunga pekan ini, bp' }),
            el('span', { kelas: 'redup kecil', teks: String(pm.perubahanPekanIni[0]?.nilai ?? 0) }),
          ),
          svgBatangMini(pm.perubahanPekanIni, { maksY: 60 }),
        ),
        el(
          'div',
          { kelas: 'mk-kotak-mini' },
          el(
            'div',
            { kelas: 'mk-mini-kepala' },
            el('b', { teks: 'Bank sentral, 3 bulan terakhir' }),
            el('span', { kelas: 'redup kecil', teks: `${pm.bankSentral3Bulan.turun} / ${pm.bankSentral3Bulan.tahan} / ${pm.bankSentral3Bulan.naik}` }),
          ),
          svgBatangMini(
            [
              { label: 'Turun', nilai: pm.bankSentral3Bulan.turun, warna: '#dc2626' },
              { label: 'Tahan', nilai: pm.bankSentral3Bulan.tahan, warna: '#8b8d93' },
              { label: 'Naik', nilai: pm.bankSentral3Bulan.naik, warna: '#0f9f6e' },
            ],
            { maksY: 18 },
          ),
        ),
        el(
          'div',
          { kelas: 'mk-kotak-mini' },
          el(
            'div',
            { kelas: 'mk-mini-kepala' },
            el('b', { teks: 'Pertumbuhan dan inflasi dunia, %' }),
            el('span', { kelas: 'redup kecil', teks: `${fmtAngka(pm.pertumbuhanDuniaPct, 2)} / ${fmtAngka(pm.inflasiDuniaPct, 1)}%` }),
          ),
          svgBatangMini(
            [
              { label: 'Pertumbuhan', nilai: pm.pertumbuhanDuniaPct },
              { label: 'Inflasi', nilai: pm.inflasiDuniaPct },
            ],
            { maksY: 6, akhiranY: '%' },
          ),
        ),
        el(
          'div',
          { kelas: 'mk-kotak-mini' },
          el('div', { kelas: 'mk-mini-kepala' }, el('b', { teks: 'Pabrik ekspansi, porsi ekonomi' })),
          svgGaugeSetengah(pm.pabrikEkspansiPct, pm.pabrikEkspansiPct >= 50 ? 'zona positif' : 'kontraksi'),
        ),
        el(
          'div',
          { kelas: 'mk-kotak-mini' },
          el(
            'div',
            { kelas: 'mk-mini-kepala' },
            el('b', { teks: 'Perubahan terpasang per rapat, bp' }),
            el('span', { kelas: 'redup kecil', teks: `${pm.perubahanTerpasangPerRapatBp.at(-1)?.label ?? ''} ${pm.perubahanTerpasangPerRapatBp.at(-1)?.nilai ?? 0}` }),
          ),
          svgBatangMini(pm.perubahanTerpasangPerRapatBp, { maksY: 85 }),
        ),
        el(
          'div',
          { kelas: 'mk-kotak-mini' },
          el(
            'div',
            { kelas: 'mk-mini-kepala' },
            el('b', { teks: 'VIX, tren 3 bulan' }),
            el('span', { kelas: 'redup kecil', teks: `${pm.vixTanggal}: ${fmtAngka(pm.vixTerakhir, 2)}` }),
          ),
          svgSparklineArea(pm.vixSpark, { lebar: 260, tinggi: 100, warna: '#e11d48' }),
        ),
      ),
    ),

    // 3. Ekonomi Dunia (Dot-plot Pertumbuhan & Inflasi + Bar Bank Sentral & Sebaran PMI)
    el(
      'section',
      { kelas: 'kartu' },
      el('div', { kelas: 'kartu-kepala' }, el('h2', { teks: 'Ekonomi dunia' })),
      el(
        'div',
        { kelas: 'mk-dua-kolom' },
        el(
          'div',
          {},
          el(
            'div',
            { kelas: 'mk-headline-besar' },
            el('strong', { teks: `${fmtAngka(ed.pertumbuhanDuniaPct, 1)}%` }),
            el('span', { kelas: 'redup', teks: ' Pertumbuhan dunia' }),
            el('div', { kelas: 'naik kecil', teks: `▲ ${fmtAngka(ed.deltaPertumbuhanDuniaPt, 2)} pt` }),
          ),
          el('div', { kelas: 'sub-judul', teks: 'PERTUMBUHAN DUNIA' }),
          svgDotPlotDunia(ed.urutPertumbuhan, 'pdbYoy', ed.pertumbuhanDuniaPct, {
            minSkala: -0.5,
            maksSkala: 8.5,
            garisAcuanKedua: 1.5,
            ticks: [0, 2.5, 5, 7.5],
          }),
        ),
        el(
          'div',
          {},
          el(
            'div',
            { kelas: 'mk-headline-besar' },
            el('strong', { teks: `${fmtAngka(ed.inflasiDuniaPct, 1)}%` }),
            el('span', { kelas: 'redup', teks: ' Inflasi dunia' }),
            el('div', { kelas: 'naik kecil', teks: `▲ ${fmtAngka(ed.deltaInflasiDuniaPt, 2)} pt` }),
          ),
          el('div', { kelas: 'sub-judul', teks: 'INFLASI DUNIA' }),
          svgDotPlotDunia(ed.urutInflasi, 'inflasiYoy', ed.inflasiDuniaPct, {
            minSkala: -0.2,
            maksSkala: 7.5,
            garisAcuanKedua: 3.5,
            ticks: [0, 2, 4, 6],
          }),
        ),
      ),
      el(
        'div',
        { kelas: 'mk-dua-kolom', style: 'margin-top:18px;padding-top:14px;border-top:1px solid var(--garis)' },
        renderBarBankSentral(ed.bankSentral3Bulan, ed.bankSentral12Bulan),
        renderSebaranPmi(ed.sebaranPmiManufakturPct, ed.sebaranPmiJasaPct),
      ),
    ),

    // 4. Pasar Sekilas (14 Kartu Sparkline + Lencana Deviasi σ)
    el(
      'section',
      { kelas: 'kartu' },
      el(
        'div',
        { kelas: 'kartu-kepala' },
        el('h2', { teks: 'Pasar sekilas' }),
        el('span', { kelas: 'redup kecil', teks: 'Penutupan, gerak hari itu (σ setahun terakhir), dan tren tiga bulan.' }),
        el('span', { kelas: 'spasi' }),
        el('span', { kelas: 'redup kecil', teks: `📅 ${d.tanggalAcuan}` }),
      ),
      el(
        'div',
        { kelas: 'mk-grid-sekilas' },
        ...d.pasarSekilas.map((it) =>
          el(
            'div',
            {
              kelas: `mk-kartu-sekilas ${it.id === 'IHSG' || it.id === 'USDIDR' ? 'sorot-id' : ''} ${it.idDasbor ? 'bisa-klik' : ''}`,
              onclick: it.idDasbor ? () => bukaSahamDiDasbor(it.idDasbor) : null,
              title: it.idDasbor ? `Klik untuk membuka grafik ${it.nama} di Dasbor` : `${it.nama} (${it.sumber})`,
            },
            el(
              'div',
              { kelas: 'mk-sekilas-atas' },
              el(
                'div',
                {},
                el('b', { kelas: 'mk-sekilas-nama', teks: it.nama }),
                el('div', { kelas: 'mk-sekilas-harga', teks: formatNilaiInstrumen(it) }),
              ),
              el(
                'div',
                { kelas: kelasKotakSigma(it.ubah1d, it.sigma1d) },
                el('b', { teks: formatUbah1d(it) }),
                el('span', { teks: formatSigma(it.sigma1d) }),
              ),
            ),
            el(
              'div',
              { kelas: 'mk-sekilas-tengah' },
              svgSparklineArea(it.spark3m, { lebar: 120, tinggi: 42 }),
              el(
                'div',
                { kelas: 'mk-sekilas-minmax' },
                el('span', { kelas: 'redup', teks: it.maks3m != null ? fmtAngka(it.maks3m, it.desimal ?? 2) : '' }),
                el('b', { teks: formatNilaiInstrumen(it) }),
                el('span', { kelas: 'redup', teks: it.min3m != null ? fmtAngka(it.min3m, it.desimal ?? 2) : '' }),
              ),
            ),
            el(
              'div',
              { kelas: 'mk-sekilas-kaki redup kecil' },
              el('span', { teks: it.satuan !== 'poin' && it.satuan !== 'bp_yield' && it.satuan !== 'indeks' ? it.satuan : '3B' }),
              el('span', { teks: it.tanggal || d.tanggalAcuan }),
            ),
          ),
        ),
      ),
    ),

    // 5. Risiko dan Dolar (X/7 Menekan + 7 Grafik 1 Tahun)
    renderBlokRisikoDolar(rd),

    // 6. Yang Bergerak (Tabel Urut |1D σ| Terbesar)
    el(
      'section',
      { kelas: 'kartu' },
      el(
        'div',
        { kelas: 'kartu-kepala' },
        el('h2', { teks: 'Yang bergerak' }),
        el('span', { kelas: 'redup kecil', teks: 'Aset lintas pasar dengan simpangan harian (σ) paling mencolok dibanding 1 tahun terakhir.' }),
      ),
      el(
        'div',
        { kelas: 'tabel-gulir' },
        el(
          'table',
          { kelas: 'tabel' },
          el(
            'thead',
            {},
            el(
              'tr',
              {},
              el('th', { teks: 'Pasar' }),
              el('th', { kelas: 'angka', teks: 'Terakhir' }),
              el('th', { kelas: 'angka', teks: '1D' }),
              el('th', { teks: 'σ (Simpangan 1T)' }),
              el('th', { teks: '3M' }),
            ),
          ),
          el(
            'tbody',
            {},
            ...d.yangBergerak.map((it) =>
              el(
                'tr',
                {
                  kelas: it.id === 'USDIDR' || it.id === 'IHSG' || it.id === 'CPO' ? 'mk-baris-sorot' : '',
                },
                el(
                  'td',
                  {},
                  el('b', { teks: it.nama }),
                  el('div', { kelas: 'redup kecil', teks: `${it.kategori} · ${it.tanggal || d.tanggalAcuan}` }),
                ),
                el('td', { kelas: 'angka', teks: formatNilaiInstrumen(it) }),
                el(
                  'td',
                  { kelas: `angka ${it.ubah1d >= 0 ? 'naik' : 'turun'}` },
                  el('b', { teks: formatUbah1d(it) }),
                  el('div', { kelas: 'kecil', teks: formatSigma(it.sigma1d) }),
                ),
                el('td', { style: 'min-width:130px' }, batangSigmaDivergen(it.sigma1d)),
                el('td', { style: 'width:150px' }, svgSparklineArea(it.spark3m, { lebar: 138, tinggi: 34 })),
              ),
            ),
          ),
        ),
      ),
    ),

    // 7. Jalur Fed (Step-Curve + Tabel Rapat FOMC)
    renderBlokJalurFed(jf),

    // 8. Ekonomi di Quad (Peta Kuadran 2D + Pembeli Ekspor Indonesia + 4 Tabel Quad)
    renderBlokKuadran(kq),
  );
}

function renderBarBankSentral(b3, b12) {
  const barisStack = (judul, obj, ketKanan) => {
    const tot = (obj.turun + obj.tahan + obj.naik) || 1;
    return el(
      'div',
      { style: 'margin-top:10px' },
      el('div', { kelas: 'mk-flex-antara kecil' }, el('span', { kelas: 'redup', teks: judul }), el('b', { teks: ketKanan })),
      el(
        'div',
        { kelas: 'mk-stack-bar' },
        el('span', { style: `width:${((obj.turun / tot) * 100).toFixed(1)}%;background:#0ea5e9` }),
        el('span', { style: `width:${((obj.tahan / tot) * 100).toFixed(1)}%;background:#94a3b8` }),
        el('span', { style: `width:${((obj.naik / tot) * 100).toFixed(1)}%;background:#92400e` }),
      ),
      el(
        'div',
        { kelas: 'mk-flex-antara kecil redup' },
        el('b', { teks: `${obj.turun} pangkas` }),
        el('b', { teks: `${obj.tahan} tahan` }),
        el('b', { teks: `${obj.naik} naik` }),
      ),
    );
  };
  const bersih3 = b3.naik - b3.turun;
  const bersih12 = b12.naik - b12.turun;
  return el(
    'div',
    {},
    el(
      'div',
      { kelas: 'mk-flex-antara kecil' },
      el('b', { teks: 'Arah Bank Sentral Dunia' }),
      el('span', { kelas: 'redup', teks: '🔵 Pangkas  ·  ⚪ Tahan  ·  🟤 Naik' }),
    ),
    barisStack('Dalam 3 bulan', b3, `Bersih ${Math.abs(bersih3)} ${bersih3 >= 0 ? 'naik' : 'pangkas'}`),
    barisStack('Dalam 12 bulan', b12, `Bersih ${Math.abs(bersih12)} ${bersih12 >= 0 ? 'naik' : 'pangkas'}`),
  );
}

function renderSebaranPmi(manufPct, jasaPct) {
  const segmen12 = (pct) => {
    const aktif = Math.round((pct / 100) * 12);
    return el(
      'div',
      { kelas: 'mk-pmi-segmen' },
      ...Array.from({ length: 12 }, (_, i) => el('span', { kelas: i < aktif ? 'aktif' : '' })),
    );
  };
  return el(
    'div',
    {},
    el('b', { kelas: 'kecil', teks: 'Sebaran PMI Ekspansif (> 50)' }),
    el(
      'div',
      { style: 'margin-top:10px' },
      el('div', { kelas: 'mk-flex-antara kecil' }, el('span', { kelas: 'redup', teks: 'Manufaktur' }), el('b', { teks: `${manufPct}%` })),
      segmen12(manufPct),
    ),
    el(
      'div',
      { style: 'margin-top:10px' },
      el('div', { kelas: 'mk-flex-antara kecil' }, el('span', { kelas: 'redup', teks: 'Jasa' }), el('b', { teks: `${jasaPct}%` })),
      segmen12(jasaPct),
    ),
  );
}

function renderBlokRisikoDolar(rd) {
  return el(
    'section',
    { kelas: 'kartu' },
    el(
      'div',
      { kelas: 'kartu-kepala' },
      el('h2', { teks: 'Risiko dan dolar' }),
      lencanaDampakIndonesia(rd.dampakIndonesia),
    ),
    el(
      'div',
      { kelas: 'mk-headline-besar', style: 'margin-bottom:14px' },
      el('strong', { teks: `${rd.menekanCount}` }),
      el('span', { kelas: 'redup', teks: ` / ${rd.total}` }),
      el('div', { kelas: rd.menekanCount >= 4 ? 'turun kecil' : 'naik kecil', teks: rd.status }),
    ),
    el(
      'div',
      { kelas: 'mk-grid-risiko' },
      ...rd.item.map((it) =>
        el(
          'div',
          { kelas: `mk-kartu-risiko ${it.menekan ? 'menekan' : ''}`, title: it.ket || '' },
          el('div', { kelas: 'mk-flex-antara' }, el('span', { kelas: 'redup kecil', teks: it.nama }), el('span', { kelas: `mk-dot-status ${it.menekan ? 'merah' : 'hijau'}` })),
          el('strong', { teks: formatNilaiInstrumen(it) }),
          el(
            'div',
            { kelas: `kecil ${(it.ubah1m ?? 0) > 0 ? 'turun' : 'naik'}` },
            `${(it.ubah1m ?? 0) >= 0 ? '▲' : '▼'} ${fmtAngka(Math.abs(it.ubah1m ?? 0), it.satuanUbah1m === 'bp' ? 0 : 2)} ${it.satuanUbah1m || '%'} `,
            el('span', { kelas: 'redup', teks: '1M' }),
          ),
          svgSparklineArea(it.spark1y?.length ? it.spark1y : it.spark3m, {
            lebar: 200,
            tinggi: 48,
            warna: it.menekan ? '#e11d48' : '#64748b',
          }),
        ),
      ),
    ),
  );
}

function renderBlokJalurFed(jf) {
  return el(
    'section',
    { kelas: 'kartu' },
    el(
      'div',
      { kelas: 'kartu-kepala' },
      el('h2', { teks: 'Jalur Fed' }),
      el('span', { kelas: 'spasi' }),
      lencanaDampakIndonesia(jf.dampakIndonesia),
    ),
    el(
      'div',
      { kelas: 'mk-fed-meta' },
      el('div', {}, el('div', { kelas: 'redup kecil', teks: 'Fed funds efektif (EFFR)' }), el('strong', { kelas: 'mk-angka-sedang', teks: `${fmtAngka(jf.effr, 2)}%` })),
      el('div', {}, el('div', { kelas: 'redup kecil', teks: 'Kisaran target' }), el('b', { teks: jf.kisaranTarget })),
      el(
        'div',
        {},
        el('div', { kelas: 'redup kecil', teks: 'Diperhitungkan 12 bulan ke depan' }),
        el(
          'b',
          { kelas: jf.perubahan12mBp > 0 ? 'turun' : 'naik' },
          `${jf.perubahan12mBp >= 0 ? '▲ +' : '▼ '}${jf.perubahan12mBp} bp (tersirat ${fmtAngka(jf.akhirTersirat, 2)}%)`,
        ),
      ),
      el('div', { kelas: 'redup kecil', teks: `── Jalur kontrak berjangka  ·  ○ ${jf.dotMedianLabel}` }),
    ),
    el(
      'div',
      { kelas: 'mk-fed-layout' },
      el('div', { kelas: 'mk-fed-grafik' }, svgJalurFed(jf)),
      el(
        'div',
        { kelas: 'tabel-gulir' },
        el(
          'table',
          { kelas: 'tabel mk-tabel-padat' },
          el(
            'thead',
            {},
            el(
              'tr',
              {},
              el('th', { teks: 'Rapat FOMC' }),
              el('th', { teks: 'Rapat ini' }),
              el('th', { kelas: 'angka', teks: 'Setara peluang' }),
              el('th', { kelas: 'angka', teks: 'Sejak hari ini' }),
              el('th', { kelas: 'angka', teks: 'Suku bunga tersirat' }),
            ),
          ),
          el(
            'tbody',
            {},
            ...jf.rapat.map((r) =>
              el(
                'tr',
                { kelas: r.keputusanBerikut ? 'mk-baris-sorot' : '' },
                el(
                  'td',
                  {},
                  el('b', { teks: r.label }),
                  r.keputusanBerikut ? el('span', { kelas: 'mk-tag-kecil', teks: 'Berikutnya' }) : null,
                ),
                el(
                  'td',
                  { kelas: r.bpRapatIni >= 0 ? 'naik' : 'turun' },
                  `${r.bpRapatIni >= 0 ? '▲' : '▼'} ${Math.abs(r.bpRapatIni)} bp`,
                ),
                el('td', { kelas: 'angka', teks: `${r.peluangPct}%` }),
                el(
                  'td',
                  { kelas: `angka ${r.kumulatifBp >= 0 ? 'naik' : 'turun'}` },
                  `${r.kumulatifBp >= 0 ? '▲' : '▼'} ${Math.abs(r.kumulatifBp)} bp`,
                ),
                el('td', { kelas: 'angka' }, el('b', { teks: `${fmtAngka(r.sukuBungaTersirat, 2)}%` })),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

function renderTabelSatuQuad(nomor, info, daftar) {
  const warnaDot = { 1: '#0f9f6e', 2: '#0284c7', 3: '#64748b', 4: '#e11d48' }[nomor];
  return el(
    'div',
    { kelas: 'mk-quad-kotak' },
    el(
      'div',
      { kelas: 'mk-quad-judul' },
      el('span', { style: `color:${warnaDot};font-weight:700`, teks: `● ${info.nama}` }),
      el('span', { kelas: 'redup kecil', teks: info.deskripsi }),
    ),
    el(
      'table',
      { kelas: 'tabel mk-tabel-padat' },
      el(
        'thead',
        {},
        el('tr', {}, el('th', { teks: 'Ekonomi' }), el('th', { kelas: 'angka', teks: 'Δ pertumbuhan' }), el('th', { kelas: 'angka', teks: 'Δ inflasi' })),
      ),
      el(
        'tbody',
        {},
        ...daftar.map((n) =>
          el(
            'tr',
            {
              kelas: n.kode === 'ID' ? 'mk-baris-sorot' : '',
              title: `${n.nama} · PDB ${fmtAngka(n.pdbYoy, 1)}% · Inflasi ${fmtAngka(n.inflasiYoy, 1)}%${n.pangsaEksporRiPct ? ` · ${fmtAngka(n.pangsaEksporRiPct, 1)}% pangsa ekspor RI` : ''}`,
            },
            el(
              'td',
              {},
              `${n.bendera} `,
              el('b', { teks: n.nama }),
              n.statusData && !n.statusData.includes('aktif') ? el('div', { kelas: 'redup kecil', teks: n.statusData }) : null,
            ),
            el(
              'td',
              { kelas: `angka ${n.deltaPdbBp >= 0 ? 'naik' : 'turun'}` },
              `${n.deltaPdbBp > 0 ? '▲ ' : n.deltaPdbBp < 0 ? '▼ ' : ''}${Math.abs(n.deltaPdbBp)} bp`,
            ),
            el(
              'td',
              { kelas: `angka ${n.deltaInflasiBp <= 0 ? 'turun' : 'naik'}` },
              `${n.deltaInflasiBp > 0 ? '▲ ' : n.deltaInflasiBp < 0 ? '▼ ' : ''}${Math.abs(n.deltaInflasiBp)} bp`,
            ),
          ),
        ),
      ),
    ),
  );
}

function renderBlokKuadran(kq) {
  return el(
    'section',
    { kelas: 'kartu' },
    el('div', { kelas: 'kartu-kepala' }, el('h2', { teks: 'Pemetaan ekonomi dunia di 4-Quad' })),
    el(
      'div',
      { kelas: 'mk-quad-ringkas' },
      el('div', {}, el('strong', { kelas: 'mk-angka-sedang', teks: `${kq.ekonomiMenguat}` }), el('span', { kelas: 'redup', teks: ` / ${kq.totalTerpetakan} ekonomi menguat` })),
      el('div', { kelas: 'redup kecil', teks: `● ${kq.nowcastCount} dengan nowcast aktif  ·  ○ ${kq.terlaporCount} kuartal terlapor` }),
      el('span', { kelas: 'spasi' }),
      el(
        'div',
        { kelas: 'mk-quad-ekspor' },
        el('b', { teks: 'Pembeli ekspor Indonesia: ' }),
        el(
          'span',
          { kelas: kq.eksporRi.deltaPdbTertimbangBp >= 0 ? 'naik' : 'turun' },
          `${kq.eksporRi.deltaPdbTertimbangBp >= 0 ? '▲ +' : '▼ '}${kq.eksporRi.deltaPdbTertimbangBp} bp dibobot ekspor`,
        ),
        el('span', { kelas: 'redup', teks: ` · ${kq.eksporRi.porsiEksporMelajuPct}% ekspor menuju ekonomi melaju ` }),
        lencanaDampakIndonesia(kq.eksporRi.dampakIndonesia),
      ),
    ),
    el(
      'div',
      { kelas: 'mk-quad-layout' },
      el('div', { kelas: 'mk-quad-peta' }, svgPetaKuadran(kq.negaraBerkuadran, 'ID')),
      el(
        'div',
        { kelas: 'mk-quad-kanan' },
        renderTabelSatuQuad(1, kq.infoQuad[1], kq.perQuad[1]),
        renderTabelSatuQuad(2, kq.infoQuad[2], kq.perQuad[2]),
      ),
    ),
    el(
      'div',
      { kelas: 'mk-dua-kolom', style: 'margin-top:14px' },
      renderTabelSatuQuad(3, kq.infoQuad[3], kq.perQuad[3]),
      renderTabelSatuQuad(4, kq.infoQuad[4], kq.perQuad[4]),
    ),
  );
}

// --- SUB-TAB 2: SUKU BUNGA -------------------------------------------------------

function renderSubtabSukuBunga(d) {
  const sr = d.sukuBungaRinci;
  return el(
    'div',
    { kelas: 'mk-tumpuk' },
    el(
      'div',
      { kelas: 'ubin-baris' },
      ubinKecil('Selisih Yield SBN 10Y − UST 10Y', `+${sr.selisihSbnUst10yBp} bp`, sr.selisihSbnUst10yBp >= 200 ? 'Bantalan imbal hasil Rupiah sehat (>200 bp)' : 'Spread tipis — waspada tekanan kurs'),
      ubinKecil('Selisih BI-Rate − Fed Funds', `${sr.selisihBiFedBp >= 0 ? '+' : ''}${sr.selisihBiFedBp} bp`, 'Penentu daya tarik carry-trade obligasi RI'),
      ubinKecil('Kemiringan UST (10Y − 2Y)', `${sr.kemiringanUst10y2yBp >= 0 ? '+' : ''}${sr.kemiringanUst10y2yBp} bp`, sr.kemiringanUst10y2yBp < 0 ? 'Kurva terbalik (sinyal resesi AS)' : 'Kurva normal positif'),
      ubinKecil('Kemiringan SBN (10Y − 2Y)', `+${sr.kemiringanSbn10y2yBp} bp`, 'Struktur kurva imbal hasil obligasi negara RI'),
    ),
    el(
      'section',
      { kelas: 'kartu' },
      el(
        'div',
        { kelas: 'kartu-kepala' },
        el('h2', { teks: 'Perbandingan Kurva Imbal Hasil: SBN Indonesia (Hijau) vs US Treasury AS (Biru Putus)' }),
      ),
      svgKurvaImbalHasil(sr.tenor, sr.ust, sr.sbn),
    ),
    el(
      'section',
      { kelas: 'kartu' },
      el('div', { kelas: 'kartu-kepala' }, el('h2', { teks: 'Tabel Kebijakan 12 Bank Sentral Utama & Asia' })),
      el(
        'div',
        { kelas: 'tabel-gulir' },
        el(
          'table',
          { kelas: 'tabel' },
          el(
            'thead',
            {},
            el(
              'tr',
              {},
              el('th', { teks: 'Negara / Bank Sentral' }),
              el('th', { kelas: 'angka', teks: 'Suku Bunga' }),
              el('th', { kelas: 'angka', teks: 'Inflasi CPI' }),
              el('th', { kelas: 'angka', teks: 'Bunga Riil' }),
              el('th', { kelas: 'angka', teks: 'Ubah 12M' }),
              el('th', { teks: 'Keputusan Berikutnya' }),
              el('th', { teks: 'Arah & Bias Pasar' }),
              el('th', { teks: 'Jejak 12 Rapat' }),
            ),
          ),
          el(
            'tbody',
            {},
            ...d.bankSentral.map((cb) =>
              el(
                'tr',
                { kelas: cb.id === 'BI' ? 'mk-baris-sorot' : '' },
                el('td', {}, `${cb.bendera} `, el('b', { teks: `${cb.negara} (${cb.kode})` }), el('div', { kelas: 'redup kecil', teks: cb.namaSukuBunga })),
                el('td', { kelas: 'angka' }, el('b', { teks: cb.teksSukuBunga })),
                el('td', { kelas: 'angka', teks: `${fmtAngka(cb.inflasi, 2)}%` }),
                el('td', { kelas: `angka ${cb.riilPct >= 0 ? 'naik' : 'turun'}`, teks: `${cb.riilPct >= 0 ? '+' : ''}${fmtAngka(cb.riilPct, 2)}%` }),
                el('td', { kelas: 'angka', teks: `${cb.perubahan12mBp >= 0 ? '+' : ''}${cb.perubahan12mBp} bp` }),
                el('td', {}, el('span', { kelas: `mk-pil-info ${cb.rapatMendesak ? 'kuning' : 'biru'}`, teks: cb.labelRapat })),
                el('td', { kelas: 'kecil', teks: `${cb.rekorPerubahan} · ${cb.biasObligasi}` }),
                el('td', { style: 'width:130px' }, svgStepSparkline(cb.riwayat, { lebar: 120, tinggi: 28 })),
              ),
            ),
          ),
        ),
      ),
    ),
    renderBlokJalurFed(d.jalurFed),
  );
}

// --- SUB-TAB 3: PASAR ------------------------------------------------------------

function tabelInstrumenPasar(judul, daftar) {
  return el(
    'section',
    { kelas: 'kartu' },
    el('div', { kelas: 'kartu-kepala' }, el('h2', { teks: judul })),
    el(
      'div',
      { kelas: 'tabel-gulir' },
      el(
        'table',
        { kelas: 'tabel' },
        el(
          'thead',
          {},
          el(
            'tr',
            {},
            el('th', { teks: 'Instrumen' }),
            el('th', { kelas: 'angka', teks: 'Terakhir' }),
            el('th', { kelas: 'angka', teks: '1D' }),
            el('th', { teks: 'Simpangan σ' }),
            el('th', { kelas: 'angka', teks: '1M' }),
            el('th', { kelas: 'angka', teks: '3M' }),
            el('th', { kelas: 'angka', teks: '1Y' }),
            el('th', { teks: 'Tren 3M' }),
            el('th', { teks: 'Aksi' }),
          ),
        ),
        el(
          'tbody',
          {},
          ...daftar.map((it) => {
            const suf = it.satuan === 'bp_yield' ? ' bp' : '%';
            const fmtU = (v) => `${(v ?? 0) > 0 ? '+' : ''}${fmtAngka(v ?? 0, it.satuan === 'bp_yield' ? 1 : 2)}${suf}`;
            return el(
              'tr',
              { kelas: ['IHSG', 'LQ45', 'USDIDR', 'SBN10Y'].includes(it.id) ? 'mk-baris-sorot' : '' },
              el('td', {}, el('b', { teks: it.nama }), el('div', { kelas: 'redup kecil', teks: `${it.kategori} · ${it.sumber}` })),
              el('td', { kelas: 'angka' }, el('b', { teks: formatNilaiInstrumen(it) })),
              el('td', { kelas: `angka ${it.ubah1d >= 0 ? 'naik' : 'turun'}`, teks: formatUbah1d(it) }),
              el('td', { style: 'min-width:120px' }, batangSigmaDivergen(it.sigma1d)),
              el('td', { kelas: `angka ${(it.ubah1m ?? 0) >= 0 ? 'naik' : 'turun'}`, teks: fmtU(it.ubah1m) }),
              el('td', { kelas: `angka ${(it.ubah3m ?? 0) >= 0 ? 'naik' : 'turun'}`, teks: fmtU(it.ubah3m) }),
              el('td', { kelas: `angka ${(it.ubah1y ?? 0) >= 0 ? 'naik' : 'turun'}`, teks: fmtU(it.ubah1y) }),
              el('td', { style: 'width:130px' }, svgSparklineArea(it.spark3m, { lebar: 120, tinggi: 32 })),
              el(
                'td',
                {},
                it.idDasbor
                  ? el('button', { type: 'button', kelas: 'tombol-mini', onclick: () => bukaSahamDiDasbor(it.idDasbor) }, 'Grafik ↗')
                  : el('span', { kelas: 'redup kecil', teks: 'Makro' }),
              ),
            );
          }),
        ),
      ),
    ),
  );
}

function renderSubtabPasar(d) {
  return el(
    'div',
    { kelas: 'mk-tumpuk' },
    tabelInstrumenPasar('Indeks Saham Global, Asia & Bursa Efek Indonesia (BEI)', d.pasarRinci.indeksSaham),
    tabelInstrumenPasar('Imbal Hasil Obligasi Pemerintah Acuan (UST, Bund, Tiongkok & SBN)', d.pasarRinci.imbalHasilGlobal),
    tabelInstrumenPasar('Nilai Tukar Mata Uang Utama & Asia terhadap Dolar AS', d.pasarRinci.mataUang),
  );
}

// --- SUB-TAB 4: EKONOMI ----------------------------------------------------------

function renderSubtabEkonomi(d) {
  const dom = d.ekonomiRinci.domestikIndonesia;
  return el(
    'div',
    { kelas: 'mk-tumpuk' },
    el(
      'section',
      { kelas: 'kartu' },
      el('div', { kelas: 'kartu-kepala' }, el('h2', { teks: '🇮🇩 Fokus Kesehatan Makroekonomi Domestik Indonesia' })),
      el(
        'div',
        { kelas: 'ubin-baris' },
        ubinKecil('Pertumbuhan PDB RI (YoY)', `${fmtAngka(dom.pdbYoy, 2)}%`, 'Ditopang konsumsi rumah tangga & hilirisasi'),
        ubinKecil('Inflasi Umum / Inti BI', `${fmtAngka(dom.inflasiUmumYoy, 2)}% / ${fmtAngka(dom.inflasiIntiYoy, 2)}%`, `Sasaran BI: ${dom.sasaranInflasiBi}`),
        ubinKecil('PMI Manufaktur RI', fmtAngka(dom.pmiManufaktur, 1), dom.pmiManufaktur >= 50 ? 'Zona Ekspansi (> 50)' : 'Zona Kontraksi (< 50)'),
        ubinKecil('Keyakinan Konsumen & Ritel', `IKK ${fmtAngka(dom.ikkKonsumen, 1)}`, `Penjualan eceran riil +${fmtAngka(dom.penjualanRitelYoy, 1)}% YoY`),
        ubinKecil('Cadangan Devisa BI', `US$${fmtAngka(dom.cadanganDevisaMiliarUsd, 1)}M`, `Setara ${fmtAngka(dom.setaraBulanImpor, 1)} bulan impor & utang luar negeri`),
      ),
    ),
    el(
      'section',
      { kelas: 'kartu' },
      el('div', { kelas: 'kartu-kepala' }, el('h2', { teks: 'Tabel Komparasi Fundamental Makro 28 Ekonomi Dunia' })),
      el(
        'div',
        { kelas: 'tabel-gulir' },
        el(
          'table',
          { kelas: 'tabel' },
          el(
            'thead',
            {},
            el(
              'tr',
              {},
              el('th', { teks: 'Negara' }),
              el('th', { teks: 'Kuadran Siklus' }),
              el('th', { kelas: 'angka', teks: 'PDB YoY' }),
              el('th', { kelas: 'angka', teks: 'Δ PDB' }),
              el('th', { kelas: 'angka', teks: 'Inflasi CPI' }),
              el('th', { kelas: 'angka', teks: 'Δ Inflasi' }),
              el('th', { kelas: 'angka', teks: 'PMI Manuf.' }),
              el('th', { kelas: 'angka', teks: 'PMI Jasa' }),
              el('th', { kelas: 'angka', teks: 'Pengangguran' }),
              el('th', { kelas: 'angka', teks: 'Pangsa Ekspor RI' }),
            ),
          ),
          el(
            'tbody',
            {},
            ...d.ekonomiRinci.tabelNegara.map((n) =>
              el(
                'tr',
                { kelas: n.kode === 'ID' ? 'mk-baris-sorot' : '' },
                el('td', {}, `${n.bendera} `, el('b', { teks: n.nama })),
                el('td', {}, el('span', { kelas: `chip-status ${n.quad === 1 ? 'st-kandidat' : n.quad === 2 ? 'st-pantau' : n.quad === 3 ? 'st-berisiko' : 'st-netral'}`, teks: `${n.namaQuad} · ${n.deskripsiQuad.split('·')[0].trim()}` })),
                el('td', { kelas: 'angka' }, el('b', { teks: `${fmtAngka(n.pdbYoy, 2)}%` })),
                el('td', { kelas: `angka ${n.deltaPdbBp >= 0 ? 'naik' : 'turun'}`, teks: `${n.deltaPdbBp >= 0 ? '+' : ''}${n.deltaPdbBp} bp` }),
                el('td', { kelas: 'angka', teks: `${fmtAngka(n.inflasiYoy, 2)}%` }),
                el('td', { kelas: 'angka', teks: `${n.deltaInflasiBp >= 0 ? '+' : ''}${n.deltaInflasiBp} bp` }),
                el('td', { kelas: `angka ${n.pmiManufaktur >= 50 ? 'naik' : 'turun'}`, teks: fmtAngka(n.pmiManufaktur, 1) }),
                el('td', { kelas: `angka ${n.pmiJasa >= 50 ? 'naik' : 'turun'}`, teks: fmtAngka(n.pmiJasa, 1) }),
                el('td', { kelas: 'angka', teks: `${fmtAngka(n.pengangguran, 1)}%` }),
                el('td', { kelas: 'angka', teks: n.pangsaEksporRiPct ? `${fmtAngka(n.pangsaEksporRiPct, 1)}%` : 'Domestik' }),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

// --- SUB-TAB 5: KOMODITAS --------------------------------------------------------

function grupKomoditasKartu(judul, daftar) {
  return el(
    'section',
    { kelas: 'kartu' },
    el('div', { kelas: 'kartu-kepala' }, el('h2', { teks: judul })),
    el(
      'div',
      { kelas: 'tabel-gulir' },
      el(
        'table',
        { kelas: 'tabel' },
        el(
          'thead',
          {},
          el(
            'tr',
            {},
            el('th', { teks: 'Komoditas' }),
            el('th', { kelas: 'angka', teks: 'Harga' }),
            el('th', { kelas: 'angka', teks: '1D' }),
            el('th', { kelas: 'angka', teks: '1M' }),
            el('th', { kelas: 'angka', teks: '3M' }),
            el('th', { teks: 'σ Harian' }),
            el('th', { teks: 'Tren 3M' }),
            el('th', { teks: 'Emiten BEI Terkait (Klik ke Grafik)' }),
          ),
        ),
        el(
          'tbody',
          {},
          ...daftar.map((it) =>
            el(
              'tr',
              {},
              el('td', {}, el('b', { teks: it.nama }), el('div', { kelas: 'redup kecil', teks: it.satuan })),
              el('td', { kelas: 'angka' }, el('b', { teks: formatNilaiInstrumen(it) })),
              el('td', { kelas: `angka ${it.ubah1d >= 0 ? 'naik' : 'turun'}`, teks: formatUbah1d(it) }),
              el('td', { kelas: `angka ${(it.ubah1m ?? 0) >= 0 ? 'naik' : 'turun'}`, teks: persen(it.ubah1m ?? 0) }),
              el('td', { kelas: `angka ${(it.ubah3m ?? 0) >= 0 ? 'naik' : 'turun'}`, teks: persen(it.ubah3m ?? 0) }),
              el('td', { style: 'min-width:115px' }, batangSigmaDivergen(it.sigma1d)),
              el('td', { style: 'width:130px' }, svgSparklineArea(it.spark3m, { lebar: 120, tinggi: 32 })),
              el('td', {}, el('div', { kelas: 'mk-chip-deret' }, ...(it.emiten ?? []).map(chipSaham))),
            ),
          ),
        ),
      ),
    ),
  );
}

function renderSubtabKomoditas(d) {
  const km = d.komoditas;
  return el(
    'div',
    { kelas: 'mk-tumpuk' },
    el(
      'section',
      { kelas: 'kartu' },
      el(
        'div',
        { kelas: 'kartu-kepala' },
        el('h2', { teks: 'Terms-of-Trade Komoditas Utama Indonesia & Transmisi ke Saham BEI' }),
        lencanaDampakIndonesia(km.dampakIndonesia),
      ),
      el(
        'p',
        { kelas: 'kecil redup', style: 'margin:0' },
        `Indeks Terms-of-Trade Komoditas RI saat ini ${km.skorTotRi >= 0 ? '+' : ''}${fmtAngka(km.skorTotRi, 2)}: kekuatan harga Batu Bara, CPO, Emas, Tembaga, dan Nikel mempertebal surplus ekspor & dividen emiten komoditas BEI, sementara minyak mentah Brent di atas US$95/bbl perlu diwaspadai karena Indonesia merupakan net-importir BBM.`,
      ),
    ),
    grupKomoditasKartu('🔥 Energi (Minyak Mentah, Gas Alam & Batu Bara Ekspor RI)', km.energi),
    grupKomoditasKartu('🪙 Logam Mulia & Logam Industri Hilirisasi (Emas, Perak, Tembaga, Nikel, Aluminium)', km.logam),
    grupKomoditasKartu('🌴 Perkebunan CPO & Pangan Global (Sawit, Gandum, Jagung)', km.agrikultur),
  );
}

// --- SUB-TAB 6: PERDAGANGAN ------------------------------------------------------

function renderSubtabPerdagangan(d) {
  const pd = d.perdagangan;
  return el(
    'div',
    { kelas: 'mk-tumpuk' },
    el(
      'div',
      { kelas: 'ubin-baris' },
      ubinKecil('Surplus Neraca Dagang RI', `+US$${fmtAngka(pd.surplusBulananJutaUsd / 1000, 2)}M`, `${pd.beruntunSurplusBulan} bulan surplus berturut-turut`),
      ubinKecil('Pertumbuhan Ekspor / Impor', `+${fmtAngka(pd.eksporYoyPct, 1)}% / +${fmtAngka(pd.imporYoyPct, 1)}%`, 'Pertumbuhan tahunan (YoY)'),
      ubinKecil('Transaksi Berjalan (CA)', `${fmtAngka(pd.transaksiBerjalanPctPdb, 1)}% PDB`, 'Terkendali sehat dalam batas aman BI'),
      ubinKecil('Kesehatan Mitra Ekspor RI', `${pd.eksporRi.porsiEksporMelajuPct}% Melaju`, `Δ Pertumbuhan tertimbang ekspor ${pd.eksporRi.deltaPdbTertimbangBp >= 0 ? '+' : ''}${pd.eksporRi.deltaPdbTertimbangBp} bp`),
    ),
    el(
      'section',
      { kelas: 'kartu' },
      el(
        'div',
        { kelas: 'kartu-kepala' },
        el('h2', { teks: 'Peta Negara Tujuan Ekspor Utama Indonesia & Siklus Permintaan' }),
        lencanaDampakIndonesia(pd.eksporRi.dampakIndonesia),
      ),
      el(
        'div',
        { kelas: 'tabel-gulir' },
        el(
          'table',
          { kelas: 'tabel' },
          el(
            'thead',
            {},
            el(
              'tr',
              {},
              el('th', { teks: 'Negara Mitra Dagang' }),
              el('th', { teks: 'Pangsa Ekspor RI' }),
              el('th', { teks: 'Kuadran Mitra' }),
              el('th', { kelas: 'angka', teks: 'PDB YoY' }),
              el('th', { kelas: 'angka', teks: 'Δ Pertumbuhan' }),
              el('th', { kelas: 'angka', teks: 'PMI Manufaktur' }),
            ),
          ),
          el(
            'tbody',
            {},
            ...pd.mitraEkspor.slice(0, 12).map((n) =>
              el(
                'tr',
                {},
                el('td', {}, `${n.bendera} `, el('b', { teks: n.nama })),
                el(
                  'td',
                  { style: 'min-width:160px' },
                  el(
                    'div',
                    { kelas: 'mk-baris-pangsa' },
                    el('b', { teks: `${fmtAngka(n.pangsaEksporRiPct, 1)}%` }),
                    el('div', { kelas: 'etf-bar', style: 'flex:1' }, el('span', { kelas: 'isi-naik', style: `width:${Math.min(100, n.pangsaEksporRiPct * 4)}%` })),
                  ),
                ),
                el('td', {}, el('span', { kelas: `chip-status ${n.quad <= 2 ? 'st-kandidat' : 'st-berisiko'}`, teks: `${n.namaQuad} (${n.quad <= 2 ? 'Ekspansi' : 'Melambat'})` })),
                el('td', { kelas: 'angka', teks: `${fmtAngka(n.pdbYoy, 1)}%` }),
                el('td', { kelas: `angka ${n.deltaPdbBp >= 0 ? 'naik' : 'turun'}`, teks: `${n.deltaPdbBp >= 0 ? '+' : ''}${n.deltaPdbBp} bp` }),
                el('td', { kelas: `angka ${n.pmiManufaktur >= 50 ? 'naik' : 'turun'}`, teks: fmtAngka(n.pmiManufaktur, 1) }),
              ),
            ),
          ),
        ),
      ),
    ),
    el(
      'section',
      { kelas: 'kartu' },
      el('div', { kelas: 'kartu-kepala' }, el('h2', { teks: '5 Pilar Komoditas & Produk Ekspor Indonesia ke Emiten BEI' })),
      el(
        'div',
        { kelas: 'tabel-gulir' },
        el(
          'table',
          { kelas: 'tabel' },
          el('thead', {}, el('tr', {}, el('th', { teks: 'Klaster Ekspor RI' }), el('th', { kelas: 'angka', teks: 'Pangsa Ekspor' }), el('th', { teks: 'Momentum Permintaan' }), el('th', { teks: 'Emiten Unggulan BEI' }))),
          el(
            'tbody',
            {},
            ...(pd.komoditasEksporUtama ?? []).map((k) =>
              el(
                'tr',
                {},
                el('td', {}, el('b', { teks: k.nama })),
                el('td', { kelas: 'angka', teks: `${fmtAngka(k.pangsaPct, 1)}%` }),
                el('td', {}, el('span', { kelas: 'chip-status st-pantau', teks: k.tren })),
                el('td', {}, el('div', { kelas: 'mk-chip-deret' }, ...k.emiten.map(chipSaham))),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

// --- SUB-TAB 7: LINTAS ASET ------------------------------------------------------

function renderSubtabLintasAset(d) {
  const la = d.lintasAset;
  return el(
    'div',
    { kelas: 'mk-tumpuk' },
    el(
      'section',
      { kelas: 'kartu' },
      el('div', { kelas: 'kartu-kepala' }, el('h2', { teks: '6 Rasio Siklus Lintas Aset (Barometer Rotasi Rezim Global–BEI)' })),
      el(
        'div',
        { kelas: 'mk-grid-3' },
        ...la.rasioSiklus.map((r) =>
          el(
            'div',
            { kelas: 'mk-kartu-risiko' },
            el('div', { kelas: 'mk-flex-antara' }, el('b', { teks: r.nama }), el('span', { kelas: r.ubah3m >= 0 ? 'naik kecil' : 'turun kecil', teks: `${persen(r.ubah3m)} (3B)` })),
            svgSparklineArea(r.spark1y?.length ? r.spark1y : r.spark3m, {
              lebar: 240,
              tinggi: 54,
              warna: r.ubah3m >= 0 ? '#0f9f6e' : '#e11d48',
            }),
            el('p', { kelas: 'kecil redup', style: 'margin:4px 0 0', teks: r.tafsir }),
          ),
        ),
      ),
    ),
    el(
      'section',
      { kelas: 'kartu' },
      el(
        'div',
        { kelas: 'kartu-kepala' },
        el('h2', { teks: 'Matriks Korelasi Harian Lintas Aset (Bergulir 60 Hari Bursa)' }),
        el('span', { kelas: 'redup kecil', teks: 'Hijau = bergerak searah (+1) · Merah = bergerak berlawanan / lindung nilai (−1)' }),
      ),
      svgHeatmapKorelasi(la.korelasi60h.label, la.korelasi60h.matriks),
    ),
  );
}

// --- SUB-TAB 8: FISKAL & RISIKO --------------------------------------------------

function renderSubtabFiskalRisiko(d) {
  const fk = d.fiskal;
  const idF = fk.indonesia;
  return el(
    'div',
    { kelas: 'mk-tumpuk' },
    el(
      'div',
      { kelas: 'ubin-baris' },
      ubinKecil('Defisit APBN Indonesia', `${fmtAngka(idF.defisitApbnPctPdb, 2)}% PDB`, `Disiplin di bawah batas UU ${fmtAngka(idF.ambangUuPctPdb, 1)}% PDB`),
      ubinKecil('Utang Pemerintah RI', `${fmtAngka(idF.utangPemerintahPctPdb, 1)}% PDB`, `Peringkat ${idF.peringkatKredit}`),
      ubinKecil('5Y Sovereign CDS RI', `${fmtAngka(idF.cds5yBp, 1)} bp`, idF.cds5yBp < 90 ? 'Risiko gagal bayar rendah (< 90 bp)' : 'Premi risiko meningkat'),
      ubinKecil('Porsi Asing di SBN', `${fmtAngka(idF.kepemilikanAsingSbnPct, 1)}%`, 'Rendah secara historis → volatilitas SBN lebih terkendali'),
      ubinKecil('Kurs & Minyak vs APBN', `Rp${fmtAngka(fk.usdidrLive, 0)}`, `Asumsi APBN Rp${fmtAngka(idF.asumsiKursApbn, 0)} · ICP US$${fmtAngka(idF.asumsiIcpUsd, 0)}`),
    ),
    el(
      'section',
      { kelas: 'kartu' },
      el('div', { kelas: 'kartu-kepala' }, el('h2', { teks: 'Perbandingan Disiplin Fiskal & Risiko Kedaulatan (Indonesia vs Negara Pembanding)' })),
      el(
        'div',
        { kelas: 'tabel-gulir' },
        el(
          'table',
          { kelas: 'tabel' },
          el(
            'thead',
            {},
            el(
              'tr',
              {},
              el('th', { teks: 'Negara' }),
              el('th', { kelas: 'angka', teks: 'Keseimbangan Fiskal (% PDB)' }),
              el('th', { kelas: 'angka', teks: 'Utang Pemerintah (% PDB)' }),
              el('th', { kelas: 'angka', teks: '5Y CDS (bp)' }),
              el('th', { kelas: 'angka', teks: 'Imbal Hasil 10Y' }),
              el('th', { teks: 'Peringkat S&P' }),
            ),
          ),
          el(
            'tbody',
            {},
            ...fk.pembanding.map((p) =>
              el(
                'tr',
                { kelas: p.negara === 'Indonesia' ? 'mk-baris-sorot' : '' },
                el('td', {}, `${p.bendera} `, el('b', { teks: p.negara })),
                el('td', { kelas: `angka ${p.defisitPct >= -3 ? 'naik' : 'turun'}`, teks: `${fmtAngka(p.defisitPct, 2)}%` }),
                el('td', { kelas: 'angka', teks: `${fmtAngka(p.utangPct, 1)}%` }),
                el('td', { kelas: 'angka', teks: `${fmtAngka(p.cds5yBp, 1)} bp` }),
                el('td', { kelas: 'angka', teks: `${fmtAngka(p.yield10yPct, 2)}%` }),
                el('td', {}, el('span', { kelas: 'chip-status st-netral', teks: p.peringkat })),
              ),
            ),
          ),
        ),
      ),
    ),
    renderBlokRisikoDolar(d.risikoDolar),
  );
}

// --- SUB-TAB 9: LIKUIDITAS -------------------------------------------------------

function renderSubtabLikuiditas(d) {
  const fn = d.likuiditas.fedNet;
  const dm = d.likuiditas.domestik;
  return el(
    'div',
    { kelas: 'mk-tumpuk' },
    el(
      'div',
      { kelas: 'ubin-baris' },
      ubinKecil('Fed Net Liquidity (WALCL−TGA−RRP)', `US$${fmtAngka(fn.terakhirTriliun, 2)}T`, `Status: ${fn.status} (${fn.ubah12mPct >= 0 ? '+' : ''}${fmtAngka(fn.ubah12mPct, 2)}% 12M)`),
      ubinKecil('Komponen Neraca Fed', `Aset $${fmtAngka(fn.walclTriliun, 2)}T`, `TGA $${fmtAngka(fn.tgaTriliun, 2)}T · RRP $${fmtAngka(fn.rrpTriliun, 2)}T`),
      ubinKecil('Uang Beredar M2 Indonesia', `+${fmtAngka(dm.m2IndonesiaYoyPct, 1)}% YoY`, `M2 Global +${fmtAngka(dm.m2GlobalYoyPct, 1)}% YoY`),
      ubinKecil('Pertumbuhan Kredit Perbankan RI', `+${fmtAngka(dm.pertumbuhanKreditYoyPct, 1)}% YoY`, `DPK +${fmtAngka(dm.pertumbuhanDpkYoyPct, 1)}% · LDR ${fmtAngka(dm.ldrPerbankanPct, 1)}%`),
      ubinKecil('Imbal Hasil SRBI 12B BI', `${fmtAngka(dm.srbi12mPct, 2)}%`, 'Instrumen operasi moneter penyerap/penjaga Rupiah'),
    ),
    el(
      'section',
      { kelas: 'kartu' },
      el(
        'div',
        { kelas: 'kartu-kepala' },
        el('h2', { teks: 'Kurva Likuiditas Bersih Dolar Global (Fed Net Liquidity = Neraca Fed − Kas Treasury TGA − Reverse Repo)' }),
      ),
      svgSparklineArea(
        fn.seri.map((x) => x.nilai),
        { lebar: 720, tinggi: 140, warna: fn.status === 'Mengetat' ? '#e11d48' : '#0284c7' },
      ),
      el(
        'p',
        { kelas: 'kecil redup', style: 'margin:8px 0 0' },
        'Cara membaca bagi investor BEI & Kripto: ketika Fed Net Liquidity naik (TGA turun atau RRP terkuras masuk ke sistem perbankan), likuiditas dolar global melonggar dan mendorong ekspansi multipel P/E di saham perbankan Big-4, teknologi, serta Bitcoin. Sebaliknya ketika SRBI tinggi & LDR perbankan RI mendekati 90%, perebutan dana pihak ketiga (DPK) menguntungkan bank pemilik CASA murah seperti BBCA, BMRI, dan BBRI.',
      ),
    ),
  );
}

// --- SUB-TAB 10: KALENDER EKONOMI ------------------------------------------------

function renderSubtabKalender(d) {
  const tersaring = (d.kalender ?? []).filter((k) => {
    if (st.lensa === 'indonesia' && st.filterKalenderNegara === 'semua') {
      // Di lensa Indonesia tetap tampilkan RI + rilis berdampak tinggi AS/Tiongkok yang menggerakkan IHSG
      if (k.kodeNegara !== 'ID' && k.dampak !== 'Tinggi') return false;
    }
    if (st.filterKalenderNegara === 'ID' && k.kodeNegara !== 'ID') return false;
    if (st.filterKalenderNegara === 'US' && k.kodeNegara !== 'US') return false;
    if (st.filterKalenderNegara === 'CN' && k.kodeNegara !== 'CN') return false;
    if (st.filterKalenderDampak === 'Tinggi' && k.dampak !== 'Tinggi') return false;
    if (st.filterKalenderStatus !== 'semua' && k.status !== st.filterKalenderStatus) return false;
    return true;
  });

  const tombolFilter = (aktif, label, onClick) =>
    el('button', { type: 'button', 'aria-pressed': String(aktif), onclick: onClick }, label);

  return el(
    'div',
    { kelas: 'mk-tumpuk' },
    el(
      'section',
      { kelas: 'kartu' },
      el('div', { kelas: 'kartu-kepala' }, el('h2', { teks: 'Kalender Ekonomi & Jadwal Keputusan Bank Sentral (Waktu WIB)' })),
      el(
        'div',
        { kelas: 'filter' },
        el(
          'div',
          { kelas: 'segmen segmen-kecil' },
          tombolFilter(st.filterKalenderNegara === 'semua', 'Semua Negara', () => { st.filterKalenderNegara = 'semua'; renderMakro(); }),
          tombolFilter(st.filterKalenderNegara === 'ID', '🇮🇩 Indonesia', () => { st.filterKalenderNegara = 'ID'; renderMakro(); }),
          tombolFilter(st.filterKalenderNegara === 'US', '🇺🇸 Amerika Serikat', () => { st.filterKalenderNegara = 'US'; renderMakro(); }),
          tombolFilter(st.filterKalenderNegara === 'CN', '🇨🇳 Tiongkok', () => { st.filterKalenderNegara = 'CN'; renderMakro(); }),
        ),
        el(
          'div',
          { kelas: 'segmen segmen-kecil' },
          tombolFilter(st.filterKalenderDampak === 'semua', 'Semua Dampak', () => { st.filterKalenderDampak = 'semua'; renderMakro(); }),
          tombolFilter(st.filterKalenderDampak === 'Tinggi', '🔥 Dampak Tinggi', () => { st.filterKalenderDampak = 'Tinggi'; renderMakro(); }),
        ),
        el(
          'div',
          { kelas: 'segmen segmen-kecil' },
          tombolFilter(st.filterKalenderStatus === 'semua', 'Semua Waktu', () => { st.filterKalenderStatus = 'semua'; renderMakro(); }),
          tombolFilter(st.filterKalenderStatus === 'Mendatang', '⏳ Mendatang', () => { st.filterKalenderStatus = 'Mendatang'; renderMakro(); }),
          tombolFilter(st.filterKalenderStatus === 'Rilis', '✓ Sudah Rilis', () => { st.filterKalenderStatus = 'Rilis'; renderMakro(); }),
        ),
      ),
      el(
        'div',
        { kelas: 'tabel-gulir' },
        el(
          'table',
          { kelas: 'tabel' },
          el(
            'thead',
            {},
            el(
              'tr',
              {},
              el('th', { teks: 'Tanggal & Jam WIB' }),
              el('th', { teks: 'Negara' }),
              el('th', { teks: 'Agenda & Indikator' }),
              el('th', { teks: 'Dampak' }),
              el('th', { kelas: 'angka', teks: 'Aktual' }),
              el('th', { kelas: 'angka', teks: 'Konsensus' }),
              el('th', { kelas: 'angka', teks: 'Sebelumnya' }),
              el('th', { teks: 'Implikasi bagi Rupiah & Sektor BEI' }),
            ),
          ),
          el(
            'tbody',
            {},
            ...tersaring.map((k) =>
              el(
                'tr',
                { kelas: k.kodeNegara === 'ID' ? 'mk-baris-sorot' : '' },
                el('td', {}, el('b', { teks: k.tanggal }), el('div', { kelas: 'redup kecil', teks: k.waktuWib })),
                el('td', {}, `${k.bendera} ${k.negara}`),
                el('td', {}, el('b', { teks: k.agenda })),
                el(
                  'td',
                  {},
                  el('span', {
                    kelas: `chip-status ${k.dampak === 'Tinggi' ? 'st-berisiko' : 'st-pantau'}`,
                    teks: k.dampak,
                  }),
                ),
                el('td', { kelas: 'angka' }, el('b', { teks: k.aktual ?? 'Menunggu' })),
                el('td', { kelas: 'angka', teks: k.konsensus ?? '–' }),
                el('td', { kelas: 'angka redup', teks: k.sebelumnya ?? '–' }),
                el('td', { style: 'white-space:normal;min-width:250px;max-width:420px', kelas: 'kecil', teks: k.catatanBei }),
              ),
            ),
          ),
        ),
      ),
    ),
    el(
      'section',
      { kelas: 'kartu' },
      el('div', { kelas: 'kartu-kepala' }, el('h2', { teks: 'Matriks Lengkap Panduan Rotasi 11 Sektor BEI menurut Rezim Makro Aktif' })),
      renderTabel11SektorBei(d.kompasBei?.sektor ?? []),
    ),
  );
}

function ubinKecil(label, nilai, sub) {
  return el(
    'div',
    { kelas: 'ubin' },
    el('div', { kelas: 'ubin-label', teks: label }),
    el('div', { kelas: 'ubin-nilai', style: 'font-size:22px', teks: nilai }),
    el('div', { kelas: 'ubin-sub', teks: sub }),
  );
}

// --- Router Render Utama Tab Makro -----------------------------------------------

function renderIsiSubtab(d) {
  switch (st.subtab) {
    case 'suku-bunga':
      return renderSubtabSukuBunga(d);
    case 'pasar':
      return renderSubtabPasar(d);
    case 'ekonomi':
      return renderSubtabEkonomi(d);
    case 'komoditas':
      return renderSubtabKomoditas(d);
    case 'perdagangan':
      return renderSubtabPerdagangan(d);
    case 'lintas-aset':
      return renderSubtabLintasAset(d);
    case 'fiskal-risiko':
      return renderSubtabFiskalRisiko(d);
    case 'likuiditas':
      return renderSubtabLikuiditas(d);
    case 'kalender':
      return renderSubtabKalender(d);
    case 'ringkasan':
    default:
      return renderSubtabRingkasan(d);
  }
}

function renderMakro() {
  const wadah = $('#makro');
  if (!wadah) return;

  const jamTeks = st.data?.waktuPerbarui
    ? new Date(st.data.waktuPerbarui).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })
    : '';
  const infoSumber = st.data
    ? `${st.data.statusSumber === 'live' ? '🟢 Live Yahoo + FRED' : st.data.statusSumber === 'campuran' ? '🟢 Live Hibrida' : '🟡 Data Acuan'} · ${jamTeks} WIB`
    : 'Memuat data makro…';

  const navBaris = el(
    'div',
    { kelas: 'kartu mk-nav-bungkus' },
    el(
      'div',
      { kelas: 'mk-nav-baris' },
      el(
        'div',
        { kelas: 'mk-nav-kiri' },
        el('strong', { kelas: 'mk-merek', teks: 'Makro' }),
        el(
          'select',
          {
            kelas: 'tv-pilih-tipe mk-pilih-lensa',
            'aria-label': 'Cakupan Makro',
            value: st.lensa,
            onchange: (e) => {
              st.lensa = e.target.value;
              simpanLokal.tulis('pp:makro-lensa', st.lensa);
              renderMakro();
            },
          },
          el('option', { value: 'global', selected: st.lensa === 'global', teks: '🌐 Global' }),
          el('option', { value: 'indonesia', selected: st.lensa === 'indonesia', teks: '🇮🇩 Fokus Indonesia' }),
        ),
      ),
      el(
        'div',
        { kelas: 'mk-subtab-daftar', role: 'tablist', 'aria-label': 'Sub-tab Makro' },
        ...DAFTAR_SUBTAB_MAKRO.map((tb) =>
          el(
            'button',
            {
              type: 'button',
              role: 'tab',
              kelas: `mk-subtab-btn ${st.subtab === tb.id ? 'aktif' : ''}`,
              'aria-selected': String(st.subtab === tb.id),
              onclick: () => {
                st.subtab = tb.id;
                simpanLokal.tulis('pp:makro-subtab', tb.id);
                renderMakro();
              },
            },
            tb.label,
          ),
        ),
      ),
      el(
        'div',
        { kelas: 'mk-nav-kanan' },
        el('span', { kelas: 'redup kecil', teks: infoSumber }),
        el(
          'button',
          {
            type: 'button',
            kelas: 'tv-btn-kecil',
            disabled: st.memuat,
            onclick: () => muatDataMakro(true),
          },
          st.memuat ? 'Memuat…' : '↻ Segarkan',
        ),
      ),
    ),
  );

  if (st.galat && !st.data) {
    wadah.replaceChildren(navBaris, el('p', { kelas: 'galat-kartu', teks: `Gagal memuat data makro: ${st.galat}` }));
    return;
  }

  if (!st.data) {
    wadah.replaceChildren(
      navBaris,
      el('section', { kelas: 'kartu' }, el('p', { kelas: 'kosong', teks: 'Sedang menarik 35+ seri pasar lintas aset, imbal hasil, FRED likuiditas, dan pemetaan 4-Quad dunia…' })),
    );
    return;
  }

  wadah.classList.toggle('memuat', st.memuat);
  wadah.replaceChildren(
    navBaris,
    renderKompasPortofolioBei(st.data),
    renderIsiSubtab(st.data),
  );
}

async function muatDataMakro(segar = false) {
  if (st.memuat) return;
  st.memuat = true;
  st.galat = null;
  renderMakro();
  try {
    st.data = await api(`/api/makro${segar ? '?segar=1' : ''}`);
  } catch (e) {
    st.galat = e.message;
  } finally {
    st.memuat = false;
    if (st.aktif) renderMakro();
  }
}

window.addEventListener('pp:tema', () => {
  if (st.aktif && st.data) renderMakro();
});

export function buka() {
  st.aktif = true;
  location.replace('#makro');
  renderMakro();
  if (!st.data) muatDataMakro(false);
}

export function tutup() {
  st.aktif = false;
}

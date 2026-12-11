// Tab Lomba: daftar saham per lomba trading + rencana beli pekan bursa berikutnya + uji mundur.
// Dimuat malas dari app.js saat tab dibuka pertama kali.

import { $, el, api, simpanLokal, fmtAngka, fmtRingkas, harga, persen, kelasArah, token } from './util.js';
import { chipSinyal, batangSkor, spark, tabel, urutkan, gantiUrut, ubin } from './komponen.js';
import { lotDariDana } from './ukuran.js';

const LC = window.LightweightCharts;

const keadaan = {
  daftar: [],
  aktif: simpanLokal.baca('pp:lomba', 'kompas100'),
  data: null,
  galat: null,
  sunting: null, // null | 'baru' | id
  filter: simpanLokal.baca('pp:lomba-filter', 'semua'),
  cari: '',
  urut: { kolom: 'skor', arah: -1 },
  // Modal adalah ketentuan lomba (disimpan di server per daftar). Jumlah posisi = pilihan pribadi.
  slot: simpanLokal.baca('pp:lomba-slot', simpanLokal.baca('pp:lomba-modal', {}).posisi ?? 5),
  gaya: simpanLokal.baca('pp:lomba-gaya', 'otomatis'), // 'otomatis' | 'tahan' | 'mingguan'
  catat: null, // isian awal form "catat beli": { kode, harga, lot, sl }
  jual: null, // id posisi yang sedang dicatat jualnya
};
let dibangun = false;
let grafikUji = null;

// --- format ---------------------------------------------------------------------

const rp = (v) => (v == null || !Number.isFinite(v) ? '–' : 'Rp' + (Math.abs(v) >= 1e6 ? fmtRingkas.format(v) : fmtAngka(v, 0)));
const pct = (v, d = 1) => (v == null || !Number.isFinite(v) ? '–' : `${v > 0 ? '+' : ''}${fmtAngka(v, d)}%`);
const pctRasio = (v, d = 1) => pct(v == null ? null : v * 100, d);
const kelasNilai = (v) => (v > 0 ? 'naik' : v < 0 ? 'turun' : '');
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const tgl = (s, denganHari = false) => {
  const d = new Date(s + 'T00:00:00Z');
  return `${denganHari ? HARI[d.getUTCDay()] + ' ' : ''}${d.getUTCDate()} ${BULAN[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};

const STATUS = {
  beli: ['★', 'Pilihan', 'st-kandidat'],
  pantau: ['◆', 'Pantau', 'st-pantau'],
  netral: ['·', 'Netral', 'st-netral'],
  hindari: ['⚠', 'Hindari', 'st-berisiko'],
};
const chipStatus = (s) => el('span', { kelas: `chip-status ${STATUS[s][2]}` }, `${STATUS[s][0]} ${STATUS[s][1]}`);
const SETUP = {
  pocket_pivot: 'Pocket Pivot',
  breakout: 'Breakout',
  pullback: 'Pullback',
  macd_turn: 'MACD Turn',
  momentum: 'Momentum',
  pantulan: 'Pantulan',
  bottom_reversal: 'Bottom Reversal',
};
const chipSetup = (s) => (s ? el('span', { kelas: 'chip-setup', teks: SETUP[s] }) : el('span', { kelas: 'redup', teks: '–' }));

// --- kerangka -------------------------------------------------------------------

export function buka() {
  if (!dibangun) {
    window.addEventListener('pp:tema', () => keadaan.data && render());
    dibangun = true;
  }
  const m = /^#lomba\/([\w-]+)/.exec(location.hash);
  if (m) keadaan.aktif = m[1];
  muatDaftar();
}

export function tutup() {}

async function muatDaftar() {
  try {
    keadaan.daftar = await api('/api/lomba');
    if (!keadaan.daftar.some((d) => d.id === keadaan.aktif)) keadaan.aktif = keadaan.daftar[0]?.id ?? null;
    render();
    if (keadaan.aktif) muatRencana();
  } catch (e) {
    keadaan.galat = e.message;
    render();
  }
}

async function muatRencana(segar = false, { revisi = false, kodeRevisi = null } = {}) {
  const id = keadaan.aktif;
  history.replaceState(null, '', `#lomba/${id}`);
  simpanLokal.tulis('pp:lomba', id);
  keadaan.galat = null;
  $('#lomba')?.classList.add('memuat');
  try {
    const qRevisi = `${revisi ? '&revisi=1' : ''}${kodeRevisi ? `&kodeRevisi=${encodeURIComponent(kodeRevisi)}` : ''}`;
    const d = await api(`/api/lomba/rencana?id=${encodeURIComponent(id)}&slot=${keadaan.slot}&gaya=${keadaan.gaya}${segar ? '&segar=1' : ''}${qRevisi}`);
    if (keadaan.aktif !== id) return;
    keadaan.data = d;
  } catch (e) {
    keadaan.galat = e.message;
  } finally {
    $('#lomba')?.classList.remove('memuat');
    render();
  }
}

function pilihDaftar(id) {
  keadaan.aktif = id;
  keadaan.data = null;
  keadaan.sunting = null;
  render();
  muatRencana();
}

function render() {
  const akar = $('#lomba');
  grafikUji?.remove();
  grafikUji = null;
  const d = keadaan.data?.daftar?.id === keadaan.aktif ? keadaan.data : null;
  const isi = [
    kepala(d),
    keadaan.sunting ? formDaftar() : null,
    keadaan.galat ? el('p', { kelas: 'galat-kartu', teks: `Gagal memuat: ${keadaan.galat}` }) : null,
    ...(d ? [ringkasan(d), kartuPortofolio(d), kartuPilihan(d), kartuAturan(d), kartuTabel(d), kartuUji(d)] : [el('p', { kelas: 'kosong', teks: keadaan.aktif ? 'Mengambil data harian 2 tahun untuk semua saham di daftar… (± 5–15 detik pertama kali)' : 'Belum ada daftar lomba. Buat daftar baru.' })]),
  ];
  akar.replaceChildren(...isi.filter(Boolean)); // replaceChildren menulis null sebagai teks, jadi disaring dulu
  if (d) requestAnimationFrame(() => grafikUjiMundur(d));
}

function kepala(d) {
  return el(
    'div',
    { kelas: 'scr-kepala' },
    el(
      'div',
      { kelas: 'segmen', role: 'tablist', 'aria-label': 'Daftar lomba' },
      keadaan.daftar.map((x) =>
        el('button', { type: 'button', role: 'tab', 'aria-selected': String(x.id === keadaan.aktif), onclick: () => pilihDaftar(x.id) }, `${x.nama} (${x.kode.length})`),
      ),
    ),
    el('button', { type: 'button', kelas: 'tombol-teks', onclick: () => ((keadaan.sunting = 'baru'), render()) }, '+ Daftar baru'),
    keadaan.aktif && el('button', { type: 'button', kelas: 'tombol-teks', onclick: () => ((keadaan.sunting = keadaan.aktif), render()) }, 'Ubah daftar'),
    el('span', { kelas: 'spasi' }),
    d && el('span', { kelas: 'redup kecil', teks: `dihitung ${new Date(d.waktu).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}` }),
    keadaan.aktif && el('button', { type: 'button', kelas: 'tombol-teks', onclick: () => muatRencana(true) }, 'Muat ulang'),
  );
}

// --- kelola daftar ------------------------------------------------------------------

function formDaftar() {
  const lama = keadaan.sunting === 'baru' ? null : keadaan.daftar.find((x) => x.id === keadaan.sunting);
  const galat = el('p', { kelas: 'galat', role: 'alert' });
  const hitung = el('span', { kelas: 'redup kecil' });
  const kotakKode = el('textarea', {
    name: 'kode',
    rows: 5,
    placeholder: 'Tempel kode saham, pisahkan dengan koma, spasi, atau baris baru. Contoh: BBCA, BBRI, TLKM, GOTO',
    oninput: () => perbaruiHitung(),
  });
  kotakKode.value = lama?.kode.join(', ') ?? '';
  const perbaruiHitung = () => {
    const n = new Set(kotakKode.value.toUpperCase().split(/[^A-Z0-9.]+/).map((k) => k.replace(/\.JK$/, '')).filter((k) => /^[A-Z]{4}$/.test(k))).size;
    hitung.textContent = `${n} kode valid`;
  };
  perbaruiHitung();
  const input = (name, label, atribut = {}) => el('label', { kelas: 'isian' }, el('span', { teks: label }), el('input', { name, ...atribut }));
  const pratinjauModal = el('span', { kelas: 'redup kecil' });
  const kotakModal = el('input', {
    name: 'modal',
    inputmode: 'numeric',
    placeholder: 'mis. 100.000.000',
    value: lama?.modal != null ? fmtAngka(lama.modal, 0) : '',
    oninput: () => perbaruiModal(),
  });
  const perbaruiModal = () => {
    const n = Number(kotakModal.value.replace(/[^\d]/g, ''));
    pratinjauModal.textContent = n > 0 ? `= ${rp(n)}` : '';
  };
  perbaruiModal();
  const form = el(
    'form',
    {
      kelas: 'kartu form-lomba',
      onsubmit: async (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        try {
          const hasil = await api('/api/lomba', {
            method: 'POST',
            body: { id: lama?.id, nama: f.nama.value, keterangan: f.keterangan.value, mulai: f.mulai.value, selesai: f.selesai.value, modal: f.modal.value, kode: f.kode.value },
          });
          keadaan.sunting = null;
          keadaan.aktif = hasil.id;
          keadaan.data = null;
          muatDaftar();
        } catch (err) {
          galat.textContent = err.message;
        }
      },
    },
    el('h2', { teks: lama ? `Ubah: ${lama.nama}` : 'Daftar lomba baru' }),
    el(
      'div',
      { kelas: 'isian-baris' },
      input('nama', 'Nama lomba', { value: lama?.nama ?? '', required: true, maxlength: 60, placeholder: 'mis. Lomba Trading LQ45' }),
      input('keterangan', 'Keterangan', { value: lama?.keterangan ?? '', maxlength: 200, placeholder: 'opsional' }),
      input('mulai', 'Lomba mulai', { type: 'date', value: lama?.mulai ?? '' }),
      input('selesai', 'Lomba selesai', { type: 'date', value: lama?.selesai ?? '' }),
      el('label', { kelas: 'isian' }, el('span', {}, 'Modal awal lomba (Rp) ', pratinjauModal), kotakModal),
    ),
    el('label', { kelas: 'isian' }, el('span', {}, 'Kode saham ', hitung), kotakKode),
    galat,
    el(
      'div',
      { kelas: 'form-baris' },
      el('button', { type: 'submit' }, 'Simpan'),
      el('button', { type: 'button', onclick: () => ((keadaan.sunting = null), render()) }, 'Batal'),
      el('span', { kelas: 'spasi' }),
      lama &&
        el(
          'button',
          {
            type: 'button',
            kelas: 'tombol-bahaya',
            onclick: async () => {
              if (!confirm(`Hapus daftar "${lama.nama}"?`)) return;
              await api(`/api/lomba?id=${encodeURIComponent(lama.id)}`, { method: 'DELETE' });
              keadaan.sunting = null;
              keadaan.data = null;
              muatDaftar();
            },
          },
          'Hapus daftar',
        ),
    ),
  );
  return form;
}

// --- ringkasan pekan & pasar ------------------------------------------------------------

function ringkasan(d) {
  const p = d.pasar;
  const u = d.ujiMundur;
  const jumlah = (s) => d.baris.filter((b) => b.status === s).length;
  const tanggalData = d.baris[0]?.tanggalData;
  return el(
    'div',
    { kelas: 'lomba-ringkas' },
    el(
      'div',
      { kelas: 'lomba-judul' },
      el('h2', { teks: `Rencana pekan ${tgl(d.pekan.senin, true)} – ${tgl(d.pekan.jumat, true)}` }),
      el('span', { kelas: 'redup', teks: `${d.pekan.berjalan ? 'pekan berjalan · ' : ''}berdasarkan penutupan ${tanggalData ? tgl(tanggalData, true) : '–'} · ${d.baris.length} saham` }),
      d.gagal.length ? el('span', { kelas: 'redup kecil', teks: ` · tidak ada data: ${d.gagal.map((g) => g.kode).join(', ')}` }) : null,
    ),
    ketentuan(d.ketentuan),
    p.lemah
      ? el(
          'div',
          { kelas: 'peringatan', role: 'note' },
          el('b', { teks: '⚠ Pasar sedang lemah: ' }),
          `IHSG ${pct(p.ihsgVsSma50)} dari SMA 50 dan ${pct(p.ihsgVsSma200)} dari SMA 200; hanya ${fmtAngka(p.diAtasSma50, 0)}% saham daftar di atas SMA 50. `,
          `Di uji mundur mingguan ${u.ringkasan.jumlahMinggu} minggu (maks. 10 pilihan), hasilnya ${pctRasio(u.ringkasan.majemukPilihan)} bila selalu masuk, tetapi ${pctRasio(u.ringkasanFilter.majemukPilihan)} bila hanya masuk saat IHSG di atas SMA 50. `,
          'Tahan kas dan kelola posisi yang ada. Kandidat teknis berstatus Pantau sampai IHSG ditutup di atas SMA 50.',
        )
      : el('div', { kelas: 'peringatan baik', role: 'note' }, el('b', { teks: '✓ Pasar mendukung: ' }), `IHSG di atas SMA 50 (${pct(p.ihsgVsSma50)}). Kondisi ini yang historisnya paling cocok untuk aturan ini.`),
    el(
      'div',
      { kelas: 'ubin-baris' },
      ubin('IHSG', fmtAngka(p.ihsg, 0), el('span', {}, el('span', { kelas: kelasNilai(p.ihsgR5), teks: `${pct(p.ihsgR5)} sepekan` }), ` · RSI ${fmtAngka(p.ihsgRsi, 0)}`)),
      ubin('Saham di atas SMA 50', `${fmtAngka(p.diAtasSma50, 0)}%`, `di atas SMA 200: ${fmtAngka(p.diAtasSma200, 0)}%`),
      ubin('★ Pilihan', String(jumlah('beli')), `◆ pantau ${jumlah('pantau')} · ⚠ hindari ${jumlah('hindari')}`),
      ubin(
        `Uji mingguan ${u.ringkasan.jumlahMinggu} minggu`,
        el('span', { kelas: kelasNilai(u.ringkasan.majemukPilihan), teks: pctRasio(u.ringkasan.majemukPilihan) }),
        el('span', {}, 'semua saham ', el('b', { kelas: kelasNilai(u.ringkasan.majemukSemua), teks: pctRasio(u.ringkasan.majemukSemua) })),
      ),
    ),
  );
}

function ketentuan(k) {
  const infoHari = k.totalHariBursa != null
    ? ` (${k.totalHariBursa} hari bursa${k.sisaHariBursa != null ? ` · sisa ${k.sisaHariBursa} hari bursa` : ''})`
    : '';
  const periode = k.mulai || k.selesai ? `${k.mulai ? tgl(k.mulai) : '?'} – ${k.selesai ? tgl(k.selesai) : '?'}${infoHari}` : null;
  const jadwalLb = Array.isArray(k.leaderboard) && k.leaderboard.length ? k.leaderboard.map((x) => tgl(x)).join(' & ') : null;
  const butir = (label, nilai, kosong) => el('span', { kelas: 'ketentuan-butir' }, el('span', { kelas: 'redup', teks: label }), nilai ? el('b', { teks: nilai }) : el('span', { kelas: 'redup', teks: kosong }));
  return el(
    'div',
    { kelas: 'ketentuan' },
    el('b', { teks: 'Ketentuan lomba' }),
    butir('Modal awal', k.modal != null ? rp(k.modal) : null, 'belum diisi'),
    butir('Periode', periode, 'belum diisi'),
    butir('Saham boleh dibeli', `${k.jumlahSaham} kode KOMPAS100 BEI (tanpa waran/right)`),
    butir('Skor akhir', k.penilaian === 'realized' ? 'Realized Value (Saldo Kas)' : 'Nilai Portofolio', 'Nilai Portofolio'),
    jadwalLb ? butir('Update Leaderboard', `${jadwalLb} (@iclubmss)`, '') : null,
    k.pengumumanFinalis ? butir('Finalis Top 10', tgl(k.pengumumanFinalis), '') : null,
    el('button', { type: 'button', kelas: 'tombol-mini', onclick: () => ((keadaan.sunting = keadaan.aktif), render()) }, 'Ubah ketentuan'),
  );
}

// --- portofolio lomba: posisi nyata dinilai dengan aturan tahan & jual ----------------------------

const STATUS_POSISI = {
  tahan: ['✓ Tahan', 'st-kandidat'],
  jual: ['⚠ Jual', 'st-berisiko'],
  menunggu: ['… Menunggu data', 'st-netral'],
};
const ALASAN = {
  sl: 'stop loss tersentuh',
  'be-trail': 'stop modal/trailing setelah TP1 tersentuh — untung dikunci',
  trailing: 'stop ikut naik tersentuh — untung dikunci',
  diam: 'hari ke-10 masih di bawah harga beli',
  batas: 'sudah 30 hari bursa',
  jumat: 'akhir pekan (putar mingguan)',
  'akhir-lomba': 'hari terakhir lomba — wajib jual (cash out) untuk Realized Value',
  akhir: 'akhir periode uji',
  revisi: 'diganti ke kandidat penutupan terbaru',
  'kadaluarsa-2hari': 'tidak menyentuh area beli dalam 2 hari bursa',
};
// Aturan gaya tahan yang sedang dipakai (dipilih server: otomatis menurut jumlah posisi, atau pilihan pengguna).
const aturanDipakai = (d) => d.gaya.aturan[d.gaya.dipakai];
const hariIni = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

function kartuPortofolio(d) {
  const pf = d.portofolio;
  const a = aturanDipakai(d);
  const lombaId = d.daftar.id;
  const jual = pf.posisi.filter((p) => p.status === 'jual');
  const luarDaftar = pf.posisi.filter((p) => p.luarDaftar);
  const ubinBaris = el(
    'div',
    { kelas: 'ubin-baris' },
    ubin('Modal lomba', pf.modal != null ? rp(pf.modal) : '–', pf.modal != null ? 'ketentuan lomba (Phintraco Virtual)' : el('button', { type: 'button', kelas: 'tombol-mini', onclick: () => ((keadaan.sunting = keadaan.aktif), render()) }, 'Isi modal')),
    ubin(
      'Realized Value (Skor Akhir)',
      pf.realizedValue != null ? rp(pf.realizedValue) : '–',
      pf.realizedHasilPct != null
        ? el(
            'span',
            {},
            el('span', { kelas: kelasNilai(pf.realizedHasilPct), teks: `${pct(pf.realizedHasilPct, 2)} terealisasi` }),
            ` · kas bebas ${rp(pf.kas)} `,
            el(
              'button',
              {
                type: 'button',
                kelas: 'tombol-mini',
                style: 'padding:1px 6px;font-size:0.72rem;margin-left:4px',
                title: 'Sesuaikan RDN / Cash Balance sesuai aplikasi sekuritas',
                onclick: async () => {
                  const input = prompt('Masukkan RDN / Cash Balance saat ini di aplikasi sekuritas (Rp):', pf.kas ?? '');
                  if (input === null) return;
                  await api('/api/lomba/kas', { method: 'POST', body: { lomba: lombaId, kas: input.trim() } });
                  muatRencana();
                },
              },
              '✎ Sesuaikan RDN',
            ),
          )
        : 'saldo kas yang sudah direalisasi',
    ),
    ubin(
      'Nilai portofolio (Leaderboard)',
      pf.ekuitas != null ? rp(pf.ekuitas) : '–',
      pf.hasilPct != null
        ? el('span', {}, el('span', { kelas: kelasNilai(pf.hasilPct), teks: `${pct(pf.hasilPct, 2)} dari modal` }), ` · ${pf.posisi.length}/${keadaan.slot} slot`)
        : 'isi modal untuk menghitung',
    ),
    ubin('Untung/rugi bersih', el('span', { kelas: kelasNilai(pf.terealisasi + pf.belumTerealisasi), teks: rp(pf.terealisasi + pf.belumTerealisasi) }), `terealisasi ${rp(pf.terealisasi)} · berjalan ${rp(pf.belumTerealisasi)}`),
  );
  const kolom = [
    { kunci: 'kode', label: 'Saham', kelas: 'kol-nama', tampil: (p) => el('span', { kelas: 'koin' }, el('span', {}, el('b', { teks: p.kode }), el('small', { teks: `beli ${tgl(p.tanggal)} · ${fmtAngka(p.lot, 0)} lot` }))) },
    { kunci: 'status', label: 'Status', tampil: (p) => el('span', {}, el('span', { kelas: `chip-status ${STATUS_POSISI[p.status][1]}`, teks: STATUS_POSISI[p.status][0] }), p.status === 'jual' ? el('small', { kelas: 'alasan-jual', teks: ` ${ALASAN[p.alasan] ?? p.alasan}${p.besok ? ' → jual di pembukaan berikutnya' : p.tanggalKeluar ? ` (${tgl(p.tanggalKeluar)} ≈ ${harga(p.hargaKeluar)})` : ''}` }) : null) },
    { kunci: 'beli', label: 'Harga beli', kelas: 'angka', tampil: (p) => harga(p.harga) },
    { kunci: 'kini', label: 'Harga kini', kelas: 'angka', tampil: (p) => (p.hargaKini == null ? '–' : harga(p.hargaKini)) },
    { kunci: 'hasil', label: 'Hasil', kelas: 'angka', tampil: (p) => (p.hasilPct == null ? '–' : el('span', { kelas: kelasNilai(p.hasilPct), teks: `${pct(p.hasilPct)} · ${rp(p.untungRp)}` })) },
    { kunci: 'stop', label: 'Stop kini', kelas: 'angka', judul: a.jarakTrailingAtr ? `Maks(stop awal, harga tertinggi sejak beli − ${a.jarakTrailingAtr} ATR); tidak pernah turun` : 'Stop loss awal (gaya mingguan tidak menaikkan stop)', tampil: (p) => (p.stop == null ? '–' : el('span', {}, harga(p.stop), el('small', { kelas: p.stopNaik ? 'naik' : 'redup', teks: p.stopNaik ? ' ▲ naik' : ' awal' }))) },
    { kunci: 'hari', label: 'Hari ke', kelas: 'angka', judul: a.maksHari ? `Cek diam pada hari ke-${a.cekHari}, batas ${a.maksHari} hari bursa` : 'Hari bursa sejak beli', tampil: (p) => (p.hariDitahan == null ? '–' : a.maksHari ? `${p.hariDitahan} / ${a.maksHari}` : String(p.hariDitahan)) },
    { kunci: 'jadwal', label: 'Berikutnya', tampil: (p) => jadwalPosisi(p, a) },
    { kunci: 'aksi', label: '', tampil: (p) => el('span', { kelas: 'aksi-posisi' }, el('button', { type: 'button', kelas: 'tombol-mini', onclick: () => ((keadaan.jual = p.id), render()) }, 'Catat jual'), el('button', { type: 'button', kelas: 'tombol-mini tombol-bahaya', title: 'Hapus (salah input)', onclick: () => hapusPosisi(lombaId, p) }, '✕')) },
  ];
  const posisiJual = pf.posisi.find((p) => p.id === keadaan.jual);
  return el(
    'section',
    { kelas: 'kartu', id: 'portofolio-lomba' },
    el('div', { kelas: 'kartu-kepala' }, el('h2', { teks: 'Portofolio lomba saya' }), el('span', { kelas: 'redup kecil', teks: `dicatat manual · dinilai ulang tiap muat dengan gaya "${a.nama}"` })),
    ubinBaris,
    pf.kas != null && pf.kas < 0 ? el('p', { kelas: 'peringatan', teks: `⚠ Pembelian melebihi modal lomba sebesar ${rp(-pf.kas)}. Periksa jumlah lot yang dicatat.` }) : null,
    luarDaftar.length ? el('p', { kelas: 'peringatan', role: 'alert' }, el('b', { teks: '⚠ Penalti Indeks: ' }), `Saham ${luarDaftar.map((p) => p.kode).join(', ')} berada di luar daftar lomba (transaksi di luar Kompas100 dikenai pengurangan poin).`) : null,
    pf.wajibCashOut && d.ketentuan?.selesai
      ? el(
          'p',
          { kelas: 'catatan', role: 'note' },
          el('b', { teks: 'ℹ Pengingat Realized Value (Cash Balance): ' }),
          `Modal sebesar ${rp(pf.danaTertahan)} masih tertahan di ${pf.posisi.length} posisi saham terbuka (kas bebas saat ini ${rp(pf.kas)}). `,
          `Pastikan seluruh posisi sudah dijual (cash out) paling lambat ${tgl(d.ketentuan.selesai, true)} sebelum penutupan bursa agar seluruh nilai portofolio (${rp(pf.ekuitas)}) masuk ke saldo kas akhir.`,
        )
      : null,
    jual.length ? el('p', { kelas: 'peringatan', role: 'alert' }, el('b', { teks: `⚠ ${jual.length} posisi sudah waktunya dijual: ` }), jual.map((p) => `${p.kode} (${ALASAN[p.alasan] ?? p.alasan})`).join(', '), '. Setelah menjual, klik "Catat jual" lalu isi slot kosong dengan pilihan teratas di bawah.') : null,
    pf.posisi.length ? tabel({ kolom, baris: pf.posisi, urut: {} }) : el('p', { kelas: 'kosong', teks: 'Belum ada posisi. Setelah membeli, klik "+ Catat beli" pada kartu pilihan atau isi form di bawah.' }),
    posisiJual ? formJual(lombaId, posisiJual) : null,
    formBeli(lombaId, d),
    pf.riwayat.length ? riwayatJual(lombaId, pf.riwayat) : null,
  );
}

function jadwalPosisi(p, a) {
  if (p.status !== 'tahan') return el('span', { kelas: 'redup', teks: '–' });
  if (a.jualAkhirPekan) return el('small', { kelas: 'redup', teks: `jual penutupan ±${tgl(p.hariJual)}` });
  const cek = !p.lolosCek && p.hariDitahan < a.cekHari ? `cek diam ±${tgl(p.hariCek)}` : 'lolos cek diam';
  const batas = p.wajibJualAkhirLomba ? `wajib cash out akhir lomba ${tgl(p.hariBatas)}` : `batas ±${tgl(p.hariBatas)}`;
  return el('small', { kelas: 'redup', teks: `${cek} · ${batas}` });
}

function formBeli(lombaId, d) {
  const c = keadaan.catat ?? {};
  const galat = el('p', { kelas: 'galat', role: 'alert' });
  const isian = (name, label, atribut) => el('label', { kelas: 'isian' }, el('span', { teks: label }), el('input', { name, ...atribut }));
  const idList = `opsi-kode-${lombaId}`;
  return el(
    'form',
    {
      kelas: 'form-posisi',
      id: 'form-beli',
      onsubmit: async (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        try {
          await api('/api/lomba/posisi', { method: 'POST', body: { lomba: lombaId, kode: f.kode.value, tanggal: f.tanggal.value, harga: f.harga.value, lot: f.lot.value, sl: f.sl.value } });
          keadaan.catat = null;
          muatRencana();
        } catch (err) {
          galat.textContent = err.message;
        }
      },
    },
    el('b', { teks: 'Catat beli (khusus konstituen daftar lomba, tanpa waran/right)' }),
    el('datalist', { id: idList }, (d.baris ?? []).map((b) => el('option', { value: b.kode, teks: b.nama }))),
    el(
      'div',
      { kelas: 'isian-baris' },
      isian('kode', 'Kode saham', { value: c.kode ?? '', list: idList, required: true, maxlength: 6, placeholder: 'mis. BBRI', style: 'text-transform:uppercase' }),
      isian('tanggal', 'Tanggal beli', { type: 'date', value: hariIni(), max: hariIni(), required: true }),
      isian('harga', 'Harga beli', { type: 'number', min: 1, step: 'any', value: c.harga ?? '', required: true }),
      isian('lot', 'Jumlah lot', { type: 'number', min: 1, step: 1, value: c.lot ?? '', required: true }),
      isian('sl', 'Stop loss (opsional)', { type: 'number', min: 1, step: 'any', value: c.sl ?? '', placeholder: 'kosong = dari rencana' }),
    ),
    galat,
    el('div', { kelas: 'form-baris' }, el('button', { type: 'submit' }, 'Simpan posisi'), c.kode ? el('button', { type: 'button', onclick: () => ((keadaan.catat = null), render()) }, 'Kosongkan') : null),
  );
}

function formJual(lombaId, p) {
  const galat = el('p', { kelas: 'galat', role: 'alert' });
  return el(
    'form',
    {
      kelas: 'form-posisi form-jual',
      onsubmit: async (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        try {
          await api('/api/lomba/posisi/jual', { method: 'POST', body: { lomba: lombaId, id: p.id, harga: f.harga.value, tanggal: f.tanggal.value, alasan: p.status === 'jual' ? ALASAN[p.alasan] : 'manual' } });
          keadaan.jual = null;
          muatRencana();
        } catch (err) {
          galat.textContent = err.message;
        }
      },
    },
    el('b', { teks: `Catat jual ${p.kode} (${fmtAngka(p.lot, 0)} lot, beli ${harga(p.harga)})` }),
    el(
      'div',
      { kelas: 'isian-baris' },
      el('label', { kelas: 'isian' }, el('span', { teks: 'Harga jual' }), el('input', { name: 'harga', type: 'number', min: 1, step: 'any', required: true, value: String(p.hargaKeluar ?? p.hargaKini ?? '') })),
      el('label', { kelas: 'isian' }, el('span', { teks: 'Tanggal jual' }), el('input', { name: 'tanggal', type: 'date', required: true, min: p.tanggal, max: hariIni(), value: hariIni() })),
    ),
    galat,
    el('div', { kelas: 'form-baris' }, el('button', { type: 'submit' }, 'Simpan jual'), el('button', { type: 'button', onclick: () => ((keadaan.jual = null), render()) }, 'Batal')),
  );
}

function riwayatJual(lombaId, riwayat) {
  return el(
    'details',
    { kelas: 'rincian-minggu' },
    el('summary', { teks: `Riwayat jual (${riwayat.length})` }),
    tabel({
      kolom: [
        { kunci: 'kode', label: 'Saham', tampil: (r) => el('b', { teks: r.kode }) },
        { kunci: 'beli', label: 'Beli', kelas: 'angka', tampil: (r) => `${tgl(r.tanggal)} · ${harga(r.harga)}` },
        { kunci: 'jual', label: 'Jual', kelas: 'angka', tampil: (r) => `${tgl(r.tanggalJual)} · ${harga(r.hargaJual)}` },
        { kunci: 'lot', label: 'Lot', kelas: 'angka', tampil: (r) => fmtAngka(r.lot, 0) },
        { kunci: 'hasil', label: 'Hasil (setelah biaya)', kelas: 'angka', tampil: (r) => el('span', { kelas: kelasNilai(r.hasilPct), teks: `${pct(r.hasilPct)} · ${rp(r.untungRp)}` }) },
        { kunci: 'alasan', label: 'Alasan', tampil: (r) => el('small', { kelas: 'redup', teks: r.alasanJual || '–' }) },
        { kunci: 'aksi', label: '', tampil: (r) => el('button', { type: 'button', kelas: 'tombol-mini tombol-bahaya', title: 'Hapus dari riwayat', onclick: () => hapusPosisi(lombaId, r) }, '✕') },
      ],
      baris: riwayat,
      urut: {},
    }),
  );
}

async function hapusPosisi(lombaId, p) {
  if (!confirm(`Hapus catatan ${p.kode} (${tgl(p.tanggal)})? Pakai ini hanya untuk salah input — untuk menjual, gunakan "Catat jual".`)) return;
  await api(`/api/lomba/posisi?lomba=${encodeURIComponent(lombaId)}&id=${encodeURIComponent(p.id)}`, { method: 'DELETE' });
  muatRencana();
}

function catatBeli(b, lot) {
  keadaan.catat = { kode: b.kode, harga: b.harga, lot: lot > 0 ? lot : '', sl: b.sl };
  render();
  requestAnimationFrame(() => $('#form-beli')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
}

// --- kartu pilihan -----------------------------------------------------------------------

function kartuTopPickHarian(d, alokasi) {
  const picks = d.topPick ?? [];
  if (!picks.length) return null;
  const biayaBeli = d.portofolio.biayaBeli ?? 0;
  const rw = d.riwayatTopPick;
  const kandidatBaru = d.kandidatTerbaru ?? [];
  const tglAcuan = d.tanggalKeputusan ? tgl(d.tanggalKeputusan) : 'terbaru';
  const baris = (label, nilai, sub, kelas) =>
    el('div', { kelas: 'rencana-baris' }, el('span', { kelas: 'redup', teks: label }), el('b', { kelas, teks: nilai }), sub ? el('small', { kelas: 'redup', teks: sub }) : el('small'));

  return el(
    'div',
    { kelas: 'top-pick-lomba' },
    el(
      'div',
      { kelas: 'kartu-kepala' },
      el('h3', { kelas: 'sub-judul', teks: '★ 2 Top Pick Terkunci & Strategi Eksekusi (Konsisten s.d. Target/SL)' }),
      el(
        'div',
        { kelas: 'form-baris' },
        el('span', { kelas: 'redup kecil', teks: `🔒 Acuan penutupan ${tglAcuan} — tidak berganti otomatis sebelum kena SL/TP atau kedaluwarsa 2 hari` }),
        el(
          'button',
          {
            type: 'button',
            kelas: 'tombol-mini',
            title: 'Ganti pilihan terkunci yang belum Anda beli dengan kandidat skor tertinggi dari candle penutupan terbaru',
            onclick: () => muatRencana(true, { revisi: true }),
          },
          '🔄 Revisi ke Top Pick Penutupan Terbaru',
        ),
      ),
    ),
    d.pasar.lemah
      ? el(
          'p',
          { kelas: 'catatan' },
          'Catatan: Karena IHSG sedang di bawah SMA 50, pada uji mundur posisi baru tidak dibuka. Bila tetap masuk pada 2 kandidat Relative Strength terkuat di bawah, gunakan maksimal 50% alokasi slot normal dan patuhi Stop Loss + Trailing Stop.',
        )
      : null,
    el(
      'div',
      { kelas: 'pilihan-grid' },
      picks.map((b, i) => {
        const st = b.strategiEksekusi ?? {};
        const ev = b.evaluasi ?? { status: 'menunggu', sisaHari: 2 };
        const hargaTampil = ev.hargaKini ?? b.harga;
        const lot = lotDariDana(d.pasar.lemah ? alokasi * 0.5 : alokasi, b.harga, biayaBeli);
        const statusTeks =
          ev.status === 'aktif'
            ? `✓ Aktif · Hari ke-${ev.hariDitahan}${ev.sudahTp1 ? ' (Sudah TP1 / Stop di BEP)' : ''}`
            : `⏳ Menunggu Area Beli (sisa ${ev.sisaHari ?? 2} hari bursa)`;
        const statusSub =
          ev.status === 'aktif'
            ? `Masuk ${harga(ev.hargaMasuk)} (${ev.tanggalMasuk}) · Hasil ${pct(ev.hasilBerjalanPct)} · Stop kini ${harga(Math.round(ev.stopKini))}`
            : `Dikunci dari penutupan ${b.tanggalKeputusan ?? '–'} · acuan ${harga(b.harga)}`;
        return el(
          'article',
          { kelas: 'kartu-saham' },
          el(
            'div',
            { kelas: 'kartu-saham-kepala' },
            el('span', { kelas: 'chip-status st-kandidat', teks: `#${i + 1} Top Pick` }),
            el('button', { type: 'button', kelas: 'kode-besar', title: 'Buka grafik', onclick: () => bukaGrafik(b.id) }, b.kode),
            el('span', { kelas: `chip-status ${ev.status === 'aktif' ? 'st-kandidat' : 'st-pantau'}`, teks: ev.status === 'aktif' ? '🔒 Posisi Aktif' : `🔒 Dikunci ${b.tanggalKeputusan ?? ''}` }),
            chipSetup(b.setup),
            el('span', { kelas: 'spasi' }),
            batangSkor(b.skor),
          ),
          el('div', { kelas: 'redup kecil nama-saham', teks: `${b.nama} · ${st.gaya ?? 'Tahan & Trailing 3 ATR'} (WR ${st.winRateHistoris ?? '28,1%'} · PF ${st.pfHistoris ?? '1,18'})` }),
          el(
            'div',
            { kelas: 'harga-baris' },
            el('b', { teks: harga(hargaTampil) }),
            el('span', { kelas: kelasArah(b.ubah1h), teks: persen(b.ubah1h) }),
            hargaTampil !== b.harga ? el('small', { kelas: 'redup', teks: `acuan rencana ${harga(b.harga)}` }) : null,
            spark(b.spark, 90, 22),
          ),
          ev.peringatan ? el('div', { kelas: 'peringatan baik', role: 'status', teks: `🔔 ${ev.peringatan}` }) : null,
          el(
            'div',
            { kelas: 'rencana' },
            baris('Status rencana', statusTeks, statusSub, ev.status === 'aktif' ? kelasNilai(ev.hasilBerjalanPct) : ''),
            baris('Area beli (terkunci)', `${harga(b.areaBeli[0])}–${harga(b.areaBeli[1])}`, 'jangan kejar bila gap >3%'),
            baris('Stop loss awal', harga(b.sl), pct(-b.risikoPct), 'turun'),
            b.tp1ScaleOut ? baris('TP1 Scale-Out (50%)', harga(b.tp1ScaleOut), `jual 50% & geser stop ke BEP ${harga(b.hargaBe)}`, 'naik') : null,
            baris('Trailing stop', st.jarakTrailing ? `Tertinggi − ${harga(st.jarakTrailing)}` : 'Tertinggi − 3 ATR', '3 ATR di bawah puncak sejak beli (tidak pernah turun)'),
            baris('Acuan target', `${harga(b.tp1 ?? b.tp1ScaleOut)} / ${harga(b.tp2)}`, `${pct(b.potensiPct)} / ${pct(((b.tp2 - b.harga) / b.harga) * 100)}`, 'naik'),
            baris('Ukuran disarankan', lot > 0 ? `${fmtAngka(lot, 0)} lot` : '< 1 lot', d.pasar.lemah ? 'porsi defensif (50% slot)' : 'porsi penuh slot'),
          ),
          el(
            'div',
            { kelas: 'kapan-jual' },
            el('div', { kelas: 'kapan-jual-judul', teks: 'Langkah Eksekusi Harian' }),
            el('ol', {}, (st.langkah ?? []).map((l) => el('li', { teks: l }))),
          ),
          el(
            'div',
            { kelas: 'form-baris' },
            el('button', { type: 'button', kelas: 'tombol-mini', onclick: () => catatBeli(b, lot) }, '+ Catat beli'),
            el('button', { type: 'button', kelas: 'tombol-mini', onclick: () => bukaGrafik(b.id) }, 'Grafik'),
            el('button', { type: 'button', kelas: 'tombol-mini', onclick: (e) => tambahPantau(b.kode, e.currentTarget) }, '+ Pantau'),
            el(
              'button',
              {
                type: 'button',
                kelas: 'tombol-mini',
                title: `Ganti ${b.kode} dengan kandidat terkuat berikutnya dari penutupan terbaru`,
                onclick: () => muatRencana(false, { revisi: true, kodeRevisi: b.kode }),
              },
              '🔄 Ganti Pilihan',
            ),
          ),
        );
      }),
    ),
    kandidatBaru.length
      ? el(
          'div',
          { kelas: 'kandidat-terbaru-box', style: 'margin-top:0.85rem;padding:0.75rem 1rem;border:1px dashed var(--garis);border-radius:10px;background:var(--latar-2)' },
          el(
            'div',
            { kelas: 'kartu-kepala', style: 'margin-bottom:0.5rem' },
            el('b', { teks: `✨ Kandidat Cadangan Penutupan Terbaru (${tglAcuan})` }),
            el('span', { kelas: 'redup kecil', teks: 'Kandidat skor tertinggi berikutnya di luar 2 Top Pick terkunci di atas' }),
          ),
          tabel({
            kolom: [
              { kunci: 'kode', label: 'Saham', tampil: (r) => el('span', {}, el('button', { type: 'button', kelas: 'tautan-kode', onclick: () => bukaGrafik(r.id) }, r.kode), ' ', el('small', { kelas: 'redup', teks: r.nama })) },
              { kunci: 'skor', label: 'Skor', kelas: 'angka', tampil: (r) => batangSkor(r.skor) },
              { kunci: 'setup', label: 'Setup', tampil: (r) => chipSetup(r.setup) },
              { kunci: 'harga', label: 'Penutupan', kelas: 'angka', tampil: (r) => el('span', {}, harga(r.harga), ' ', el('small', { kelas: kelasArah(r.ubah1h), teks: persen(r.ubah1h) })) },
              { kunci: 'area', label: 'Area Beli', kelas: 'angka', tampil: (r) => (r.areaBeli ? `${harga(r.areaBeli[0])}–${harga(r.areaBeli[1])}` : '–') },
              { kunci: 'sl', label: 'Stop Loss', kelas: 'angka', tampil: (r) => el('span', { kelas: 'turun', teks: `${harga(r.sl)} (${pct(-r.risikoPct)})` }) },
              { kunci: 'tp', label: 'TP1 / TP2', kelas: 'angka', tampil: (r) => el('span', { kelas: 'naik', teks: `${harga(r.tp1ScaleOut ?? r.tp1)} / ${harga(r.tp2)}` }) },
              {
                kunci: 'aksi',
                label: '',
                tampil: (r) => {
                  const lot = lotDariDana(d.pasar.lemah ? alokasi * 0.5 : alokasi, r.harga, biayaBeli);
                  return el('button', { type: 'button', kelas: 'tombol-mini', onclick: () => catatBeli(r, lot) }, '+ Catat beli');
                },
              },
            ],
            baris: kandidatBaru,
            urut: {},
          }),
        )
      : null,
    rw?.daftar?.length
      ? el(
          'details',
          { kelas: 'rincian-minggu' },
          el(
            'summary',
            {
              teks: `Riwayat Top Pick Terkunci (${rw.selesai} selesai${rw.winRate != null ? ` · WR ${fmtAngka(rw.winRate * 100, 0)}%` : ''}${rw.kedaluwarsa ? ` · ${rw.kedaluwarsa} kedaluwarsa` : ''}${rw.direvisi ? ` · ${rw.direvisi} direvisi` : ''})`,
            },
          ),
          tabel({
            kolom: [
              { kunci: 'kode', label: 'Saham', tampil: (r) => el('b', { teks: r.kode }) },
              { kunci: 'putus', label: 'Dikunci', tampil: (r) => r.tanggalKeputusan ?? '–' },
              { kunci: 'status', label: 'Akhir', tampil: (r) => `${r.status} (${ALASAN[r.alasan] ?? r.alasan ?? '–'})` },
              { kunci: 'masuk', label: 'Masuk', kelas: 'angka', tampil: (r) => (r.hargaMasuk ? `${harga(r.hargaMasuk)} (${r.tanggalMasuk})` : '–') },
              { kunci: 'keluar', label: 'Keluar', kelas: 'angka', tampil: (r) => (r.hargaKeluar ? `${harga(r.hargaKeluar)} (${r.tanggalKeluar})` : r.tanggalKeluar ?? '–') },
              { kunci: 'hasil', label: 'Hasil', kelas: 'angka', tampil: (r) => (r.hasilPct == null ? '–' : el('span', { kelas: kelasNilai(r.hasilPct), teks: pct(r.hasilPct) })) },
            ],
            baris: rw.daftar,
            urut: {},
          }),
        )
      : null,
  );
}

function kartuPilihan(d) {
  const pf = d.portofolio;
  const modal = pf.modal;
  // Sama dengan uji harian: jatah per posisi = nilai portofolio ÷ jumlah slot, tetapi tidak melebihi kas.
  const slotKosong = Math.max(0, keadaan.slot - pf.posisi.length);
  const alokasi = modal != null && slotKosong > 0 ? Math.max(0, Math.min(pf.ekuitas / keadaan.slot, pf.kas)) : 0;
  const isian = el(
    'div',
    { kelas: 'form-baris modal-baris' },
    el('span', { kelas: 'isian-sebaris' }, 'Modal lomba ', el('b', { teks: modal != null ? rp(modal) : 'belum diisi' })),
    el(
      'label',
      { kelas: 'isian-sebaris' },
      'dibagi ke',
      el('input', {
        type: 'number',
        min: 1,
        max: 10,
        value: String(keadaan.slot),
        onchange: (e) => {
          keadaan.slot = Math.min(10, Math.max(1, Math.round(+e.target.value) || 5));
          simpanLokal.tulis('pp:lomba-slot', keadaan.slot);
          muatRencana();
        },
      }),
      'posisi',
    ),
    el('span', { kelas: 'redup kecil', teks: modal != null ? `≈ ${rp(alokasi)} per saham · slot kosong ${slotKosong} · kas ${rp(pf.kas)}` : 'isi modal lewat "Ubah ketentuan" untuk menghitung lot' }),
  );
  const kartu = d.pilihan.map((b) => kartuSaham(b, alokasi, d));
  return el(
    'section',
    { kelas: 'kartu' },
    el('div', { kelas: 'kartu-kepala' }, el('h2', { teks: `★ Pilihan pekan ini (${d.pilihan.length})` }), el('span', { kelas: 'redup kecil', teks: 'klik kode untuk grafik + S/R channel' })),
    isian,
    kartuTopPickHarian(d, alokasi),
    d.pilihan.length ? el('h3', { kelas: 'sub-judul', teks: `Semua Pilihan Status Beli (${d.pilihan.length})` }) : null,
    kartu.length
      ? el('div', { kelas: 'pilihan-grid' }, kartu)
      : el('p', { kelas: 'kosong', teks: d.pasar.lemah ? 'Pasar belum mendukung posisi baru penuh. Gunakan 2 Top Pick Defensif di atas bila ingin trading terbatas, atau tahan kas sampai IHSG kembali di atas SMA 50.' : 'Tidak ada saham yang memenuhi semua syarat "Pilihan" pekan ini. Lihat yang berstatus Pantau di tabel di bawah.' }),
    el('p', {
      kelas: 'catatan',
      teks:
        'Area beli = rentang harga masuk yang wajar di sesi berikutnya (jangan kejar bila dibuka jauh di atasnya). Posisi baru hanya saat pasar mendukung. ' +
        (d.gaya.dipakai === 'mingguan' ? 'Gaya mingguan: isi slot di awal pekan bursa. ' : 'Gaya tahan: slot kosong boleh diisi pada hari bursa mana saja. ') +
        'Stop loss sedikit di bawah support/kanal terdekat. Target hanya acuan: jangan jual di target, biarkan stop yang ikut naik mengunci untung (lihat "Aturan tahan & jual"). Harga sudah dibulatkan ke fraksi BEI.',
    }),
  );
}

function kartuSaham(b, alokasi, d) {
  const biayaBeli = d.portofolio.biayaBeli ?? 0;
  const biayaJual = d.portofolio.biayaJual ?? 0;
  const lot = lotDariDana(alokasi, b.harga, biayaBeli);
  const nilaiBeli = lot * 100 * b.harga * (1 + biayaBeli);
  const risiko = nilaiBeli - lot * 100 * b.sl * (1 - biayaJual);
  const tombolAlert = el('button', { type: 'button', kelas: 'tombol-mini', onclick: (e) => pasangAlert(b, e.currentTarget) }, 'Alert SL/TP');
  const baris = (label, nilai, sub, kelas) => el('div', { kelas: 'rencana-baris' }, el('span', { kelas: 'redup', teks: label }), el('b', { kelas, teks: nilai }), sub ? el('small', { kelas: 'redup', teks: sub }) : el('small'));
  return el(
    'article',
    { kelas: 'kartu-saham' },
    el(
      'div',
      { kelas: 'kartu-saham-kepala' },
      el('button', { type: 'button', kelas: 'kode-besar', title: 'Buka grafik', onclick: () => bukaGrafik(b.id) }, b.kode),
      chipSetup(b.setup),
      el('span', { kelas: 'spasi' }),
      batangSkor(b.skor),
    ),
    el('div', { kelas: 'redup kecil nama-saham', teks: b.nama }),
    el('div', { kelas: 'harga-baris' }, el('b', { teks: harga(b.harga) }), el('span', { kelas: kelasArah(b.ubah1h), teks: persen(b.ubah1h) }), spark(b.spark, 90, 22)),
    el(
      'div',
      { kelas: 'rencana' },
      baris('Area beli', `${harga(b.areaBeli[0])}–${harga(b.areaBeli[1])}`, ''),
      baris('Stop loss', harga(b.sl), pct(-b.risikoPct), 'turun'),
      b.tp1ScaleOut ? baris('TP1 Scale-Out (50%)', harga(b.tp1ScaleOut), `geser SL ke BEP ${harga(b.hargaBe)}`, 'naik') : null,
      baris('Target 1', harga(b.tp1), pct(b.potensiPct), 'naik'),
      baris('Target 2', harga(b.tp2), pct(((b.tp2 - b.harga) / b.harga) * 100), 'naik'),
      baris('Risk/reward', `1 : ${fmtAngka(b.rr, 1)}`, `ATR ${fmtAngka(b.atrPct, 1)}%/hari`),
      baris('Ukuran', lot > 0 ? `${fmtAngka(lot, 0)} lot` : '< 1 lot', lot > 0 ? `${rp(nilaiBeli)} termasuk biaya · risiko di SL ≈ ${rp(risiko)}` : 'kas atau slot per posisi tidak cukup'),
    ),
    kapanJual(b, d),
    el('div', { kelas: 'sinyal-daftar' }, b.sinyal.filter((s) => s.bobot > 0).slice(0, 4).map(chipSinyal)),
    el(
      'div',
      { kelas: 'form-baris' },
      el('button', { type: 'button', kelas: 'tombol-mini', onclick: () => catatBeli(b, lot) }, '+ Catat beli'),
      el('button', { type: 'button', kelas: 'tombol-mini', onclick: () => bukaGrafik(b.id) }, 'Grafik'),
      tombolAlert,
      el('button', { type: 'button', kelas: 'tombol-mini', onclick: (e) => tambahPantau(b.kode, e.currentTarget) }, '+ Pantau'),
    ),
  );
}

// Aturan jual dengan angka dan tanggal konkret, dengan anggapan dibeli di sesi berikutnya.
function kapanJual(b, d) {
  const a = aturanDipakai(d);
  const j = b.jadwal?.[d.gaya.dipakai];
  if (!j) return null;
  const butir = (label, isi) => el('li', {}, el('b', { teks: label }), ' ', isi);
  const isi = a.jualAkhirPekan
    ? [
        butir('Stop:', `jual bila harga menyentuh ${harga(b.sl)}.`),
        butir(
          j.wajibJualAkhirLomba ? `Akhir lomba ${tgl(j.hariJual)}:` : `Jumat ±${tgl(j.hariJual)}:`,
          j.wajibJualAkhirLomba
            ? 'wajib jual sebelum penutupan hari terakhir lomba agar masuk ke Realized Value (saldo kas).'
            : 'jual di penutupan hari bursa terakhir pekan, lalu beli pilihan baru Senin.',
        ),
      ]
    : [
        butir('Stop awal:', `jual bila harga menyentuh ${harga(b.sl)}.`),
        a.tp1ScaleOutAtr && b.tp1ScaleOut
          ? butir('TP1 Scale-Out (50%):', `jual separuh posisi di ${harga(b.tp1ScaleOut)}, lalu naikkan stop sisa 50% posisi ke harga modal/BEP ${harga(b.hargaBe)}.`)
          : null,
        butir('Stop ikut naik:', `jaga stop ${a.jarakTrailingAtr} ATR (≈ ${harga(j.jarakTrailing)}) di bawah harga tertinggi sejak beli; jangan pernah diturunkan.`),
        butir(`Hari ke-${a.cekHari} (±${tgl(j.hariCek)}):`, 'bila penutupan masih di bawah harga beli → jual besok pagi.'),
        j.wajibJualAkhirLomba
          ? butir(`Batas akhir lomba (${tgl(j.hariBatas)}):`, 'WAJIB jual (cash out) seluruh posisi paling lambat hari terakhir babak penyisihan karena skor dihitung dari Realized Value (saldo kas).')
          : butir(`Batas ±${tgl(j.hariBatas)}:`, `${a.maksHari} hari bursa → jual, putar modal ke pilihan baru.`),
      ].filter(Boolean);
  return el('div', { kelas: 'kapan-jual' }, el('div', { kelas: 'kapan-jual-judul', teks: `Kapan jual · ${a.nama}` }), el('ol', {}, isi));
}

// --- aturan tahan & jual + buktinya dari uji harian -------------------------------------------------

// Riset 5 tahun Kompas100 (Sep 2026, data harian Yahoo; lihat README): hasil majemuk 4 × 52 minggu
// Jul 2022 – Sep 2026, masuk hanya saat IHSG > SMA 50, biaya 0,4% pulang-pergi. Dasar pilihan otomatis.
const RISET_4_TAHUN = [
  [3, 0.555, 0.002],
  [4, 0.189, -0.171],
  [5, 0, -0.062], // tahan: −0,02% ≈ 0
  [6, 0.021, 0.027],
  [7, -0.254, 0.235],
  [8, -0.322, 0.267],
  [10, -0.267, 0.4],
];

function aturanGaya(a, pasarLemah) {
  const masuk = ['Masuk hanya saat pasar mendukung', `buka posisi baru hanya bila IHSG ditutup di atas SMA 50 (sekarang: ${pasarLemah ? '✗ tidak — tahan kas, kelola posisi yang ada saja' : '✓ ya'}).`];
  const jangan = ['Jangan jual hanya karena diam 2–5 hari', 'di semua uji, jual cepat saat harga belum bergerak selalu memperburuk hasil: memotong saham yang belum sempat naik dan menambah biaya.'];
  const target = ['Target hanya acuan', 'jual di target 1 menurunkan hasil karena memotong saham yang sedang lari.'];
  if (a.jualAkhirPekan)
    return [
      masuk,
      ['Beli Senin', 'isi semua slot dengan pilihan teratas di pembukaan Senin (keputusan dari penutupan Jumat).'],
      ['Stop loss', 'jual segera bila harga menyentuh stop loss di kartu pilihan.'],
      ['Jual Jumat', 'yang tidak kena stop dijual di penutupan hari bursa terakhir pekan — untung atau rugi — lalu ulang dari awal Senin. Lama tahan maksimal 5 hari bursa.'],
      jangan,
      target,
    ];
  return [
    [masuk[0], `${masuk[1]} Slot kosong boleh diisi hari apa saja dengan pilihan teratas.`],
    ['Stop loss', 'jual segera bila harga menyentuh stop. Stop awal = stop loss di kartu pilihan.'],
    ['Stop ikut naik (kunci untung)', `stop = harga tertinggi sejak beli − ${a.jarakTrailingAtr} ATR, dan tidak pernah diturunkan. Inilah cara keluar dari saham yang sudah naik — bukan target.`],
    ['Beri waktu ± 2 minggu', `pada hari bursa ke-${a.cekHari} (termasuk hari beli), bila penutupan masih di bawah harga beli → jual besok pagi dan ganti dengan pilihan baru. Bila sudah di atas harga beli, cek ini lolos dan posisi dibiarkan jalan.`],
    ['Batas lama tahan', `setelah ${a.maksHari} hari bursa (± 6 minggu) jual walau masih untung, lalu putar modalnya.`],
    jangan,
    target,
  ];
}

function kartuAturan(d) {
  const g = d.gaya;
  const a = aturanDipakai(d);
  const n = keadaan.slot;
  const pilihGaya = (v) => {
    keadaan.gaya = v;
    simpanLokal.tulis('pp:lomba-gaya', v);
    muatRencana();
  };
  const segmen = el(
    'div',
    { kelas: 'chip-preset', role: 'group', 'aria-label': 'Gaya tahan' },
    [
      ['otomatis', `Otomatis (${n} posisi → ${g.aturan[n <= g.batasPosisiTahan ? 'tahan' : 'mingguan'].nama})`],
      ['scaleout', g.aturan.scaleout.nama],
      ['tahan', g.aturan.tahan.nama],
      ['mingguan', g.aturan.mingguan.nama],
    ].map(([v, label]) => el('button', { type: 'button', 'aria-pressed': String(keadaan.gaya === v), onclick: () => pilihGaya(v) }, label)),
  );
  const baris = (label, h, dipakai) =>
    el(
      'tr',
      { 'aria-selected': dipakai ? 'true' : null },
      el('th', { scope: 'row' }, label, dipakai ? el('small', { kelas: 'naik', teks: ' ← dipakai' }) : null),
      el('td', { kelas: `angka ${kelasNilai(h.hasil)}`, teks: pctRasio(h.hasil) }),
      el('td', { kelas: 'angka turun', teks: h.turunTerdalam == null ? '–' : pctRasio(h.turunTerdalam) }),
      el('td', { kelas: 'angka', teks: h.jumlahTransaksi ?? '–' }),
      el('td', { kelas: 'angka', teks: h.winRate == null ? '–' : `${fmtAngka(h.winRate * 100, 0)}%` }),
      el('td', { kelas: 'angka', teks: h.rataHari == null ? '–' : `${fmtAngka(h.rataHari, 1)} hari` }),
      el('td', {}, el('small', { kelas: 'redup', teks: h.alasan ? `keluar: ${Object.entries(h.alasan).map(([k, x]) => `${ALASAN[k] ?? k} ${x}`).join(' · ')}` : h.ket ?? '' })),
    );
  const us = d.ujiHarian.scaleout;
  const ut = d.ujiHarian.tahan;
  const um = d.ujiHarian.mingguan;
  const tabelUji = el(
    'div',
    { kelas: 'tabel-gulir' },
    el(
      'table',
      { kelas: 'tabel' },
      el('thead', {}, el('tr', {}, ['', 'Hasil', 'Turun terdalam', 'Transaksi', 'Untung', 'Rata-rata ditahan', 'Keterangan'].map((t) => el('th', { scope: 'col', teks: t })))),
      el(
        'tbody',
        {},
        us ? baris(`${g.aturan.scaleout.nama} (${n} posisi)`, us, g.dipakai === 'scaleout') : null,
        baris(`${g.aturan.tahan.nama} (${n} posisi)`, ut, g.dipakai === 'tahan'),
        baris(`${g.aturan.mingguan.nama} (${n} posisi)`, um, g.dipakai === 'mingguan'),
        baris('Semua saham daftar (beli Senin, jual Jumat)', { hasil: d.ujiMundur.ringkasan.majemukSemua, ket: 'pembanding pasar' }, false),
      ),
    ),
  );
  const tabelRiset = el(
    'div',
    { kelas: 'tabel-gulir' },
    el(
      'table',
      { kelas: 'tabel' },
      el('thead', {}, el('tr', {}, ['Jumlah posisi', g.aturan.tahan.nama, g.aturan.mingguan.nama, 'Lebih baik'].map((t) => el('th', { scope: 'col', teks: t })))),
      el(
        'tbody',
        {},
        RISET_4_TAHUN.map(([posisi, tahan, mingguan]) =>
          el(
            'tr',
            { 'aria-selected': posisi === n ? 'true' : null },
            el('th', { scope: 'row', teks: `${posisi} posisi${posisi === n ? ' ← kamu' : ''}` }),
            el('td', { kelas: `angka ${kelasNilai(tahan)}`, teks: pctRasio(tahan) }),
            el('td', { kelas: `angka ${kelasNilai(mingguan)}`, teks: pctRasio(mingguan) }),
            el('td', { teks: Math.abs(tahan - mingguan) < 0.02 ? 'seri' : tahan > mingguan ? g.aturan.tahan.nama : g.aturan.mingguan.nama }),
          ),
        ),
      ),
    ),
  );
  return el(
    'section',
    { kelas: 'kartu' },
    el('div', { kelas: 'kartu-kepala' }, el('h2', { teks: 'Aturan tahan & jual (lomba)' }), el('span', { kelas: 'redup kecil', teks: 'berlaku untuk tiap posisi, dinilai harian' })),
    segmen,
    el('p', { kelas: 'catatan', teks: 'Otomatis: modal dipusatkan (≤ 5 posisi) → biarkan pemenang lari; modal disebar (≥ 6 posisi) → putar tiap minggu. Lihat riset di bawah.' }),
    el('h3', { kelas: 'sub-judul', teks: `Gaya dipakai: ${a.nama}` }),
    el('ol', { kelas: 'aturan-daftar' }, aturanGaya(a, d.pasar.lemah).map(([judul, isi]) => el('li', {}, el('b', { teks: judul }), ' — ', isi))),
    el('h3', { kelas: 'sub-judul', teks: `Uji 52 minggu terakhir dengan ${n} posisi: ${tgl(ut.dari)} – ${tgl(ut.sampai)}` }),
    tabelUji,
    el('h3', { kelas: 'sub-judul', teks: 'Riset 4 tahun (Jul 2022 – Sep 2026): hasil majemuk menurut jumlah posisi' }),
    tabelRiset,
    el('p', {
      kelas: 'catatan',
      teks:
        'Kejujuran: pada tahun-tahun IHSG lemah (2022–2024) SEMUA gaya rugi, dan hasil per tahun berayun lebar — aturan keluar tidak menciptakan untung, ia hanya mengatur berapa lama modal bekerja. ' +
        'Riset memakai daftar Kompas100 sekarang untuk semua tahun (bias survivorship). Hasil lampau tidak menjamin pekan depan.',
    }),
  );
}

const bukaGrafik = (id) => window.dispatchEvent(new CustomEvent('pp:buka', { detail: { id } }));

async function pasangAlert(b, tombol) {
  try {
    await api('/api/alert', { method: 'POST', body: { id: b.id, kondisi: 'di_bawah', nilai: b.sl, catatan: 'Stop loss lomba' } });
    await api('/api/alert', { method: 'POST', body: { id: b.id, kondisi: 'di_atas', nilai: b.tp1, catatan: 'Target 1 lomba' } });
    window.dispatchEvent(new Event('pp:alert-baru'));
    tombol.textContent = '✓ Alert terpasang';
    tombol.disabled = true;
  } catch (e) {
    tombol.textContent = 'Gagal';
    tombol.title = e.message;
  }
}

async function tambahPantau(kode, tombol) {
  try {
    const r = await api('/api/watchlist', { method: 'POST', body: { pasar: 'idx', kode } });
    window.dispatchEvent(new CustomEvent('pp:watchlist', { detail: r }));
    tombol.textContent = '✓ Dipantau';
  } catch (e) {
    tombol.textContent = e.message.includes('Sudah') ? '✓ Sudah dipantau' : 'Gagal';
  }
}

// --- tabel semua saham -------------------------------------------------------------------

const FILTER = [
  ['semua', 'Semua'],
  ['sniper', '★ Sniper Pocket Pivot'],
  ['trend_rider', '★ 5-Jurnal Trend Rider'],
  ['macd_pullback', '★ MACD & Pullback'],
  ['bottom_reversal', '★ Bottom Reversal'],
  ['beli', '★ Pilihan'],
  ['pantau', '◆ Pantau'],
  ['hindari', '⚠ Hindari'],
  ['pocket_pivot', 'Pocket Pivot'],
  ['breakout', 'Breakout'],
  ['pullback', 'Pullback'],
  ['macd_turn', 'MACD Turn'],
  ['momentum', 'Momentum'],
  ['pantulan', 'Pantulan'],
];
const BOBOT_STATUS = { beli: 3, pantau: 2, netral: 1, hindari: 0 };

const KOLOM = [
  { kunci: 'kode', label: 'Saham', kelas: 'kol-nama', nilai: (b) => b.kode, tampil: (b) => el('span', { kelas: 'koin' }, el('span', {}, el('b', { teks: b.kode }), el('small', { teks: b.nama }))) },
  { kunci: 'status', label: 'Status', nilai: (b) => BOBOT_STATUS[b.status] * 1000 + b.skor, tampil: (b) => chipStatus(b.status) },
  { kunci: 'skor', label: 'Skor', nilai: (b) => b.skor, tampil: (b) => batangSkor(b.skor) },
  { kunci: 'setup', label: 'Setup', nilai: (b) => b.setup ?? '', tampil: (b) => chipSetup(b.setup) },
  { kunci: 'sinyal', label: 'Sinyal', kelas: 'kol-sinyal', tampil: (b) => el('span', { kelas: 'sinyal-daftar' }, (b.sinyal ?? []).slice(0, 3).map(chipSinyal)) },
  { kunci: 'harga', label: 'Harga', kelas: 'angka', nilai: (b) => b.harga, tampil: (b) => harga(b.harga) },
  { kunci: 'ubah1h', label: '1H', kelas: 'angka', nilai: (b) => b.ubah1h, tampil: (b) => el('span', { kelas: kelasArah(b.ubah1h), teks: persen(b.ubah1h, false) }) },
  { kunci: 'r5', label: '1Mg', kelas: 'angka', nilai: (b) => b.r5, tampil: (b) => el('span', { kelas: kelasArah(b.r5), teks: persen(b.r5, false) }) },
  { kunci: 'r20', label: '1B', kelas: 'angka', nilai: (b) => b.r20, tampil: (b) => el('span', { kelas: kelasArah(b.r20), teks: persen(b.r20, false) }) },
  { kunci: 'spark', label: '3 bulan', tampil: (b) => spark(b.spark) },
  { kunci: 'rsi', label: 'RSI', kelas: 'angka', nilai: (b) => b.rsi, tampil: (b) => (b.rsi == null ? '–' : fmtAngka(b.rsi, 0)) },
  { kunci: 'vsSma50', label: 'vs MA50', kelas: 'angka', nilai: (b) => b.vsSma50, tampil: (b) => el('span', { kelas: kelasArah(b.vsSma50), teks: persen(b.vsSma50, false) }) },
  { kunci: 'vsSma200', label: 'vs MA200', kelas: 'angka', nilai: (b) => b.vsSma200, tampil: (b) => el('span', { kelas: kelasArah(b.vsSma200), teks: persen(b.vsSma200, false) }) },
  { kunci: 'area', label: 'Area beli', kelas: 'angka', tampil: (b) => (b.areaBeli ? `${harga(b.areaBeli[0])}–${harga(b.areaBeli[1])}` : '–') },
  { kunci: 'sl', label: 'SL', kelas: 'angka', nilai: (b) => b.risikoPct, judul: 'Stop loss (jarak dari harga)', tampil: (b) => (b.sl ? el('span', {}, harga(b.sl), el('small', { kelas: 'redup', teks: ` ${pct(-b.risikoPct)}` })) : '–') },
  { kunci: 'tp1', label: 'Target 1', kelas: 'angka', nilai: (b) => b.potensiPct, tampil: (b) => (b.tp1 ? el('span', {}, harga(b.tp1), el('small', { kelas: 'redup', teks: ` ${pct(b.potensiPct)}` })) : '–') },
  { kunci: 'rr', label: 'R/R', kelas: 'angka', nilai: (b) => b.rr, tampil: (b) => (b.rr == null ? '–' : fmtAngka(b.rr, 1)) },
  { kunci: 'nilai20', label: 'Nilai trx', kelas: 'angka', judul: 'Rata-rata nilai transaksi harian 20 hari', nilai: (b) => b.nilai20, tampil: (b) => rp(b.nilai20) },
  {
    kunci: 'bobotIndeks',
    label: 'Bobot BEI',
    kelas: 'angka',
    judul: 'Bobot pada Indeks KOMPAS100 pasca evaluasi minor BEI (2 Nov 2026 – 29 Jan 2027) & Free Float',
    nilai: (b) => b.bobotIndeks,
    tampil: (b) =>
      b.bobotIndeks == null
        ? '–'
        : el(
            'span',
            { title: `Free Float ${fmtAngka((b.freeFloat ?? 0) * 100, 2)}% · Saham indeks: ${b.statusSahamIndeks ?? '-'} · Bobot: ${b.statusBobotIndeks ?? '-'}` },
            `${fmtAngka(b.bobotIndeks * 100, 2)}%`,
            b.statusBobotIndeks ? el('small', { kelas: b.statusBobotIndeks === 'Naik' ? 'naik' : b.statusBobotIndeks === 'Turun' ? 'turun' : 'redup', teks: b.statusBobotIndeks === 'Naik' ? ' ▲' : b.statusBobotIndeks === 'Turun' ? ' ▼' : '' }) : null,
          ),
  },
  { kunci: 'per', label: 'PER', kelas: 'angka', nilai: (b) => b.per, tampil: (b) => (b.per == null ? '–' : fmtAngka(b.per, 1) + '×') },
];

function kartuTabel(d) {
  const f = keadaan.filter;
  const cari = keadaan.cari.trim().toLowerCase();
  let baris = d.baris.filter(
    (b) =>
      (f === 'semua' ||
        b.status === f ||
        b.setup === f ||
        (Array.isArray(b.pendekatan) && b.pendekatan.includes(f))) &&
      (!cari || b.kode.toLowerCase().includes(cari) || b.nama.toLowerCase().includes(cari)),
  );
  baris = urutkan(baris, KOLOM, keadaan.urut);
  return el(
    'section',
    { kelas: 'kartu' },
    el('div', { kelas: 'kartu-kepala' }, el('h2', { teks: 'Semua saham di daftar' }), el('span', { kelas: 'redup kecil', teks: `${baris.length} dari ${d.baris.length} · klik baris untuk grafik` })),
    el(
      'div',
      { kelas: 'filter' },
      el(
        'div',
        { kelas: 'chip-preset', role: 'group', 'aria-label': 'Saring' },
        FILTER.map(([k, label]) =>
          el('button', { type: 'button', 'aria-pressed': String(f === k), onclick: () => ((keadaan.filter = k), simpanLokal.tulis('pp:lomba-filter', k), render()) }, label),
        ),
      ),
      el(
        'form',
        {
          kelas: 'cari-tabel-form',
          onsubmit: (e) => {
            e.preventDefault();
            clearTimeout(kartuTabel.t);
            render();
            const inp = $('#lomba input[type=search]');
            if (inp) {
              inp.focus();
              const p = inp.value.length;
              inp.setSelectionRange?.(p, p);
            }
          },
        },
        el('input', {
          type: 'search',
          placeholder: 'Cari kode/nama…',
          value: keadaan.cari,
          'aria-label': 'Cari saham',
          oninput: (e) => {
            keadaan.cari = e.target.value;
            clearTimeout(kartuTabel.t);
            kartuTabel.t = setTimeout(() => {
              render();
              const inp = $('#lomba input[type=search]');
              if (inp) {
                inp.focus();
                const p = inp.value.length;
                inp.setSelectionRange?.(p, p);
              }
            }, 250);
          },
        }),
        el('button', { type: 'submit', kelas: 'tombol-cari' }, 'Cari'),
      ),
    ),
    tabel({ kolom: KOLOM, baris, urut: keadaan.urut, onUrut: (k) => (gantiUrut(keadaan.urut, k), render()), onPilih: (b) => bukaGrafik(b.id) }),
  );
}

// --- uji mundur ----------------------------------------------------------------------------

function kartuUji(d) {
  const u = d.ujiMundur;
  const r = u.ringkasan;
  const rf = u.ringkasanFilter;
  const barisRingkas = (label, x) =>
    el(
      'tr',
      {},
      el('th', { scope: 'row', teks: label }),
      el('td', { kelas: `angka ${kelasNilai(x.majemukPilihan)}`, teks: pctRasio(x.majemukPilihan) }),
      el('td', { kelas: 'angka', teks: pctRasio(x.rataPilihan, 2) }),
      el('td', { kelas: 'angka', teks: `${x.mingguMasuk}/${x.jumlahMinggu}` }),
      el('td', { kelas: 'angka', teks: `${x.mingguUnggul}/${x.jumlahMinggu}` }),
      el('td', { kelas: 'angka', teks: x.winRate == null ? '–' : `${fmtAngka(x.winRate * 100, 0)}%` }),
      el('td', { kelas: 'angka', teks: `${x.kenaSl}/${x.jumlahTransaksi}` }),
      el('td', { kelas: 'angka turun', teks: pctRasio(x.turunTerdalam) }),
      el('td', { kelas: `angka ${x.dariPuncak < 0 ? 'turun' : ''}`, teks: x.dariPuncak < -0.0005 ? pctRasio(x.dariPuncak) : 'di puncak' }),
    );
  return el(
    'section',
    { kelas: 'kartu' },
    el('div', { kelas: 'kartu-kepala' }, el('h2', { teks: `Uji mundur: aturan yang sama pada ${r.jumlahMinggu} minggu terakhir` })),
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
            ['', 'Hasil majemuk', 'Rata-rata/minggu', 'Minggu masuk', 'Unggul dari rata-rata daftar', 'Transaksi untung', 'Kena SL', 'Turun terdalam', 'Sekarang dari puncak'].map((h) => el('th', { scope: 'col', teks: h })),
          ),
        ),
        el(
          'tbody',
          {},
          barisRingkas('Pilihan, selalu masuk', r),
          barisRingkas('Pilihan, hanya saat IHSG > SMA 50', rf),
          el('tr', {}, el('th', { scope: 'row', teks: 'Semua saham daftar (beli Senin, jual Jumat)' }), el('td', { kelas: `angka ${kelasNilai(r.majemukSemua)}`, teks: pctRasio(r.majemukSemua) }), el('td', { kelas: 'angka', teks: pctRasio(r.rataSemua, 2) }), el('td', { colspan: 7 })),
        ),
      ),
    ),
    el(
      'div',
      { kelas: 'grafik-bungkus' },
      el('div', { id: 'grafik-uji', kelas: 'grafik-uji' }),
      el(
        'div',
        { kelas: 'legenda-statis' },
        el('span', { kelas: 'kunci-garis s1' }), 'Pilihan, selalu masuk',
        el('span', { kelas: 'kunci-garis s2' }), 'Pilihan, hanya saat IHSG > SMA 50',
        el('span', { kelas: 'kunci-garis s3' }), `${aturanDipakai(d).nama} (harian, ${keadaan.slot} posisi)`,
        el('span', { kelas: 'kunci-garis n2' }), 'Semua saham daftar',
      ),
    ),
    el(
      'details',
      { kelas: 'rincian-minggu' },
      el('summary', { teks: 'Rincian per minggu' }),
      tabel({
        kolom: [
          { kunci: 'mulai', label: 'Pekan', tampil: (m) => tgl(m.mulai) },
          { kunci: 'pasar', label: 'IHSG > SMA 50', tampil: (m) => (m.pasarKuat ? '✓ ya' : '✗ tidak') },
          { kunci: 'n', label: 'Pilihan', kelas: 'angka', tampil: (m) => String(m.jumlahPilihan) },
          { kunci: 'rp', label: 'Rata-rata pilihan', kelas: 'angka', tampil: (m) => el('span', { kelas: kelasNilai(m.rataPilihan), teks: m.jumlahPilihan ? pctRasio(m.rataPilihan, 2) : '–' }) },
          { kunci: 'rs', label: 'Rata-rata daftar', kelas: 'angka', tampil: (m) => el('span', { kelas: kelasNilai(m.rataSemua), teks: pctRasio(m.rataSemua, 2) }) },
          { kunci: 'kode', label: 'Saham (hasil)', kelas: 'kol-sinyal', tampil: (m) => el('span', { kelas: 'sinyal-daftar' }, m.transaksi.map((t) => el('span', { kelas: `chip-sinyal ${t.hasil > 0 ? 'plus' : 'minus'}`, title: t.alasan === 'sl' ? 'kena stop loss' : 'ditahan sampai Jumat', teks: `${t.kode} ${pctRasio(t.hasil)}${t.alasan === 'sl' ? ' SL' : ''}` }))) },
        ],
        baris: [...u.minggu].reverse(),
        urut: {},
      }),
    ),
    el('p', {
      kelas: 'catatan',
      teks:
        'Cara uji: tiap Jumat aturan dijalankan hanya dengan data sampai Jumat itu, lalu maks. 10 pilihan dibeli di harga pembukaan Senin, dijual di stop loss bila tersentuh atau di penutupan Jumat; biaya 0,4% pulang-pergi. ' +
        'Keterbatasan: daftar saham yang dipakai adalah daftar sekarang untuk semua minggu (saham yang dulu keluar-masuk indeks tidak ikut dihitung), dan hasil masa lalu tidak menjamin minggu depan.',
    }),
  );
}

function grafikUjiMundur(d) {
  const wadah = $('#grafik-uji');
  if (!wadah) return;
  const g = LC.createChart(wadah, {
    autoSize: true,
    layout: { background: { type: 'solid', color: token('--permukaan') }, textColor: token('--teks-2'), fontSize: 11, attributionLogo: false },
    grid: { vertLines: { visible: false }, horzLines: { color: token('--grid') } },
    rightPriceScale: { borderVisible: false },
    timeScale: { borderVisible: false },
    localization: { locale: 'id-ID' },
  });
  grafikUji = g;
  const fmt = { type: 'custom', formatter: (v) => pct(v, 0), minMove: 0.1 };
  const garis = (warna) => g.addSeries(LC.LineSeries, { color: token(warna), lineWidth: 2, priceLineVisible: false, lastValueVisible: true, priceFormat: fmt });
  const kumulatif = (ambil) => {
    let x = 1;
    return d.ujiMundur.minggu.map((m) => ((x *= 1 + ambil(m)), { time: m.mulai, value: (x - 1) * 100 }));
  };
  garis('--s1').setData(kumulatif((m) => m.rataPilihan));
  garis('--s2').setData(kumulatif((m) => (m.pasarKuat === false ? 0 : m.rataPilihan)));
  garis('--s3').setData(d.ujiHarian[d.gaya.dipakai].kurva.map((x) => ({ time: x.tanggal, value: x.nilai * 100 })));
  const semua = garis('--teks-2');
  semua.setData(kumulatif((m) => m.rataSemua ?? 0));
  semua.createPriceLine({ price: 0, color: token('--teks-3'), lineWidth: 1, lineStyle: LC.LineStyle.Dashed, axisLabelVisible: false });
  g.timeScale().fitContent();
}

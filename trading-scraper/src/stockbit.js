// Klien API Stockbit (exodus.stockbit.com) memakai token sesi pengguna sendiri dari data/rahasia.json.
// Hanya permintaan BACA (GET) data pasar — tidak ada fungsi order, saldo, atau ubah akun.
//
// Access token berlaku 24 jam, refresh token 7 hari. Token diperbarui otomatis lewat
// POST /login/refresh (cara yang sama dengan web Stockbit); refresh token ikut berganti tiap pembaruan.

import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const AKAR = join(dirname(fileURLToPath(import.meta.url)), '..');
export const BERKAS_TOKEN = join(AKAR, 'data', 'rahasia.json');
const API = 'https://exodus.stockbit.com';
const HEADER_DASAR = {
  Accept: 'application/json',
  Origin: 'https://stockbit.com',
  Referer: 'https://stockbit.com/',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128 Safari/537.36',
};

export class GalatSesi extends Error {}

// Isi (payload) JWT — hanya dibaca, tanda tangannya tidak diperiksa.
export function isiJwt(token) {
  try {
    return JSON.parse(Buffer.from(String(token).split('.')[1], 'base64url').toString());
  } catch {
    return null;
  }
}

// Perlu diperbarui bila access token tinggal < 30 menit (atau tidak terbaca).
export function perluRefresh(accessToken, kini = Date.now()) {
  const exp = isiJwt(accessToken)?.exp;
  return !exp || exp * 1000 - kini < 30 * 60_000;
}

async function bacaBerkas() {
  let isi;
  try {
    isi = JSON.parse(await readFile(BERKAS_TOKEN, 'utf8'));
  } catch {
    throw new GalatSesi('Token Stockbit belum disimpan di data/rahasia.json');
  }
  const s = isi.stockbit;
  if (!s?.accessToken || s.accessToken.startsWith('TEMPEL')) throw new GalatSesi('Token Stockbit belum diisi di data/rahasia.json');
  return isi;
}

async function tulisBerkas(isi) {
  await mkdir(dirname(BERKAS_TOKEN), { recursive: true });
  const sementara = BERKAS_TOKEN + '.tmp';
  await writeFile(sementara, JSON.stringify(isi, null, 2) + '\n');
  await rename(sementara, BERKAS_TOKEN);
}

let janjiRefresh = null; // satu pembaruan pada satu waktu

async function refresh() {
  janjiRefresh ??= (async () => {
    const isi = await bacaBerkas();
    const s = isi.stockbit;
    const exp = isiJwt(s.refreshToken)?.exp;
    if (!s.refreshToken || !exp || exp * 1000 < Date.now()) {
      throw new GalatSesi('Refresh token Stockbit habis — login ulang di stockbit.com lalu simpan cookie baru');
    }
    const res = await fetch(`${API}/login/refresh`, {
      method: 'POST',
      headers: { ...HEADER_DASAR, Authorization: `Bearer ${s.refreshToken}` },
      signal: AbortSignal.timeout(20000),
    });
    const j = await res.json().catch(() => ({}));
    const baru = j?.data;
    if (!res.ok || !baru?.access?.token) {
      throw new GalatSesi(`Gagal memperbarui token Stockbit (HTTP ${res.status}) — sesi mungkin dipakai/diperbarui di tempat lain; login ulang lalu simpan cookie baru`);
    }
    isi.stockbit = {
      accessToken: baru.access.token,
      accessExpiredAt: baru.access.expired_at ?? null,
      refreshToken: baru.refresh?.token ?? s.refreshToken,
      refreshExpiredAt: baru.refresh?.expired_at ?? s.refreshExpiredAt ?? null,
      diperbarui: new Date().toISOString(),
    };
    await tulisBerkas(isi);
    return isi.stockbit.accessToken;
  })().finally(() => (janjiRefresh = null));
  return janjiRefresh;
}

async function tokenAkses({ paksa = false } = {}) {
  const { stockbit: s } = await bacaBerkas();
  return !paksa && !perluRefresh(s.accessToken) ? s.accessToken : refresh();
}

// GET data; 401 → perbarui token sekali lalu ulangi; 429 → tunggu lalu ulangi.
export async function ambil(jalur, params = {}) {
  const url = `${API}${jalur}?${new URLSearchParams(params)}`;
  let token = await tokenAkses();
  for (let coba = 0; coba < 4; coba++) {
    const res = await fetch(url, { headers: { ...HEADER_DASAR, Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20000) });
    if (res.status === 401 && coba === 0) {
      token = await tokenAkses({ paksa: true });
      continue;
    }
    if (res.status === 429 || res.status >= 500) {
      await new Promise((r) => setTimeout(r, 3000 * (coba + 1)));
      continue;
    }
    if (res.status === 401) throw new GalatSesi('Sesi Stockbit ditolak (401) — login ulang lalu simpan cookie baru');
    const j = await res.json().catch(() => null);
    if (!res.ok || !j) throw new Error(`Stockbit HTTP ${res.status} untuk ${jalur}`);
    return j;
  }
  throw new Error(`Stockbit tidak merespons untuk ${jalur} (terlalu banyak permintaan / galat server)`);
}

// Bandar Detector satu saham. Tanpa dari/sampai = hari bursa terakhir.
export async function bandarDetector(kode, { dari, sampai } = {}) {
  const params = {
    transaction_type: 'TRANSACTION_TYPE_NET',
    market_board: 'MARKET_BOARD_REGULER',
    investor_type: 'INVESTOR_TYPE_ALL',
    limit: 25,
    ...(dari && sampai ? { from: dari, to: sampai } : {}),
  };
  const j = await ambil(`/marketdetectors/${encodeURIComponent(kode)}`, params);
  return j.data;
}

// Ringkas status token untuk dasbor (tanpa isi token).
export async function statusSesi() {
  try {
    const { stockbit: s } = await bacaBerkas();
    const a = isiJwt(s.accessToken);
    const r = isiJwt(s.refreshToken);
    const kini = Date.now();
    return {
      ada: true,
      aksesSampai: a?.exp ? a.exp * 1000 : null,
      refreshSampai: r?.exp ? r.exp * 1000 : null,
      aktif: (a?.exp ?? 0) * 1000 > kini || (r?.exp ?? 0) * 1000 > kini,
      diperbarui: s.diperbarui ?? null,
    };
  } catch (e) {
    return { ada: false, aktif: false, galat: e.message };
  }
}

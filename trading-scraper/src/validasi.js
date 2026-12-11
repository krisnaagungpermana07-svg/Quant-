export function tanggalKalender(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(v + 'T00:00:00Z');
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === v;
}

export function tanggalSah(v, kini = Date.now()) {
  const hariIni = new Date(kini + 7 * 3600 * 1000).toISOString().slice(0, 10);
  return tanggalKalender(v) && v <= hariIni;
}

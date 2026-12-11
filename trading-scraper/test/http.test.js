import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { tersimpan, latar } from '../src/http.js';

test('cache: permintaan bersamaan berbagi pengambilan dan nilai segar', async () => {
  let muat = 0;
  let selesai;
  const tunggu = new Promise((r) => { selesai = r; });
  const pemuat = async () => { muat++; await tunggu; return { harga: 100 }; };
  const a = tersimpan('test:serentak', 60, pemuat);
  const b = tersimpan('test:serentak', 60, pemuat);
  selesai();
  assert.deepEqual(await Promise.all([a, b]), [{ harga: 100 }, { harga: 100 }]);
  assert.equal(muat, 1);
  assert.deepEqual(await tersimpan('test:serentak', 60, pemuat), { harga: 100 });
  assert.equal(muat, 1);
});

test('cache: kegagalan setelah TTL tidak menyamar sebagai data segar; bisa pulih', async () => {
  await tersimpan('test:kedaluwarsa', -1, async () => ({ harga: 100 }));
  await assert.rejects(tersimpan('test:kedaluwarsa', 60, async () => { throw new Error('sumber putus'); }), /sumber putus/);
  assert.deepEqual(await tersimpan('test:kedaluwarsa', 60, async () => ({ harga: 110 })), { harga: 110 });
});

test('latar: data kedaluwarsa tidak dipakai selama menyegarkan atau setelah gagal', async () => {
  let selesai;
  assert.equal(latar('test:latar-lama', -1, async () => ({ oi: 100 })), undefined);
  await setImmediate();
  const tunggu = new Promise((r) => { selesai = r; });
  const gagal = async () => { await tunggu; throw new Error('sumber putus'); };
  assert.equal(latar('test:latar-lama', 60, gagal), undefined);
  assert.equal(latar('test:latar-lama', 60, gagal), undefined);
  selesai();
  await setImmediate();
  assert.equal(latar('test:latar-lama', 60, async () => ({ oi: 200 })), undefined);
});

test('latar: nilai segar tersedia setelah pemuatan selesai', async () => {
  assert.equal(latar('test:latar-segar', 60, async () => ({ oi: 100 })), undefined);
  await setImmediate();
  assert.deepEqual(latar('test:latar-segar', 60, async () => ({ oi: 200 })), { oi: 100 });
});

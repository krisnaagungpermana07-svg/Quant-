import { test } from 'node:test';
import assert from 'node:assert/strict';
import { terapkanFilterPasar } from '../src/lomba.js';
import { lotDariDana } from '../public/ukuran.js';
import { tanggalKalender, tanggalSah } from '../src/validasi.js';

test('filter pasar: kandidat teknis menjadi Pantau saat lemah, sama, atau data IHSG kosong', () => {
  const baris = [{ kode:'AAAA',status:'beli',skor:80,sinyal:[] },{kode:'BBBB',status:'hindari',skor:30}];
  for (const vs of [-1,0,null,NaN]) {
    const hasil = terapkanFilterPasar(baris,{ihsgVsSma50:vs});
    assert.equal(hasil[0].status,'pantau');
    assert.equal(hasil[0].ditundaPasar,true);
    assert.equal(hasil[0].sinyal[0].kode,'filter-pasar');
    assert.equal(hasil.filter(b=>b.status==='beli').length,0);
    assert.equal(hasil[1].status,'hindari');
  }
  assert.equal(baris[0].status,'beli','hasil teknis asal tidak dimutasi');
  assert.equal(terapkanFilterPasar(baris,{ihsgVsSma50:1})[0].status,'beli');
});

test('ukuran lot: biaya beli tidak membuat pembelian melebihi dana', () => {
  assert.equal(lotDariDana(100000,1000,0.0015),0,'satu lot ditambah biaya tidak cukup');
  assert.equal(lotDariDana(100150,1000,0.0015),1);
  for (const dana of [200000,20000000,100000000]) {
    const lot = lotDariDana(dana,5000,0.0015);
    assert.ok(lot*100*5000*1.0015<=dana);
    assert.ok((lot+1)*100*5000*1.0015>dana);
  }
  assert.equal(lotDariDana(0,1000,0.0015),0);
  assert.equal(lotDariDana(Infinity,1000,0.0015),0);
});

test('tanggal: tolak tanggal mustahil dan masa depan menurut hari WIB', () => {
  assert.equal(tanggalKalender('2026-02-30'),false);
  assert.equal(tanggalKalender('2026-02-29'),false);
  assert.equal(tanggalKalender('2024-02-29'),true);
  assert.equal(tanggalKalender('2026-13-01'),false);
  assert.equal(tanggalKalender(''),false);
  const kini=Date.parse('2026-10-11T18:00:00Z'); // sudah 12 Oktober di WIB
  assert.equal(tanggalSah('2026-10-12',kini),true);
  assert.equal(tanggalSah('2026-10-13',kini),false);
});

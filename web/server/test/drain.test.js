import test from 'node:test';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import { drained } from '../src/drain.js';

test('menunggu penyangga kosong tidak meninggalkan penyimak', async () => {
  const w = new Writable({ highWaterMark: 1, write: (c, e, cb) => setImmediate(cb) });
  const before = ['close', 'error', 'drain'].map((e) => w.listenerCount(e));
  for (let i = 0; i < 200; i++) if (!w.write('xx')) await drained(w);
  assert.deepEqual(['close', 'error', 'drain'].map((e) => w.listenerCount(e)), before);
});

test('penerima yang sudah atau sedang ditutup tidak ditunggu selamanya', async () => {
  const w = new Writable({ highWaterMark: 1, write() {} });
  w.write('xx');
  setTimeout(() => w.destroy(), 20);
  await drained(w);
  await drained(w);
  assert.equal(w.destroyed, true);
});

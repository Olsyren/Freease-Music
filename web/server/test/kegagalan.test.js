// Perilaku saat YouTube menolak: kegagalan diingat, jenisnya benar, dan tidak disimpan browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { _setResolverForTest, failureKind, proxy, resolve } from '../src/stream.js';

test('video yang gagal tidak dicoba ulang terus-menerus', async () => {
  let calls = 0;
  _setResolverForTest(async () => { calls++; throw new Error('ERROR: [youtube] x: Video unavailable. This video has been removed'); });
  for (let i = 0; i < 5; i++) await assert.rejects(resolve('MATIMATI001'), (e) => e.status === 404 && !e.blocked);
  assert.equal(calls, 1);
  await assert.rejects(resolve('MATIMATI001', true));
  assert.equal(calls, 2); // permintaan segar (diagnosa) tetap mencoba
});

test('jenis kegagalan YouTube dibedakan', () => {
  assert.equal(failureKind('Sign in to confirm you’re not a bot'), 'blocked');
  assert.equal(failureKind("Video unavailable. This content isn't available, try again later."), 'blocked');
  assert.equal(failureKind('Sign in to confirm your age. This video may be inappropriate for some users.'), 'gone');
  assert.equal(failureKind('Private video. Sign in if you have been granted access'), 'gone');
  assert.equal(failureKind('fetch failed'), 'error');
});

test('proxy: galat hulu tidak disimpan browser, putus sesaat dicoba lagi, 403 bersamaan ambil URL sekali', async (t) => {
  let mode = '500', hits = 0, calls = 0;
  const up = http.createServer((q, r) => {
    hits++;
    if (mode === 'putus' && hits === 1) return q.socket.destroy();
    if (mode === '403' && q.url === '/1') { r.writeHead(403); return r.end(); }
    r.writeHead(mode === '500' ? 500 : 200, { 'content-type': 'audio/webm' });
    r.end('isi');
  }).listen(0);
  await new Promise((f) => up.on('listening', f));
  const app = express();
  app.get('/:id', (q, r) => proxy(q.params.id, q, r).catch(() => r.status(502).end()));
  const s = app.listen(0);
  await new Promise((f) => s.on('listening', f));
  t.after(() => { up.close(); s.close(); up.closeAllConnections(); s.closeAllConnections(); });
  _setResolverForTest(async () => ({ url: `http://127.0.0.1:${up.address().port}/${++calls}`, mime: 'audio/webm', headers: {} }));
  const get = (id) => fetch(`http://127.0.0.1:${s.address().port}/${id}`);

  const bad = await get('AAAAAAAAAA1');
  assert.equal(bad.status, 500);
  assert.equal(bad.headers.get('cache-control'), 'no-store');

  mode = 'putus'; hits = 0;
  const ok = await get('AAAAAAAAAA2');
  assert.equal(ok.status, 200);
  assert.equal(await ok.text(), 'isi');
  assert.match(ok.headers.get('cache-control'), /max-age=3600/);

  mode = '403'; calls = 0;
  const both = await Promise.all([get('AAAAAAAAAA3'), get('AAAAAAAAAA3')]);
  assert.deepEqual(both.map((r) => r.status), [200, 200]);
  assert.equal(calls, 2); // sekali di awal, sekali sesudah kedaluwarsa (bukan dua kali)
});

test('server: alamat cacat tanpa jejak, aset hilang 404, rute aplikasi tetap jalan', async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'freease-'));
  writeFileSync(path.join(dir, 'index.html'), '<!doctype html>aplikasi');
  const port = 20000 + Math.floor(Math.random() * 20000);
  const p = spawn(process.execPath, ['src/server.js'], { cwd: path.resolve(import.meta.dirname, '..'), env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', CLIENT_DIR: dir, FREEASE_PASSWORD: '' }, stdio: ['ignore', 'pipe', 'ignore'] });
  t.after(() => p.kill());
  await new Promise((f) => p.stdout.once('data', f));
  const get = (u) => fetch(`http://127.0.0.1:${port}${u}`);
  const bad = await get('/%c0');
  assert.equal(bad.status, 400);
  assert.doesNotMatch(await bad.text(), /node_modules|URIError|at /);
  assert.equal((await get('/assets/hilang-123.js')).status, 404);
  assert.equal(await (await get('/song/kJQP7kiw5Fk')).text(), '<!doctype html>aplikasi');
});

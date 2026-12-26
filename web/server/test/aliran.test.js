// Aliran yang tahan putus, pembatasan YouTube yang tidak diperparah, dan penjaga alamat internal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import express from 'express';
import { _setResolverForTest, parseRange, proxy, resolve, streamStatus } from '../src/stream.js';
import { _allowInternalForTest, fetchPublic, isInternalIp } from '../src/fuwa/net.js';

const DATA = crypto.randomBytes(5 * 1024 * 1024 + 123);
const listen = (h) => new Promise((f) => { const s = http.createServer(h).listen(0, '127.0.0.1', () => f(s)); });
const port = (s) => s.address().port;

test('Range: bentuk yang dikenal dan yang diabaikan', () => {
  assert.deepEqual(parseRange('bytes=5-9'), { start: 5, end: 9 });
  assert.deepEqual(parseRange('bytes=5-'), { start: 5, end: null });
  for (const x of [undefined, '', 'bytes=-5', 'bytes=9-5', 'bytes=0-1,4-5']) assert.equal(parseRange(x), null);
});

test('aliran: diputus berkali-kali & alamat kedaluwarsa di tengah lagu, isinya tetap utuh', async (t) => {
  let hits = 0, resolves = 0, biggest = 0;
  const up = await listen((q, r) => {
    hits++;
    const [, a, b] = /bytes=(\d+)-(\d+)/.exec(q.headers.range).map(Number);
    if (q.url === '/1' && hits > 3) { r.writeHead(403); return r.end(); } // alamat pertama kedaluwarsa di tengah
    const end = Math.min(b, DATA.length - 1);
    biggest = Math.max(biggest, end - a + 1);
    r.writeHead(206, { 'content-type': 'audio/webm', 'content-range': `bytes ${a}-${end}/${DATA.length}`, 'content-length': end - a + 1 });
    if (hits % 2) return r.end(DATA.subarray(a, end + 1));
    r.write(DATA.subarray(a, a + Math.floor((end - a) / 2)), () => setTimeout(() => q.socket.destroy(), 20)); // putus di tengah
  });
  const app = express();
  app.get('/:id', (q, r) => proxy(q.params.id, q, r).catch(() => (r.headersSent ? r.destroy() : r.status(502).end())));
  const s = await listen(app);
  t.after(() => { for (const x of [up, s]) { x.close(); x.closeAllConnections(); } });
  _setResolverForTest(async () => ({ url: `http://127.0.0.1:${port(up)}/${++resolves}`, mime: 'audio/webm', headers: {} }));

  const all = await fetch(`http://127.0.0.1:${port(s)}/UTUHUTUH001`);
  assert.equal(all.status, 200);
  assert.equal(Number(all.headers.get('content-length')), DATA.length);
  assert.ok(Buffer.from(await all.arrayBuffer()).equals(DATA));
  assert.equal(resolves, 2);
  assert.ok(biggest <= 2 * 1024 * 1024);

  const part = await fetch(`http://127.0.0.1:${port(s)}/UTUHUTUH001`, { headers: { range: 'bytes=100000-4000000' } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), `bytes 100000-4000000/${DATA.length}`);
  assert.ok(Buffer.from(await part.arrayBuffer()).equals(DATA.subarray(100000, 4000001)));

  const head = await fetch(`http://127.0.0.1:${port(s)}/UTUHUTUH001`, { method: 'HEAD' });
  assert.equal(Number(head.headers.get('content-length')), DATA.length);
});

test('YouTube membatasi: sesudah dua lagu ditolak, lagu lain tidak ikut dimintakan', async () => {
  let calls = 0, blocked = false;
  _setResolverForTest(async () => { calls++; if (blocked) throw new Error('Sign in to confirm you’re not a bot'); return { url: 'http://x/', mime: 'audio/webm', headers: {} }; });
  await resolve('TERSIMPAN01');
  blocked = true;
  await assert.rejects(resolve('DIBATASI001'), (e) => e.blocked && e.retryAfter >= 3);
  await assert.rejects(resolve('DIBATASI002'), (e) => e.blocked);
  assert.equal(calls, 3);
  for (let i = 3; i < 30; i++) await assert.rejects(resolve(`DIBATASI0${i}`), (e) => e.blocked && e.retryAfter > 3 && e.status === 503);
  assert.equal(calls, 3, 'tidak ada permintaan baru selama ditahan');
  assert.ok(streamStatus().blockedForSec > 0);
  assert.ok(await resolve('TERSIMPAN01'), 'yang alamatnya tersimpan tetap diputar');
  blocked = false;
  assert.ok(await resolve('DIBATASI050', true));
  assert.equal(streamStatus().blockedForSec, 0, 'begitu satu berhasil, penahanannya dilepas');
});

test('proxy Stream menolak alamat internal, juga lewat pengalihan', async (t) => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '::1', '::ffff:127.0.0.1', 'fd00::1', 'fe80::1', 'bukan-ip']) assert.ok(isInternalIp(ip), ip);
  for (const ip of ['8.8.8.8', '172.32.0.1', '2606:4700::1111']) assert.ok(!isInternalIp(ip), ip);
  await assert.rejects(fetchPublic('http://127.0.0.1:5432/'), /internal/);
  await assert.rejects(fetchPublic('http://localhost/'), /internal/);
  await assert.rejects(fetchPublic('file:///etc/passwd'), /tidak didukung/);
  const s = await listen((q, r) => { r.writeHead(302, { location: q.url === '/a' ? '/b' : 'file:///etc/passwd' }); r.end(); });
  t.after(() => { _allowInternalForTest(false); s.close(); s.closeAllConnections(); });
  _allowInternalForTest(true);
  await assert.rejects(fetchPublic(`http://127.0.0.1:${port(s)}/a`), /tidak didukung/);
});

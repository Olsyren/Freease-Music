// Proxy video & gambar Freease Stream. Banyak tautan video terikat IP server (Blogger, OK.ru) dan gambar komik
// butuh Referer tertentu, jadi browser mengambilnya lewat sini. Hanya URL yang ditandatangani server ini yang
// dilayani (HMAC), jadi ini bukan proxy terbuka.
import crypto from 'node:crypto';
import { once } from 'node:events';
import { Readable } from 'node:stream';
import { parseRange } from '../stream.js';
import { fetchPublic, UA_DESKTOP } from './net.js';

const LANG = 'id-ID,id;q=0.9,en;q=0.8';
const KEY = process.env.FREEASE_SECRET || crypto.randomBytes(32).toString('hex');
const b64 = (s) => Buffer.from(s).toString('base64url');
const unb64 = (s) => Buffer.from(String(s), 'base64url').toString();
const sign = (...parts) => crypto.createHmac('sha256', KEY).update(parts.join('\n')).digest('base64url').slice(0, 22);

/** URL lokal untuk video [url] (dengan Referer opsional). */
export function mediaUrl(url, referer = '') {
  return `/api/fs/media?u=${b64(url)}${referer ? `&r=${b64(referer)}` : ''}&s=${sign('m', url, referer)}`;
}
/** URL lokal untuk daftar putar HLS [url]: isinya ditulis ulang supaya tiap potongan juga lewat proxy ini. */
export function hlsUrl(url, referer = '') {
  return `/api/fs/hls?u=${b64(url)}${referer ? `&r=${b64(referer)}` : ''}&s=${sign('h', url, referer)}`;
}
/** URL lokal untuk gambar [url]; tanpa tanda tangan bila kosong. */
export function imgUrl(url, referer = '') {
  if (!url) return null;
  return `/api/fs/img?u=${b64(url)}${referer ? `&r=${b64(referer)}` : ''}&s=${sign('i', url, referer)}`;
}

function verify(kind, q) {
  try {
    const url = unb64(q.u || '');
    const referer = q.r ? unb64(q.r) : '';
    const want = sign(kind, url, referer);
    const got = String(q.s || '');
    if (got.length !== want.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want))) return null;
    if (!/^https?:\/\//.test(url)) return null;
    return { url, referer };
  } catch { return null; }
}

const PASS = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag'];
/** Isi berkas video? HTML/JSON berarti halaman "berkas dihapus", walau statusnya 200. */
const PAGE = /^(text\/html|application\/(json|xml)|text\/(plain|xml))/i;
const DEAD = new Set([401, 403, 404, 410, 451]);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Header sama dengan saat halaman pemutar dibuka (fetchText): beberapa token CDN terikat ke sidik header ini.
const headersFor = (t, extra = {}) => ({ 'user-agent': UA_DESKTOP, 'accept-language': LANG, accept: '*/*', ...(t.referer ? { referer: t.referer } : {}), ...extra });

async function image(req, res, target) {
  const ac = new AbortController();
  res.on('close', () => ac.abort());
  const slow = setTimeout(() => ac.abort(), 20_000);
  let up;
  try {
    up = await fetchPublic(target.url, { headers: headersFor(target, { accept: 'image/avif,image/webp,image/*,*/*;q=0.8' }), signal: ac.signal });
  } catch {
    clearTimeout(slow);
    if (!res.headersSent) res.status(502).end();
    return;
  }
  clearTimeout(slow);
  const type = up.headers.get('content-type') || '';
  const refuse = (code) => { res.status(code).end(); ac.abort(); };
  if (!up.ok) return refuse(up.status === 404 || up.status === 410 ? 404 : 502);
  if (!/^image\//.test(type) && !/octet-stream/.test(type)) return refuse(415);
  if (Number(up.headers.get('content-length') || 0) > 20 * 1024 * 1024) return refuse(413);
  res.status(200);
  for (const h of PASS) { const v = up.headers.get(h); if (v) res.setHeader(h, v); }
  res.setHeader('cache-control', 'private, max-age=604800, immutable');
  // Isi dari situs lain tidak pernah dijalankan sebagai halaman kita (mis. SVG berisi skrip).
  res.setHeader('content-security-policy', "default-src 'none'; sandbox");
  if (!up.body) { res.end(); return; }
  let n = 0;
  Readable.fromWeb(up.body).on('error', () => res.destroy())
    .on('data', (d) => { n += d.length; if (n > 20 * 1024 * 1024) { ac.abort(); res.destroy(); } }).pipe(res);
}

const STALL_MS = 15_000;
/** Byte pertama: CDN yang belum menyimpan bagian itu bisa diam 16 detik, padahal permintaan kedua dijawab seketika. */
const FIRST_MS = 7_000;
/**
 * Teruskan video ke browser. Host video gratisan sering memutus sambungan (terutama sesudah video dijeda lama);
 * pengambilan dilanjutkan dari byte terakhir, jadi penonton tidak merasakannya. Tautan yang mati atau
 * kedaluwarsa dijawab 410, supaya pemutar meminta tautan baru dan tidak menunggu sia-sia.
 */
async function video(req, res, target) {
  let gone = false, ac;
  res.on('close', () => { gone = true; ac?.abort(); });
  const range = parseRange(req.headers.range);
  let pos = range?.start ?? 0, last = range?.end ?? null, total = null, started = false, fails = 0;
  const fail = (code) => { if (started) res.destroy(); else res.status(code).setHeader('cache-control', 'no-store').end(); };

  while (!gone) {
    const from = pos;
    ac = new AbortController();
    // Tenggat diam: dipasang ulang tiap data datang, dilepas selagi penonton belum butuh data (penyangga penuh).
    let quiet = setTimeout(() => ac.abort(), FIRST_MS * (1 + fails));
    let up = null, dead = false;
    try {
      const asked = started || range ? { range: `bytes=${pos}-${last ?? ''}` } : {};
      up = await fetchPublic(target.url, { headers: headersFor(target, asked), signal: ac.signal });
      const type = up.headers.get('content-type') || '';
      if (up.status === 416 && !started) { const cr = up.headers.get('content-range'); if (cr) res.setHeader('content-range', cr); return fail(416); }
      if (DEAD.has(up.status) || (up.ok && PAGE.test(type))) dead = true;
      else if (up.ok) {
        const cr = /bytes (\d+)-(\d+)\/(\d+)/.exec(up.headers.get('content-range') || '');
        const whole = up.status !== 206; // host mengabaikan Range: isinya dikirim dari awal
        const size = cr ? Number(cr[3]) : whole ? Number(up.headers.get('content-length')) || null : null;
        if (started && total !== null && size !== total) return fail(502); // berkasnya sudah lain
        if (!started) {
          started = true;
          total = size;
          if (total !== null) last = Math.min(last ?? total - 1, total - 1);
          res.status(range && total !== null ? 206 : 200);
          res.setHeader('content-type', /^video\/|mp2t|mpegurl/.test(type) ? type : 'video/mp4');
          if (total !== null) {
            res.setHeader('accept-ranges', 'bytes');
            res.setHeader('content-length', String(last - pos + 1));
            if (range) res.setHeader('content-range', `bytes ${pos}-${last}/${total}`);
          }
          res.setHeader('cache-control', 'private, max-age=3600');
          res.setHeader('content-security-policy', "default-src 'none'; sandbox");
          if (req.method === 'HEAD') return void res.end();
        }
        let skip = whole ? pos : 0;
        for await (let part of up.body ?? []) {
          clearTimeout(quiet);
          if (skip) { const n = Math.min(skip, part.length); skip -= n; part = part.subarray(n); }
          if (last !== null && pos + part.length > last + 1) part = part.subarray(0, last + 1 - pos);
          pos += part.length;
          if (part.length && !res.write(part)) await Promise.race([once(res, 'drain').catch(() => {}), once(res, 'close').catch(() => {})]);
          if (gone) return;
          if (last !== null && pos > last) break;
          quiet = setTimeout(() => ac.abort(), STALL_MS);
        }
        if (total === null || pos > last) return void res.end();
      }
    } catch (e) {
      if (gone) return;
      if (e.status === 403 || e.status === 400) return fail(403); // alamat internal / tidak didukung
    } finally {
      clearTimeout(quiet);
      if (up?.body && !up.bodyUsed) up.body.cancel().catch(() => {});
    }
    if (pos > from) { fails = 0; continue; }
    if (dead && !started) return fail(410);
    if (dead || ++fails >= 4) return fail(502);
    await wait(150 * 2 ** fails);
  }
}

/** Alamat asli di balik URL lokal buatan mediaUrl/hlsUrl. */
export function original(local) {
  const u = new URL(local, 'http://x');
  return verify(u.pathname === '/api/fs/hls' ? 'h' : 'm', Object.fromEntries(u.searchParams));
}

async function head(t, signal, bytes = 2048) {
  const r = await fetchPublic(t.url, { headers: headersFor(t, { range: `bytes=0-${bytes - 1}` }), signal });
  const type = r.headers.get('content-type') || '';
  const chunks = [];
  let n = 0;
  if (r.ok && r.body && !PAGE.test(type)) for await (const c of r.body) { chunks.push(c); n += c.length; if (n >= bytes) break; }
  else r.body?.cancel().catch(() => {});
  return { status: r.status, page: PAGE.test(type), body: Buffer.concat(chunks) };
}
/** Awal berkas MP4/MOV (kotak ftyp dkk.), Matroska/WebM, atau MPEG-TS. */
const looksVideo = (b) => /^(ftyp|moov|mdat|free|skip|wide|styp|moof)$/.test(b.subarray(4, 8).toString('latin1')) || b.readUInt32BE(0) === 0x1a45dfa3 || b[0] === 0x47;

/**
 * Server video ini benar-benar mengirim video? true / false, atau null kalau tidak sempat dipastikan.
 * Daftar HLS diperiksa sampai potongan pertamanya, karena daftar yang masih ada sering menunjuk berkas yang hilang.
 */
export async function probe(source, ms = 6000) {
  const t = original(source.url);
  if (!t) return null;
  const signal = AbortSignal.timeout(ms);
  try {
    let at = t;
    if (source.type === 'hls') {
      for (let depth = 0; ; depth++) {
        const r = await fetchPublic(at.url, { headers: headersFor(at), signal });
        const text = r.ok ? await r.text() : '';
        if (!text.trimStart().startsWith('#EXTM3U')) return r.status >= 500 || r.status === 429 ? null : false;
        const line = text.split(/\r?\n/).map((l) => l.trim()).find((l) => l && l[0] !== '#');
        if (!line) return false;
        at = { url: new URL(line, r.url || at.url).href, referer: t.referer };
        if (!/#EXT-X-STREAM-INF/.test(text) || depth > 1) break;
      }
    }
    const h = await head(at, signal);
    if (h.status === 429 || h.status >= 500) return null;
    if (h.status !== 200 && h.status !== 206) return false;
    if (h.page || h.body.length < 188) return false;
    return source.type === 'hls' || looksVideo(h.body) ? true : null;
  } catch { return null; }
}

/** Subtitle SRT/VTT → WebVTT (satu-satunya bentuk yang dibaca <track>). */
export function toVtt(text) {
  const t = String(text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (/^WEBVTT/.test(t)) return t + '\n';
  return 'WEBVTT\n\n' + t.replace(/^(\d{1,2}:\d{2}:\d{2}),(\d{3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}),(\d{3})/gm, '$1.$2 --> $3.$4').replace(/<\/?font[^>]*>/gi, '').replace(/\{\\[^}]*\}/g, '') + '\n';
}
export function subUrl(url, referer = '') {
  return `/api/fs/sub?u=${b64(url)}${referer ? `&r=${b64(referer)}` : ''}&s=${sign('s', url, referer)}`;
}

/** Sebagian sumber menulis resolusi 1080p tanpa alamat videonya; baris itu dibuang supaya pemutar tidak naik ke sana. */
export function dropEmptyVariants(text) {
  const out = [];
  for (const l of String(text).split(/\r?\n/).map((x) => x.trim()).filter(Boolean)) {
    if (/^#EXT-X-STREAM-INF/.test(l) && /^#EXT-X-STREAM-INF/.test(out.at(-1) ?? '')) out.pop();
    out.push(l);
  }
  if (/^#EXT-X-STREAM-INF/.test(out.at(-1) ?? '')) out.pop();
  return out.join('\n') + '\n';
}

/** Daftar putar m3u8: URI di dalamnya (varian, potongan, kunci, peta) diganti URL proxy bertanda tangan. */
async function playlist(req, res, t) {
  let up = null, text = '';
  for (let i = 0; i < 2 && !text; i++) {
    try {
      up = await fetchPublic(t.url, { headers: headersFor(t, t.referer ? { origin: t.referer.replace(/\/$/, '') } : {}), signal: AbortSignal.timeout(12000) });
      const body = up.ok ? await up.text() : '';
      if (body.trimStart().startsWith('#EXTM3U')) text = body;
      else if (up.ok || DEAD.has(up.status)) break;
    } catch { up = null; }
  }
  if (!text) return res.status(up && (up.ok || DEAD.has(up.status)) ? 410 : 502).setHeader('cache-control', 'no-store').end();
  const base = up.url || t.url;
  const abs = (u) => { try { return new URL(u, base).href; } catch { return u; } };
  const master = /#EXT-X-STREAM-INF/.test(text);
  const out = (master ? dropEmptyVariants(text) : text).split(/\r?\n/).map((line) => {
    const l = line.trim();
    if (!l) return l;
    if (l.startsWith('#')) {
      const sub = /^#EXT-X-(MEDIA|I-FRAME-STREAM-INF)/.test(l);
      return l.replace(/URI="([^"]+)"/g, (_, u) => `URI="${sub ? hlsUrl(abs(u), t.referer) : mediaUrl(abs(u), t.referer)}"`);
    }
    return master ? hlsUrl(abs(l), t.referer) : mediaUrl(abs(l), t.referer);
  }).join('\n');
  res.setHeader('content-type', 'application/vnd.apple.mpegurl');
  res.setHeader('cache-control', 'private, max-age=60');
  res.send(out);
}

/** Pasang rute proxy ke aplikasi Express. */
export function mountMedia(app) {
  app.get('/api/fs/media', (req, res) => {
    const t = verify('m', req.query);
    if (!t) return res.status(403).json({ error: 'Tautan video tidak sah atau kedaluwarsa' });
    video(req, res, t).catch(() => { if (res.headersSent) res.destroy(); else res.status(502).end(); });
  });
  app.get('/api/fs/hls', (req, res) => {
    const t = verify('h', req.query);
    if (!t) return res.status(403).json({ error: 'Tautan video tidak sah atau kedaluwarsa' });
    playlist(req, res, t);
  });
  app.get('/api/fs/img', (req, res) => {
    const t = verify('i', req.query);
    if (!t) return res.status(403).end();
    image(req, res, t);
  });
  app.get('/api/fs/sub', async (req, res) => {
    const t = verify('s', req.query);
    if (!t) return res.status(403).end();
    try {
      const r = await fetchPublic(t.url, { headers: headersFor(t), signal: AbortSignal.timeout(15000) });
      const text = r.ok ? await r.text() : '';
      if (!r.ok || text.length > 4e6 || !/-->/.test(text)) return res.status(r.ok ? 415 : 404).end();
      res.setHeader('content-type', 'text/vtt; charset=utf-8');
      res.setHeader('cache-control', 'private, max-age=86400');
      res.send(toVtt(text));
    } catch { res.status(502).end(); }
  });
}

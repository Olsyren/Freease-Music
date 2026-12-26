// Freease Stream: proxy video yang tahan putus, pemeriksa tautan, subtitle, dan pembaca sumber baru.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { _allowInternalForTest, fetchText, titleKey, ttlCache } from '../src/fuwa/net.js';
import { dropEmptyVariants, mediaUrl, mountMedia, original, probe, subUrl, toVtt, hlsUrl } from '../src/fuwa/media.js';
import { resolveSource, servers } from '../src/fuwa/resolve.js';
import { sortSources } from '../src/fuwa/embed.js';
import { tier } from '../src/fuwa/hosts.js';
import * as OP from '../src/fuwa/oploverz.js';
import * as AB from '../src/fuwa/anoboy.js';
import { checkSlug } from '../src/fuwa/anime.js';

const listen = (h) => new Promise((r) => { const s = http.createServer(h).listen(0, '127.0.0.1', () => r(s)); });
const at = (s) => `http://127.0.0.1:${s.address().port}`;
const film = Buffer.alloc(300_000, (i) => i % 251);
film.write('\0\0\0\x20ftypisom', 0, 'latin1');

async function pasang(t, upstream) {
  _allowInternalForTest(true);
  const up = await listen(upstream);
  const app = express();
  mountMedia(app);
  const me = await listen(app);
  t.after(() => { up.closeAllConnections(); up.close(); me.closeAllConnections(); me.close(); _allowInternalForTest(false); });
  return { up: at(up), me: at(me) };
}
const kirim = (req, res, isi = film, sampai = Infinity) => {
  const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
  const a = m ? Number(m[1]) : 0, b = m && m[2] ? Math.min(Number(m[2]), isi.length - 1) : isi.length - 1;
  res.writeHead(m ? 206 : 200, { 'content-type': 'video/mp4', 'content-length': b - a + 1, 'accept-ranges': 'bytes', ...(m ? { 'content-range': `bytes ${a}-${b}/${isi.length}` } : {}) });
  if (b - a + 1 <= sampai) return res.end(isi.subarray(a, b + 1));
  res.write(isi.subarray(a, a + sampai), () => setTimeout(() => res.destroy(), 20));
};

test('video: host memutus berkali-kali, isinya tetap utuh dan Range diteruskan', async (t) => {
  let n = 0;
  const { up, me } = await pasang(t, (req, res) => { n++; kirim(req, res, film, 70_000); });
  const r = await fetch(me + mediaUrl(up + '/a.mp4'));
  assert.equal(r.status, 200);
  assert.ok(film.equals(Buffer.from(await r.arrayBuffer())));
  assert.ok(n >= 4, `disambung ulang ${n} kali`);
  const p = await fetch(me + mediaUrl(up + '/a.mp4'), { headers: { range: 'bytes=1000-150999' } });
  assert.equal(p.status, 206);
  assert.equal(p.headers.get('content-range'), 'bytes 1000-150999/300000');
  assert.ok(film.subarray(1000, 151_000).equals(Buffer.from(await p.arrayBuffer())));
});

test('video: tautan mati dijawab 410 seketika, halaman HTML bukan video', async (t) => {
  const { up, me } = await pasang(t, (req, res) => {
    if (req.url === '/hilang') return void res.writeHead(404).end();
    if (req.url === '/basi') return void res.writeHead(403).end();
    res.writeHead(200, { 'content-type': 'text/html' }).end('<h1>File was deleted</h1>');
  });
  for (const p of ['/hilang', '/basi', '/halaman']) assert.equal((await fetch(me + mediaUrl(up + p))).status, 410, p);
});

test('pemeriksa tautan: yang mati dibuang, yang jalan di depan', async (t) => {
  const { up } = await pasang(t, (req, res) => {
    if (req.url.startsWith('/baik')) return kirim(req, res);
    if (req.url === '/master.m3u8') return void res.end('#EXTM3U\n#EXT-X-STREAM-INF:RESOLUTION=1280x720\nmutu.m3u8\n');
    if (req.url === '/mutu.m3u8') return void res.end('#EXTM3U\n#EXTINF:4,\npotong.ts\n');
    if (req.url === '/potong.ts') return void res.end(Buffer.alloc(4000, 0x47));
    if (req.url === '/kosong.m3u8') return void res.end('#EXTM3U\n#EXTINF:4,\nhilang.ts\n');
    if (req.url === '/sibuk') return void res.writeHead(503).end();
    res.writeHead(404).end();
  });
  assert.equal(original(mediaUrl(up + '/x', 'https://r/')).referer, 'https://r/');
  assert.equal(await probe({ type: 'hls', url: hlsUrl(up + '/master.m3u8') }), true);
  assert.equal(await probe({ type: 'hls', url: hlsUrl(up + '/kosong.m3u8') }), false);
  const { sources: out, more } = await servers('campur', {}, () => [[
    { label: 'mati', quality: '1080p', type: 'mp4', url: mediaUrl(up + '/tidak-ada') },
    { label: 'sibuk', quality: '1080p', type: 'mp4', url: mediaUrl(up + '/sibuk') },
    { label: 'iframe', quality: 'Auto', type: 'embed', url: 'https://mega.nz/embed/a' },
    { label: 'baik', quality: '480p', type: 'mp4', url: mediaUrl(up + '/baik') },
    { label: 'baik', quality: '480p', type: 'mp4', url: mediaUrl(up + '/baik') },
  ]]);
  assert.equal(more, false);
  assert.deepEqual(out.map((s) => [s.label, !!s.ok]), [['baik', true], ['sibuk', false], ['iframe', false]]);
});

test('server episode: disimpan, bisa diminta baru, hasil kosong tidak disimpan', async (t) => {
  const { up } = await pasang(t, (req, res) => kirim(req, res));
  let n = 0;
  const load = async () => { n++; return [[{ label: 'a', quality: '720p', type: 'mp4', url: mediaUrl(`${up}/${n}`) }]]; };
  await servers('uji', {}, load);
  await servers('uji', {}, load);
  assert.equal(n, 1);
  await servers('uji', { fresh: true }, load);
  assert.equal(n, 1, 'tautan yang baru saja diambil tidak diminta ulang');
  assert.deepEqual(await servers('kosong', {}, async () => { throw new Error('mati'); }), { sources: [], more: false });
  assert.equal((await servers('kosong', {}, load)).sources.length, 1);
});

test('server lambat tidak menahan yang sudah jalan', async (t) => {
  const { up } = await pasang(t, (req, res) => kirim(req, res));
  const s = (x) => ({ label: x, quality: '720p', type: 'mp4', url: mediaUrl(`${up}/${x}`) });
  const load = () => [Promise.resolve([s('cepat')]), new Promise((r) => setTimeout(() => r([s('lambat')]), 3200)), Promise.reject(new Error('x'))];
  const a = await servers('lambat', {}, load);
  assert.deepEqual([a.sources.map((x) => x.label), a.more], [['cepat'], true]);
  const b = await servers('lambat', { all: true }, load);
  assert.deepEqual([b.sources.map((x) => x.label).sort(), b.more], [['cepat', 'lambat'], false]);
});

test('situs yang menggantung: permintaan kedua yang dijawab dipakai', async (t) => {
  let n = 0;
  const { up } = await pasang(t, (req, res) => { if (++n > 1) res.end('ok'); });
  assert.equal((await fetchText(up + '/', { hedge: 50 })).text, 'ok');
  assert.equal(n, 2);
  await assert.rejects(fetchText('http://127.0.0.1:1/', { hedge: 50 }), /tidak bisa dihubungi/);
});

test('alamat server tanpa https: dan video layar lebar', async () => {
  assert.deepEqual(await resolveSource({ url: '//mega.nz/embed/a', label: 'x' }), [{ label: 'MEGA', quality: 'Auto', type: 'embed', url: 'https://mega.nz/embed/a' }]);
  assert.deepEqual([tier(1920, 804), tier(1280, 536), tier(854, 480), tier(640, 360), tier(720, 1280)], [1080, 720, 480, 360, 720]);
});

test('resolusi tanpa alamat dibuang dari daftar putar', () => {
  const inf = (h) => `#EXT-X-STREAM-INF:BANDWIDTH=1,RESOLUTION=1x${h}`;
  assert.equal(dropEmptyVariants(['#EXTM3U', inf(360), 'a.m3u8', inf(720), '', inf(480), 'b.m3u8', inf(1080), '', ''].join('\r\n')), ['#EXTM3U', inf(360), 'a.m3u8', inf(480), 'b.m3u8', ''].join('\n'));
});

test('subtitle SRT jadi WebVTT, lewat alamat bertanda tangan', async (t) => {
  const srt = '\uFEFF1\r\n00:00:01,500 --> 00:00:03,000\r\n<font color="#fff">Halo</font>\r\ndunia {\\an8}\r\n';
  assert.equal(toVtt(srt), 'WEBVTT\n\n1\n00:00:01.500 --> 00:00:03.000\nHalo\ndunia \n');
  const { up, me } = await pasang(t, (req, res) => (req.url === '/a.srt' ? res.end(srt) : res.end('<html>')));
  const r = await fetch(me + subUrl(up + '/a.srt'));
  assert.equal(r.headers.get('content-type'), 'text/vtt; charset=utf-8');
  assert.match(await r.text(), /^WEBVTT/);
  assert.equal((await fetch(me + subUrl(up + '/lain'))).status, 415);
  assert.equal((await fetch(me + mediaUrl(up + '/a.srt').replace('/media', '/sub'))).status, 403);
});

test('sumber lambat: isi lama dipakai dulu', async () => {
  const c = ttlCache();
  assert.equal(await c('k', 1, async () => 'lama', 60_000), 'lama');
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(await c('k', 1, async () => { throw new Error('mati'); }, 60_000), 'lama');
  await assert.rejects(c('baru', 1, async () => { throw new Error('mati'); }, 60_000), /mati/);
});

test('judul musim disamakan antar situs, id ber-% hanya untuk huruf non-ASCII', () => {
  assert.equal(titleKey('Sasaki to Pii-chan 2nd Season'), titleKey('Sasaki to Pii-chan S2'));
  assert.equal(titleKey('Overlord Season 3'), titleKey('Overlord III'));
  assert.notEqual(titleKey('Overlord'), titleKey('Overlord III'));
  assert.equal(checkSlug('black%e2%98%85rock-shooter'), 'black%e2%98%85rock-shooter');
  for (const s of ['a%2f..', '%2e%2e', 'a/b', 'a%00']) assert.throws(() => checkSlug(s), /tidak valid/);
});

test('urutan server: adaptif di depan, iframe di belakang', () => {
  const out = sortSources([{ type: 'embed', quality: '1080p' }, { type: 'mp4', quality: '1080p', ok: true }, { type: 'hls', quality: '1080p', heights: [1080, 480], ok: true }, { type: 'mp4', quality: '1080p' }]);
  assert.deepEqual(out.map((s) => [s.type, !!s.ok]), [['hls', true], ['mp4', true], ['mp4', false], ['embed', false]]);
});

test('Oploverz: tautan streaming dan unduhan MP4 dibaca, MKV dan x265 dilewati', () => {
  const html = 'x,downloadUrl:[{format:"mp4",resolutions:[{quality:"480p",download_links:[{host:"FILEDON",url:"https://filedon.co/view/AA"},{host:"ACE",url:"https://acefile.co/f/1"}]},{quality:"1080p",download_links:[{host:"FILEDON",url:"https://filedon.co/view/BB"}]}]},{format:"x265 mkv | versi hemat",resolutions:[{quality:"1080p",download_links:[{host:"F",url:"https://filedon.co/view/CC"}]}]}],streamUrl:[{source:"Nonton Online 1080p",url:"https://filedon.co/embed/BB"},{source:"sd",url:"https://www.blogger.com/video.g?token=x\\u0026y"}],subbed:"Sub"';
  assert.deepEqual(OP.links(html).map((l) => [l.quality, l.url]), [['Nonton Online 1080p', 'https://filedon.co/embed/BB'], ['sd', 'https://www.blogger.com/video.g?token=x&y'], ['480p', 'https://filedon.co/view/AA']]);
});

test('Anoboy: pilihan server tersandi dan unduhan PixelDrain', () => {
  const b = (u) => Buffer.from(`<iframe src="${u}" width="1"></iframe>`).toString('base64');
  const html = `<select><option value="${b('https://pixeldrain.com/u/ab')}" data-index="1"> Pixel HD (Tanpa Iklan)</option><option value="${b('http://x/y')}">lama</option></select><div><strong>480p</strong> <a href="https://gofile.io/d/1">G</a><a style="x" href="https://pixeldrain.com/u/cd" target="_blank">PixelDrain</a></div>`;
  assert.deepEqual(AB.links(html), [{ label: 'Pixel HD (Tanpa Iklan)', quality: '', url: 'https://pixeldrain.com/u/ab' }, { label: 'PixelDrain', quality: '480', url: 'https://pixeldrain.com/u/cd' }]);
});

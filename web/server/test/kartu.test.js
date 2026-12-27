import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import express from 'express';
import jpeg from 'jpeg-js';

const data = mkdtempSync(path.join(tmpdir(), 'kartu-'));
process.env.DATA_DIR = data;
process.on('exit', () => rmSync(data, { recursive: true, force: true }));
const { THEMES, cardSvg, heatLine, wrapText } = await import('../src/kartu/gambar.js');
const { drawable, scriptsOf, typeset } = await import('../src/kartu/huruf.js');
const { cardOf, headTags, look, paint, mountCards, PREVIEW, secondsOf, songOf, styleOf, tidy } = await import('../src/kartu/kartu.js');

const flat = (r, g, b) => { const p = Buffer.alloc(320 * 180 * 4); for (let i = 0; i < p.length; i += 4) p.set([r, g, b, 255], i); return jpeg.encode({ data: p, width: 320, height: 180 }, 90).data; };
const cover = (b) => ({ uri: `data:image/jpeg;base64,${b.toString('base64')}`, ratio: 16 / 9 });
const song = { id: 'cBlCWnGmqI4', title: 'Melangitkanmu', artist: 'Ghea Indrawari', duration: 274 };

test('warna kartu sama dengan warna temanya di aplikasi', () => {
  const css = readFileSync(new URL('../../client/src/styles/themes.css', import.meta.url), 'utf8');
  const sets = [...css.matchAll(/^\[data-theme='(\w+)'\](?:\[data-mood='(\w+)'\])? \{([^}]*--bg:[^}]*)\}/gm)];
  assert.deepEqual(sets.map(([, t, m]) => [t, m].filter(Boolean).join('-')).sort(), Object.keys(THEMES).sort());
  const wide = (h) => (h.length === 4 ? `#${[...h.slice(1)].map((c) => c + c).join('')}` : h);
  for (const [, t, m, body] of sets) {
    const key = [t, m].filter(Boolean).join('-'), v = (n) => wide(body.match(new RegExp(`--${n}: (#[0-9a-f]{3,6});`))[1]);
    assert.deepEqual([THEMES[key].bg, THEMES[key].text, THEMES[key].muted, THEMES[key].a, THEMES[key].on], [v('bg'), v('text'), v('muted'), v('ca'), v('on-a')], key);
  }
});

test('tiap tema: tulisannya terbaca di atas sampul putih maupun hitam', async () => {
  const lin = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b), hex = (h) => lum(...[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
  const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), low = [];
  for (const key of Object.keys(THEMES)) for (const [name, b] of [['putih', flat(255, 255, 255)], ['hitam', flat(0, 0, 0)]]) {
    const { pixels, width } = await paint({ song, style: styleOf(key), cover: cover(b) });
    /** Terang latar di sebuah kotak: nilai tengahnya, karena huruf menutupi kurang dari separuhnya. */
    const under = (x0, y0, x1, y1) => { const v = []; for (let y = y0; y < y1; y += 3) for (let x = x0; x < x1; x += 3) { const i = (y * width + x) * 4; v.push(lum(pixels[i], pixels[i + 1], pixels[i + 2])); } return v.sort((a, c) => a - c)[v.length >> 1]; };
    const title = ratio(hex(THEMES[key].text), under(640, 120, 1128, 215)), small = ratio(hex(THEMES[key].muted), under(900, 225, 1128, 275)), time = ratio(hex(THEMES[key].muted), under(1060, 320, 1128, 370));
    if (title < 4.5 || small < 3 || time < 3) low.push(`${key} sampul ${name}: judul ${title.toFixed(1)}, artis ${small.toFixed(1)}, waktu ${time.toFixed(1)}`);
  }
  assert.deepEqual(low, []);
});

test('judul: satu kata mengecil dulu, yang panjang berhenti di dua baris, aksara tanpa huruf dibuang', () => {
  const lines = (title) => [...cardSvg({ theme: 'langit-siang', song: { title, artist: 'A', duration: 0 } }, typeset()).matchAll(/font-family="Kartu Langit"[^>]*>([^<]*)</g)].map((m) => m[1]);
  assert.deepEqual(lines('Melangitkanmu'), ['Melangitkanmu']);
  const long = lines('Satu judul yang panjang sekali sampai rasanya tidak akan pernah selesai dibaca orang');
  assert.equal(long.length, 2);
  assert.match(long[1], / \S+…$/, 'berhenti di akhir kata');
  const em = (s) => [...s].length;
  assert.deepEqual(wrapText('aaaaaaaaaaaa', 5, 2, em).lines, ['aaaaa', 'aaaa…']);
  assert.equal(drawable('Cinta 夜 😀'), 'Cinta  ');
  assert.deepEqual(scriptsOf('夜に駆ける'), [['Noto Sans JP', 'けにる夜駆']]);
  assert.deepEqual(scriptsOf('青花瓷'), [['Noto Sans SC', '瓷花青']]);
  assert.deepEqual(scriptsOf('Café Señorita'), []);
  assert.deepEqual(typeset().runs('Đêm Official', 'Kartu Langit'), [['Kartu Langit Ext', 'Đ'], ['Kartu Langit', 'êm Official']], 'huruf tiap potongan ditentukan sendiri');
  assert.deepEqual(scriptsOf('Trần'), [['Noto Sans', 'ầ']]);
  assert.equal(drawable('Trần', [], 'Kartu Langit'), 'Trn', 'huruf judul tema lain tidak dihitung');
  assert.equal(drawable('Trần', [], 'Kartu Komik'), 'Trần');
});

test('baris yang mencampur dua huruf tergambar utuh, termasuk yang punya ligatur', async () => {
  const { pixels, width } = await paint({ song: { title: 'Đêm Đức Office', artist: 'Đức Official', duration: 60 }, style: styleOf('hening') });
  /** Titik terang di sebuah kotak (tema Hening: tulisan putih di atas hitam polos). */
  const ink = (x0, y0, x1, y1) => { let n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (pixels[(y * width + x) * 4] > 120) n++; return n; };
  const parts = [ink(640, 120, 740, 220), ink(740, 120, 860, 220), ink(860, 120, 1128, 220), ink(640, 228, 720, 275), ink(720, 228, 900, 275)];
  assert.ok(parts.every((n) => n > 250), `ada bagian yang kosong: ${parts}`);
});

test('YouTube menolak memberi info: judul diambil dari oEmbed, durasi dari aplikasi pengirimnya', async (t) => {
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  globalThis.fetch = async (url) => (String(url).includes('/oembed') ? Response.json({ title: 'Melangitkanmu', author_name: 'Ghea Indrawari - Topic' }) : new Response('', { status: 404 }));
  const { orPlain } = await import('../src/youtube.js');
  const full = { id: 'abcdefghijk', title: 'Ada', artist: 'A', duration: 9 };
  assert.equal(await orPlain('abcdefghijk', full), full);
  assert.deepEqual(await orPlain('abcdefghijk', { id: 'abcdefghijk', title: '', artist: '', duration: 0 }), { id: 'abcdefghijk', title: 'Melangitkanmu', artist: 'Ghea Indrawari', artistId: null, album: null, duration: 0, thumbnail: 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg' });
  const t0 = Date.now(), slow = await look('abcdefghijk', () => new Promise(() => {}));
  assert.equal(slow.title, 'Melangitkanmu');
  assert.ok(Date.now() - t0 < 2000, `judul baru ada sesudah ${Date.now() - t0} ms: WhatsApp keburu menyerah`);
  const draw = async (id, secs) => { await songOf(id, async () => ({ id, title: 'Lagu', artist: 'A', duration: 0 })); return cardOf(id, styleOf('hening'), secs); };
  const [none, same, timed] = [await draw('tanpadurasi1'), await draw('tanpadurasi2'), await draw('tanpadurasi3', 274)];
  assert.ok(none.equals(same) && !none.equals(timed), 'waktunya ikut tergambar kalau aplikasinya memberi tahu');
  assert.equal(secondsOf('274'), 274);
  for (const bad of ['-1', 'abc', '1e9', ['3'], undefined]) assert.equal(secondsOf(bad), 0);
});

test('isi yang dibuat orang lain tidak bisa menyisipkan tag, dan gaya asing jadi bawaan', () => {
  const evil = '"><script>alert(1)</script><image href="http://x"/>';
  const svg = cardSvg({ theme: 'kaca', song: { title: evil, artist: evil, duration: 9 } }, typeset());
  assert.ok(!/<script|http:\/\/x"/.test(svg));
  const head = headTags({ song: { title: evil, artist: '$& $1' }, id: 'abcdefghijk', style: styleOf('kaca'), origin: 'https://contoh.id' });
  assert.ok(!head.includes('<script'));
  for (const t of ['../../etc', 'langit', 'kaca-zzzzzz', ['kaca'], undefined, 'hening-siang']) assert.equal(styleOf(t).key, 'kaca');
  assert.deepEqual(styleOf('langit-malam-ffdc8f'), { key: 'langit-malam-ffdc8f', theme: 'langit-malam', accent: { a: '#ffdc8f', on: '#0b1118' } });
});

test('judul video dirapikan, judul lagu biasa dibiarkan', () => {
  const t = (title, artist) => { const s = tidy({ title, artist }); return [s.title, s.artist]; };
  assert.deepEqual(t('Lady Gaga, Bruno Mars - Die With A Smile (Official Music Video)', 'LadyGagaVEVO'), ['Die With A Smile', 'Lady Gaga, Bruno Mars']);
  assert.deepEqual(t('NOAH - Separuh Aku (Official Video)', 'Musica Studios'), ['Separuh Aku', 'NOAH']);
  assert.deepEqual(t('TULUS - Hati-Hati di Jalan', 'musiktulus'), ['Hati-Hati di Jalan', 'TULUS']);
  assert.deepEqual(t('Kubiarkan Hati Bicara - Mantra Healing', 'Mantra Sihir'), ['Kubiarkan Hati Bicara - Mantra Healing', 'Mantra Sihir']);
  assert.deepEqual(t('YOASOBI「夜に駆ける」 Official Music Video', 'YOASOBI'), ['夜に駆ける', 'YOASOBI']);
  assert.deepEqual(t('Melangitkanmu', 'Ghea Indrawari - Topic'), ['Melangitkanmu', 'Ghea Indrawari']);
  assert.equal(heatLine([]), null);
  assert.ok(!/NaN|Infinity/.test(heatLine(new Array(100).fill(0.5))));
});

test('WhatsApp menerima keterangan dan gambar; orang biasa tidak menunggu; gagal gambar = sampul polos', async (t) => {
  const real = globalThis.fetch, asked = [];
  globalThis.fetch = async (url, o) => {
    if (String(url).startsWith('http://127.0.0.1')) return real(url, o);
    asked.push(String(url));
    return String(url).includes('/adagambar1/hq720') ? new Response(flat(90, 140, 220)) : new Response('', { status: 404 });
  };
  const index = path.join(data, 'index.html');
  writeFileSync(index, '<!doctype html><head><title>Freease</title></head><body><div id="root"></div></body>');
  let open = true;
  const app = express();
  const card = (id, style) => (id === 'rusakrusak1' ? Promise.reject(new Error('penggambar tidak ada')) : cardOf(id, style));
  mountCards(app, { index, card, may: () => open, quota: () => (q, s, n) => n() });
  app.get('*', (q, s) => s.send('biasa'));
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  t.after(() => { globalThis.fetch = real; srv.close(); });
  const at = `http://127.0.0.1:${srv.address().port}`, WA = { headers: { 'user-agent': 'WhatsApp/2.23.20.0 A' } };

  const before = await (await fetch(`${at}/song/adagambar1`)).text();
  assert.match(before, /og:image" content="http:\/\/127\.0\.0\.1:\d+\/kartu\/adagambar1\/kaca\.jpg"/);
  assert.equal(asked.length, 0, 'orang yang membuka link tidak memicu pencarian');

  await songOf('adagambar1', async () => ({ id: 'adagambar1', title: 'Harga $& Diri <b>', artist: 'Ghea', duration: 200 }));
  const html = await (await fetch(`${at}/song/adagambar1?t=langit-siang&title=palsu`, WA)).text();
  assert.match(html, /og:title" content="Harga \$&#38; Diri &#60;b&#62; — Ghea"/);
  assert.match(html, /\/kartu\/adagambar1\/langit-siang\.jpg/);
  assert.match(html, /summary_large_image/);
  assert.match(html, /<div id="root">/, 'halamannya tetap aplikasi yang sama');
  assert.ok(!html.includes('palsu'));

  const img = await fetch(`${at}/kartu/adagambar1/langit-siang.jpg`, WA);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('content-type'), 'image/jpeg');
  const jpg = Buffer.from(await img.arrayBuffer()), size = jpeg.decode(jpg);
  assert.deepEqual([size.width, size.height], [1200, 630]);
  assert.ok(jpg.length < 300_000, `${jpg.length} byte: WhatsApp melewatkan gambar yang berat`);
  const n = asked.length;
  await (await fetch(`${at}/kartu/adagambar1/langit-siang.jpg`)).arrayBuffer();
  assert.equal(asked.length, n, 'kedua kalinya dari simpanan');
  assert.deepEqual(readdirSync(path.join(data, 'kartu/1')).filter((f) => f.startsWith('ada')), ['adagambar1_langit-siang.jpg']);

  // Menyamar jadi WhatsApp untuk ribuan lagu: pencariannya berhenti di jatah per pengunjung.
  const start = asked.length;
  await Promise.all(Array.from({ length: 60 }, (_, i) => fetch(`${at}/song/acakacak${100 + i}`, WA).then((r) => r.text())));
  const looked = new Set(asked.slice(start).filter((u) => u.includes('oembed')).map((u) => u.match(/acakacak\d+/)[0]));
  assert.ok(looked.size > 10 && looked.size < 40, `${looked.size} lagu dicari`);
  await songOf('tidakada01', async () => { throw new Error('hilang'); });
  assert.equal((await fetch(`${at}/kartu/tidakada01/kaca.jpg`)).status, 404);
  assert.match(await (await fetch(`${at}/song/tidakada01`, WA)).text(), /Lagu untukmu di Freease/);
  const fail = await fetch(`${at}/kartu/rusakrusak1/kaca.jpg`, { redirect: 'manual' });
  assert.deepEqual([fail.status, fail.headers.get('location'), fail.headers.get('cache-control')], [302, 'https://i.ytimg.com/vi/rusakrusak1/hqdefault.jpg', 'no-store']);
  open = false;
  assert.equal(await (await fetch(`${at}/song/adagambar1`, WA)).text(), 'biasa', 'server berkata sandi tidak membocorkan apa pun');
  for (const ua of ['TelegramBot (like TwitterBot)', 'facebookexternalhit/1.1', 'Mozilla/5.0 (compatible; Discordbot/2.0)']) assert.ok(PREVIEW.test(ua));
  assert.ok(!PREVIEW.test('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36'));
});

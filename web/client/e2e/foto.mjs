// Foto layar tampilan hasil build dengan daftar & gambar dari situs yang tayang (atau SUMBER=https://…). Lagu, klip, dan
// videonya tiruan: memutar lewat situs itu membuat servernya terlalu sering meminta ke YouTube, lalu ditolak.
//   node e2e/foto.mjs KELUAR alur tema ukuran,ukuran     mis.  node e2e/foto.mjs hasil musik langit hp390,laptop
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [out, flow, theme, devices] = process.argv.slice(2);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const express = createRequire(path.join(root, 'server/package.json'))('express');
const dist = path.join(root, 'client/dist');
const live = process.env.SUMBER || 'https://freease.cloud';
const sleep = (ms) => new Promise((f) => setTimeout(f, ms));
mkdirSync(out, { recursive: true });

const SIZES = { hp320: [320, 568, 1], hp360: [360, 640, 1], hp390: [390, 844, 1], miring: [844, 390, 1], tab: [820, 1180, 1], laptop: [1366, 768, 0], tv: [1920, 1080, 0] };
const until = (test, then = '', n = 100) => `await new Promise(r=>{let n=0;const t=setInterval(()=>{const e=${test};if(e||++n>${n}){clearInterval(t);r()}},150)});${then}`;
const click = (q) => `document.querySelector(${JSON.stringify(q)})?.click();`;
const OPEN = `(document.querySelector('.mini')||document.querySelector('.pb-art')).click();`;
const scroll = (q) => `document.querySelector('.np-scroll')?.scrollTo({top:document.querySelector('${q}')?.offsetTop??0,behavior:'instant'});`;
const turun = (y) => `document.querySelector('.main').scrollTo({top:${y},behavior:'instant'});`;
/** Foto contoh untuk tema buatan sendiri: pantai saat matahari terbenam, digambar di kanvas. */
const FOTO = `const c=document.createElement('canvas');c.width=1200;c.height=1600;const g=c.getContext('2d');let l=g.createLinearGradient(0,0,0,1000);[['#1d2b5c',0],['#7b4a86',.4],['#f08a5d',.75],['#ffd89a',1]].forEach(([k,p])=>l.addColorStop(p,k));g.fillStyle=l;g.fillRect(0,0,1200,1000);
g.fillStyle='#fff3cf';g.beginPath();g.arc(780,880,90,0,7);g.fill();l=g.createLinearGradient(0,980,0,1600);l.addColorStop(0,'#e89a6a');l.addColorStop(.4,'#3c4f86');l.addColorStop(1,'#101a38');g.fillStyle=l;g.fillRect(0,980,1200,620);
g.fillStyle='rgba(255,236,190,.5)';for(let i=0;i<70;i++)g.fillRect(700+Math.sin(i*7)*(20+i*3),990+i*8,60+Math.cos(i*5)*40,3);g.fillStyle='#141a35';[[0,900,420,120],[180,840,260,180]].forEach(([x,y,w,h])=>{g.beginPath();g.moveTo(x-80,1010);g.quadraticCurveTo(x+w/2,y-h,x+w+120,1010);g.fill()});
c.toBlob(b=>{const d=new DataTransfer();d.items.add(new File([b],'pantai.jpg',{type:'image/jpeg'}));const e=document.querySelector('input[type=file]');e.files=d.files;e.dispatchEvent(new Event('change',{bubbles:true}))},'image/jpeg',.9);`;
// [nama foto, alamat (kosong = lanjut dari yang tadi), kode, jeda sesudahnya]
const FLOWS = {
  musik: [
    ['', '/search?q=hati hati di jalan tulus', until(`document.querySelector('.main .song-row')`, click('.main .song-row')), 3500],
    ['putar', '', OPEN, 6000],
    ['lirik', '', scroll('.np-lyrics'), 2500],
    ['tentang', '', scroll('.np-about'), 3500],
    ['antrean', '', click('.np-extra [aria-label="Antrean"]'), 1200],
    ['tambah', '', `${click('.np-side .tab:nth-child(2)')}setTimeout(()=>{${click('.add-queue')}},300);`, 1800],
    ['tambah-cari', '', `const e=document.querySelector('.qa input');if(e){Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'tulus');e.dispatchEvent(new Event('input',{bubbles:true}));setTimeout(()=>e.form.requestSubmit(),80);}${until(`document.querySelectorAll('.qa-row img').length>4`)}[...document.querySelectorAll('.qa-row')].slice(1,3).forEach(x=>x.click());`, 1500],
    ['tambah-video', '', `document.querySelectorAll('.qa .seg button')[1]?.click();${until(`document.querySelectorAll('.qa-row .vthumb').length>4`)}`, 2000],
    ['', '', click('.qa-top .btn'), 400],
    ['melayang', '', `${click('.np-extra [aria-label="Lirik melayang"]')}${click('.np-top [aria-label="Tutup"]')}`, 2500],
    ['beranda', '/music', until(`document.querySelectorAll('.main img').length>6`), 2500],
  ],
  stream: [
    ['beranda', '/stream', until(`document.querySelectorAll('.pcard img').length>6`), 3000],
    ['rincian', '/stream/anime', until(`document.querySelector('.pcard')`, click('.pcard')), 5000],
    ['tonton', '', until(`document.querySelector('.page .btn.primary')`, click('.page .btn.primary')) + until(`(document.querySelector('.vplayer video')?.currentTime??0)>1`), 800],
    ['menu', '', click('.vplayer [aria-label="Pengaturan pemutar"]'), 800],
    ['komik', '/stream/komik', until(`document.querySelectorAll('.pcard img').length>6`), 3000],
    ['jadwal', '/stream/jadwal', '', 3000],
  ],
  // Dua alur ini memakai daftar lagu tiruan (LAGU), tanpa bertanya ke situs mana pun.
  inti: [
    ['', '/search?q=a', until(`document.querySelector('.main .song-row')`, click('.main .song-row:nth-of-type(1)')), 2500],
    ['putar', '', OPEN, 3000], ['lirik', '', scroll('.np-lyrics'), 1200], ['', '', click('.np-top [aria-label="Tutup"]'), 500],
    ['beranda', '/music', '', 2500], ['setelan', '/settings', '', 1200],
  ],
  tema: [
    ['', '/search?q=a', until(`document.querySelector('.main .song-row')`, click('.main .song-row:nth-of-type(1)')), 2000],
    ['halaman', '/tema', until(`document.querySelectorAll('.tp').length>11`), 2500], ['halaman-2', '', turun(700), 1200], ['halaman-3', '', turun(1500), 1200], ['halaman-4', '', turun(3000), 1200],
    ['lagu', '', `[...document.querySelectorAll('.st-now .btn')][0]?.click();`, 1500], ['lagu-langit', '', click('.st [aria-label="Langit"]'), 1200], ['', '', click('.st-top .btn'), 500],
    ['buat', '/tema/buat', '', 900], ['buat-atur', '', FOTO, 2500], ['buat-atur-2', '', `document.querySelector('.main').scrollTo({top:640,behavior:'instant'});`, 900],
    ['', '', click('.mk-end .primary'), 1800], ['', '/tema', click('.st-now .btn'), 900], ['', '', click('.st > .chip'), 500], ['', '', click('.st-top .btn'), 500], ['punya-beranda', '/music', '', 2500], ['punya-putar', '', OPEN, 2500], ['punya-halaman', '/tema', '', 2000],
    ['equalizer', '/settings', `document.querySelector('[aria-label="Equalizer"]').click();setTimeout(()=>document.querySelector('.eq').scrollIntoView({block:'center',behavior:'instant'}),300);`, 1500],
  ],
  lain: [
    ['audius', '/search', `[...document.querySelectorAll('.src-switch button')].pop().click();${until(`document.querySelectorAll('.main .song-row img').length>4`)}`, 1500],
    ['depan', '/', '', 5000], ['cari', '/search', '', 2500], ['koleksi', '/library', '', 1500], ['setelan', '/settings', '', 1800],
    ['statistik', '/stats', '', 1800], ['profil', '/profile', '', 2200],
  ],
};

const app = express();
app.get('/sw.js', (q, r) => r.status(404).end());
const wav = Buffer.alloc(44 + 8000 * 300, 128);
wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40);
const suara = path.join(mkdtempSync(path.join(os.tmpdir(), 'suara-')), 'a.wav');
writeFileSync(suara, wav);
app.get('/api/stream/:id', (q, r) => r.sendFile(suara));
app.get('/api/video/:id', (q, r) => r.sendFile(path.join(root, 'client/e2e/klip.webm')));
app.get('/api/playable/:id', (q, r) => r.json({ ok: true }));
app.get('/api/formats/:id', (q, r) => r.json({ heights: [720] }));
app.get('/api/moment/:id', (q, r) => r.json({ video: null, start: 0, heat: [] }));
if (flow === 'inti' || flow === 'tema') {
  const LAGU = [['cBlCWnGmqI4', 'Melangitkanmu', 'Ghea Indrawari'], ['60ItHLz5WEA', 'Faded', 'Alan Walker'], ['hT_nvWreIhg', 'Counting Stars', 'OneRepublic'], ['JGwWNGJdvx8', 'Shape of You', 'Ed Sheeran'], ['YQHsXMglC9A', 'Hello', 'Adele'], ['RgKAFK5djSk', 'See You Again', 'Wiz Khalifa, Charlie Puth'], ['fJ9rUzIMcZQ', 'Bohemian Rhapsody', 'Queen'], ['CevxZvSJLk8', 'Roar', 'Katy Perry'], ['OPf0YbXqDm0', 'Uptown Funk', 'Mark Ronson, Bruno Mars']]
    .map(([id, title, artist], i) => ({ id, title, artist, duration: 210 + i * 13, thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` }));
  app.get('/api/config', (q, r) => r.json({ needsPassword: false, authed: true, voice: [], version: 'foto' }));
  app.get('/api/search', (q, r) => r.json({ songs: LAGU, next: null }));
  app.get('/api/related/:id', (q, r) => r.json(LAGU.slice(1)));
  app.get('/api/lyrics', (q, r) => r.json({ synced: ['Baris pertama yang sedang dinyanyikan', 'lalu baris kedua menyusul pelan', 'baris ketiga sedikit lebih panjang dari yang lain', 'dan baris keempat', 'baris kelima', 'baris keenam menutup baitnya'].map((x, i) => `[00:${String(i * 4).padStart(2, '0')}.00]${x}`).join('\n'), plain: null, source: 'contoh' }));
  app.use('/api', (q, r, next) => (/^\/(stream|video|playable|formats|moment|videoinfo)\//.test(q.path) ? next() : r.status(404).json({ error: 'tidak ada' })));
}
app.get('/api/captions/:id', (q, r) => r.status(404).json({ error: 'tidak ada' }));
app.get('/api/videoinfo/:id', (q, r) => r.json({ description: 'Keterangan lagu dari kanalnya.', likes: 678000, subscribers: null, uploadDate: '20220303', views: 135000000, channel: 'Kanal', album: null, released: null, chapters: [], captions: [] }));
app.use(['/api', '/voice'], async (q, r) => {
  try {
    const up = await fetch(live + q.originalUrl, { headers: q.headers.range ? { range: q.headers.range } : {} });
    r.status(up.status);
    for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) if (up.headers.get(h) && !(h === 'content-length' && up.headers.get('content-encoding'))) r.set(h, up.headers.get(h));
    const rd = up.body?.getReader();
    r.on('close', () => rd?.cancel().catch(() => {}));
    for (let c = await rd?.read(); c && !c.done; c = await rd.read()) if (!r.write(c.value)) await new Promise((f) => { r.once('drain', f); r.once('close', f); });
    r.end();
  } catch { if (!r.headersSent) r.status(502); r.end(); }
});
app.use(express.static(dist));
app.get('*', (q, r) => r.sendFile(path.join(dist, 'index.html')));
const srv = app.listen(0, '127.0.0.1');
await new Promise((f) => srv.on('listening', f));
const base = `http://127.0.0.1:${srv.address().port}`;

const chrome = spawn(process.env.CHROMIUM || 'chromium', ['--headless=new', '--no-sandbox', '--mute-audio', '--remote-debugging-port=0', '--autoplay-policy=no-user-gesture-required', `--user-data-dir=${mkdtempSync(path.join(os.tmpdir(), 'foto-'))}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const ws = new WebSocket(await new Promise((f) => { let b = ''; chrome.stderr.on('data', (d) => { b += d; const m = /ws:\/\/\S+/.exec(b); if (m) f(m[0]); }); }));
await new Promise((f) => { ws.onopen = f; });
let n = 0;
const wait = new Map();
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id) { wait.get(m.id)?.(m.result); wait.delete(m.id); }
  else if (m.method === 'Runtime.exceptionThrown') console.log('GALAT', flow, theme, m.params.exceptionDetails.exception?.description?.split('\n').slice(0, 2).join(' / '));
};
const cmd = (method, params = {}, sessionId) => new Promise((f) => { wait.set(++n, f); ws.send(JSON.stringify({ id: n, method, params, sessionId })); });
await Promise.all(devices.split(',').map(async (dev) => {
  const [width, height, touch] = SIZES[dev];
  const { browserContextId } = await cmd('Target.createBrowserContext');
  const { targetId } = await cmd('Target.createTarget', { url: 'about:blank', browserContextId, width, height });
  const { sessionId: s } = await cmd('Target.attachToTarget', { targetId, flatten: true });
  await cmd('Page.enable', {}, s); await cmd('Runtime.enable', {}, s);
  const state = { theme, ...(dev === 'tv' ? { navMode: 'dpad' } : {}) };
  await cmd('Page.addScriptToEvaluateOnNewDocument', { source: `if(!sessionStorage.x){sessionStorage.x=1;localStorage['freease-settings']=JSON.stringify({state:${JSON.stringify(state)},version:3})}` }, s);
  await cmd('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: !!touch }, s);
  if (touch) await cmd('Emulation.setTouchEmulationEnabled', { enabled: true }, s);
  await cmd('Emulation.setFocusEmulationEnabled', { enabled: true }, s);
  for (const [name, url, code, pause] of FLOWS[flow]) {
    if (url) { await cmd('Page.navigate', { url: base + url }, s); await sleep(1500); }
    if (code) await cmd('Runtime.evaluate', { expression: `(async()=>{${code}})()`, awaitPromise: true, userGesture: true }, s);
    await sleep(pause);
    if (!name) continue;
    const shot = await cmd('Page.captureScreenshot', { format: 'jpeg', quality: 74 }, s);
    if (shot) writeFileSync(path.join(out, `${flow}-${theme}-${dev}-${name}.jpg`), Buffer.from(shot.data, 'base64'));
  }
}));
chrome.kill();
process.exit(0);

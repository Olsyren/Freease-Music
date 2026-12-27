// Uji pemutar di Chromium sungguhan dengan server tiruan (tanpa YouTube, tanpa internet).
//   npm run build && npm run e2e          (CHROMIUM=/jalur/chromium bila bukan `chromium`)
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const express = createRequire(path.join(root, 'server/package.json'))('express');
const dist = path.join(root, 'client/dist');
const sleep = (ms) => new Promise((f) => setTimeout(f, ms));
const tmp = mkdtempSync(path.join(os.tmpdir(), 'freease-e2e-'));

// WAV 60 detik, 8 kHz mono 8 bit.
const wav = Buffer.alloc(44 + 480_000, 128);
wav.write('RIFF'); wav.writeUInt32LE(36 + 480_000, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28);
wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(480_000, 40);
writeFileSync(path.join(tmp, 'a.wav'), wav);
writeFileSync(path.join(tmp, 'rusak.mp3'), 'rusak');

// Perilaku server dipilih lewat kata di alamat halaman (Referer): lambat, tunda, rusak, putus,
// batas (YouTube membatasi server 5 dtk), hilang (server tak terjangkau 5 dtk).
const since = {};
const downFor = (w) => Date.now() - (since[w] ??= Date.now()) < 5000;
const asked = {};
/** YouTube menolak lama: cuma lagu 1 (tolak), atau lagu 1 sampai 8 (tolakbanyak). */
const denied = (q) => ref(q, 'tolak') && Array.from({ length: ref(q, 'tolakbanyak') ? 8 : 1 }, (_, i) => id(i + 1)).includes(q.params.id);
const told = {}; // keterangan lagu yang ikut dikirim klien
const id = (i) => `LaguUji${String(i).padStart(4, '0')}`;
const song = (i) => ({ id: id(i), title: `Lagu ${i}`, artist: 'Artis', duration: 60 });
const songs = (n, from = 0) => Array.from({ length: n }, (_, i) => song(from + i));
const ref = (q, w) => (q.headers.referer || '').includes(w);
const broken = new Set();
const app = express();
app.get('/sw.js', (q, r) => r.status(404).end());
app.get('/api/config', (q, r) => r.json({ needsPassword: false, authed: true, voice: [], version: 'x' }));
const terbuka = (n) => songs(n, 70).map((x) => ({ ...x, id: `audius-uji${x.title.slice(5)}`, title: `Terbuka ${x.title.slice(5)}` }));
app.get('/api/search', (q, r) => r.json({ songs: String(q.query.type).startsWith('audius') ? terbuka(3) : q.query.type === 'videos' ? songs(4, 50) : songs(6), next: null }));
app.get('/api/song/:id', (q, r) => r.json(song(0)));
app.get('/api/related/:id', (q, r) => setTimeout(() => r.json(songs(20, 100)), ref(q, 'lambat') ? 1500 : 0));
app.get('/api/playable/:id', (q, r) => {
  if (ref(q, 'hilang') && downFor('hilang')) return q.socket.destroy();
  if (ref(q, 'batas') && downFor('batas')) { asked[q.params.id] = 1; return r.json({ ok: false, blocked: true, retryAfter: 3 }); }
  if (denied(q)) return r.json({ ok: false, blocked: true, retryAfter: ref(q, 'tolakbentar') ? 3 : 600 });
  r.json({ ok: !ref(q, 'rusak'), gone: ref(q, 'rusak') });
});
app.get('/api/stream/:id', (q, r) => {
  if (q.query.t) told[q.params.id] = `${q.query.t}|${q.query.a}|${q.query.d}`;
  const bad = denied(q) || q.params.id === id(1) && (ref(q, 'rusak') || (ref(q, 'putus') && !broken.has(1) && broken.add(1)));
  if (bad) return r.status(502).end();
  if (ref(q, 'hilang') && downFor('hilang')) return q.socket.destroy();
  if (ref(q, 'batas') && downFor('batas')) { asked[q.params.id] = 1; return r.status(503).end(); }
  setTimeout(() => r.sendFile(path.join(tmp, 'a.wav')), ref(q, 'tunda') ? 1500 : 0);
});
// ---- Freease Stream: skenario dipilih lewat id episode; "videonya" berkas suara yang sama.
const fsDown = {};
const fsDead = new Set();
const video = (kind, label, quality) => ({ label, quality, type: 'mp4', url: `/api/fs/media?u=${kind}`, ok: true });
const EPS = {
  mati: () => [video('mati1', 'A', '720p'), video('baik', 'B', '720p')],
  basi: (q) => (q.query.fresh ? [video('baru', 'A', '720p')] : [video('mati2', 'A', '720p')]),
  lain: () => [video('mati3', 'A', '720p')],
  habis: () => (fsDead.has('sembuh') ? [video('sembuh', 'A', '720p')] : [video('mati4', 'A', '720p')]),
  putus: () => [video('putus', 'A', '720p'), video('baik2', 'B', '720p')],
  lambat: () => [video('tetes', 'A', '720p'), video('ringan', 'A', '360p')],
  satu: () => [video('baik3', 'A', '720p')], dua: () => [video('baik4', 'B', '720p')],
};
app.get('/api/fs/ping', (q, r) => (Date.now() < (fsDown.putus ?? 0) ? q.socket.destroy() : r.status(204).end()));
app.get('/api/fs/episode/:id', (q, r) => {
  const e = q.params.id;
  if (!EPS[e]) return r.status(404).json({ error: 'tidak ada' });
  r.json({ id: e, number: e === 'dua' ? '2' : '1', title: e, anime: { id: `judul-${e}`, title: `Judul ${e}`, cover: null, genres: [] }, prev: null, next: e === 'satu' ? { id: 'dua', number: '2' } : null, sources: EPS[e](q), downloads: [], episodes: [{ id: 'satu', number: '1', title: '1' }, { id: 'dua', number: '2', title: '2' }] });
});
app.get('/api/fs/episode-elsewhere', (q, r) => r.json(q.query.id === 'judul-lain' ? [{ source: 'Lain', animeId: 'x', episodeId: 'y', sources: [video('baik5', 'C', '480p')] }] : []));
app.get('/api/fs/anime/alternatives', (q, r) => r.json([]));
app.get('/api/fs/media', (q, r) => {
  const k = q.query.u;
  asked[`video-${k}`] = (asked[`video-${k}`] ?? 0) + 1;
  if (k.startsWith('mati')) return r.status(410).end();
  if (k === 'putus') {
    if (Date.now() < (fsDown.putus ?? 0)) return q.socket.destroy();
    if (!fsDown.putus) { // 8 detik pertama terkirim, lalu sambungan hilang 5 detik
      r.writeHead(200, { 'content-type': 'audio/wav', 'content-length': wav.length, 'accept-ranges': 'bytes' });
      r.write(wav.subarray(0, 64_000));
      setTimeout(() => { fsDown.putus = Date.now() + 5000; q.socket.destroy(); }, 1500);
      return;
    }
  }
  if (k === 'tetes') { // data mengalir, tapi jauh lebih lambat dari yang dibutuhkan
    r.writeHead(200, { 'content-type': 'audio/wav', 'content-length': wav.length });
    let at = 0;
    const t = setInterval(() => { r.write(wav.subarray(at, at + 4)); at += 4; }, 400);
    q.on('close', () => clearInterval(t));
    return;
  }
  r.sendFile(path.join(tmp, 'a.wav'));
});
app.get('/api/uji/sembuh', (q, r) => { fsDead.add('sembuh'); r.json(1); });
app.get('/api/uji/video', (q, r) => r.json(asked[`video-${q.query.u}`] ?? 0));
app.get('/api/uji/keterangan', (q, r) => r.json(told[q.query.id] ?? null));
app.get('/api/uji/diminta', (q, r) => r.json(Object.keys(asked).filter((k) => !k.startsWith('video-')).length));
// ---- Tampilan: lagu dengan klip, lirik, dan keterangan (halaman yang alamatnya memuat "momen").
const only = (f) => (q, r, next) => (ref(q, 'momen') ? f(q, r) : next());
app.get('/api/moment/:id', only((q, r) => r.json({ video: 'KlipUji0001', start: 6, heat: Array.from({ length: 100 }, (_, i) => (i > 40 && i < 48 ? 90 : 60 - i * 0.4)) })));
app.get('/api/video/:id', only((q, r) => r.sendFile(path.join(root, 'client/e2e/klip.webm'))));
app.get('/api/lyrics', only((q, r) => r.json({ synced: Array.from({ length: 20 }, (_, i) => `[00:${String(i * 3).padStart(2, '0')}.00]Baris lirik ${i + 1}`).join('\n'), plain: null, source: 'uji' })));
app.get('/api/videoinfo/:id', only((q, r) => r.json({ description: 'Keterangan lagu uji', views: 12345, likes: 678, chapters: [], captions: [] })));
app.use('/api', (q, r) => r.status(404).json({ error: 'tidak ada' }));
app.use(express.static(dist));
app.get('*', (q, r) => r.sendFile(path.join(dist, 'index.html')));
const srv = app.listen(0, '127.0.0.1');
await new Promise((f) => srv.on('listening', f));
const base = `http://127.0.0.1:${srv.address().port}`;

const chrome = spawn(process.env.CHROMIUM || 'chromium', ['--headless=new', '--no-sandbox', '--mute-audio', '--remote-debugging-port=0', '--autoplay-policy=no-user-gesture-required', `--user-data-dir=${tmp}/profil`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((f, no) => { let b = ''; chrome.on('error', no); chrome.stderr.on('data', (d) => { b += d; const m = /ws:\/\/\S+/.exec(b); if (m) f(m[0]); }); });
const ws = new WebSocket(wsUrl);
await new Promise((f) => { ws.onopen = f; });
let n = 0;
const wait = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); const w = wait.get(m.id); if (!w) return; wait.delete(m.id); if (m.error) w[1](new Error(m.error.message)); else w[0](m.result); };
const cmd = (method, params = {}, sessionId) => new Promise((a, b) => { wait.set(++n, [a, b]); ws.send(JSON.stringify({ id: n, method, params, sessionId })); });

const HELP = `Object.defineProperty(Navigator.prototype,'maxTouchPoints',{get:()=>1});
window.T={z:ms=>new Promise(f=>setTimeout(f,ms)),row:i=>document.querySelectorAll('.main .song-row')[i],
btn:l=>document.querySelector('.player-bar [aria-label="'+l+'"]'),pp:()=>document.querySelector('.pb-center .play-btn'),m:()=>document.querySelector('.media-el'),
ui:()=>document.querySelector('.player-bar .title')?.textContent,au:()=>'Lagu '+Number(T.m().dataset.song.slice(7)),
q:()=>JSON.parse(localStorage['freease-queue']||'{}'),toast:()=>document.querySelector('.toast')?.textContent||'',on:()=>!T.m().paused,
until:async f=>{for(let i=0;i<80&&!f();i++)await T.z(50);return !!f()}};
window.SpeechRecognition=window.webkitSpeechRecognition=class{start(){const s=window.UCAP;if(s)setTimeout(()=>{this.onresult({resultIndex:0,results:[Object.assign([{transcript:s}],{isFinal:true})]});this.onend()},200)}abort(){}};`;
async function open(url, pre = '', size = null) {
  const { browserContextId } = await cmd('Target.createBrowserContext');
  const { targetId } = await cmd('Target.createTarget', { url: 'about:blank', browserContextId, width: 1300, height: 850 });
  const { sessionId: s } = await cmd('Target.attachToTarget', { targetId, flatten: true });
  await cmd('Page.enable', {}, s);
  await cmd('Emulation.setFocusEmulationEnabled', { enabled: true }, s);
  if (size) await cmd('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: true }, s);
  await cmd('Page.addScriptToEvaluateOnNewDocument', { source: `${HELP}if(!sessionStorage.siap){sessionStorage.siap=1;${pre}}` }, s);
  await cmd('Page.navigate', { url: base + url }, s);
  const ev = async (code) => {
    const r = await cmd('Runtime.evaluate', { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true }, s);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description);
    return r.result.value;
  };
  const target = url.startsWith('/search') && !url.includes('youtu') ? '.main .song-row' : url.startsWith('/stream/watch') ? '.vplayer' : url === '/' ? '.scene' : '.page';
  for (let i = 0; i < 80; i++) { await sleep(100); if (await ev(`return !!document.querySelector('${target}')`).catch(() => false)) break; }
  const key = (k, c) => cmd('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: c }, s);
  return { ev, key, cmd: (m, p) => cmd(m, p, s) };
}
const PLAY = `T.row(0).click();await T.until(()=>T.on()&&T.m().currentTime>0);`;
const run = (url, code, pre) => async () => (await open(url, pre)).ev(code);
const VP = `const b=()=>document.querySelector('.vplayer'),v=()=>b()?.querySelector('video'),lama=async(f,n=25)=>{for(let i=0;i<n*10&&!f();i++)await T.z(100);return !!f()},jalan=()=>b()?.dataset.phase==='play'&&!v().paused&&v().currentTime>.3,kini=()=>b().dataset.server;`;
const nonton = (ep, code) => run(`/stream/watch/${ep}`, VP + code);
const NP = `document.querySelector('.player-bar [title^="Layar pemutar"]').click();await T.z(200);document.querySelector('.np [aria-label="Kecepatan & timer"]').click();await T.z(200);`;

// Pemutar resmi YouTube tiruan: waktunya jalan sendiri, video UYTBAD ditolak pemiliknya (kode 150).
const YT = `window.UYT=[];window.YT={Player:class{constructor(el,o){const f=document.createElement('iframe');f.title='tiruan';el.replaceWith(f);Object.assign(this,{o,t:0,s:-1,n:0});UYT.push(this);setInterval(()=>{if(this.s===1)this.t+=.1},100);setTimeout(()=>o.events.onReady({}),150)}
st(x){this.s=x;setTimeout(()=>this.o.events.onStateChange({data:x}),10)}loadVideoById(v){this.v=v.videoId;this.t=v.startSeconds||0;this.n++;if(this.v===window.UYTBAD){setTimeout(()=>this.o.events.onError({data:150}),50);return}this.st(-1);setTimeout(()=>this.st(3),50);setTimeout(()=>this.st(1),150)}
playVideo(){if(this.s!==1)this.st(1)}pauseVideo(){if(this.s===1)this.st(2)}stopVideo(){this.s=5}seekTo(t){this.t=t}getCurrentTime(){return this.t}getDuration(){return 60}getVideoLoadedFraction(){return 1}setVolume(){}setPlaybackRate(){}}};
window.host=()=>document.querySelector('.video-host');window.kotak=e=>e.getBoundingClientRect();window.utuh=()=>{const r=kotak(host());return getComputedStyle(host()).display!=='none'&&r.width>=200&&r.height>=200&&r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight};
window.timpa=q=>{const a=kotak(host()),e=document.querySelector(q),b=e&&kotak(e);return !!b&&b.width>0&&Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1};`;

/** Halaman membuat tema: mengirim berkas, menggeser penggeser, dan melihat latar yang terpasang. */
const MAKE = `const gambar=(a,b)=>new Promise(f=>{const c=document.createElement('canvas');c.width=900;c.height=600;const g=c.getContext('2d');g.fillStyle=a;g.fillRect(0,0,900,600);g.fillStyle=b;g.fillRect(0,330,900,270);c.toBlob(x=>f(new File([x],'pantai.png',{type:'image/png'})),'image/png')});
const kirim=async f=>{const d=new DataTransfer();d.items.add(f);const e=document.querySelector('input[type=file]');e.files=d.files;e.dispatchEvent(new Event('change',{bubbles:true}));const t=performance.now();for(let i=0;i<4&&!await T.until(()=>document.querySelector('.mk-phone'));i++);if(!document.querySelector('.mk-phone'))throw Error('pratinjau tidak muncul dalam '+Math.round(performance.now()-t)+' ms, layarnya: '+document.querySelector('.main').innerText.slice(0,90)+' '+T.toast())};
const atur=(n,v)=>{const e=document.querySelector('.mk-form [aria-label="'+n+'"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}))};
const latar=()=>{const i=document.querySelector('#root > .scene .sc-own img');return i&&i.complete&&i.naturalWidth>100?'foto':''};`;
// ---- Tampilan
const THEMES = ['kaca', 'langit', 'galaksi', 'nusantara', 'piringan', 'hening', 'samudra', 'kota', 'sakura', 'rimba', 'piksel', 'komik'];
const HALVES = [THEMES.slice(0, 6), THEMES.slice(6)], THIRDS = [0, 4, 8].map((i) => THEMES.slice(i, i + 4));
const prefs = (state) => `localStorage['freease-settings']=JSON.stringify({state:${JSON.stringify(state)},version:3});`;
const LONG = { ...song(0), title: 'Judul Lagu yang Sengaja Dibuat Sangat Panjang Sekali (Original Motion Picture Soundtrack)', artist: 'Nama Artis yang Panjang, Artis Kedua, Artis Ketiga' };
const QUEUE = `localStorage['freease-queue']=JSON.stringify({queue:${JSON.stringify([LONG, ...songs(8, 1)])},index:0,from:''});`;
/** Jendela mini tiruan: P = berapa kali dibuka, X = ditutup, H(v) = halaman ditinggal/kembali. */
const PIP = `Object.defineProperty(Document.prototype,'pictureInPictureEnabled',{get:()=>true});window.P=0;window.X=0;let kecil=null;Object.defineProperty(document,'pictureInPictureElement',{get:()=>kecil});
HTMLVideoElement.prototype.requestPictureInPicture=async function(){P++;if(window.LAMBAT)await T.z(LAMBAT);kecil=this};document.exitPictureInPicture=async()=>{X++;const v=kecil;kecil=null;v.dispatchEvent(new Event('leavepictureinpicture'))};
window.H=v=>{Object.defineProperty(document,'hidden',{value:v,configurable:true});document.dispatchEvent(new Event('visibilitychange'))};`;
const ANDROID = `Object.defineProperty(Navigator.prototype,'userAgent',{get:()=>'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'});`;
/** Android 17: begitu sesi suara putus di layar mati, suara baru ditolak diam-diam. Nada penjaganya dicatat di SIAGA. */
const LAYAR_MATI = `${ANDROID}window.H=v=>{Object.defineProperty(document,'hidden',{value:v,configurable:true});document.dispatchEvent(new Event('visibilitychange'))};
const A=window.Audio,putar=HTMLMediaElement.prototype.play;window.Audio=function(...a){const e=new A(...a);if(/^blob:/.test(a[0]))window.SIAGA=e;return e};let putus=false;document.addEventListener('ended',()=>{putus=document.hidden&&(!window.SIAGA||SIAGA.paused)},true);
HTMLMediaElement.prototype.play=function(){return putus&&document.hidden?new Promise(()=>{}):putar.call(this)};`;
const KEMBALI = `const kembali=async()=>{history.back();await T.z(500);return location.pathname};const ketuk=async(q,t)=>{const c=()=>[...document.querySelectorAll(q)].find(e=>!t||e.textContent.includes(t));await T.until(c);c().click();await T.z(250)};`;
const goto = async (p, url, pre, ready) => {
  await p.ev(`${pre}window.LAMA=1;setTimeout(()=>location.assign(${JSON.stringify(url)}),0)`);
  for (let i = 0; i < 100; i++) { await sleep(50); if (await p.ev(`return !window.LAMA&&!!document.querySelector('${ready}')`).catch(() => false)) return; }
  throw new Error(`${url} tidak siap`);
};
// Buka layar pemutar, lalu tunggu animasi bukanya selesai.
const OPEN_NP = `await T.until(()=>document.querySelector('.mini'));document.querySelector('.mini').click();await T.until(()=>document.querySelector('.np-title'));const diam=q=>Promise.all([...document.querySelectorAll(q)].flatMap(e=>e.getAnimations()).map(a=>a.finished.catch(()=>{})));await diam('.np');`;
/** Bagian layar pemutar yang saling menimpa atau keluar layar; '' = rapi. */
const CLASH = `const cek=(harus)=>{const bagian=[['saklar','.np-top .seg'],['sampul','.np-cover > :not(svg),.tonearm > *,.np-video'],['judul','.np-title'],['bilah','.np-seek'],['tombol','.np-controls'],['ekstra','.np-extra'],['lirik','.np-peek']]
.flatMap(([n,q])=>[...document.querySelectorAll(q)].map(e=>[n,e.getBoundingClientRect()])).filter(([,r])=>r.width&&r.height);
const x=harus.filter(n=>!bagian.some(b=>b[0]===n)).map(n=>'tanpa '+n);bagian.forEach(([n,a],i)=>{if(a.left<-1||a.right>innerWidth+1||a.top<-1||a.bottom>innerHeight+1)x.push(n+' keluar layar');
bagian.slice(i+1).forEach(([m,b])=>{const w=Math.min(a.right,b.right)-Math.max(a.left,b.left),h=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);if(n!==m&&w>1&&h>1)x.push(n+' menimpa '+m+' '+Math.round(w)+'x'+Math.round(h))})});return x.join(', ')};
const POKOK=['saklar','judul','bilah','tombol','ekstra'];`;
const MAIN = `document.querySelector('.np-controls .play-btn').click();await T.until(()=>T.on()&&document.querySelector('.np-top .seg'));await T.z(60);await diam('.tonearm');`;
const neat = (w, h, themes, clip) => async () => {
  const p = await open('/music', QUEUE, [w, h]);
  const out = [];
  for (const theme of themes) {
    await goto(p, '/music', prefs({ theme }), '.page');
    const bad = await p.ev(`${OPEN_NP}${MAIN}${CLASH}return cek([...POKOK,'sampul'])`);
    if (bad) out.push(`${theme}: ${bad}`);
  }
  if (!clip) return out.join(' | ') || 'rapi';
  // Mode Video, dan latar momen (sampulnya mengecil ke samping judul di HP tegak).
  await goto(p, '/music?momen', prefs({ theme: 'kaca' }), '.page');
  const bad = await p.ev(`${OPEN_NP}${MAIN}${CLASH}const o=[];for(let i=0;i<120&&!document.querySelector('.np.moment');i++)await T.z(100);o.push(document.querySelector('.np.moment')?cek(POKOK):'klip tidak muncul');
    document.querySelectorAll('.np-top .seg button')[1].click();for(let i=0;i<120&&!document.querySelector('.np-video');i++)await T.z(100);await T.z(300);o.push(cek([...POKOK,'sampul']));return o.filter(Boolean).join(' / ')`);
  if (bad) out.push(`momen/video: ${bad}`);
  return out.join(' | ') || 'rapi';
};
// Lembar "Tambahkan ke antrean": buka, cari, ketuk baris menurut judulnya.
const ADD = `const urut=()=>T.q().queue.map(x=>Number(x.id.slice(7))).join(),baris=t=>[...document.querySelectorAll('.qa-row')].find(r=>r.querySelector('.title').textContent===t);
const ketuk=async t=>{await T.until(()=>baris(t));baris(t).click();await T.z(500)},pilih=async t=>{[...document.querySelectorAll('.qa .seg button')].find(b=>b.textContent===t).click();await T.z(150)};
const cari=async v=>{const e=document.querySelector('.qa input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}));await T.z(60);e.form.requestSubmit();await T.until(()=>document.querySelector('.qa-row'))};
const tambah=async()=>{await T.until(()=>document.querySelector('.add-queue'));document.querySelector('.add-queue').click();await T.until(()=>document.querySelector('.qa input'))};`;
const addFits = (w, h, themes, extra = []) => async () => {
  const p = await open('/music', QUEUE, [w, h]);
  const out = [];
  for (const [theme, watch] of [...themes.map((t) => [t, false]), ...extra]) {
    const pre = watch ? `localStorage['freease-queue']=JSON.stringify({queue:${JSON.stringify(songs(4).map((x) => ({ ...x, yt: true })))},index:0,from:''});` : '';
    await goto(p, '/music', prefs({ theme }) + pre, '.page');
    const bad = await p.ev(`${ADD}await T.until(()=>document.querySelector('.mini'));document.querySelector('.mini').click();await T.until(()=>document.querySelector('.np'));await T.z(400);
      const x=[],muat=q=>document.querySelectorAll(q).forEach(e=>{const r=e.getBoundingClientRect();if(!r.width||r.left<-1||r.right>innerWidth+1||e.scrollWidth>e.clientWidth+1)x.push((e.textContent||e.ariaLabel)+' terpotong')});
      (${watch}?[...document.querySelectorAll('.watch-next .tab')][1]:document.querySelector('.np-extra [aria-label="Antrean"]')).click();await T.until(()=>document.querySelector('.q-head'));muat('.q-head .btn');
      await tambah();if(document.querySelector('.qa .seg .on').textContent!==(${watch}?'Video':'Lagu'))x.push('jenis awalnya keliru');await cari('uji');
      const s=document.querySelector('.sheet');await Promise.all(s.getAnimations().map(a=>a.finished));const b=s.getBoundingClientRect();if(b.top<0||b.bottom>innerHeight+1||s.scrollWidth>s.clientWidth+1)x.push('lembar tidak muat '+[b.top,b.bottom,s.scrollWidth,s.clientWidth].map(Math.round));muat('.qa-top .btn,.qa .seg button,.qa-row');
      const [g1,g2]=[...document.querySelectorAll('.qa .seg')].map(e=>e.getBoundingClientRect().top);if(innerWidth>=360&&g1!==g2)x.push('pilihannya jadi dua baris');
      s.scrollTop=9999;await T.z(100);const h=document.querySelector('.qa-head').getBoundingClientRect();if(Math.abs(h.top-b.top)>2)x.push('kepala lembar ikut tergulir '+[h.top,b.top].map(Math.round));return x.join(', ')`);
    if (bad) out.push(`${theme}${watch ? ' tonton' : ''}: ${bad}`);
  }
  return out.join(' | ') || 'muat';
};
const PAGES = ['/music', '/search', '/library', '/liked', '/settings', '/tema', '/tema/buat', '/stats', '/profile', '/stream', '/stream/anime', '/stream/komik', '/stream/jadwal', '/stream/koleksi', '/'];
const themed = (theme, pages) => async () => {
  const p = await open('/music', QUEUE + prefs({ theme }), [360, 640]);
  const out = [];
  for (const url of pages) {
    await goto(p, url, '', url === '/' ? '.scene' : '.page');
    const bad = await p.ev(`await T.z(120);const h=document.documentElement,s=document.querySelector('.scene')?.getBoundingClientRect(),m=document.querySelector('.main')||h,x=[];
      if(h.dataset.theme!=='${theme}')x.push('temanya '+h.dataset.theme);if(!s||s.width<innerWidth||s.height<innerHeight)x.push('latar tema tidak penuh');
      if(${url !== '/'}&&!document.querySelector('.dock'))x.push('tanpa bilah bawah');
      if(h.scrollWidth>innerWidth+1||m.scrollWidth>m.clientWidth+1)x.push('melebar ke samping '+Math.max(h.scrollWidth,m.scrollWidth));return x.join(', ')`);
    if (bad) out.push(`${url}: ${bad}`);
  }
  return out.join(' | ') || 'ikut tema';
};

const tests = [
  ['dua Next serentak maju dua lagu', 'Lagu 2 Lagu 2', run('/search?q=a', `${PLAY}T.btn('Berikutnya').click();T.btn('Berikutnya').click();await T.z(500);return T.ui()+' '+T.au()`)],
  ['Next di ujung antrean menunggu radio lalu pindah', 'Lagu 100 Lagu 100', run('/search?q=lambat', `T.row(5).click();await T.z(300);T.btn('Berikutnya').click();await T.z(2200);return T.ui()+' '+T.au()`)],
  ['pilihan lagu selagi radio dimuat tidak ditimpa', 'Lagu 2 Lagu 2', run('/search?q=lambat', `T.row(5).click();await T.z(300);T.btn('Berikutnya').click();await T.z(200);T.row(2).click();await T.z(2200);return T.ui()+' '+T.au()`)],
  ['radio untuk antrean lama tidak masuk antrean baru', '6', run('/search?q=lambat', `T.row(5).click();await T.z(300);T.row(0).click();await T.z(2000);return String(T.q().queue.length)`)],
  ['lagu rusak dilewati', 'Lagu 2', run('/search?q=rusak', `T.row(1).click();await T.z(2200);return T.ui()`)],
  ['lagu pilihan sesudah lagu rusak tidak ikut dilewati', 'Lagu 3', run('/search?q=rusak', `T.row(1).click();await T.z(500);T.row(3).click();await T.z(1800);return T.ui()`)],
  ['gagal sekali di server: dicoba lagi, tidak dilewati', 'Lagu 1 true', run('/search?q=putus', `T.row(1).click();await T.z(1500);return T.ui()+' '+T.on()`)],
  ['gangguan di tengah lagu: posisi dan kecepatan tetap', 'posisi=true kecepatan=1.5', run('/search?q=a', `${PLAY}${NP}const r=document.querySelector('.sheet input[type=range]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(r,'1.5');r.dispatchEvent(new Event('input',{bubbles:true}));T.m().currentTime=20;await T.z(300);let e=0;T.m().addEventListener('emptied',()=>{e=1},{once:true});T.m().dispatchEvent(new Event('error'));await T.until(()=>e);await T.until(()=>T.on()&&T.m().currentTime>1);const t=T.m().currentTime;return 'posisi='+(t>=20&&t<24)+' kecepatan='+T.m().playbackRate`)],
  ['YouTube membatasi server: menunggu di lagu yang sama, lalu lanjut sendiri', 'YouTube sedang membatasi server true Lagu 0 Lagu 0 1', run('/search?q=batas', `T.row(0).click();await T.until(()=>document.querySelector('.wait-note'));const a=document.querySelector('.wait-note b').textContent;for(let i=0;i<160&&!T.on();i++)await T.z(50);await T.until(()=>T.m().currentTime>0&&!document.querySelector('.wait-note'));return a+' '+T.on()+' '+T.ui()+' '+T.au()+' '+await (await fetch('/api/uji/diminta')).json()`, prefs({ ytPlayer: 'off' }))],
  ['YouTube menolak lama: lagu berikutnya dicoba, tidak menunggu di tempat', 'Lagu 2 true', run('/search?q=tolak', `T.row(1).click();await T.until(()=>T.on()&&T.ui()==='Lagu 2'&&T.m().currentTime>0);return T.ui()+' '+T.on()`, prefs({ ytPlayer: 'off' }))],
  ['delapan lagu berturut-turut ditolak: tetap sampai ke lagu yang bisa', 'lanjut true', run('/search?q=tolakbanyak', `T.row(1).click();for(let i=0;i<4&&!await T.until(()=>T.on()&&Number(T.ui().slice(5))>8&&T.m().currentTime>0);i++);return (Number(T.ui().slice(5))>8?'lanjut':T.ui())+' '+T.on()`, prefs({ ytPlayer: 'off' }))],
  ['YouTube menolak: ditanya, lalu pemutar resmi jalan, bisa dijeda & dilompati, dan lagu berikutnya kembali tanpa iklan', 'Lagu 1 LaguUji0001 terlihat jeda lanjut lompat Lagu 2 sembunyi on', run('/search?q=tolak', `T.row(1).click();if(!await T.until(()=>document.querySelector('.wait-note.ask')))return 'tidak ditanya';
    if(UYT.length)return 'pemutar resmi dimuat sebelum disetujui';document.querySelector('.wait-note.ask .btn.primary').click();await T.until(()=>T.on()&&T.m().currentTime>.5);const o=[T.ui(),UYT[0].v,utuh()?'terlihat':'tidak terlihat'];
    T.pp().click();o.push(await T.until(()=>!T.on()&&UYT[0].s===2)?'jeda':'tidak jeda');T.pp().click();o.push(await T.until(()=>T.on()&&UYT[0].s===1)?'lanjut':'tidak lanjut');
    T.m().currentTime=30;await T.z(300);o.push(UYT[0].t>29&&T.m().currentTime>29?'lompat':'tidak lompat');UYT[0].st(0);await T.until(()=>T.ui()==='Lagu 2'&&T.on()&&T.m().currentTime>0);
    o.push(T.ui(),getComputedStyle(host()).display==='none'&&UYT[0].s===5?'sembunyi':'masih tampil',JSON.parse(localStorage['freease-settings']).state.ytPlayer);return o.join(' ')`, YT)],
  ['YouTube baru menolak sebentar: langsung ditanya, tidak disuruh menunggu', 'YouTube sedang menolak server', run('/search?q=tolakbentar', `T.row(1).click();await T.until(()=>document.querySelector('.wait-note'));return document.querySelector('.wait-note b')?.textContent`, YT)],
  ['YouTube menolak, pengguna tidak mau: dilewati dan tidak ditanya lagi', 'Lagu 2 off 0', run('/search?q=tolak', `T.row(1).click();await T.until(()=>document.querySelector('.wait-note.ask'));document.querySelector('.wait-note.ask .btn').click();await T.until(()=>T.on()&&T.ui()==='Lagu 2');
    return T.ui()+' '+JSON.parse(localStorage['freease-settings']).state.ytPlayer+' '+UYT.length`, YT)],
  ['pemutar resmi: video yang dilarang pemiliknya dilewati', 'Lagu 2 true', run('/search?q=tolak', `window.UYTBAD='${id(1)}';T.row(1).click();await T.until(()=>T.on()&&T.ui()==='Lagu 2'&&T.m().currentTime>0);return T.ui()+' '+T.on()`, YT + prefs({ ytPlayer: 'on' }))],
  ...[320, 360, 400].map((w) => [`Tampilan: pilihan sumber di Cari muat di layar ${w}`, 'muat', async () => (await open('/search', '', [w, 640])).ev(`await T.until(()=>document.querySelector('.src-switch button'));await document.fonts.ready;
    const s=document.querySelector('.src-switch').getBoundingClientRect(),b=[...document.querySelectorAll('.src-switch button')].map(e=>e.getBoundingClientRect());return b.length===3&&b.every(r=>r.left>=s.left-1&&r.right<=s.right+1)&&s.right<=innerWidth?'muat':'keluar '+Math.round(b[2].right-s.right)`)]),
  ...[[320, 568], [360, 740], [430, 932]].map(([w, h]) => [`Tampilan: pemutar resmi di ${w}x${h} selalu terlihat dan tidak menutupi tombol`, 'rapi', async () => {
    const p = await open('/search?q=tolak', YT + prefs({ ytPlayer: 'on' }), [w, h]);
    return p.ev(`const o=[];T.row(1).click();if(!await T.until(()=>T.on()&&T.m().currentTime>.3))return 'tidak jalan';await T.z(300);if(!utuh())o.push('melayang: tidak utuh');for(const q of ['.mini','.dock'])if(timpa(q))o.push('melayang menimpa '+q);
      ${OPEN_NP}await T.z(700);${CLASH}const st=document.querySelector('.np-stage').style;st.transform='translateY(9px)';await T.z(500);if(Math.abs(kotak(host()).top-kotak(document.querySelector('.np-video')).top)>2)o.push('videonya tertinggal saat tata letak bergeser');st.transform='';await T.z(500);
      const r=kotak(host()),v=kotak(document.querySelector('.np-video')||document.body);if(Math.abs(r.top-v.top)>2||r.width<200)o.push('layar pemutar: videonya tidak di tempatnya '+Math.round(r.width));for(const q of ['.np-title','.np-seek','.np-controls','.np-top'])if(timpa(q))o.push('menimpa '+q);o.push(cek(['judul','bilah','tombol','ekstra','sampul']));
      document.querySelector('.np-extra [aria-label="Lirik"]').click();await T.z(900);if(!utuh())o.push('tab lirik: tidak utuh');for(const q of ['.np-title','.np-seek','.np-controls','.np-top'])if(timpa(q))o.push('tab lirik: menimpa '+q);return o.filter(Boolean).join(' | ')||'rapi'`);
  }]),
  ['Bagikan: linknya membawa tema yang sedang dipakai, kartunya disiapkan', `/song/${id(2)}?t=langit-siang /kartu/${id(2)}/langit-siang.jpg?d=60`, run('/search?q=a', `let u='';Object.defineProperty(navigator,'share',{value:async(d)=>{u=d.url}});T.row(2).dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));const b=()=>[...document.querySelectorAll('button')].find(x=>x.textContent==='Bagikan');
    await T.until(b);b().click();const k=()=>performance.getEntriesByType('resource').find(r=>r.name.includes('/kartu/'));await T.until(k);return u.replace(location.origin,'')+' '+k().name.replace(location.origin,'')`, prefs({ theme: 'langit', skyMood: 'siang' }))],
  ['keterangan lagu ikut dikirim untuk mencari versi di sumber lain', 'Lagu 0|Artis|60', run('/search?q=a', `${PLAY}return (await fetch('/api/uji/keterangan?id=${id(0)}')).json()`)],
  ['sumber Audius: daftar ramai, diputar, tanpa pilihan Video', 'Terbuka 70 audius-uji70 tanpa saklar', async () => {
    const p = await open('/search?t=audius', prefs({ searchSource: 'audius' }));
    return p.ev(`await T.until(()=>T.row(0));T.row(0).click();await T.until(()=>T.on()&&T.m().currentTime>0);document.querySelector('.player-bar [title^="Layar pemutar"]').click();await T.until(()=>document.querySelector('.np-title'));await T.z(200);
      return T.ui()+' '+T.m().dataset.song+' '+(document.querySelector('.np-top .seg')?'ada saklar':'tanpa saklar')`);
  }],
  ['server tak terjangkau: menunggu, tidak melompat ke lagu lain', 'Internet terputus true Lagu 0', run('/search?q=hilang', `T.row(0).click();await T.until(()=>document.querySelector('.wait-note'));const a=document.querySelector('.wait-note b').textContent;for(let i=0;i<200&&!T.on();i++)await T.z(50);await T.until(()=>T.m().currentTime>0);return a+' '+T.on()+' '+T.ui()`)],
  ['jeda selagi menunggu: tidak mulai sendiri', 'false false', run('/search?q=batas-lain', `T.row(0).click();await T.until(()=>document.querySelector('.wait-note')||T.on());T.pp().click();await T.z(400);return T.on()+' '+!!document.querySelector('.wait-note')`)],
  ['lagu berikutnya disiapkan sebelum habis, lalu langsung bunyi', 'AUDIO blob: Lagu 1 true', run('/search?q=a', `${PLAY}T.m().currentTime=30;await T.z(3000);T.btn('Berikutnya').click();await T.until(()=>T.au()==='Lagu 1'&&T.m().currentTime>0);return T.m().tagName+' '+T.m().src.slice(0,5)+' '+T.ui()+' '+T.on()`)],
  ['habis di layar mati: pindah ke lagu berikutnya', 'Lagu 1 true', run('/search?q=a', `${PLAY}H(true);T.m().currentTime=30;await T.z(2500);T.m().currentTime=59.5;await T.until(()=>T.au()==='Lagu 1'&&T.on()&&T.m().currentTime>0);return T.ui()+' '+T.on()`, `window.H=v=>{Object.defineProperty(document,'hidden',{value:v,configurable:true});document.dispatchEvent(new Event('visibilitychange'))};`)],
  ['Android, lagu habis di layar mati: sesi suara tidak putus, lagu berikutnya bunyi; dijeda: penjaganya ikut diam', 'Lagu 1 true berulang | true true | true false', run('/search?q=a', `${PLAY}H(true);T.m().currentTime=30;await T.z(2500);T.m().currentTime=59.5;await T.until(()=>T.au()==='Lagu 1'&&T.on()&&T.m().currentTime>0);
    const o=[T.ui()+' '+T.on()+' '+(window.SIAGA?.loop?'berulang':'tanpa penjaga')];H(false);T.pp().click();await T.until(()=>!T.on());o.push(!T.on()+' '+!!window.SIAGA?.paused);T.pp().click();await T.until(()=>T.on());await T.z(100);o.push(T.on()+' '+(window.SIAGA?.paused??'tanpa penjaga'));return o.join(' | ')`, LAYAR_MATI)],
  ['Android, YouTube menolak di layar mati: tidak bertanya ke layar yang tertutup, lanjut ke lagu yang bisa', 'Lagu 2 true tidak bertanya', run('/search?q=tolak', `${PLAY}H(true);T.m().currentTime=59.5;for(let i=0;i<3&&!await T.until(()=>T.ui()==='Lagu 2'&&T.on()&&T.m().currentTime>0);i++);return T.ui()+' '+T.on()+' '+(document.querySelector('.wait-note.ask')?'bertanya':'tidak bertanya')`, LAYAR_MATI)],
  ['Tombol kembali: lembar, lirik, dan layar pemutar ditutup satu per satu, baru pindah halaman', 'lembar tutup /tema | lirik tutup pemutar ada /tema | pemutar tutup /tema | /settings', async () => {
    const p = await open('/settings', QUEUE, [390, 844]);
    return p.ev(`${KEMBALI}const ada=q=>!!document.querySelector(q),o=[];await ketuk('.set-row','Pilih tema');await ketuk('.st-now .btn');if(!ada('.sheet .st'))return 'lembar tidak terbuka';let u=await kembali();o.push((ada('.sheet')?'lembar masih ada ':'lembar tutup ')+u);
      ${OPEN_NP}await T.z(100);await ketuk('.np-extra [aria-label="Lirik"]');const lirik='.np-extra [aria-label="Lirik"].on';if(!ada(lirik))return 'lirik tidak terbuka';u=await kembali();o.push((ada(lirik)?'lirik masih ada ':'lirik tutup ')+(ada('.np')?'pemutar ada ':'pemutar hilang ')+u);u=await kembali();o.push((ada('.np')?'pemutar masih ada ':'pemutar tutup ')+u);o.push(await kembali());return o.join(' | ')`);
  }],
  ['Tombol kembali: ditutup lewat tombolnya atau pindah halaman dari dalam lembar, tidak ada tekanan yang terbuang', '/playlist /library /settings | /settings', async () => {
    const p = await open('/settings', QUEUE, [390, 844]);
    return p.ev(`${KEMBALI}const o=[];await ketuk('.dock-item','Koleksi');await ketuk('.main .btn','Playlist');const e=document.querySelector('.sheet input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'Uji');e.dispatchEvent(new Event('input',{bubbles:true}));await T.z(60);e.form.requestSubmit();await T.until(()=>/^\\/playlist/.test(location.pathname));await T.z(300);
      o.push(location.pathname.slice(0,9),await kembali(),await kembali());await ketuk('.set-row','Pilih tema');await ketuk('.st-now .btn');document.querySelector('.st-top .btn').click();await T.z(400);o.push('|',await kembali());return o.join(' ')`);
  }],
  ['dijeda browser saat aplikasi ditinggal: lanjut; dijeda lagi sesudahnya: tetap jeda', 'true false', run('/search?q=a', `${PLAY}H(true);T.m().pause();await T.z(400);const a=T.on();T.m().pause();await T.z(400);return a+' '+T.on()`, `window.H=v=>{Object.defineProperty(document,'hidden',{value:v,configurable:true});document.dispatchEvent(new Event('visibilitychange'))};`)],
  ['acak dimatikan: tampilan sama dengan audio', 'true', run('/search?q=a', `${PLAY}T.btn('Acak').click();await T.z(100);for(let i=0;i<8;i++){T.btn('Berikutnya').click();await T.z(200)}T.btn('Acak').click();await T.z(300);return String(T.ui()===T.au()&&T.q().queue[T.q().index].title===T.ui())`)],
  ['acak dimatikan: urutan asli kembali, lagu tambahan tetap ada', '0,1,2,3,4,5,4', run('/search?q=a', `${PLAY}T.btn('Acak').click();await T.z(200);T.row(4).dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));await T.z(200);[...document.querySelectorAll('.sheet-item')].find(e=>e.textContent==='Tambahkan ke antrean').click();await T.z(200);T.btn('Acak').click();await T.z(200);return T.q().queue.map(x=>x.title.slice(5)).join()`)],
  ['link lagu yang dibagikan membuka pemutar', '/music true true', run(`/song/${id(0)}`, `await T.until(()=>T.on());return location.pathname+' '+T.on()+' '+!!document.querySelector('.np')`)],
  ['link YouTube di kotak Cari membuka pemutar', '/music true', run(`/search?q=https%3A%2F%2Fyoutu.be%2F${id(0)}`, `await T.until(()=>document.querySelector('.np'));return location.pathname+' '+!!document.querySelector('.np')`)],
  ['Statistik tidak memuat ulang terus', 'true', run('/stats', `const a=C;await T.z(1500);return String(C-a<3)`, `window.C=0;const g=IDBIndex.prototype.getAll;IDBIndex.prototype.getAll=function(...a){C++;return g.apply(this,a)};`)],
  ['suara "naikkan volume" berlaku', '0.65 0.65', run('/search?q=a', `${PLAY}document.querySelector('.sidebar button.nav-item').click();await T.z(900);return T.m().volume.toFixed(2)+' '+Number(localStorage['freease-volume']).toFixed(2)`, `localStorage['freease-volume']='0.5';window.UCAP='naikkan volume';`)],
  ['asisten mendengar: dikecilkan sementara, pilihan volume tetap', '0.10 0.5 0.50', run('/search?q=a', `${PLAY}document.querySelector('.sidebar button.nav-item').click();await T.z(300);const a=T.m().volume.toFixed(2)+' '+localStorage['freease-volume'];document.querySelector('.assistant [aria-label="Tutup"]').click();await T.z(200);return a+' '+T.m().volume.toFixed(2)`, `localStorage['freease-volume']='0.5';`)],
  ['berkas lokal rusak diberi tahu', 'true', async () => {
    const p = await open('/local');
    const { root: doc } = await p.cmd('DOM.getDocument');
    const { nodeId } = await p.cmd('DOM.querySelector', { nodeId: doc.nodeId, selector: 'input[type=file]' });
    await p.cmd('DOM.setFileInputFiles', { nodeId, files: [path.join(tmp, 'rusak.mp3')] });
    return p.ev(`return String(await T.until(()=>/rusak atau formatnya/.test(T.toast())))`);
  }],
  ['tombol jeda berlaku selagi lagu dimuat', 'Jeda false Putar', run('/search?q=tunda', `T.row(0).click();await T.z(400);const l=T.pp().getAttribute('aria-label');T.pp().click();await T.z(1800);return l+' '+T.on()+' '+T.pp().getAttribute('aria-label')`)],
  ['timer tidur dibatalkan saat memudar: lagu lanjut, volume pulih', 'true 1', run('/search?q=a', `${PLAY}${NP}const chip=t=>[...document.querySelectorAll('.sheet .chip')].find(e=>e.textContent===t);chip('15 menit').click();await T.z(200);geser=16*60000;await T.until(()=>T.m().volume<0.9);document.querySelector('.np [aria-label="Kecepatan & timer"]').click();await T.z(200);chip('Batalkan').click();await T.z(10500);return T.on()+' '+T.m().volume`, `const D=Date.now;window.geser=0;Date.now=()=>D()+geser;`)],
  ['timer tidur habis: berhenti, volume pulih', 'false 1', run('/search?q=a', `${PLAY}${NP}[...document.querySelectorAll('.sheet .chip')].find(e=>e.textContent==='15 menit').click();await T.z(200);geser=16*60000;await T.z(12500);return T.on()+' '+T.m().volume`, `const D=Date.now;window.geser=0;Date.now=()=>D()+geser;`)],
  ['Esc menutup lembar dulu, baru pemutar', 'false true false', async () => {
    const p = await open('/search?q=a');
    await p.ev(PLAY + NP);
    await p.key('Escape', 27); await sleep(200);
    const a = await p.ev(`return !!document.querySelector('.scrim')+' '+!!document.querySelector('.np')`);
    await p.key('Escape', 27); await sleep(200);
    return p.ev(`return '${a} '+!!document.querySelector('.np')`);
  }],
  ['panah di penggeser volume tidak memajukan lagu', '10 0.52', async () => {
    const p = await open('/search?q=a', `localStorage['freease-volume']='0.5';`);
    await p.ev(`${PLAY}T.pp().click();await T.until(()=>!T.on());T.m().currentTime=10;document.querySelector('.slider.volume').focus();await T.z(200)`);
    await p.key('ArrowRight', 39); await sleep(200);
    return p.ev(`return T.m().currentTime+' '+T.m().volume.toFixed(2)`);
  }],
  ['digeser tepat saat memudar untuk jeda: tetap jeda, volume pulih', 'false 1', run('/search?q=a', `${PLAY}T.pp().click();T.m().currentTime=10;await T.z(800);return T.on()+' '+T.m().volume`)],
  ['dijeda tepat saat lagu mulai: benar-benar berhenti', 'false 1 Putar', run('/search?q=a', `${PLAY}T.pp().click();await T.z(900);return T.on()+' '+T.m().volume+' '+T.pp().getAttribute('aria-label')`, `const P=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){return P.call(this).then(()=>new Promise(f=>setTimeout(f,150)))};`)],
  ['antrean dipulihkan: posisinya benar, diambil saat diputar saja', 'src=false posisi=true', run('/music', `await T.z(500);const a=!!T.m().getAttribute('src');T.pp().click();await T.until(()=>T.on()&&T.m().currentTime>1);const t=T.m().currentTime;return 'src='+a+' posisi='+(t>=40&&t<43)`, `localStorage['freease-pos']=JSON.stringify({id:'${id(3)}',t:40});localStorage['freease-queue']=JSON.stringify({queue:[${JSON.stringify(song(3))}],index:0,from:''});`)],
  ['posisi milik lagu lain tidak dipakai', 'true', run('/music', `T.pp().click();await T.until(()=>T.on()&&T.m().currentTime>0);return String(T.m().currentTime<3)`, `localStorage['freease-pos']=JSON.stringify({id:'${id(9)}',t:40});localStorage['freease-queue']=JSON.stringify({queue:[${JSON.stringify(song(3))}],index:0,from:''});`)],
  ['antrean "Bosan" dilompati tanpa dibuang', 'Lagu 100 26', async () => {
    const p = await open('/search?q=a');
    // Tandai Lagu 5 lalu muat ulang halaman (daftarnya dibaca sekali saat dibuka).
    await p.ev(`const d=await new Promise(f=>{const r=indexedDB.open('freease');r.onsuccess=()=>f(r.result)});const t=d.transaction('skip','readwrite');t.objectStore('skip').put({id:'${id(5)}',title:'x',artist:'x',at:1,until:Date.now()+1e9});await new Promise(f=>{t.oncomplete=f});setTimeout(()=>location.reload(),50)`);
    await sleep(400);
    for (let i = 0; i < 50; i++) { await sleep(100); if (await p.ev(`return !!T.row(4)`).catch(() => false)) break; }
    return p.ev(`T.row(4).click();await T.z(600);T.btn('Berikutnya').click();await T.z(600);return T.ui()+' '+T.q().queue.length`);
  }],
  ['Stream: server mati dilewati sendiri', 'true B 720p', nonton('mati', `return await lama(jalan)+' '+kini()`)],
  ['Stream: semua tautan basi, yang baru diminta', 'true A 720p 1', nonton('basi', `const j=await lama(jalan);return j+' '+kini()+' '+(await(await fetch('/api/uji/video?u=baru')).json()>0?1:0)`)],
  ['Stream: servernya habis, sumber lain dipakai', 'true C 480p', nonton('lain', `return await lama(jalan)+' '+kini()`)],
  ['Stream: semua habis ada pesan, Coba lagi berhasil', 'true false true', nonton('habis', `const p=await lama(()=>document.querySelector('.verr'));const e=!!document.querySelector('iframe');await fetch('/api/uji/sembuh');document.querySelector('.verr .btn.primary').click();return p+' '+e+' '+await lama(jalan)`)],
  ['Stream: internet putus, server yang sama dilanjutkan', 'true A 720p 0', nonton('putus', `await lama(jalan);const l=await lama(()=>v().currentTime>12);return l+' '+kini()+' '+await(await fetch('/api/uji/video?u=baik2')).json()`)],
  ['Stream: sinyal lambat menurunkan kualitas', 'true A 360p', nonton('lambat', `return await lama(jalan)+' '+kini()`)],
  ['Stream: pindah episode tetap di layar penuh', 'true true Judul dua · Episode 2 B 720p', async () => {
    const p = await open('/stream/watch/satu');
    await p.ev(`${VP}await lama(jalan)`);
    await p.cmd('Runtime.evaluate', { expression: `document.querySelector('.vplayer [aria-label="Layar penuh"]').click()`, userGesture: true });
    return p.ev(`${VP}await T.z(500);const f=!!document.fullscreenElement;document.querySelector('.vplayer [aria-label="Episode berikutnya"]').click();await lama(()=>b().dataset.ep==='dua'&&jalan());return f+' '+!!document.fullscreenElement+' '+document.querySelector('.vtop .t').textContent+' '+kini()`);
  }],
  ['Stream: posisi tersimpan dan dilanjutkan', 'true true', async () => {
    const p = await open('/stream/watch/satu');
    await p.ev(`${VP}await lama(jalan);v().currentTime=25;await T.z(800);v().pause();await T.z(500)`);
    await p.cmd('Page.reload');
    await sleep(700);
    return p.ev(`${VP}const j=await lama(()=>jalan()&&v().currentTime>24,8);return j+' '+!!document.querySelector('.vskip')?.textContent.includes('Mulai dari awal')`);
  }],
  ['Stream: remote TV memutar, menggeser, membuka dan menutup menu', '+10 jeda main tampil geser menu Kualitas tutup', async () => {
    const p = await open('/stream/watch/satu', `localStorage['freease-settings']=JSON.stringify({state:{navMode:'dpad'},version:0});`);
    const st = (code) => p.ev(`${VP}const sorot=()=>document.querySelector('.tv-focus')||document.activeElement;${code}`);
    await st(`await lama(jalan)`);
    await p.cmd('Runtime.evaluate', { expression: `document.querySelector('.vplayer [aria-label="Layar penuh"]').click()`, userGesture: true });
    await st(`await lama(()=>b().classList.contains('idle'),9)`);
    const out = [];
    const t = await st(`return v().currentTime`);
    await p.key('ArrowRight', 39); await sleep(300);
    out.push((await st(`return v().currentTime`)) - t > 9 ? '+10' : 'diam');
    await p.key('Enter', 13); await sleep(300); out.push(await st(`return v().paused?'jeda':'jalan'`));
    await p.key('Enter', 13); await sleep(300); out.push(await st(`return v().paused?'jeda':'main'`));
    // Kontrol tersembunyi: OK cuma memunculkannya, dengan sorotan di tombol jeda (bukan di Kembali).
    await st(`await lama(()=>b().classList.contains('idle'),9)`);
    await p.key('Enter', 13); await sleep(300);
    out.push(await st(`return !v().paused&&!b().classList.contains('idle')&&sorot().ariaLabel==='Jeda'?'tampil':'salah: '+sorot().outerHTML.slice(0,80)`));
    await p.key('ArrowUp', 38); await sleep(150);
    const g = await st(`return sorot().getAttribute('role')==='slider'?v().currentTime:-99`);
    await p.key('ArrowRight', 39); await sleep(300);
    const maju = (await st(`return v().currentTime`)) - g;
    out.push(maju > 3 && maju < 40 ? 'geser' : `geser ${maju}`);
    await p.key('ArrowDown', 40); await sleep(150);
    for (let i = 0; i < 12 && !(await st(`return sorot().ariaLabel==='Pengaturan pemutar'`)); i++) { const bawah = await st(`return !!sorot().closest('.vbottom .row')`); await p.key(bawah ? 'ArrowRight' : 'ArrowDown', bawah ? 39 : 40); await sleep(120); }
    await p.key('Enter', 13); await sleep(400); out.push(await st(`return document.querySelector('.vmenu')?'menu':'tanpa menu, sorotan '+sorot().ariaLabel`));
    // Baris pertama menu langsung tersorot, bukan tombol tutup.
    out.push(await st(`return sorot().querySelector('span')?.textContent??sorot().outerHTML.slice(0,90)`));
    await p.key('Escape', 27); await sleep(300); out.push(await st(`return document.querySelector('.vmenu')?'terbuka':'tutup'`));
    return out.join(' ');
  }],
  // Perangkat lambat: bingkai pertama menu baru tampak 0,6 dtk sesudah dibuka. Sorotan tidak boleh tertinggal di bawahnya.
  ['Stream: remote TV, menu yang lambat tampak tetap menerima sorotan', 'Kualitas Server', async () => {
    const p = await open('/stream/watch/satu', `localStorage['freease-settings']=JSON.stringify({state:{navMode:'dpad'},version:0});`);
    const st = (code) => p.ev(`${VP}const sorot=()=>document.querySelector('.tv-focus')?.querySelector('span')?.textContent??document.querySelector('.tv-focus')?.ariaLabel;${code}`);
    await st(`await lama(jalan);const c=document.createElement('style');c.textContent='.vmenu{animation:fade .6s steps(1,end)!important}';document.head.append(c);v().pause();await T.z(300);document.querySelector('.vplayer [aria-label="Pengaturan pemutar"]').click()`);
    await sleep(350);
    const a = await st(`return sorot()`);
    await p.key('ArrowDown', 40); await sleep(150);
    return `${a} ${await st(`return sorot()`)}`;
  }],
  ['Tampilan: Cari di tengah bilah bawah dan paling tinggi', 'benar', async () => {
    const p = await open('/music', '', [360, 640]);
    const out = [];
    for (const [w, h] of [[320, 568], [360, 640], [390, 844], [820, 1180]]) {
      await p.cmd('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });
      for (const url of ['/music', '/stream']) {
        await goto(p, url, '', '.dock');
        const bad = await p.ev(`await T.z(150);const d=document.querySelector('.dock'),i=[...d.querySelectorAll('a,button')],r=e=>e.getBoundingClientRect(),c=d.querySelector('.dock-go span'),x=[];
          if(i.length!==5||!/Cari/.test(i[2].textContent))x.push('urutan '+i.map(e=>e.textContent));
          if(Math.abs(r(c).left+r(c).width/2-innerWidth/2)>2)x.push('Cari tidak di tengah');
          if(i.some((e,n)=>n!==2&&r(e.querySelector('svg')).top<=r(c).top+8))x.push('Cari tidak lebih tinggi');
          if(r(d).left<0||r(d).right>innerWidth||r(d).bottom>innerHeight)x.push('keluar layar');return x.join(', ')`);
        if (bad) out.push(`${w}${url}: ${bad}`);
      }
    }
    return out.join(' | ') || 'benar';
  }],
  ...[[320, 568], [360, 640], [390, 844], [844, 390], [820, 1180]].flatMap(([w, h]) => [...THIRDS, []].map((themes) => [`Tema: layar pemutar ${w}x${h} tidak bertumpuk di ${themes.join(', ') || 'mode Video dan latar momen'}`, 'rapi', neat(w, h, themes, !themes.length)])),
  ...THEMES.flatMap((t) => [['Musik dan pengaturan', PAGES.slice(0, 8)], ['Profil, Stream, dan muka', PAGES.slice(8)]].map(([n, pages]) => [`Tema: ${t} berlaku di halaman ${n}`, 'ikut tema', themed(t, pages)])),
  ['Tema: dipilih di halamannya sendiri, dibuka dari Pengaturan, dan diingat', 'halaman 12 komik komik', async () => {
    const p = await open('/settings', QUEUE, [390, 844]);
    return p.ev(`const o=[];if(document.querySelector('.tp'))o.push('masih menumpuk di Pengaturan');[...document.querySelectorAll('.set-row')].find(e=>e.querySelector('.title').textContent==='Tema').click();await T.until(()=>document.querySelector('.themes .tp'));
      o.push(location.pathname==='/tema'?'halaman':location.pathname,document.querySelectorAll('.themes .tp').length);document.querySelector('.tp [aria-label="Komik"]').click();await T.until(()=>document.documentElement.dataset.theme==='komik');
      o.push(document.documentElement.dataset.theme,JSON.parse(localStorage['freease-settings']).state.theme);return o.join(' ')`);
  }],
  ['Tema: per lagu: dipasang dari menu lagu, berlaku selama lagunya diputar, ikut di link berbagi, bisa dilepas', 'galaksi piksel galaksi piksel piksel langit-malam langit malam galaksi 0', async () => {
    const p = await open('/search?q=a', prefs({ theme: 'galaksi' }));
    const tema = `const h=document.documentElement.dataset,o=[];const pilih=async(i,n)=>{T.row(i).querySelector('.menu-btn').click();await T.until(()=>document.querySelector('.sheet-item'));[...document.querySelectorAll('.sheet-item')].find(e=>e.textContent==='Tema untuk lagu ini').click();await T.until(()=>document.querySelector('.st .tp'));document.querySelector('.st [aria-label="'+n+'"]').click();await T.z(100)},tutup=async()=>{document.querySelector('.st-top .btn').click();await T.z(100)};
      const lagu=n=>T.until(()=>T.on()&&T.ui()==='Lagu '+n&&T.m().currentTime>0);`;
    return p.ev(`${tema}await pilih(1,'Piksel');await tutup();o.push(h.theme);T.row(1).click();await lagu(1);await T.until(()=>h.theme==='piksel');o.push(h.theme);T.row(2).click();await lagu(2);await T.until(()=>h.theme!=='piksel');o.push(h.theme);
      let u='';Object.defineProperty(navigator,'share',{value:async d=>{u=d.url},configurable:true});T.row(1).querySelector('.menu-btn').click();await T.until(()=>document.querySelector('.sheet-item'));[...document.querySelectorAll('.sheet-item')].find(e=>e.textContent==='Bagikan').click();await T.until(()=>u);o.push(new URL(u).searchParams.get('t'));
      T.row(1).click();await lagu(1);await T.until(()=>h.theme==='piksel');o.push(h.theme);await pilih(1,'Langit');await T.until(()=>document.querySelector('.st [aria-label="Waktu langit"]'));[...document.querySelectorAll('.st [aria-label="Waktu langit"] .chip')].find(e=>e.textContent==='Malam').click();await T.until(()=>h.mood==='malam');
      o.push(JSON.parse(localStorage['freease-settings']).state.songThemes['${id(1)}'].ref,h.theme,h.mood);document.querySelector('.st > .chip').click();await T.until(()=>h.theme==='galaksi');await tutup();o.push(h.theme,Object.keys(JSON.parse(localStorage['freease-settings']).state.songThemes).length);return o.join(' ')`);
  }],
  ['Tema: dari foto sendiri: warnanya diambil, tulisannya dijaga, tetap ada sesudah dimuat ulang, dan bisa dihapus', 'dipudarkan pratinjau own foto terang:dark | own foto 0.9 tetap | sampul tidak menutupi | foto pudar 0 0 | kaca 0 hilang', async () => {
    const p = await open('/tema/buat', QUEUE, [390, 844]);
    const out = [];
    out.push(await p.ev(`${MAKE}const o=[];await kirim(await gambar('#f4f6f8','#3f7fd0'));await T.until(()=>document.querySelector('.mk-phone .sc-own img'));const f=()=>Number(document.querySelector('[aria-label="Transparansi latar"]').value);
      const g=document.querySelectorAll('.mk .tp-opt .chip');[...g].find(e=>e.textContent==='Terang di latar gelap').click();await T.z(60);atur('Transparansi latar',10);await T.until(()=>document.querySelector('.mk-warn'));document.querySelector('.mk-warn .btn').click();await T.until(()=>!document.querySelector('.mk-warn'));o.push(f()>10?'dipudarkan':'tetap '+f());
      atur('Transparansi kotak & menu',10);await T.z(60);o.push(/0?\\.9\\)/.test(document.querySelector('.mk-phone').style.getPropertyValue('--elevated'))?'pratinjau':document.querySelector('.mk-phone').style.getPropertyValue('--elevated'));
      document.querySelector('.mk-end .primary').click();await T.until(()=>location.pathname==='/tema'&&document.documentElement.dataset.theme==='own');await T.until(()=>latar());const h=document.documentElement.dataset;o.push(h.theme,latar(),'terang:'+h.scheme);return o.join(' ')`));
    await goto(p, '/music', '', '.page');
    out.push(await p.ev(`${MAKE}await T.until(()=>latar());const s=document.documentElement.style;return [document.documentElement.dataset.theme,latar(),s.getPropertyValue('--elevated').match(/([\\d.]+)\\)$/)[1],/^#/.test(s.getPropertyValue('--bg'))?'tetap':'warnanya hilang'].join(' ')`));
    out.push(await p.ev(`${OPEN_NP}await T.until(()=>document.querySelector('.np .sc-own img'));return document.querySelector('.np-bg')?'sampul menutupi foto':'sampul tidak menutupi'`));
    await goto(p, '/tema', '', '.tp-edit');
    out.push(await p.ev(`await T.until(()=>document.querySelector('.tp .sc-own img')?.complete);await T.z(900);const buram=()=>[...document.querySelectorAll('.sc-own img')].filter(e=>getComputedStyle(e).opacity!=='1').length;const a=buram();document.documentElement.classList.add('lite');await T.z(60);return 'foto pudar '+a+' '+buram()`));
    out.push(await p.ev(`window.confirm=()=>true;document.querySelector('.tp-edit').click();await T.until(()=>document.querySelector('.mk-end'));[...document.querySelectorAll('.mk-end .btn')].at(-1).click();await T.until(()=>document.documentElement.dataset.theme==='kaca');await T.z(200);
      const d=await new Promise(f=>{const r=indexedDB.open('freease-tema');r.onsuccess=()=>f(r.result)}),n=await new Promise(f=>{const r=d.transaction('media').objectStore('media').count();r.onsuccess=()=>f(r.result)});return [document.documentElement.dataset.theme,n,document.documentElement.style.getPropertyValue('--elevated')?'warna sisa':'hilang'].join(' ')`));
    return out.join(' | ');
  }],
  ['Tema: sesudah disimpan, tombol kembali keluar dari halaman Tema, tidak masuk lagi ke pembuatnya', '/tema own /settings', async () => {
    const p = await open('/settings', QUEUE, [390, 844]);
    return p.ev(`${MAKE}${KEMBALI}await ketuk('.set-row','Pilih tema');await ketuk('.tp-make');await kirim(await gambar('#20304a','#e08a50'));document.querySelector('.mk-end .primary').click();await T.until(()=>location.pathname==='/tema');await T.z(300);return location.pathname+' '+document.documentElement.dataset.theme+' '+await kembali()`);
  }],
  ...[[320, 568], [360, 640], [844, 390]].map(([w, h]) => [`Tema: pembuat tema di layar ${w}x${h}: tiap penggeser bisa disentuh, tidak tertutup pratinjaunya`, 'bisa', async () => {
    const p = await open('/tema/buat', QUEUE, [w, h]);
    return p.ev(`${MAKE}await kirim(await gambar('#20304a','#e08a50'));const o=[],kena=(e,n)=>{e.scrollIntoView({block:'center',behavior:'instant'});const r=e.getBoundingClientRect();for(const x of [.1,.5,.9]){const k=document.elementFromPoint(r.left+r.width*x,r.top+r.height/2);if(k!==e&&!e.contains(k))o.push(n+' tertutup '+(k?.className||k?.tagName))}if(r.left<0||r.right>innerWidth+.5)o.push(n+' keluar layar')};
      for(const e of document.querySelectorAll('.mk-form input[type=range]'))kena(e,e.getAttribute('aria-label'));for(const e of document.querySelectorAll('.mk-form button,.mk-head .field,.mk-head .btn'))kena(e,e.textContent||e.title||'isian');
      const k=document.querySelector('.mk-phone').getBoundingClientRect(),d=document.querySelector('.mk-dock').getBoundingClientRect();if(d.bottom>k.bottom)o.push('menu pratinjau terpotong');const m=document.querySelector('.main');if(m.scrollWidth>m.clientWidth)o.push('melebar');return o.join(', ')||'bisa'`);
  }]),
  ['Tema: dari video sendiri: berputar tanpa suara di latar, dan cuplikan lagu mengalah padanya', 'video bisu jalan | berhenti pemutar tanpa klip | klip', async () => {
    const p = await open('/tema/buat?momen', QUEUE, [390, 844]);
    const out = [await p.ev(`${MAKE}await kirim(new File([await (await fetch('/api/video/x?momen')).blob()],'a.webm',{type:'video/webm'}));if(!await T.until(()=>document.querySelector('.mk-phone video')))return 'tidak diterima '+T.toast();
      document.querySelector('.mk-end .primary').click();await T.until(()=>location.pathname==='/tema');const v=()=>document.querySelector('body #root > .scene video');await T.until(()=>v()&&!v().paused&&v().currentTime>.1);return [v()?'video':'tanpa video',v()?.muted?'bisu':'bersuara',v()&&!v().paused?'jalan':'diam'].join(' ')`)];
    await goto(p, '/music?momen', '', '.page');
    const lihat = `${OPEN_NP}document.querySelector('.np-controls .play-btn').click();for(let i=0;i<40&&!document.querySelector('.np.moment');i++)await T.z(100);`;
    out.push(await p.ev(`${lihat}await T.until(()=>document.querySelector('.np .sc-own video')?.currentTime>.1);return [document.querySelector('#root > .scene video')?.paused?'berhenti':'jalan dua',document.querySelector('.np .sc-own video')?'pemutar':'tanpa latar',document.querySelector('.np.moment')?'tertimpa klip':'tanpa klip'].join(' ')`));
    await goto(p, '/music?momen', `const s=JSON.parse(localStorage['freease-settings']);s.state.themeFirst=false;localStorage['freease-settings']=JSON.stringify(s);`, '.page');
    out.push(await p.ev(`${lihat}return document.querySelector('.np.moment')?'klip':'tanpa klip'`));
    return out.join(' | ');
  }],
  ['Tema: cuplikan video dimatikan dari layar pemutar: temanya terlihat lagi', 'klip mati tema', async () => {
    const p = await open('/music?momen', QUEUE + prefs({ theme: 'samudra' }), [390, 844]);
    return p.ev(`${OPEN_NP}for(let i=0;i<120&&!document.querySelector('.np.moment');i++)await T.z(100);const o=[document.querySelector('.np.moment')?'klip':'tanpa klip'];document.querySelector('.np [aria-label="Kecepatan & timer"]').click();await T.until(()=>document.querySelector('.sheet .chip'));
      [...document.querySelectorAll('.sheet .chip')].find(e=>/^Cuplikan video/.test(e.textContent)).click();await T.until(()=>!document.querySelector('.np.moment'));o.push(JSON.parse(localStorage['freease-settings']).state.momentBg?'nyala':'mati',document.querySelector('.np.moment')?'masih klip':document.querySelector('.np .sc-sea')?'tema':'kosong');return o.join(' ')`);
  }],
  ['Tampilan: lirik melayang digeser, letaknya diingat, diketuk membuka pemutar', 'pindah tetap pemutar tutup', async () => {
    const p = await open('/music?momen', QUEUE + prefs({ bubble: true }), [390, 844]);
    const at = () => p.ev(`await T.until(()=>document.querySelector('.bubble')?.style.left);const r=document.querySelector('.bubble').getBoundingClientRect();return [r.left,r.top,r.width]`);
    const mouse = (type, x, y) => p.cmd('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
    const out = [];
    const [x, y] = await at();
    await mouse('mousePressed', x + 40, y + 20); await mouse('mouseMoved', x + 45, y - 100); await mouse('mouseMoved', x + 40, y - 180); await mouse('mouseReleased', x + 40, y - 180);
    await sleep(150);
    const b = await at();
    out.push(Math.abs(y - 200 - b[1]) < 3 ? 'pindah' : `dari ${y} ke ${b[1]}`);
    await goto(p, '/library', '', '.page');
    const c = await at();
    out.push(Math.abs(c[1] - b[1]) < 3 ? 'tetap' : `jadi ${c[1]}`);
    await mouse('mousePressed', c[0] + 40, c[1] + 20); await mouse('mouseReleased', c[0] + 40, c[1] + 20);
    out.push(await p.ev(`return await T.until(()=>document.querySelector('.np'))?'pemutar':'tidak terbuka'`));
    out.push(await p.ev(`document.querySelector('.np-top [aria-label="Tutup"]').click();await T.until(()=>document.querySelector('.bubble button'));document.querySelector('.bubble button').click();await T.z(150);return document.querySelector('.bubble')?'masih ada':'tutup'`));
    return out.join(' ');
  }],
  ['Tampilan: latar pemutar memakai momen klipnya, bisu, dan berulang di momen itu', 'klip bisu momen kontur', async () => {
    const p = await open('/music?momen', QUEUE, [390, 844]);
    return p.ev(`${OPEN_NP}const v=()=>document.querySelector('.moment-clip');for(let i=0;i<120&&!document.querySelector('.np.moment .moment-clip.show');i++)await T.z(100);
      const o=[document.querySelector('.np.moment .moment-clip.show')?'klip':'tanpa klip',v()?.muted?'bisu':'bersuara'];v().currentTime=21;await T.z(900);
      const t=v().currentTime;o.push(t>=5.5&&t<9?'momen':'di '+t);o.push(document.querySelector('.np-heat path')?.getAttribute('d')?'kontur':'tanpa kontur');return o.join(' ')`);
  }],
  ['Tampilan: lagu tanpa klip memakai sampulnya, pemutar tetap jalan', 'sampul true', async () => {
    const p = await open('/music', QUEUE, [390, 844]);
    return p.ev(`${OPEN_NP}document.querySelector('.np-controls .play-btn').click();await T.z(2200);const b=getComputedStyle(document.querySelector('.np-bg')).backgroundImage;return (document.querySelector('.np.moment')?'klip':/url/.test(b)?'sampul':'kosong')+' '+T.on()`);
  }],
  ['Tampilan: digulir: lirik, lalu keterangan lagu; lirik bisa diperbesar', 'np-stage,np-lyrics,np-about,np-next Baris lirik 1 Keterangan lagu uji penuh kembali', async () => {
    const p = await open('/music?momen', QUEUE, [390, 844]);
    return p.ev(`${OPEN_NP}const s=document.querySelector('.np-scroll'),o=[[...s.children].map(e=>[e.offsetTop,[...e.classList].at(-1)]).sort((a,b)=>a[0]-b[0]).map(e=>e[1]).join()];
      s.scrollTo({top:document.querySelector('.np-lyrics').offsetTop,behavior:'instant'});await T.until(()=>document.querySelector('.np-lyrics .line'));o.push(document.querySelector('.np-lyrics .line')?.innerText.trim());
      s.scrollTo({top:document.querySelector('.np-about').offsetTop,behavior:'instant'});await T.until(()=>document.querySelector('.np-about .about-text'));o.push(document.querySelector('.np-about .about-text')?.textContent);
      document.querySelector('.np-lyrics header button').click();await T.until(()=>document.querySelector('.np-lines .line'));o.push(document.querySelector('.np-lines .line')?'penuh':'tidak membesar');
      document.querySelector('.np-extra [aria-label="Lirik"]').click();await T.until(()=>document.querySelector('.np-cover')||document.querySelector('.np-art.empty'));o.push(document.querySelector('.np-lines')?'masih lirik':'kembali');return o.join(' ')`);
  }],
  ['Tampilan: remote TV, sorotan awal di isi halaman, lalu di tombol putar layar pemutar', 'isi Putar', async () => {
    const p = await open('/music', QUEUE + prefs({ navMode: 'dpad' }));
    const at = `document.querySelector('.tv-focus')`;
    const a = await p.ev(`await T.until(()=>${at});return ${at}?.closest('.home-top,.sidebar')?'hiasan atas: '+${at}.ariaLabel:'isi'`);
    return p.ev(`document.querySelector('.player-bar [title^="Layar pemutar"]').click();await T.until(()=>${at}?.closest('.np'));await T.z(300);return '${a} '+${at}.ariaLabel`);
  }],
  ['Tampilan: lirik melayang tetap di dalam layar TV yang diperbesar', 'diperbesar terlihat', async () => {
    const p = await open('/music', '', [1920, 1080]);
    await goto(p, '/music', QUEUE + prefs({ navMode: 'dpad', bubble: true }), '.bubble');
    return p.ev(`await T.z(900);const r=document.querySelector('.bubble').getBoundingClientRect();return (document.documentElement.currentCSSZoom>1?'diperbesar ':'biasa ')+(r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight?'terlihat':'di luar layar '+[r.left,r.top].map(Math.round))`);
  }],
  ['Tampilan: lagu yang durasinya belum diketahui: bilah posisi kosong, bukan penuh', '0:40 0:00 0%', run('/music', `await T.until(()=>document.querySelector('.player-bar .seek'));const s=document.querySelector('.player-bar .seek');return s.innerText.trim().split(/\\s+/).join(' ')+' '+(s.querySelector('.knob').style.left||'0%')`, `localStorage['freease-pos']=JSON.stringify({id:'${id(3)}',t:40});localStorage['freease-queue']=JSON.stringify({queue:[${JSON.stringify({ ...song(3), duration: 0 })}],index:0,from:''});`)],
  ['Tampilan: jendela mini di laptop: terbuka saat Freease ditinggal selagi lagu jalan, tertutup saat kembali', '0:0 1:1 2:2 lambat 3:3', async () => {
    const p = await open('/music', QUEUE + PIP);
    const leave = async (ms = 400) => { await p.cmd('Runtime.evaluate', { expression: 'H(true)', userGesture: true }); await sleep(ms); return p.ev(`H(false);await T.z(${1000 - ms});return P+':'+X`); };
    const out = [await leave()];
    await p.ev(`T.pp().click();await T.until(()=>T.on()&&T.m().currentTime>0)`);
    out.push(await leave(), await leave());
    await p.ev('window.LAMBAT=300'); // jendelanya baru muncul sesudah pengguna kembali
    out.push('lambat', await leave(100));
    return out.join(' ');
  }],
  ['Tampilan: jendela mini di Android: tidak diminta sesudah ditinggal, yang dibuka sendiri tetap terbuka', '0 buka 1:0 1:0 tutup', async () => {
    const p = await open('/music', QUEUE + PIP + ANDROID);
    const tap = (expression) => p.cmd('Runtime.evaluate', { expression, userGesture: true });
    const leave = async () => { await tap('H(true)'); await sleep(300); return p.ev(`H(false);await T.z(300);return P+':'+X`); };
    await p.ev(`T.pp().click();await T.until(()=>T.on()&&T.m().currentTime>0)`);
    const out = [(await leave()).split(':')[0]];
    await tap(`T.btn('Jendela mini').click()`);
    out.push(await p.ev(`return await T.until(()=>P===1)?'buka':'tidak terbuka'`), await leave(), await leave());
    await tap(`T.btn('Jendela mini').click()`);
    out.push(await p.ev(`return await T.until(()=>X===1)?'tutup':'masih terbuka'`));
    return out.join(' ');
  }],
  ['Tampilan: jendela mini di Android bisa ikut terbuka saat lagu diputar, kalau dipilih', '0 1', async () => {
    const out = [];
    for (const miniOnPlay of [false, true]) {
      const p = await open('/music', QUEUE + PIP + ANDROID + prefs({ miniOnPlay }));
      await p.cmd('Runtime.evaluate', { expression: 'T.pp().click()', userGesture: true });
      out.push(await p.ev(`await T.until(()=>T.on()&&T.m().currentTime>0);await T.z(300);return P`));
    }
    return out.join(' ');
  }],
  ...[320, 360, 430].map((w) => [`Tampilan: equalizer di HP ${w}: sepuluh penggesernya utuh di dalam kotaknya`, 'muat', async () => (await open('/settings', prefs({ eqEnabled: true }), [w, 740])).ev(`const m=document.querySelector('.main'),k=document.querySelector('.eq').closest('.card-box'),K=k.getBoundingClientRect(),x=[],b=[...k.querySelectorAll('.band')].map(e=>e.getBoundingClientRect()),g=[...k.querySelectorAll('.band input')].map(e=>e.getBoundingClientRect());
    if(m.scrollWidth>m.clientWidth)x.push('halaman melebar '+m.scrollWidth);if(b.length!==10)x.push('penggeser '+b.length);if([...b,...g].some(r=>r.left<K.left+8||r.right>K.right-8))x.push('keluar kotak '+Math.round(Math.max(...b.map(r=>r.right))-K.right));
    if(g.some((r,i)=>i&&r.left<g[i-1].right-.5))x.push('penggeser bertumpuk');if(g.some(r=>r.height<110))x.push('penggeser pendek');if(getComputedStyle(k.lastElementChild).borderBottomWidth!=='0px')x.push('garis sisa di bawah');return x.join(', ')||'muat'`)]),
  ...HALVES.flatMap((themes, i) => [
    [`Tampilan: lembar Tambahkan ke antrean muat di HP terkecil, ${i ? 'tema baru' : 'tema awal dan layar tonton'}`, 'muat', addFits(320, 568, themes, i ? [] : [['kaca', true]])],
    [`Tampilan: lembar Tambahkan ke antrean di HP 360, pilihannya sebaris, ${i ? 'tema baru' : 'tema awal'}`, 'muat', addFits(360, 640, themes)],
  ]),
  ['tambah ke antrean: berurutan sesudah yang diputar, dipindah bukan digandakan, bisa dibatalkan', '0,4,2,1,3,5,6,7,8 / 0,2,1,3,5,6,7,8 / 0,2,1,5,6,7,8,3 tutup', async () => {
    const p = await open('/music', QUEUE);
    return p.ev(`${ADD}await T.until(()=>T.btn('Antrean'));T.btn('Antrean').click();await tambah();await cari('uji');await T.until(()=>baris('Lagu 4'));baris('Lagu 4').click();baris('Lagu 2').click();await T.z(500);const o=[urut()+(document.querySelectorAll('.qa-row.in').length===2?'':' tandanya kurang')];await ketuk('Lagu 4');o.push(urut());
      await pilih('Paling akhir');await ketuk('Lagu 3');o.push(urut());const s=document.querySelector('.sheet');s.style.height='260px';s.scrollTop=9999;await T.z(100);if(Math.abs(document.querySelector('.qa-head').getBoundingClientRect().top-s.getBoundingClientRect().top)>2)o.push('celah di atas kepala lembar');document.querySelector('.qa-top .btn').click();await T.z(200);return o.join(' / ')+(document.querySelector('.scrim')?' terbuka':' tutup')`);
  }],
  ['video di antrean lagu: tampil sebagai video saat gilirannya, lalu lagu kembali hanya audio', 'Lagu 50 video true / Lagu 1 lagu false', async () => {
    const p = await open('/music?momen', QUEUE);
    return p.ev(`${ADD}const mode=()=>JSON.parse(localStorage['freease-settings']||'{}').state?.videoMode??false,kini=async()=>{await T.z(900);return T.ui()+' '+(document.querySelector('.np.watch .watch-slot:not(.poster)')?'video':document.querySelector('.np.watch')?'poster':'lagu')+' '+mode()};
      await T.until(()=>T.btn('Antrean'));T.pp().click();await T.until(()=>T.on()&&T.m().currentTime>0);T.btn('Antrean').click();await tambah();await pilih('Video');await cari('uji');await ketuk('Lagu 50');document.querySelector('.qa-top .btn').click();
      await T.z(200);document.querySelector('.player-bar [title^="Layar pemutar"]').click();await T.z(300);const lanjut=()=>document.querySelector('.np [aria-label="Berikutnya"]').click();lanjut();await T.until(()=>document.querySelector('.watch-slot:not(.poster)'));const a=await kini();lanjut();return a+' / '+await kini()`);
  }],
  ['tambah ke antrean dengan remote TV: mengetik, mencari, memilih', 'Cari untuk antrean / 0,0,1,2,3,4,5,6,7,8', async () => {
    const p = await open('/music', '', [1920, 1080]);
    await goto(p, '/music', QUEUE + prefs({ navMode: 'dpad' }), '.player-bar');
    const first = await p.ev(`${ADD}await T.z(600);T.btn('Antrean').click();await tambah();await T.until(()=>document.querySelector('.qa .tv-focus'));return document.querySelector('.tv-focus')?.ariaLabel`);
    await p.key('Enter', 13); await sleep(150);
    await p.cmd('Input.insertText', { text: 'uji' });
    await p.cmd('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
    await p.ev(`await T.until(()=>document.querySelector('.qa-row'));await T.z(300)`);
    for (let i = 0; i < 6 && !(await p.ev(`return !!document.querySelector('.qa-row.tv-focus')`)); i++) { await p.key('ArrowDown', 40); await sleep(150); }
    await p.key('Enter', 13); await sleep(500);
    return `${first} / ${await p.ev(`${ADD}return urut()`)}`;
  }],
];

let failed = 0;
// npm run e2e -- pola  → hanya tes yang namanya cocok dengan pola itu (regex)
const word = new RegExp(process.argv[2] ?? '');
const queue = tests.filter(([name]) => word.test(name));
const count = queue.length;
await Promise.all([0, 1, 2].map(async () => {
  for (let t = queue.shift(); t; t = queue.shift()) {
    const [name, want, fn] = t;
    const got = await Promise.race([fn(), sleep(30_000).then(() => 'lewat 30 detik')]).catch((e) => `galat: ${e.message.slice(0, 200)}`);
    if (got !== want) failed++;
    console.log(got === want ? `ok    ${name}` : `GAGAL ${name}\n      harap: ${want}\n      dapat: ${got}`);
  }
}));
console.log(`\n${count - failed}/${count} lulus`);
const gone = new Promise((f) => chrome.once('exit', f));
void cmd('Browser.close').catch(() => {});
await Promise.race([gone, sleep(3000)]);
chrome.kill();
srv.close();
// Berkas sementara yang masih dipegang browser bukan kegagalan tes.
try { rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* dibersihkan sistem */ }
process.exit(failed ? 1 : 0);

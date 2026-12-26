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
const id = (i) => `LaguUji${String(i).padStart(4, '0')}`;
const song = (i) => ({ id: id(i), title: `Lagu ${i}`, artist: 'Artis', duration: 60 });
const songs = (n, from = 0) => Array.from({ length: n }, (_, i) => song(from + i));
const ref = (q, w) => (q.headers.referer || '').includes(w);
const broken = new Set();
const app = express();
app.get('/sw.js', (q, r) => r.status(404).end());
app.get('/api/config', (q, r) => r.json({ needsPassword: false, authed: true, voice: [], version: 'x' }));
app.get('/api/search', (q, r) => r.json({ songs: songs(6), next: null }));
app.get('/api/song/:id', (q, r) => r.json(song(0)));
app.get('/api/related/:id', (q, r) => setTimeout(() => r.json(songs(20, 100)), ref(q, 'lambat') ? 1500 : 0));
app.get('/api/playable/:id', (q, r) => {
  if (ref(q, 'hilang') && downFor('hilang')) return q.socket.destroy();
  if (ref(q, 'batas') && downFor('batas')) { asked[q.params.id] = 1; return r.json({ ok: false, blocked: true, retryAfter: 3 }); }
  r.json({ ok: !ref(q, 'rusak'), gone: ref(q, 'rusak') });
});
app.get('/api/stream/:id', (q, r) => {
  const bad = q.params.id === id(1) && (ref(q, 'rusak') || (ref(q, 'putus') && !broken.has(1) && broken.add(1)));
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
app.get('/api/uji/diminta', (q, r) => r.json(Object.keys(asked).filter((k) => !k.startsWith('video-')).length));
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
async function open(url, pre = '') {
  const { browserContextId } = await cmd('Target.createBrowserContext');
  const { targetId } = await cmd('Target.createTarget', { url: 'about:blank', browserContextId, width: 1300, height: 850 });
  const { sessionId: s } = await cmd('Target.attachToTarget', { targetId, flatten: true });
  await cmd('Page.enable', {}, s);
  await cmd('Emulation.setFocusEmulationEnabled', { enabled: true }, s);
  await cmd('Page.addScriptToEvaluateOnNewDocument', { source: `${HELP}if(!sessionStorage.siap){sessionStorage.siap=1;${pre}}` }, s);
  await cmd('Page.navigate', { url: base + url }, s);
  const ev = async (code) => {
    const r = await cmd('Runtime.evaluate', { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true }, s);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description);
    return r.result.value;
  };
  const target = url.startsWith('/search') && !url.includes('youtu') ? '.main .song-row' : url.startsWith('/stream/watch') ? '.vplayer' : '.page';
  for (let i = 0; i < 80; i++) { await sleep(100); if (await ev(`return !!document.querySelector('${target}')`).catch(() => false)) break; }
  const key = (k, c) => cmd('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: c }, s);
  return { ev, key, cmd: (m, p) => cmd(m, p, s) };
}
const PLAY = `T.row(0).click();await T.until(()=>T.on()&&T.m().currentTime>0);`;
const run = (url, code, pre) => async () => (await open(url, pre)).ev(code);
const VP = `const b=()=>document.querySelector('.vplayer'),v=()=>b()?.querySelector('video'),lama=async(f,n=25)=>{for(let i=0;i<n*10&&!f();i++)await T.z(100);return !!f()},jalan=()=>b()?.dataset.phase==='play'&&!v().paused&&v().currentTime>.3,kini=()=>b().dataset.server;`;
const nonton = (ep, code) => run(`/stream/watch/${ep}`, VP + code);
const NP = `document.querySelector('.player-bar [title^="Layar pemutar"]').click();await T.z(200);document.querySelector('.np [aria-label="Kecepatan & timer"]').click();await T.z(200);`;

const tests = [
  ['dua Next serentak maju dua lagu', 'Lagu 2 Lagu 2', run('/search?q=a', `${PLAY}T.btn('Berikutnya').click();T.btn('Berikutnya').click();await T.z(500);return T.ui()+' '+T.au()`)],
  ['Next di ujung antrean menunggu radio lalu pindah', 'Lagu 100 Lagu 100', run('/search?q=lambat', `T.row(5).click();await T.z(300);T.btn('Berikutnya').click();await T.z(2200);return T.ui()+' '+T.au()`)],
  ['pilihan lagu selagi radio dimuat tidak ditimpa', 'Lagu 2 Lagu 2', run('/search?q=lambat', `T.row(5).click();await T.z(300);T.btn('Berikutnya').click();await T.z(200);T.row(2).click();await T.z(2200);return T.ui()+' '+T.au()`)],
  ['radio untuk antrean lama tidak masuk antrean baru', '6', run('/search?q=lambat', `T.row(5).click();await T.z(300);T.row(0).click();await T.z(2000);return String(T.q().queue.length)`)],
  ['lagu rusak dilewati', 'Lagu 2', run('/search?q=rusak', `T.row(1).click();await T.z(2200);return T.ui()`)],
  ['lagu pilihan sesudah lagu rusak tidak ikut dilewati', 'Lagu 3', run('/search?q=rusak', `T.row(1).click();await T.z(500);T.row(3).click();await T.z(1800);return T.ui()`)],
  ['gagal sekali di server: dicoba lagi, tidak dilewati', 'Lagu 1 true', run('/search?q=putus', `T.row(1).click();await T.z(1500);return T.ui()+' '+T.on()`)],
  ['gangguan di tengah lagu: posisi dan kecepatan tetap', 'posisi=true kecepatan=1.5', run('/search?q=a', `${PLAY}${NP}const r=document.querySelector('.sheet input[type=range]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(r,'1.5');r.dispatchEvent(new Event('input',{bubbles:true}));T.m().currentTime=20;await T.z(300);let e=0;T.m().addEventListener('emptied',()=>{e=1},{once:true});T.m().dispatchEvent(new Event('error'));await T.until(()=>e);await T.until(()=>T.on()&&T.m().currentTime>1);const t=T.m().currentTime;return 'posisi='+(t>=20&&t<24)+' kecepatan='+T.m().playbackRate`)],
  ['YouTube membatasi server: menunggu di lagu yang sama, lalu lanjut sendiri', 'YouTube sedang membatasi server true Lagu 0 Lagu 0 1', run('/search?q=batas', `T.row(0).click();await T.until(()=>document.querySelector('.wait-note'));const a=document.querySelector('.wait-note b').textContent;for(let i=0;i<160&&!T.on();i++)await T.z(50);await T.until(()=>T.m().currentTime>0&&!document.querySelector('.wait-note'));return a+' '+T.on()+' '+T.ui()+' '+T.au()+' '+await (await fetch('/api/uji/diminta')).json()`)],
  ['server tak terjangkau: menunggu, tidak melompat ke lagu lain', 'Internet terputus true Lagu 0', run('/search?q=hilang', `T.row(0).click();await T.until(()=>document.querySelector('.wait-note'));const a=document.querySelector('.wait-note b').textContent;for(let i=0;i<200&&!T.on();i++)await T.z(50);await T.until(()=>T.m().currentTime>0);return a+' '+T.on()+' '+T.ui()`)],
  ['jeda selagi menunggu: tidak mulai sendiri', 'false false', run('/search?q=batas-lain', `T.row(0).click();await T.until(()=>document.querySelector('.wait-note')||T.on());T.pp().click();await T.z(400);return T.on()+' '+!!document.querySelector('.wait-note')`)],
  ['lagu berikutnya disiapkan sebelum habis, lalu langsung bunyi', 'AUDIO blob: Lagu 1 true', run('/search?q=a', `${PLAY}T.m().currentTime=30;await T.z(3000);T.btn('Berikutnya').click();await T.until(()=>T.au()==='Lagu 1'&&T.m().currentTime>0);return T.m().tagName+' '+T.m().src.slice(0,5)+' '+T.ui()+' '+T.on()`)],
  ['habis di layar mati: pindah ke lagu berikutnya', 'Lagu 1 true', run('/search?q=a', `${PLAY}H(true);T.m().currentTime=30;await T.z(2500);T.m().currentTime=59.5;await T.until(()=>T.au()==='Lagu 1'&&T.on()&&T.m().currentTime>0);return T.ui()+' '+T.on()`, `window.H=v=>{Object.defineProperty(document,'hidden',{value:v,configurable:true});document.dispatchEvent(new Event('visibilitychange'))};`)],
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
];

let failed = 0;
// npm run e2e -- kata  → hanya tes yang namanya memuat kata itu
const queue = tests.filter(([name]) => !process.argv[2] || name.includes(process.argv[2]));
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
chrome.kill();
srv.close();
await sleep(300);
rmSync(tmp, { recursive: true, force: true });
process.exit(failed ? 1 : 0);

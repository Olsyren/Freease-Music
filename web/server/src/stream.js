// Mengambil URL audio YouTube lalu meneruskannya (proxy) ke browser. URL googlevideo terkunci ke IP
// yang memintanya, jadi browser tidak bisa memakainya langsung — server yang mengunduh & meneruskan.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import * as audius from './audius.js';
import { drained } from './drain.js';
import { yt } from './youtube.js';

const cache = new Map(); // id → { audio: Format[], video: Format[], expires }
const failures = new Map(); // id → { until, err }: kegagalan diingat sebentar, jangan dicoba ulang terus-menerus
let ytdlpOk = null;
let lastEngine = null; // 'yt-dlp' | 'youtubei' — mesin yang terakhir berhasil

// VPS kecil (1 GB): batasi proses yt-dlp yang berjalan bersamaan (masing-masing ±100 MB RAM).
const MAX_JOBS = Math.max(1, Number(process.env.YTDLP_CONCURRENCY || 2));
/** Antrean berbatas: web terbuka untuk umum, jadi lebih baik menjawab "sibuk" daripada menumpuk tanpa ujung. */
const MAX_WAITING = 24;
let running = 0;
const waiting = [];
async function withSlot(fn) {
  if (running >= MAX_JOBS) {
    if (waiting.length >= MAX_WAITING) throw Object.assign(new Error('Server sedang ramai, coba lagi sebentar'), { busy: true, status: 503, retryAfter: 10 });
    await new Promise((r) => waiting.push(r));
  } else running++;
  try {
    return await fn();
  } finally {
    // Tempatnya diserahkan langsung ke yang menunggu, supaya pendatang baru tidak bisa menyela.
    const nextJob = waiting.shift();
    if (nextJob) nextJob(); else running--;
  }
}

/**
 * Pemutus sementara: YouTube kadang membatasi IP server ("Sign in to confirm you're not a bot"). Terus
 * meminta justru memperpanjangnya, jadi sesudah dua lagu berbeda ditolak semua permintaan baru ditahan dulu,
 * makin lama makin panjang. Lagu yang alamatnya masih tersimpan tetap diputar.
 */
const BLOCK_STEPS = [20, 60, 180, 600, 900];
const block = { ids: new Set(), step: -1, until: 0 };
function noteBlocked(id) {
  block.ids.add(id);
  if (block.ids.size < 2 && block.step < 0) return;
  block.step = Math.min(block.step + 1, BLOCK_STEPS.length - 1);
  block.until = Date.now() + BLOCK_STEPS[block.step] * 1000;
  console.error(`YouTube membatasi server: permintaan baru ditahan ${BLOCK_STEPS[block.step]} detik`);
}
function noteOk() { block.ids.clear(); block.step = -1; block.until = 0; }
const blockedFor = () => Math.max(0, Math.ceil((block.until - Date.now()) / 1000));
function blockedError(sec) {
  return Object.assign(new Error('YouTube sedang membatasi server ini untuk sementara'), { blocked: true, status: 503, retryAfter: Math.max(3, sec), long: block.step > 0 });
}

/**
 * Jatah permintaan ke YouTube per jam untuk seluruh server. Alamat IP server yang terlalu rajin meminta akhirnya
 * dikira bot. Hiasan (momen klip) berhenti jauh lebih dulu supaya sisanya untuk lagu yang benar-benar didengar.
 */
const PER_HOUR = { lagu: Number(process.env.RESOLVE_PER_HOUR || 180), hiasan: 60 };
const asked = [];
export function underBudget(kind = 'lagu', log = asked, now = Date.now()) {
  return log.filter((t) => t > now - 3600_000).length < PER_HOUR[kind];
}
function noteAsked() {
  asked.push(Date.now());
  while (asked.length > PER_HOUR.lagu * 2 || asked[0] < Date.now() - 3600_000) asked.shift();
}
/** Boleh mengambil sesuatu yang sifatnya cuma hiasan sekarang? */
export const calm = () => block.step < 0 && !waiting.length && underBudget('hiasan');

/** Permintaan untuk lagu yang sama sedang diproses → tunggu hasil yang sama, jangan jalankan ulang. */
const inflight = new Map();

const YTDLP = process.env.YTDLP_PATH || 'yt-dlp';
const COOKIES = process.env.YT_COOKIES_FILE || '';
const POT_URL = process.env.POT_PROVIDER_URL || ''; // mis. http://bgutil:4416

/** Hanya untuk pengujian: ganti cara mengambil URL. */
export function _setResolverForTest(fn) {
  _setEnginesForTest([['test', fn]]);
}
export function _setEnginesForTest(list) {
  testEngines = list;
  cache.clear();
  alts.clear();
  failures.clear();
  noteOk();
}
let testEngines = null;

/** Status mesin pengambil audio, untuk halaman Pengaturan/diagnosa. */
export function streamStatus() {
  return {
    ytdlp: ytdlpOk,
    cookies: !!(COOKIES && existsSync(COOKIES)),
    potProvider: !!POT_URL,
    engine: lastEngine,
    cached: cache.size,
    jobs: running,
    waiting: waiting.length,
    blockedForSec: blockedFor(),
    askedLastHour: asked.filter((t) => t > Date.now() - 3600_000).length,
    fromAudius: alts.size,
    memoryMb: Math.round(process.memoryUsage().rss / 1048576),
  };
}

/**
 * Dua jalan yt-dlp. Yang cepat (satu klien, ±2 dtk) dicoba dulu; kalau ditolak, jalan lengkap (±6 dtk) yang
 * memakai pemecah tantangan resmi yt-dlp dan PO Token.
 */
const FAST_CLIENT = process.env.YTDLP_FAST_CLIENT ?? 'visionos';
const ENGINES = [
  ...(FAST_CLIENT ? [['yt-dlp', (id) => withSlot(() => runYtdlp(id, FAST_CLIENT))]] : []),
  ['yt-dlp', (id) => withSlot(() => runYtdlp(id))],
  ['youtubei', (id) => viaYoutubei(id)],
];

function runYtdlp(id, client = '') {
  noteAsked();
  return new Promise((resolve, reject) => {
    const args = [
      '-f', 'bestaudio[acodec=opus]/bestaudio[ext=m4a]/bestaudio',
      '--no-playlist', '--no-warnings', '-j', '--skip-download',
      '--js-runtimes', 'node',
    ];
    if (COOKIES && existsSync(COOKIES)) args.push('--cookies', COOKIES);
    if (POT_URL) args.push('--extractor-args', `youtubepot-bgutilhttp:base_url=${POT_URL}`);
    // Daftar HLS tidak pernah dipakai (lihat formatsFromYtdlp); melewatinya menghemat satu permintaan per lagu.
    args.push('--extractor-args', `youtube:skip=hls${client ? `;player_client=${client}` : ''}`);
    args.push(`https://www.youtube.com/watch?v=${id}`);
    const p = spawn(YTDLP, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    const timer = setTimeout(() => p.kill('SIGKILL'), client ? 15_000 : 45_000);
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', (e) => { clearTimeout(timer); ytdlpOk = false; reject(e); });
    p.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) return reject(new Error(err.trim().split('\n').pop() || `yt-dlp keluar dengan kode ${code}`));
      try {
        const j = JSON.parse(out);
        const r = { ...formatsFromYtdlp(j), meta: metaFromYtdlp(j) };
        if (!r.audio.length) throw new Error('yt-dlp tidak memberi URL audio');
        ytdlpOk = true;
        resolve(r);
      } catch (e) {
        reject(e);
      }
    });
  });
}

/** Alamat berlaku sampai `expire`-nya (±6 jam); dipakai sampai 20 menit sebelumnya supaya tidak putus di tengah lagu. */
export function expiryOf(entry, now = Date.now()) {
  const ends = [...entry.audio, ...(entry.video || [])].map((f) => Number(/[?&]expire=(\d{10})/.exec(f.url)?.[1]) * 1000).filter(Boolean);
  const until = ends.length ? Math.min(...ends) - 20 * 60_000 : now + 4 * 3600_000;
  return Math.min(Math.max(until, now + 10 * 60_000), now + 6 * 3600_000);
}

const codecOf = (v) => (/^avc1/.test(v) ? 'avc1' : /^(vp9|vp09)/.test(v) ? 'vp9' : /^av01/.test(v) ? 'av01' : null);

/** Format yt-dlp → daftar audio (terbaik dulu) & video tanpa suara (https langsung, bukan HLS). */
export function formatsFromYtdlp(j) {
  const audio = [], video = [];
  for (const f of j.formats || []) {
    if (!f.url || f.protocol !== 'https') continue;
    const headers = f.http_headers || {};
    const hasA = f.acodec && f.acodec !== 'none', hasV = f.vcodec && f.vcodec !== 'none';
    if (hasA && !hasV) {
      audio.push({ url: f.url, headers, mime: f.ext === 'm4a' ? 'audio/mp4' : 'audio/webm', abr: f.abr || f.tbr || 0, opus: f.acodec === 'opus' });
    } else if (hasV && !hasA && f.height) {
      const codec = codecOf(f.vcodec);
      if (codec) video.push({ url: f.url, headers, mime: f.ext === 'webm' ? 'video/webm' : 'video/mp4', width: f.width || 0, height: f.height, fps: f.fps || 30, codec, tbr: f.tbr || 0 });
    }
  }
  // Terbaik dulu. Opus ±25% lebih efisien dari AAC, jadi pada bitrate mirip opus yang menang.
  const q = (a) => a.abr * (a.opus ? 1.25 : 1);
  audio.sort((a, b) => q(b) - q(a));
  return slim({ audio, video });
}

const LANG_NAMES = { id: 'Indonesia', en: 'Inggris', ja: 'Jepang', ko: 'Korea', zh: 'Mandarin', ar: 'Arab', ms: 'Melayu', es: 'Spanyol', fr: 'Prancis', de: 'Jerman', pt: 'Portugis', hi: 'Hindi', th: 'Thai', vi: 'Vietnam', ru: 'Rusia', it: 'Italia', tr: 'Turki', jv: 'Jawa', su: 'Sunda' };
const langName = (code, fallback) => LANG_NAMES[String(code).split('-')[0]] || fallback || code;

/**
 * Info video dari keluaran yt-dlp yang sama (tanpa panggilan tambahan): deskripsi, suka, subscriber,
 * tanggal, bab, dan subtitle. Hanya subtitle asli + subtitle otomatis bahasa asli yang disimpan (bukan
 * 150-an terjemahan otomatis — terjemahan dibuat saat diminta dengan tlang).
 */
export function metaFromYtdlp(j) {
  const json3 = (list) => (list || []).find((f) => f.ext === 'json3')?.url;
  const captions = [];
  for (const [lang, list] of Object.entries(j.subtitles || {})) {
    if (lang === 'live_chat') continue;
    const url = json3(list);
    if (url) captions.push({ lang, name: list[0]?.name || langName(lang), kind: 'manual', url });
  }
  for (const [lang, list] of Object.entries(j.automatic_captions || {})) {
    if (!lang.endsWith('-orig')) continue;
    const url = json3(list);
    if (url) captions.push({ lang: lang.replace(/-orig$/, ''), name: `${langName(lang.replace(/-orig$/, ''))} (otomatis)`, kind: 'asr', url });
  }
  return {
    description: String(j.description || '').slice(0, 5000),
    likes: j.like_count ?? null,
    subscribers: j.channel_follower_count ?? null,
    uploadDate: j.upload_date || null,
    language: j.language || null,
    views: j.view_count ?? null,
    channel: j.channel || j.uploader || null,
    album: j.album || null,
    released: j.release_date || (j.release_year ? String(j.release_year) : null),
    chapters: (j.chapters || []).map((c) => ({ start: c.start_time, title: c.title })).slice(0, 100),
    duration: j.duration || 0,
    // Peta "paling sering diulang" dari YouTube: 100 angka 0–100 sepanjang video.
    heat: (j.heatmap || []).slice(0, 100).map((h) => Math.round((h.value || 0) * 100)),
    captions: captions.slice(0, 20),
  };
}

/** Simpan seperlunya saja di RAM: audio terbaik/hemat/AAC, dan satu video per codec+resolusi. */
function slim({ audio, video }) {
  const keepA = [audio[0], ...audio.filter((a) => a.mime === 'audio/mp4').slice(0, 1), ...audio.filter((a) => a.abr >= 40).slice(-1), audio[audio.length - 1]];
  const best = new Map();
  for (const v of video) {
    const k = `${v.codec}${v.height}`;
    const cur = best.get(k);
    if (!cur || v.fps > cur.fps || (v.fps === cur.fps && v.tbr > cur.tbr)) best.set(k, v);
  }
  return { audio: [...new Set(keepA.filter(Boolean))], video: [...best.values()] };
}

/** Audio: 'high' = terbaik, 'low' = hemat data (±50 kbps). `m4a` = browser tidak bisa opus (iPhone lama). */
export function pickAudio(entry, quality = 'high', m4a = false) {
  const aac = m4a ? entry.audio.filter((a) => a.mime === 'audio/mp4') : [];
  const list = aac.length ? aac : entry.audio;
  if (quality !== 'low') return list[0];
  return [...list].reverse().find((a) => a.abr >= 40) || list[list.length - 1];
}

/**
 * Video tanpa suara setinggi-tingginya ≤ maxHeight. `codecs` = urutan codec yang didukung browser
 * (mis. ['vp9','avc1']); VP9/AV1 setengah ukuran H.264 untuk kualitas sama → hemat bandwidth server.
 */
export function pickVideo(entry, maxHeight = 720, codecs = ['avc1']) {
  const ok = entry.video.filter((v) => codecs.includes(v.codec));
  if (!ok.length) return null;
  const fit = ok.filter((v) => v.height <= maxHeight);
  const pool = fit.length ? fit : [ok.reduce((a, b) => (a.height <= b.height ? a : b))];
  const top = Math.max(...pool.map((v) => v.height));
  return pool.filter((v) => v.height === top).sort((a, b) => (codecs.indexOf(a.codec) - codecs.indexOf(b.codec)) || (b.fps - a.fps))[0];
}

async function viaYoutubei(id) {
  const y = await yt();
  let last;
  for (const client of ['IOS', 'ANDROID', 'TV', 'MWEB', 'WEB']) {
    try {
      const info = await y.getBasicInfo(id, { client });
      const f = info.chooseFormat({ type: 'audio', quality: 'best' });
      const url = await f.decipher(y.session.player);
      const audio = [{ url, mime: f.mime_type?.split(';')[0] || 'audio/webm', headers: {}, abr: (f.bitrate || 0) / 1000, opus: /opus/.test(f.mime_type || '') }];
      const video = [];
      for (const v of info.streaming_data?.adaptive_formats || []) {
        const codec = codecOf(/codecs="([^"]+)"/.exec(v.mime_type || '')?.[1] || '');
        if (!v.has_video || v.has_audio || !codec || !v.height) continue;
        try {
          video.push({ url: await v.decipher(y.session.player), headers: {}, mime: v.mime_type.split(';')[0], height: v.height, fps: v.fps || 30, codec, tbr: (v.bitrate || 0) / 1000 });
        } catch { /* lewati */ }
      }
      const captions = (info.captions?.caption_tracks || []).filter((t) => t.base_url?.startsWith('http')).map((t) => ({
        lang: t.language_code, name: String(t.name?.text || t.name || t.language_code), kind: t.kind === 'asr' ? 'asr' : 'manual', url: t.base_url,
      }));
      const b = info.basic_info || {};
      const meta = { description: String(b.short_description || '').slice(0, 5000), likes: b.like_count ?? null, subscribers: null, uploadDate: null, language: null, chapters: [], captions };
      return { audio, video, meta };
    } catch (e) {
      last = e;
    }
  }
  throw last || new Error('Stream tidak tersedia');
}

/**
 * URL audio & video untuk [id] (di-cache ±4 jam; URL YouTube berlaku ±6 jam). `fresh` = ambil ulang;
 * `stale` = entri yang ditolak YouTube: kalau permintaan lain sudah menggantinya, pakai yang baru itu.
 */
export async function resolve(id, fresh = false, stale = null, hint = null) {
  if (audius.isAudius(id)) return audius.entryOf(id);
  const key = hint && `${id}|${hint.title}|${hint.artist}|${hint.duration}`;
  const alt = key && alts.get(key);
  if (alt && alt !== stale && alt.expires > Date.now()) return alt;
  try {
    return stale?.via ? await fromYoutube(id) : await fromYoutube(id, fresh, stale);
  } catch (e) {
    const same = hint?.title && (await audius.match(hint));
    if (!same) throw e;
    const entry = audius.entryOf(same.id);
    alts.delete(key);
    alts.set(key, entry);
    if (alts.size > 300) alts.delete(alts.keys().next().value);
    return entry;
  }
}
/**
 * id YouTube + keterangannya → versi Audius, dipertahankan sejam supaya berkasnya tidak berganti di tengah lagu.
 * Keterangan ikut jadi kunci: judul palsu dari satu orang tidak mengganti lagu yang didengar orang lain.
 */
const alts = new Map();

async function fromYoutube(id, fresh = false, stale = null) {
  const c = cache.get(id);
  if (c && c.expires > Date.now() && (!fresh || (stale && c !== stale))) return c;
  if (inflight.has(id)) return inflight.get(id);
  const f = failures.get(id);
  if (!fresh && f && f.until > Date.now()) throw f.err;
  const held = blockedFor();
  if (!fresh && held) throw blockedError(held);
  if (!underBudget()) throw Object.assign(new Error('Server sedang ramai, coba lagi sebentar'), { busy: true, status: 503, retryAfter: 60 });
  const p = resolveNow(id).finally(() => inflight.delete(id));
  inflight.set(id, p);
  return p;
}

/**
 * Jenis kegagalan: 'gone' (video dihapus/privat/dibatasi umur, tidak akan berhasil), 'blocked' (YouTube
 * membatasi server ini), atau 'error' (gangguan sesaat).
 */
export function failureKind(msg) {
  if (/confirm your age|age.restricted|inappropriate for some users/i.test(msg)) return 'gone';
  if (/not a bot|try again later|rate.limit|too many requests|HTTP Error 429|please sign in|LOGIN_REQUIRED/i.test(msg)) return 'blocked';
  if (/video unavailable|private video|has been removed|no longer available|not available|is unavailable|terminated|members.only|copyright/i.test(msg)) return 'gone';
  return 'error';
}
const REMEMBER_MS = { gone: 3600_000, blocked: 15_000, error: 15_000 };

async function resolveNow(id) {
  const errors = [];
  // Jenis kegagalannya menurut mesin utama; pesan youtubei sering umum ("Streaming data not available").
  let kind = 'error';
  const known = block.step >= 0;
  for (const [name, fn] of testEngines ?? ENGINES) {
    // Sudah ditolak sebagai bot: mengulang lewat jalan lain cuma memperpanjang penolakannya.
    if (kind === 'blocked' && (known || name !== 'yt-dlp')) break;
    if (kind === 'gone' && name === 'yt-dlp') continue;
    try {
      let r = await fn(id);
      if (r.url) r = { audio: [{ abr: 0, ...r }], video: [] }; // bentuk lama (pengujian)
      lastEngine = name;
      const entry = { ...r, expires: expiryOf(r) };
      cache.delete(id);
      cache.set(id, entry);
      // Maksimal 600 lagu terakhir (±40 KB per lagu); yang kedaluwarsa dibuang.
      if (cache.size > 600) {
        const now = Date.now();
        for (const [k, v] of cache) if (v.expires < now) cache.delete(k);
        while (cache.size > 600) cache.delete(cache.keys().next().value);
      }
      failures.delete(id);
      noteOk();
      return entry;
    } catch (e) {
      if (e.busy) throw e; // server ramai: bukan salah lagunya, jangan diingat sebagai kegagalan
      errors.push(e.message);
      if (name !== 'youtubei') kind = failureKind(e.message);
    }
  }
  const err = new Error(errors.join(' | '));
  err.blocked = kind === 'blocked';
  err.kind = kind;
  if (kind === 'gone') err.status = 404;
  if (kind === 'blocked') { noteBlocked(id); err.retryAfter = Math.max(15, blockedFor()); }
  failures.set(id, { until: Date.now() + REMEMBER_MS[kind], err });
  if (failures.size > 500) failures.delete(failures.keys().next().value);
  throw err;
}

/** Ukuran satu potongan dari YouTube. Permintaan besar sekaligus diperlambat/diputus YouTube di tengah jalan. */
const CHUNK = 2 * 1024 * 1024;
const STALL_MS = 15_000;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** "bytes=a-b" → { start, end } (end null = sampai habis). Bentuk lain (akhiran, banyak rentang) → seluruh isi. */
export function parseRange(h) {
  const m = /^bytes=(\d+)-(\d*)$/.exec(h || '');
  if (!m) return null;
  const start = Number(m[1]), end = m[2] ? Number(m[2]) : null;
  return end !== null && end < start ? null : { start, end };
}

/**
 * Teruskan audio/video [id] ke [res], mendukung Range (seek). Isinya diambil per potongan; kalau YouTube
 * memutus di tengah atau alamatnya kedaluwarsa, pengambilan dilanjutkan dari byte terakhir, jadi pendengar
 * tidak merasakan putusnya. `want` = { kind: 'audio', quality, hint } atau { kind: 'video', height, codecs };
 * hint = { title, artist, duration } untuk mencari lagu yang sama di sumber lain kalau YouTube menolak.
 */
export async function proxy(id, req, res, want = { kind: 'audio' }) {
  let gone = false;
  let ac;
  res.on('close', () => { gone = true; ac?.abort(); });
  const range = parseRange(req.headers.range);
  let pos = range?.start ?? 0;
  let last = range?.end ?? null; // byte terakhir yang diminta; diketahui pasti sesudah jawaban pertama
  let total = null, stale = null, all = null, started = false, fails = 0;

  while (!gone) {
    if (!all || stale) all = await resolve(id, !!stale, stale, want.hint);
    if (gone) return;
    const entry = want.kind === 'video' ? pickVideo(all, want.height, want.codecs) : pickAudio(all, want.quality, want.m4a);
    if (!entry) { if (started) res.destroy(); else res.status(404).json({ error: 'Video tidak tersedia untuk lagu ini', kind: 'gone' }); return; }

    const from = pos;
    const to = Math.min(pos + CHUNK - 1, last ?? Infinity);
    ac = new AbortController();
    // Tenggat diam: dipasang ulang tiap data datang, dan dilepas selagi menunggu pendengar (lagu dijeda).
    let quiet = setTimeout(() => ac.abort(), STALL_MS);
    let up = null, problem = null;
    try {
      up = await fetch(entry.url, { headers: { ...entry.headers, Range: `bytes=${from}-${to}` }, signal: ac.signal });
      if (up.status === 403 || up.status === 410) {
        if (cache.get(id) === all) cache.delete(id);
        up.body?.cancel().catch(() => {});
        problem = Object.assign(new Error(`Alamat lagu ditolak (HTTP ${up.status})`), { expired: true });
      } else if (!up.ok) {
        // Kegagalan jangan disimpan browser: lagunya bisa langsung dicoba lagi.
        up.body?.cancel().catch(() => {});
        if (!started && up.status < 500) {
          res.status(up.status).setHeader('cache-control', 'no-store');
          const cr = up.headers.get('content-range');
          if (cr) res.setHeader('content-range', cr);
          return void res.end();
        }
        problem = Object.assign(new Error(`YouTube menjawab HTTP ${up.status}`), { upstream: up.status });
      } else {
        const cr = /bytes (\d+)-(\d+)\/(\d+)/.exec(up.headers.get('content-range') || '');
        const whole = up.status !== 206; // sumber mengabaikan Range: isinya dikirim utuh dari awal
        const size = cr ? Number(cr[3]) : Number(up.headers.get('content-length')) || null;
        if (started && total !== null && size !== total) { up.body?.cancel().catch(() => {}); return void res.destroy(); } // berkasnya sudah lain
        if (!started) {
          total = size;
          if (total !== null) last = Math.min(last ?? total - 1, total - 1);
          started = true;
          res.status(range && total !== null ? 206 : 200);
          const type = up.headers.get('content-type');
          res.setHeader('content-type', !type || type === 'application/octet-stream' ? entry.mime : type);
          if (total !== null) {
            res.setHeader('accept-ranges', 'bytes');
            res.setHeader('content-length', String(last - pos + 1));
            res.setHeader('etag', `"${id}-${total}"`);
            if (range) res.setHeader('content-range', `bytes ${pos}-${last}/${total}`);
          }
          res.setHeader('cache-control', 'private, max-age=3600');
          if (req.method === 'HEAD') { up.body?.cancel().catch(() => {}); return void res.end(); }
        }
        let skip = whole ? pos : 0;
        for await (let part of up.body ?? []) {
          clearTimeout(quiet);
          if (skip) { const n = Math.min(skip, part.length); skip -= n; part = part.subarray(n); if (!part.length) { quiet = setTimeout(() => ac.abort(), STALL_MS); continue; } }
          if (last !== null && pos + part.length > last + 1) part = part.subarray(0, last + 1 - pos);
          pos += part.length;
          if (!res.write(part)) await drained(res);
          if (gone) return;
          if (last !== null && pos > last) break;
          quiet = setTimeout(() => ac.abort(), STALL_MS);
        }
        if (total === null || pos > last) return void res.end();
      }
    } catch (e) {
      if (gone) return;
      problem = e;
    } finally {
      clearTimeout(quiet);
      if (up?.body && !up.bodyUsed) up.body.cancel().catch(() => {});
    }
    stale = problem?.expired ? all : null;
    if (pos > from) { fails = 0; continue; } // ada kemajuan → lanjutkan dari byte terakhir
    if (++fails >= 4 || (problem?.expired && fails >= 3)) {
      if (started) return void res.destroy();
      if (problem?.upstream) { res.setHeader('cache-control', 'no-store'); return void res.status(problem.upstream).end(); }
      throw problem ?? new Error('Isi lagu kosong');
    }
    await wait(problem?.expired ? 0 : 150 * 2 ** fails);
  }
}

/**
 * Diagnosa untuk uji coba VPS: ambil sedikit audio dari 3 video musik populer. Lolos kalau minimal 2
 * berhasil (satu video kadang lolos sendiri padahal lagu lain diblokir, jadi satu saja tidak cukup).
 */
const DIAG_IDS = ['kJQP7kiw5Fk', 'QqJ-Vp8mvbk', '_N6vSc_mT6I'];

async function tryOne(id) {
  try {
    const e = pickAudio(await resolve(id, true));
    const r = await fetch(e.url, { headers: { ...e.headers, Range: 'bytes=0-65535' } });
    await r.arrayBuffer().catch(() => null);
    return { ok: r.status === 206 || r.status === 200, blocked: false, engine: lastEngine, error: r.ok ? null : `HTTP ${r.status}` };
  } catch (e) {
    return { ok: false, blocked: !!e.blocked, engine: null, error: e.message };
  }
}

export async function diagnose(ids = DIAG_IDS) {
  const t0 = Date.now();
  const results = [];
  for (const id of ids) results.push(await tryOne(id));
  const passed = results.filter((r) => r.ok).length;
  const ok = passed >= Math.min(2, ids.length);
  const engine = results.find((r) => r.ok)?.engine ?? null;
  const blocked = results.some((r) => r.blocked);
  return {
    ok, engine, passed, total: ids.length, blocked, ms: Date.now() - t0,
    message: ok
      ? `Server bisa mengambil audio YouTube (${passed}/${ids.length} lagu uji berhasil)`
      : blocked
        ? `IP server diblokir YouTube (${passed}/${ids.length} lagu uji berhasil) — coba PO Token/cookies atau server rumah`
        : `Gagal mengambil audio (${passed}/${ids.length}): ${results.find((r) => !r.ok)?.error ?? ''}`,
  };
}

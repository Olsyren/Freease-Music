// "Momen" sebuah lagu: potongan video klip yang dipakai sebagai latar layar pemutar.
// Bagiannya dipilih dari peta "paling sering diulang" milik YouTube. Lagu yang di YouTube cuma berisi gambar
// diam (kanal "Topic") dicarikan klip resminya; kalau tidak ada, klien memakai sampulnya.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isAudius } from './audius.js';
import { calm, pickVideo, resolve } from './stream.js';
import { search } from './youtube.js';

const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/\((feat|ft)[^)]*\)|\b(feat|ft)\..*$/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const tight = (s) => s.replace(/ /g, '');
const OTHER = /\b(cover|karaoke|instrumental|reaction|reaksi|slowed|sped|reverb|nightcore|remix|teaser|trailer|behind|making|tutorial|chord|8d|1 ?(hour|jam)|loop|parod(y|i)|dance practice|fancam|mashup|shorts?|live|konser|concert|lyrics?|lirik|liryc|acoustic|akustik|audio|visuali[sz]er|unofficial|recreates?|snowpocalypse)\b/;

/** Seberapa pantas video [v] menjadi klip resmi lagu [s]; -1 = bukan. */
export function clipScore(s, v) {
  const t = norm(v.title), by = norm(String(s.artist).split(/,|&/)[0]);
  const want = norm(String(s.title).replace(/\(.*?\)|\[.*?\]/g, ' ')) || norm(s.title);
  if (!want || !by || v.live || !` ${t} `.includes(` ${want} `)) return -1;
  const ch = norm(v.artist);
  const mine = !!ch && (tight(ch).includes(tight(by)) || by.includes(ch));
  if (!mine && !t.includes(by)) return -1;
  if (s.duration && v.duration && (v.duration < s.duration * 0.8 || v.duration > s.duration * 2 + 30)) return -1;
  if (OTHER.test(t) && !OTHER.test(norm(s.title))) return -1;
  return 1 + (mine ? 2 : 0) + (/\b(official|resmi)\b/.test(t) ? 1 : 0) + (/\b(music video|video|mv|video klip|video clip)\b/.test(t) ? 2 : 0)
    + (/vevo$/.test(tight(ch)) ? 1 : 0) - (/\btopic$/.test(ch) ? 4 : 0);
}

/** Isinya gambar diam: kiriman label ("Provided to YouTube by"), gambarnya persegi, atau lajunya cuma belasan kbps. */
export function isStill(entry) {
  if (/^Provided to YouTube by/.test(entry.meta?.description || '')) return true;
  const mid = (entry.video || []).filter((v) => v.height >= 360 && v.height <= 480 && v.tbr);
  if (!mid.length) return false;
  return mid.every((v) => v.width && Math.abs(v.width - v.height) < 4) || Math.min(...mid.map((v) => v.tbr)) < 45;
}

/**
 * Detik awal momen. Peta ulangan selalu menurun dari awal ke akhir, jadi yang dicari bukan nilai tertinggi
 * melainkan bagian yang paling menonjol dibanding sekitarnya (biasanya reff atau adegan utama).
 */
export function bestMoment(heat, duration) {
  if (!duration) return 0;
  const fallback = Math.round(duration * 0.34);
  if (!heat || heat.length < 50) return fallback;
  const mean = (a, b) => { const p = heat.slice(Math.max(0, a), Math.min(heat.length, b + 1)); return p.reduce((x, y) => x + y, 0) / p.length; };
  let best = -1, top = 1.5;
  for (let i = Math.round(heat.length * 0.1); i < heat.length * 0.85; i++) {
    const lift = mean(i - 1, i + 1) - mean(i - 16, i + 16);
    if (lift > top) { top = lift; best = i; }
  }
  return best < 0 ? fallback : Math.max(0, Math.round((best / heat.length) * duration) - 2);
}

const DAY = 86400_000;
const memo = new Map();
const busy = new Map();
/** Disimpan di disk: klip lagu yang sama tidak dicari ulang ke YouTube tiap kali server dinyalakan. */
const FILE = process.env.DATA_DIR ? path.join(process.env.DATA_DIR, 'momen.json') : null;
if (FILE) try { for (const [k, v] of JSON.parse(readFileSync(FILE, 'utf8'))) if (v?.until > Date.now()) memo.set(k, v); } catch { /* belum ada */ }
let saving = null;
function save() {
  if (!FILE || saving) return;
  saving = setTimeout(() => {
    saving = null;
    try { writeFileSync(`${FILE}.baru`, JSON.stringify([...memo])); renameSync(`${FILE}.baru`, FILE); } catch (e) { console.error('momen.json tidak tersimpan:', e.code || e.message); }
  }, 5000);
  saving.unref();
}

/** Kurva panas lagu yang sudah pernah dicari (tanpa bertanya ke YouTube). */
export const heatOf = (id) => memo.get(id)?.value?.heat || [];

async function find(song) {
  const own = await resolve(song.id);
  const heat = own.meta?.heat || [];
  const clip = (id, e) => ({ video: id, start: bestMoment(e.meta?.heat, e.meta?.duration || song.duration), heat });
  if (pickVideo(own, 480, ['avc1', 'vp9', 'av01']) && !isStill(own)) return clip(song.id, own);
  if (!song.title || !song.artist) return { video: null, start: 0, heat };
  const found = (await search(`${song.artist.split(',')[0]} ${song.title} official music video`, 'videos')).songs || [];
  const best = found.map((v) => [clipScore(song, v), v]).filter(([k]) => k >= 3).sort((a, b) => b[0] - a[0]).slice(0, 2);
  for (const [, v] of best) {
    // Latar hanya hiasan: jangan mengambil tempat lagu orang lain yang sedang mengantre.
    if (!calm()) throw Object.assign(new Error('Server sedang ramai'), { busy: true, status: 503, retryAfter: 20 });
    const e = await resolve(v.id).catch(() => null);
    if (e && pickVideo(e, 480, ['avc1', 'vp9', 'av01']) && !isStill(e)) return clip(v.id, e);
  }
  return { video: null, start: 0, heat };
}

/** {video, start, heat}: video = id klip untuk latar (null = pakai sampul), start = detik awalnya. */
export async function moment(song) {
  if (isAudius(song.id)) return { video: null, start: 0, heat: [] };
  const hit = memo.get(song.id);
  if (hit && hit.until > Date.now()) return hit.value;
  if (busy.has(song.id)) return busy.get(song.id);
  const p = find(song).then((value) => {
    memo.delete(song.id);
    memo.set(song.id, { value, until: Date.now() + (value.video ? 14 : 2) * DAY });
    if (memo.size > 3000) memo.delete(memo.keys().next().value);
    save();
    return value;
  }).finally(() => busy.delete(song.id));
  busy.set(song.id, p);
  return p;
}

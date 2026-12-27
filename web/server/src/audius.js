// Audius: sumber musik kedua dengan API terbuka (docs.audius.org). Dua kegunaan: pencarian sendiri, dan pengganti
// lagu yang sama saat YouTube menolak server. Lagunya ber-id "audius-<id>", jadi tidak tertukar dengan id YouTube.
const API = 'https://api.audius.co/v1';
const APP = 'app_name=web-player';
const PREFIX = 'audius-';

export const isAudius = (id) => /^audius-[A-Za-z0-9]{3,16}$/.test(id);

async function fetchList(path) {
  const r = await fetch(`${API}${path}${path.includes('?') ? '&' : '?'}${APP}`, { signal: AbortSignal.timeout(8000) });
  if (r.status === 404) return null;
  if (!r.ok) throw Object.assign(new Error(`Audius menjawab HTTP ${r.status}`), { status: 502 });
  return (await r.json()).data ?? null;
}
let ask = fetchList;
/** Hanya untuk pengujian: ganti jawaban Audius. */
export function _setAudiusForTest(fn) { ask = fn; found.clear(); }

const playable = (x) => !!x?.id && !!x.title && x.is_streamable !== false && !x.is_stream_gated && !x.is_delete && !x.is_unlisted && x.is_available !== false;

export const toSong = (x) => ({
  id: PREFIX + x.id, title: x.title, artist: x.user?.name || '', artistId: null, album: null,
  duration: x.duration || 0, thumbnail: x.artwork?.['480x480'] || x.artwork?.['150x150'] || null,
});
const songs = (list) => (list || []).filter(playable).map(toSong);

export const search = async (q) => songs(await ask(`/tracks/search?query=${encodeURIComponent(q)}`));
export const trending = async (genre = '') => songs(await ask(`/tracks/trending${genre ? `?genre=${encodeURIComponent(genre)}` : ''}`));

const track = async (id) => {
  const x = await ask(`/tracks/${id.slice(PREFIX.length)}`);
  if (!playable(x)) throw Object.assign(new Error('Lagu ini sudah tidak ada di Audius'), { status: 404, kind: 'gone' });
  return x;
};
export const song = async (id) => toSong(await track(id));
/** Lanjutan antrean: lagu lain dari pengunggah yang sama, lalu yang sedang ramai di genrenya. */
export async function related(id) {
  const x = await track(id);
  const [own, hot] = await Promise.all([ask(`/users/${x.user.id}/tracks?limit=20`).catch(() => []), trending(x.genre).catch(() => [])]);
  const seen = new Set([id]);
  return [...songs(own).slice(0, 8), ...hot].filter((s) => !seen.has(s.id) && seen.add(s.id)).slice(0, 40);
}
export async function info(id) {
  const x = await track(id);
  return { description: x.description || '', likes: x.favorite_count ?? null, subscribers: null, uploadDate: null, views: x.play_count ?? null, channel: x.user?.name || null, album: null, released: String(x.release_date || '').slice(0, 10) || null, chapters: [], captions: [] };
}

/** Bentuk yang dipakai pengalir lagu (lihat stream.js). */
export const entryOf = (id) => ({
  audio: [{ url: `${API}/tracks/${id.slice(PREFIX.length)}/stream?${APP}`, mime: 'audio/mpeg', headers: {}, abr: 128, opus: false }],
  video: [], meta: {}, via: 'audius', expires: Date.now() + 3600_000,
});

const words = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);
/** Kata yang boleh ada di judul tanpa berarti versi lain. */
const HARMLESS = new Set('official resmi audio music video lyric lyrics lirik clip klip mv hd hq ost soundtrack original feat ft the and dan by'.split(' '));

/** Benar-benar lagu yang sama? Durasi ±3 detik, judul & artisnya ada, dan tanpa kata asing (cover, remix, live, …). */
export function sameSong(want, x) {
  if (!playable(x) || !want.duration || Math.abs(x.duration - want.duration) > 3) return false;
  const core = words(String(want.title).replace(/\((feat|ft)[^)]*\)/gi, ' ')), by = words(String(want.artist).split(/,|&/)[0]);
  if (!core.length || !by.length) return false;
  const title = words(x.title), all = new Set([...title, ...words(x.user?.name)]);
  const known = new Set([...core, ...words(want.artist), ...HARMLESS]);
  return core.every((w) => title.includes(w) || HARMLESS.has(w)) && by.every((w) => all.has(w)) && title.every((w) => known.has(w));
}

const found = new Map();
/** Lagu Audius yang sama dengan `want` {title, artist, duration}, atau null. Diingat sehari (yang tidak ada: 6 jam). */
export async function match(want) {
  const key = `${words(want.title).join(' ')}|${words(want.artist).join(' ')}|${Math.round(want.duration || 0)}`;
  const hit = found.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  const q = `${String(want.title).replace(/\(.*?\)|\[.*?\]/g, ' ')} ${String(want.artist).split(/,|&/)[0]}`;
  let list;
  try { list = await ask(`/tracks/search?query=${encodeURIComponent(q.replace(/\s+/g, ' ').trim())}`); } catch { return null; }
  const best = (list || []).filter((x) => sameSong(want, x)).sort((a, b) => Math.abs(a.duration - want.duration) - Math.abs(b.duration - want.duration) || (b.play_count || 0) - (a.play_count || 0))[0];
  const value = best ? toSong(best) : null;
  found.delete(key);
  found.set(key, { value, until: Date.now() + (value ? 24 : 6) * 3600_000 });
  if (found.size > 2000) found.delete(found.keys().next().value);
  return value;
}

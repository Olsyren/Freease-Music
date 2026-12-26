// Sumber anime Oploverz (subtitle Indonesia, ±1000 judul termasuk film dan live action). ID diawali `op:`.
// Katalog dari API JSON-nya; server video dan daftar episode dari halaman web (berkas Filedon, Blogger, PixelDrain).
import { fetchJson, htmlText, movingSite, SourceError, ttlCache, UA_DESKTOP } from './net.js';
import { imgUrl } from './media.js';
import { openAll, servers } from './resolve.js';

const API = process.env.FS_OPLOVERZ_API || 'https://backapi.oploverz.ac/api';
const site = movingSite(process.env.FS_OPLOVERZ_URL || 'https://oploverz.xin', ['https://oploverz.mov']);
export const PREFIX = 'op:';
export const NAME = 'Oploverz';
const cache = ttlCache(300);
const api = (path, ttl = 5 * 60_000) => cache(path, ttl, () => fetchJson(API + path, { ua: UA_DESKTOP }), 6 * 3600_000);
const page = (path, ttl = 5 * 60_000) => cache('w' + path, ttl, () => site.text(path, { ua: UA_DESKTOP, headers: { referer: site.base + '/' } }), 3600_000);

const SLUG = /^[a-z0-9][a-z0-9._-]{0,200}$/i;
export const own = (id) => String(id ?? '').startsWith(PREFIX);
function check(id) {
  const s = String(id ?? '').slice(PREFIX.length);
  if (!own(id) || !SLUG.test(s)) throw new SourceError('ID tidak valid', 400);
  return s;
}
/** `<judul>-episode-<nomor>` atau `<judul>-film-<kode>` (film tidak bernomor di sumbernya). */
function split(id) {
  const m = check(id).match(/^(.+)-(episode|film)-(\d+(?:\.\d+)?)$/);
  if (!m) throw new SourceError('ID tidak valid', 400);
  return { slug: m[1], film: m[2] === 'film', n: m[3] };
}

const POSTER = new URL('/uploads/', API).href;
const status = (s) => ({ completed: 'Tamat', ongoing: 'Ongoing', hiatus: 'Hiatus' }[String(s ?? '').toLowerCase()] ?? null);
function card(o) {
  const poster = o.poster ? (/^https?:/.test(o.poster) ? o.poster : POSTER + String(o.poster).replace(/^\/?(uploads\/)?/, '')) : null;
  return {
    id: PREFIX + o.slug, title: String(o.title ?? o.slug).trim(), cover: imgUrl(poster), banner: null, synopsis: o.description ? htmlText(o.description) : null,
    type: o.releaseType ?? null, status: status(o.status), year: Number(String(o.season?.name ?? '').match(/\d{4}/)?.[0]) || Number(String(o.releaseDate ?? '').slice(0, 4)) || null,
    rating: o.score || null, studio: o.studio?.name ?? null, views: null, genres: (o.genres ?? []).map((g) => g?.name).filter(Boolean), source: NAME,
  };
}
const shown = (o) => o?.slug && !o.mature && !o.isDraft && SLUG.test(o.slug);
const cards = (list) => (list ?? []).filter(shown).map(card);
const epId = (slug, e) => PREFIX + slug + (e.episodeNumber != null && /^\d+(\.\d+)?$/.test(e.episodeNumber) ? `-episode-${e.episodeNumber}` : `-film-${e.id}`);

/** Episode yang baru naik (satu kartu per episode, tautannya langsung ke halaman nonton). */
export async function latest(p = 1) {
  const j = await api(`/episodes?page=${Math.max(1, Math.min(500, p | 0 || 1))}`, 3 * 60_000);
  return (j.data ?? []).filter((e) => shown(e.series)).map((e) => ({ ...card(e.series), episode: e.episodeNumber ?? '', episodeId: epId(e.series.slug, e), at: e.createdAt ?? null }));
}

/** Daftar judul. API-nya selalu 10 per halaman, jadi dua halaman diambil sekaligus. */
export async function list({ order = 'popular', page: p = 1, genre } = {}) {
  const n = Math.max(1, Math.min(200, p | 0 || 1));
  const g = genre ? `&genres=${encodeURIComponent(String(genre).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40))}` : '';
  if (order === 'latest' && !g) {
    const eps = (await Promise.all([latest(2 * n - 1), latest(2 * n).catch(() => [])])).flat();
    const seen = new Set();
    return { items: eps.filter((c) => !seen.has(c.id) && seen.add(c.id)).map(({ episodeId, at, ...c }) => c), page: n, totalPages: n + 1 };
  }
  const [a, b, hot] = await Promise.all([
    api(`/series?page=${2 * n - 1}${g}`), api(`/series?page=${2 * n}${g}`).catch(() => null),
    n === 1 && !g ? api('/series?hot=true').catch(() => null) : null,
  ]);
  const seen = new Set();
  const items = [...cards(hot?.data), ...cards(a.data), ...cards(b?.data)].filter((c) => !seen.has(c.id) && seen.add(c.id));
  return { items, page: n, totalPages: Math.max(1, Math.ceil((a.meta?.lastPage ?? 1) / 2)) };
}
export const popular = async () => cards((await api('/series?hot=true', 30 * 60_000)).data);

export async function search(q) {
  const s = String(q ?? '').trim().slice(0, 100);
  return s ? cards((await api('/series?q=' + encodeURIComponent(s), 10 * 60_000)).data) : [];
}
export async function genres() {
  const first = await api('/genres', 24 * 3600_000);
  const rest = await Promise.all(Array.from({ length: Math.min(12, first.meta?.lastPage ?? 1) - 1 }, (_, i) => api(`/genres?page=${i + 2}`, 24 * 3600_000).catch(() => null)));
  return [first, ...rest].flatMap((j) => j?.data ?? []).filter((g) => /^[a-z]/i.test(g.slug ?? '') && g.name).map((g) => ({ id: g.slug, name: g.name, count: null })).sort((x, y) => x.name.localeCompare(y.name));
}

const str = (s) => { try { return JSON.parse(`"${s}"`); } catch { return s; } };
/** Seluruh episode ada di data halaman judul; lewat API butuh satu permintaan per 10 episode. */
async function episodes(slug) {
  const { text } = await page(`/series/${slug}`, 5 * 60_000);
  const at = text.search(/[,{]episodes:\[/);
  const seen = new Set();
  const out = [];
  if (at >= 0) {
    const end = text.indexOf('],seo:', at);
    for (const m of text.slice(at, end > 0 ? end : undefined).matchAll(/\{id:(\d+),episodeNumber:(null|"[^"]*"),title:(null|"(?:[^"\\]|\\.)*")(?:,createdAt:"([^"]*)")?/g)) {
      out.push({ id: Number(m[1]), episodeNumber: m[2] === 'null' ? null : m[2].slice(1, -1), title: m[3] === 'null' ? null : str(m[3].slice(1, -1)), createdAt: m[4] ?? null });
    }
  }
  if (!out.length) out.push(...((await api(`/series/${slug}/episodes?page=1`)).data ?? []));
  return out.map((e) => {
    const id = epId(slug, e), film = id.includes('-film-');
    return { id, number: film ? '' : String(e.episodeNumber), title: e.title || (film ? 'Film' : `Episode ${e.episodeNumber}`), at: e.createdAt ?? null, views: null };
  }).filter((e) => !seen.has(e.id) && seen.add(e.id));
}

export async function detail(id) {
  const slug = check(id);
  const [j, eps] = await Promise.all([api(`/series/${slug}`), episodes(slug).catch(() => [])]);
  if (!shown(j?.data)) throw new SourceError('Anime tidak ditemukan', 404);
  eps.sort((x, y) => (Number(y.number) || 0) - (Number(x.number) || 0));
  if (eps.length === 1 && !eps[0].number) eps[0].number = '1';
  return { ...card(j.data), altTitles: j.data.japaneseTitle || null, episodes: eps, batch: [] };
}

/** Tautan streaming dan unduhan MP4 di halaman episode (x265/MKV dilewati: banyak browser tidak bisa memutarnya). */
export function links(html) {
  const out = [];
  for (const m of (html.match(/streamUrl:\[([\s\S]*?)\]/)?.[1] ?? '').matchAll(/\{source:"([^"]*)",url:"([^"]*)"\}/g)) out.push({ label: 'Oploverz', quality: str(m[1]), url: str(m[2]) });
  const i = html.indexOf('downloadUrl:[');
  const blocks = i < 0 ? [] : html.slice(i, i + 12_000).split(/\{format:"/).slice(1);
  for (const b of blocks) {
    if (/^[^"]*(mkv|x265|hevc|batch)/i.test(b)) continue;
    for (const r of b.matchAll(/\{quality:"([^"]*)",download_links:\[([\s\S]*?)\]\}/g)) {
      for (const l of r[2].matchAll(/url:"([^"]*)"/g)) if (/^https:\/\/(?:[a-z0-9-]+\.)?(filedon\.co|pixeldrain\.com)\//.test(l[1])) out.push({ label: 'Oploverz', quality: str(r[1]), url: str(l[1]) });
    }
  }
  const key = (u) => u.replace('/view/', '/embed/');
  const seen = new Set();
  return out.filter((l) => /^https:/.test(l.url) && !seen.has(key(l.url)) && seen.add(key(l.url))).slice(0, 12);
}

export async function episode(id, opts = {}) {
  const { slug, film, n } = split(id);
  const self = PREFIX + check(id);
  const [d, html] = await Promise.all([
    detail(PREFIX + slug), page(film ? `/movie/${slug}/${n}` : `/series/${slug}/episode/${n}`, 10 * 60_000).then((r) => r.text),
  ]);
  const { episodes: eps, batch, altTitles, ...anime } = d;
  const asc = [...eps].reverse();
  const i = asc.findIndex((e) => e.id === self);
  if (i < 0 && !/streamUrl:\[/.test(html)) throw new SourceError('Episode tidak ditemukan', 404);
  const found = links(html);
  const { sources, more } = await servers('ep:' + self, opts, () => openAll(found));
  const ref = (e) => (e ? { id: e.id, number: e.number || e.title } : null);
  return {
    id: self, number: i >= 0 ? asc[i].number : n, title: `${anime.title} ${i >= 0 ? asc[i].title : `Episode ${n}`}`, anime,
    prev: i > 0 ? ref(asc[i - 1]) : null, next: i >= 0 ? ref(asc[i + 1]) : null,
    sources, more, downloads: [], episodes: eps,
  };
}

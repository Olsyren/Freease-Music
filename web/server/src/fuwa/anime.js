// Anime Freease Stream: Animekompi (API JSON, subtitle Indonesia) ditambah lima sumber lain di berkasnya sendiri.
// Server video dibuka dan diperiksa di resolve.js, jadi pemutarnya selalu pemutar Freease tanpa iklan.
import { fetchJson, SourceError, ttlCache, quiet, sameTitle } from './net.js';
import { imgUrl } from './media.js';
import * as OD from './otakudesu.js';
import * as AC from './anichin.js';
import * as OP from './oploverz.js';
import * as RD from './rajadonghua.js';
import * as AB from './anoboy.js';
import { openAll, servers } from './resolve.js';

/** Sumber selain Animekompi, dikenali dari awalan ID (`od:`, `op:`, …). Urutannya = urutan hasil cari. */
const MODULES = { op: OP, od: OD, ac: AC, rd: RD };
const EVERY = Object.values(MODULES);
/** Anoboy: separuh halamannya tidak punya pemutar, jadi cuma dipakai pemutar sebagai cadangan, tidak didaftar. */
const BACKUP = [...EVERY, AB];
const moduleOf = (id) => BACKUP.find((m) => m.own(id));
export const isSource = (k) => Object.hasOwn(MODULES, k);
/** Sumber anime yang tersedia (ID tanpa awalan = Animekompi). */
export const SOURCES = [{ key: 'ak', name: 'Animekompi' }, ...Object.entries(MODULES).map(([key, m]) => ({ key, name: m.NAME, ...(key === 'ac' || key === 'rd' ? { donghua: true } : {}) }))];

const BASE = (process.env.FS_ANIMEKOMPI_URL || 'https://v11.animekompi.sbs').replace(/\/+$/, '');
const cache = ttlCache(400);
const api = (path, ttl = 5 * 60_000) => cache(path, ttl, () => fetchJson(BASE + path, { headers: { referer: BASE + '/' } }), 6 * 3600_000);

const abs = (u) => {
  const s = String(u ?? '').trim();
  if (!s || s === 'null') return null;
  if (/^https?:\/\//.test(s)) return s;
  return BASE + (s.startsWith('/') ? s : '/' + s);
};
const status = (s) => ({ ongoing: 'Ongoing', completed: 'Tamat' }[String(s ?? '').toLowerCase()] ?? (s || null));
const num = (n) => (n == null || n === '' ? '' : String(Number.isFinite(Number(n)) ? Number(n) : n).trim());

/** Bentuk kartu anime yang sama untuk semua daftar. */
export function card(o) {
  return {
    id: String(o.slug ?? o.animeSlug ?? ''),
    title: String(o.title ?? o.animeTitle ?? o.slug ?? ''),
    // Lewat server: penyedia internet di Indonesia memblokir situs sumbernya, jadi sampulnya kosong bila langsung.
    cover: imgUrl(abs(o.cover), BASE + '/'),
    banner: imgUrl(abs(o.banner), BASE + '/'),
    synopsis: o.synopsis ?? null,
    type: o.type ?? o.animeType ?? null,
    status: status(o.status ?? o.animeStatus),
    year: o.year || null,
    rating: o.rating || null,
    studio: o.studio || null,
    views: o.views ?? null,
    genres: Array.isArray(o.genres) ? o.genres.map((g) => (typeof g === 'string' ? g : g?.name)).filter(Boolean) : [],
    source: 'Animekompi',
  };
}
const cards = (list) => {
  const seen = new Set();
  return (list ?? []).map(card).filter((c) => c.id && !seen.has(c.id) && seen.add(c.id));
};

const EMPTY = { items: [] };
export async function home() {
  // Satu sumber yang mati atau lambat tidak mengosongkan beranda.
  const [h, od, odDone, op, opHot] = await Promise.all([
    quiet(api('/api/home', 3 * 60_000), 12000, {}), quiet(OD.list('ongoing', 1), 12000, EMPTY), quiet(OD.list('completed', 1), 12000, EMPTY),
    quiet(OP.latest(1), 12000, []), quiet(OP.popular(), 12000, []),
  ]);
  const out = {
    od: {
      latest: od.items.map((a) => ({ ...a, episodeId: null, at: null })),
      completed: odDone.items,
    },
    op: { latest: op, popular: opHot },
    featured: cards(h.featured),
    latest: (h.latestEpisodes ?? []).filter(watchable).map((e) => ({
      ...card(e), episode: num(e.episodeNumber), episodeId: e.slug, at: e.createdAt ?? null,
    })),
    trending: cards(h.trendingToday),
    weekly: cards(h.popularWeekly),
    monthly: cards(h.popularMonthly),
    allTime: cards(h.popularAllTime),
    ongoing: cards(h.ongoing),
    completed: cards(h.completed),
    movies: cards(h.movies),
  };
  if (!out.latest.length && !op.length && !od.items.length) throw new SourceError('Semua sumber anime sedang tidak menjawab, coba lagi sebentar', 503);
  return out;
}

const ORDERS = new Set(['popular', 'latest', 'title', 'rating', 'updated']);
export async function browse({ order = 'popular', page = 1, genre, type, status: st, source } = {}) {
  if (source && source !== 'od' && isSource(source)) return { ...(await MODULES[source].list({ order, page, status: st, genre })), total: null };
  if (source === 'od') {
    const r = genre ? await OD.byGenre(genre, page) : await OD.list(st === 'completed' ? 'completed' : 'ongoing', page);
    return { ...r, total: null };
  }
  const p = new URLSearchParams({ order: ORDERS.has(order) ? order : 'popular', page: String(Math.max(1, Math.min(500, page | 0 || 1))) });
  if (genre) p.set('genre', String(genre).slice(0, 40));
  if (type) p.set('type', String(type).toLowerCase().slice(0, 20));
  if (st) p.set('status', String(st).toLowerCase().slice(0, 20));
  const j = await api('/api/anime?' + p);
  return { items: cards(j.data), page: j.page ?? Number(p.get('page')), totalPages: j.totalPages ?? 1, total: j.total ?? null };
}

/** Beranda Donghua: rilisan terbaru & rekomendasi Anichin, plus donghua di Raja Donghua dan Animekompi. */
export async function donghuaHome() {
  const [ac, ak, rd] = await Promise.all([
    quiet(AC.home(), 15000, null), quiet(browse({ genre: 'donghua', order: 'latest' }), 10000, EMPTY), quiet(RD.list({ order: 'popular' }), 10000, EMPTY),
  ]);
  if (!ac && !ak.items.length && !rd.items.length) throw new SourceError('Semua sumber donghua sedang tidak menjawab, coba lagi sebentar', 503);
  return { latest: [], recommended: [], popular: [], ongoing: [], completed: [], ...ac, animekompi: ak.items, raja: rd.items };
}

export async function latestEpisodes(page = 1) {
  const j = await api(`/api/episodes?page=${Math.max(1, page | 0 || 1)}`).catch(() => null);
  if (j?.data) return { items: j.data.filter(watchable).map((e) => ({ ...card({ ...e, slug: e.animeSlug }), episode: num(e.episodeNumber ?? e.number), episodeId: e.slug, at: e.createdAt ?? null })), totalPages: j.totalPages ?? 1 };
  const h = await home();
  return { items: h.latest, totalPages: 1 };
}

async function searchAk(s) {
  const j = await api('/api/search?q=' + encodeURIComponent(s), 10 * 60_000);
  return cards(j.anime);
}
const searchAll = (words, from = EVERY, ms = 10000) => Promise.all([quiet(searchAk(words), ms, []), ...from.map((m) => quiet(m.search(words), ms, []))]);
/** Cari di semua sumber, hasil diselang-seling supaya tiap sumber kebagian tempat di atas. */
export async function search(q) {
  const s = String(q ?? '').trim().slice(0, 100);
  if (!s) return [];
  const lists = await searchAll(s);
  const out = [];
  for (let i = 0; i < Math.max(...lists.map((l) => l.length)); i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out;
}

/** Judul yang sama di sumber lain (untuk pindah sumber kalau server video di satu sumber kosong). */
export async function alternatives(id, title, alts = [], from = EVERY) {
  const clean = String(title ?? '').trim().slice(0, 120);
  if (!clean) return [];
  // Penulisan musim berbeda-beda antar situs ("2nd Season", "S2"), jadi dicari tanpa itu lalu dicocokkan ketat.
  const words = (t) => t.replace(/\b(\d+(st|nd|rd|th)\s+season|season\s+\d+|s\d+|part\s+\d+)\b.*$/i, ' ').replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean).slice(0, 4).join(' ') || t;
  const same = (x) => x.id !== id && (sameTitle(clean, x.title) || alts.some((t) => sameTitle(t, x.title)));
  let found = (await searchAll(words(clean), from)).flat().filter(same);
  // Judul Jepang lawan judul Inggris: coba juga nama lainnya.
  if (found.length < 2 && alts[0] && words(alts[0]) !== words(clean)) found = [...found, ...(await searchAll(words(String(alts[0]).slice(0, 120)), from)).flat().filter(same)];
  const seen = new Set();
  return found.filter((x) => !seen.has(x.id) && seen.add(x.id)).slice(0, 6);
}

export async function genres(source) {
  if (isSource(source)) return MODULES[source].genres();
  const j = await api('/api/genres', 6 * 3600_000);
  return (Array.isArray(j) ? j : []).filter((g) => g.slug && g.name && (g.count ?? 1) > 0).map((g) => ({ id: g.slug, name: g.name, count: g.count ?? null }));
}

async function donghuaSchedule() {
  const [ac, rd] = await Promise.all([quiet(AC.schedule(), 12000, []), quiet(RD.schedule(), 12000, [])]);
  return DAYS.map((day) => {
    const items = ac.find((d) => d.day === day)?.items ?? [];
    return { day, items: [...items, ...(rd.find((d) => d.day === day)?.items ?? []).filter((o) => !items.some((it) => sameTitle(it.title, o.title)))] };
  });
}

const DAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
export async function schedule(kind) {
  if (kind === 'donghua') return donghuaSchedule();
  const [j, od] = await Promise.all([quiet(api('/api/schedule', 15 * 60_000), 12000, {}), quiet(OD.schedule(), 12000, [])]);
  return DAYS.map((day) => {
    const d = (j.days ?? []).find((x) => String(x.day).toLowerCase() === day.toLowerCase());
    const items = (d?.items ?? []).filter((it) => it.animeSlug).map((it) => ({
      id: it.animeSlug, title: it.title || it.animeSlug, cover: imgUrl(abs(it.cover), BASE + '/'), episode: num(it.episode), time: it.time ?? null, source: 'Animekompi',
    }));
    // Judul yang juga ada di Animekompi tidak diulang; sisanya dari Otakudesu.
    const extra = (od.find((x) => x.day === day)?.items ?? []).filter((o) => !items.some((it) => sameTitle(it.title, o.title)));
    return { day, items: [...items, ...extra.map((o) => ({ ...o, source: OD.NAME }))] };
  });
}

/** Judul berhuruf non-Latin (★, ×) memuat byte UTF-8 ber-%; tanda baca ASCII ber-% (%2f, %2e) tetap ditolak. */
const SLUG = /^(?:[a-z0-9]|%[89a-f][0-9a-f])(?:[a-z0-9._-]|%[89a-f][0-9a-f]){0,250}$/i;
export function checkSlug(s) {
  if (!SLUG.test(String(s ?? ''))) throw new SourceError('ID tidak valid', 400);
  return String(s);
}

/** Kiriman "batch" Animekompi (kumpulan tautan unduhan) tercatat sebagai episode 0 tanpa video. */
const watchable = (e) => !!e?.slug && !/(?:^|-)batch(?:-|$)/.test(e.slug);

export async function detail(slug) {
  const other = moduleOf(slug);
  if (other) return other.detail(slug);
  const j = await api('/api/anime/' + encodeURIComponent(checkSlug(slug)));
  if (!j?.anime) throw new SourceError('Anime tidak ditemukan', 404);
  const a = card({ ...j.anime, genres: j.genres });
  const eps = (j.episodes ?? []).filter(watchable).map((e) => ({
    id: e.slug, number: num(e.number ?? e.numberLabel), title: e.title || `Episode ${num(e.number)}`, at: e.releasedAt ?? e.createdAt ?? null, views: e.views ?? null,
  }));
  eps.sort((x, y) => (Number(y.number) || 0) - (Number(x.number) || 0));
  return {
    ...a,
    altTitles: j.anime.altTitles || null,
    episodes: eps,
    batch: (j.batchDownloads ?? []).map((b) => ({ label: b.label ?? b.resolution ?? 'Batch', url: b.url, resolution: b.resolution ?? null })).filter((b) => /^https?:/.test(b.url || '')),
  };
}

export async function episode(epSlug, opts = {}) {
  const other = moduleOf(epSlug);
  if (other) return other.episode(epSlug, opts);
  const slug = checkSlug(epSlug);
  const j = await api('/api/episodes/' + encodeURIComponent(slug), 10 * 60_000);
  const ep = j?.episode;
  if (!ep) throw new SourceError('Episode tidak ditemukan', 404);
  const { sources, more } = await servers('ep:' + slug, opts, () => openAll(j.sources ?? []));
  const list = (j.episodeList ?? []).filter(watchable).map((e) => ({ id: e.slug, number: num(e.number ?? e.numberLabel), title: e.title || `Episode ${num(e.number)}` }));
  return {
    id: slug,
    number: num(ep.number ?? ep.numberLabel),
    title: ep.title || `Episode ${num(ep.number)}`,
    anime: j.anime ? card({ ...j.anime, genres: j.genres }) : null,
    prev: watchable(j.prev) ? { id: j.prev.slug, number: num(j.prev.number) } : null,
    next: watchable(j.next) ? { id: j.next.slug, number: num(j.next.number) } : null,
    sources, more,
    downloads: (j.downloads ?? []).filter((d) => /^https?:/.test(d.url || '')).map((d) => ({ label: d.label, resolution: d.resolution ?? null, url: d.url })),
    episodes: list,
  };
}

/**
 * Episode bernomor sama dari judul yang sama di sumber lain, beserta server videonya — dipakai pemutar saat server
 * di sumber sekarang kosong atau semuanya gagal, supaya episode tetap bisa ditonton tanpa pindah halaman.
 */
export async function episodeElsewhere(id, title, alts, number) {
  const n = Number(String(number ?? '').match(/\d+(?:\.\d+)?/)?.[0]);
  if (!Number.isFinite(n)) return [];
  const others = (await alternatives(id, title, alts, BACKUP)).slice(0, 5);
  const found = await Promise.all(others.map(async (a) => {
    const det = await quiet(detail(a.id), 15000, null);
    const ep = det?.episodes?.find((e) => Number(e.number) === n);
    if (!ep) return null;
    const e = await quiet(episode(ep.id), 20000, null);
    if (!e?.sources?.length) return null;
    return { source: a.source ?? 'Sumber lain', animeId: a.id, episodeId: ep.id, sources: e.sources };
  }));
  return found.filter(Boolean);
}

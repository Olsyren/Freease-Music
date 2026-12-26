// Donghua dari Raja Donghua (±440 judul, 360p–1080p, subtitle Indonesia terpisah). ID diawali `rd:`.
// Sebagian episode khusus anggota berbayar di sana: itu dihormati, yang ditampilkan cuma episode gratisnya.
import { fetchJson, SourceError, ttlCache, UA_DESKTOP } from './net.js';
import { imgUrl, mediaUrl, subUrl } from './media.js';
import { servers } from './resolve.js';

const BASE = (process.env.FS_RAJADONGHUA_URL || 'https://rajadonghua.com').replace(/\/+$/, '');
export const PREFIX = 'rd:';
export const NAME = 'Raja Donghua';
const cache = ttlCache(300);
const get = (path) => fetchJson(BASE + '/api/v1' + path, { ua: UA_DESKTOP, headers: { referer: BASE + '/' } });
const api = (path, ttl = 5 * 60_000) => cache(path, ttl, () => get(path), 6 * 3600_000);

const SLUG = /^[a-z0-9][a-z0-9._-]{0,200}$/i;
export const own = (id) => String(id ?? '').startsWith(PREFIX);
function check(id) {
  const s = String(id ?? '').slice(PREFIX.length);
  if (!own(id) || !SLUG.test(s)) throw new SourceError('ID tidak valid', 400);
  return s;
}
const abs = (u) => (!u ? null : /^https?:/.test(u) ? u : BASE + (u[0] === '/' ? '' : '/') + u);
const status = (s) => ({ completed: 'Tamat', ongoing: 'Ongoing', hiatus: 'Hiatus' }[String(s ?? '').toLowerCase()] ?? null);
const card = (o) => ({
  id: PREFIX + o.slug, title: String(o.title ?? o.slug).trim(), cover: imgUrl(abs(o.poster), BASE + '/'), banner: null,
  synopsis: String(o.synopsis_id || o.synopsis || '').split(' | ')[0].trim() || null, type: 'Donghua', status: status(o.status), year: o.year || o.release_year || null,
  rating: o.rating || null, studio: o.studio || null, views: null, genres: (o.genres ?? []).filter((g) => !/original$/i.test(g)), source: NAME,
});
const shown = (o) => o?.slug && SLUG.test(o.slug) && (o.type ?? 'donghua') === 'donghua';
const cards = (l) => (Array.isArray(l) ? l : []).filter(shown).map(card);

const SORT = { popular: 'popular', latest: 'latest', rating: 'rating', title: 'title' };
export async function list({ order = 'popular', page = 1, status: st, genre } = {}) {
  const n = Math.max(1, Math.min(100, page | 0 || 1));
  const q = new URLSearchParams({ limit: '24', page: String(n), type: 'donghua', sort: SORT[order] ?? 'popular' });
  if (st === 'ongoing' || st === 'completed') q.set('status', st);
  if (genre) q.set('genre', String(genre).slice(0, 40));
  const j = await api('/donghua?' + q);
  return { items: cards(j.data), page: n, totalPages: j.pagination?.total_pages ?? n };
}
export async function search(q) {
  const s = String(q ?? '').trim().slice(0, 100);
  return s ? cards((await api(`/search?limit=20&q=${encodeURIComponent(s)}`, 10 * 60_000)).data) : [];
}
export async function genres() {
  const j = await api('/genres', 24 * 3600_000);
  return (j.data ?? []).filter((g) => g.name && g.count > 0 && !/original$/i.test(g.name)).map((g) => ({ id: g.name, name: g.name, count: g.count }));
}

const DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
export async function schedule() {
  const j = await api('/schedule', 30 * 60_000);
  return DAYS.map((day, d) => ({
    day, items: (j.data ?? []).filter((x) => x.day === d && shown(x)).map((x) => ({
      id: PREFIX + x.slug, title: x.title, cover: imgUrl(abs(x.poster), BASE + '/'), episode: '', source: NAME,
      time: /^\d{1,2}:\d{2}/.test(x.release_time ?? '') ? `2026-01-01T${x.release_time.slice(0, 5).padStart(5, '0')}:00+07:00` : null,
    })),
  }));
}

/** Semua episode, lama ke baru; `uuid` dipakai untuk meminta alirannya. */
async function allEpisodes(slug) {
  const first = await api(`/donghua/${slug}/episodes?limit=200&page=1`);
  const pages = Math.min(10, first.pagination?.total_pages ?? 1);
  const rest = await Promise.all(Array.from({ length: pages - 1 }, (_, i) => api(`/donghua/${slug}/episodes?limit=200&page=${i + 2}`).catch(() => ({ data: [] }))));
  return [first, ...rest].flatMap((r) => r.data ?? []).filter((e) => e.id && e.episode_number != null).sort((a, b) => a.episode_number - b.episode_number);
}
const free = (e) => e.is_free && e.has_video !== false;
const ref = (slug, e) => ({ id: `${PREFIX}${slug}-episode-${e.episode_number}`, number: String(e.episode_number), title: e.title || `Episode ${e.episode_number}`, at: e.released_at ?? null, views: null });

export async function detail(id) {
  const slug = check(id);
  const [j, eps] = await Promise.all([api(`/donghua/${slug}`), allEpisodes(slug)]);
  if (!j?.data?.slug) throw new SourceError('Donghua tidak ditemukan', 404);
  const alt = j.data.alternative_titles;
  const open = eps.filter(free);
  return {
    ...card(j.data), altTitles: (Array.isArray(alt) ? alt.join(', ') : alt) || j.data.title_cn || null,
    episodes: open.map((e) => ref(slug, e)).reverse(), batch: [], locked: eps.length - open.length,
  };
}

export async function episode(id, opts = {}) {
  const m = check(id).match(/^(.+)-episode-(\d+(?:\.\d+)?)$/);
  if (!m) throw new SourceError('ID tidak valid', 400);
  const [slug, n] = [m[1], Number(m[2])];
  const [d, eps] = await Promise.all([detail(PREFIX + slug), allEpisodes(slug)]);
  const open = eps.filter(free);
  const i = open.findIndex((e) => Number(e.episode_number) === n);
  if (i < 0) throw new SourceError(eps.some((e) => Number(e.episode_number) === n) ? 'Episode ini khusus anggota di sumbernya' : 'Episode tidak ditemukan', 404);
  const self = ref(slug, open[i]);
  const { sources, more } = await servers('ep:' + self.id, opts, async () => {
    const st = (await get(`/episode/${open[i].id}/stream`)).data ?? {};
    const subs = (st.subtitles ?? []).filter((s) => s.url).map((s) => ({ url: subUrl(abs(s.url), BASE + '/'), lang: s.lang || 'id', label: s.label || 'Indonesia' }));
    return [(st.qualities ?? []).filter((q) => q.url).map((q) => ({
      label: NAME, quality: q.height ? `${q.height}p` : q.label, type: 'mp4', url: mediaUrl(abs(q.url), BASE + '/'), ...(subs.length ? { subs } : {}),
    }))];
  });
  const { episodes: list, batch, altTitles, locked, ...anime } = d;
  const near = (e) => (e ? { id: ref(slug, e).id, number: String(e.episode_number) } : null);
  return {
    id: self.id, number: self.number, title: `${anime.title} ${self.title}`, anime, prev: near(open[i - 1]), next: near(open[i + 1]),
    sources, more, downloads: [], episodes: list,
  };
}

// Sumber anime Anoboy (subtitle Indonesia). ID diawali `ab:`. Server videonya sama jenisnya dengan Anichin:
// pilihan server tersandi di halaman episode, ditambah tautan unduhan PixelDrain 480p/720p.
import { htmlLine, movingSite, SourceError, ttlCache, UA_DESKTOP } from './net.js';
import { imgUrl } from './media.js';
import { openAll, servers } from './resolve.js';

const site = movingSite(process.env.FS_ANOBOY_URL || 'https://anoboy.id');
export const PREFIX = 'ab:';
export const NAME = 'Anoboy';
const cache = ttlCache(300);
const page = (path, ttl = 5 * 60_000) => cache(path, ttl, async () => (await site.text(path, { ua: UA_DESKTOP, headers: { referer: site.base + '/' } })).text, 3600_000);

const SLUG = /^[a-z0-9][a-z0-9._-]{0,200}$/i;
export const own = (id) => String(id ?? '').startsWith(PREFIX);
function check(id) {
  const s = String(id ?? '').slice(PREFIX.length);
  if (!own(id) || !SLUG.test(s)) throw new SourceError('ID tidak valid', 400);
  return s;
}
const path = (u) => String(u ?? '').replace(/^https?:\/\/[^/]+/, '');
const seriesOf = (u) => path(u).match(/^\/series\/([^/?#]+)\/?$/)?.[1] ?? null;
const episodeOf = (u) => { const s = path(u).match(/^\/([^/?#]+)\/?$/)?.[1]; return s && /-episode-\d/.test(s) ? s : null; };
const epNum = (t) => String(t ?? '').match(/Episode[\s-]+(\d+(?:\.\d+)?)/i)?.[1] ?? '';
const stripEp = (t) => htmlLine(t).replace(/\s+Episode\s+\d+(?:\.\d+)?.*$/i, '').trim();
const status = (s) => (/ongoing/i.test(s ?? '') ? 'Ongoing' : /complete|tamat/i.test(s ?? '') ? 'Tamat' : null);
const base = (o) => ({
  id: PREFIX + o.slug, title: o.title, cover: imgUrl(o.cover, site.base + '/'), banner: null, synopsis: null, type: o.type ?? null,
  status: o.status ?? null, year: null, rating: o.rating ?? null, studio: o.studio ?? null, views: null, genres: o.genres ?? [], source: NAME,
});

/** Kartu judul (`.bsx`) di hasil cari dan daftar. */
function cards(html) {
  const seen = new Set();
  return [...html.matchAll(/<div class="bsx">\s*<a href="([^"]+)"[^>]*title="([^"]*)"([\s\S]*?)<\/a>/g)].map((m) => {
    const slug = seriesOf(m[1]);
    if (!slug || !SLUG.test(slug) || seen.has(slug)) return null;
    seen.add(slug);
    return base({
      slug, title: htmlLine(m[2]), cover: htmlLine(m[3].match(/<img[^>]+src="([^"]+)"/)?.[1]).replace(/-\d+x\d+(?=\.\w+$)/, '') || null,
      type: htmlLine(m[3].match(/class="typez[^"]*">([^<]*)/)?.[1]) || null, status: status(m[3].match(/class="(?:epx|status[^"]*)">([^<]*)/)?.[1]),
    });
  }).filter(Boolean);
}
/** Kartu episode (`.abch-episode`): beranda dan halaman judul. */
function episodeCards(html) {
  return [...html.matchAll(/<a class="abch-card abch-episode" href="([^"]+)" title="([^"]*)"([\s\S]*?)<\/a>/g)].map((m) => {
    const slug = episodeOf(m[1]);
    return slug ? { slug, title: htmlLine(m[2]), image: htmlLine(m[3].match(/<img src="([^"]+)"/)?.[1]) || null } : null;
  }).filter(Boolean);
}

const ORDERS = { popular: 'popular', latest: 'update', rating: 'rating', title: 'title' };
export async function list({ order = 'popular', page: p = 1, status: st, genre } = {}) {
  const n = Math.max(1, Math.min(300, p | 0 || 1));
  const q = new URLSearchParams({ page: String(n), status: st === 'completed' || st === 'ongoing' ? st : '', type: '', order: ORDERS[order] ?? 'popular' });
  if (genre) q.append('genre[]', String(genre).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40));
  const items = cards(await page(`/series/?${q}`));
  return { items, page: n, totalPages: items.length >= 8 ? n + 1 : n };
}
export async function latest() {
  return episodeCards(await page('/', 3 * 60_000)).map((e) => ({ ...base({ slug: e.slug, title: stripEp(e.title), cover: e.image }), episode: epNum(e.title), episodeId: PREFIX + e.slug, at: null }));
}
export async function search(q) {
  const s = String(q ?? '').trim().slice(0, 100);
  return s ? cards(await page(`/?s=${encodeURIComponent(s)}`, 10 * 60_000)) : [];
}
export async function genres() {
  const seen = new Set();
  return [...(await page('/', 3 * 60_000)).matchAll(/<option value="[^"]*\/genres\/([a-z0-9-]+)\/?">([^<]+)/g)]
    .map((m) => ({ id: m[1], name: htmlLine(m[2]), count: null })).filter((g) => !seen.has(g.id) && seen.add(g.id));
}

const cell = (html, label) => html.match(new RegExp(`<th>${label}</th><td>([\\s\\S]*?)</td>`))?.[1] ?? '';
export async function detail(id) {
  const slug = check(id);
  const html = await page(`/series/${slug}/`);
  const title = htmlLine(html.match(/<section class="abep-information[^"]*">[\s\S]*?<h1>([^<]*)/)?.[1]);
  if (!title) throw new SourceError('Anime tidak ditemukan', 404);
  // 50 episode per halaman; judul panjang (One Piece) berhalaman-halaman.
  const pages = Math.min(30, Math.max(1, ...[...html.matchAll(/[?&]episode_page=(\d+)/g)].map((m) => Number(m[1]))));
  const more = await Promise.all(Array.from({ length: pages - 1 }, (_, i) => page(`/series/${slug}/?episode_page=${i + 2}`).catch(() => '')));
  const seen = new Set();
  const eps = [html, ...more].flatMap(episodeCards).filter((e) => !seen.has(e.slug) && seen.add(e.slug))
    .map((e) => ({ id: PREFIX + e.slug, number: epNum(e.title) || epNum(e.slug), title: `Episode ${epNum(e.title) || epNum(e.slug)}`, at: null, views: null }));
  eps.sort((x, y) => (Number(y.number) || 0) - (Number(x.number) || 0));
  const alt = htmlLine(html.match(/<\/header><p><strong>[^<]*<\/strong>\s*·\s*([^<]*)/)?.[1]);
  return {
    ...base({
      slug, title, cover: htmlLine(html.match(/property="og:image" content="([^"]+)"/)?.[1]) || null, status: status(cell(html, 'Status')),
      rating: htmlLine(cell(html, 'Score')).match(/^[\d.]+/)?.[0] ?? null, studio: htmlLine(cell(html, 'Studio')) || null,
      genres: [...cell(html, 'Genre').matchAll(/>([^<]+)<\/a>/g)].map((m) => htmlLine(m[1])),
    }),
    altTitles: alt || null, episodes: eps, batch: [],
  };
}

/** Pilihan server (alamat pemutar tersandi base64) dan unduhan PixelDrain di halaman episode. */
export function links(html) {
  const out = [];
  for (const m of html.matchAll(/<option[^>]*value="([A-Za-z0-9+/=]{16,})"[^>]*>([^<]*)/g)) {
    const url = Buffer.from(m[1], 'base64').toString().match(/src=["']([^"']+)["']/i)?.[1];
    if (url && /^(https:)?\/\//.test(url)) out.push({ label: htmlLine(m[2]) || 'Server', quality: '', url });
  }
  for (const m of html.matchAll(/<strong>\s*(\d{3,4})p\s*<\/strong>([\s\S]*?)<\/div>/g)) {
    const url = m[2].match(/href="(https:\/\/pixeldrain\.com\/u\/[A-Za-z0-9]+)"/)?.[1];
    if (url) out.push({ label: 'PixelDrain', quality: m[1], url });
  }
  const seen = new Set();
  return out.filter((l) => !seen.has(l.url) && seen.add(l.url)).slice(0, 12);
}

export async function episode(id, opts = {}) {
  const slug = check(id);
  if (!episodeOf(`/${slug}/`)) throw new SourceError('ID tidak valid', 400);
  const html = await page(`/${slug}/`, 10 * 60_000);
  const title = htmlLine(html.match(/<h1[^>]*>([^<]*)/)?.[1]);
  if (!title) throw new SourceError('Episode tidak ditemukan', 404);
  const series = seriesOf(html.match(/class="abep-all" href="([^"]+)"/)?.[1]);
  const [d, { sources, more }] = await Promise.all([
    series ? detail(PREFIX + series).catch(() => null) : null,
    servers('ep:' + id, opts, () => openAll(links(html))),
  ]);
  const { episodes: eps = [], batch, altTitles, ...anime } = d ?? {};
  const i = eps.findIndex((e) => e.id === PREFIX + slug);
  const ref = (e) => (e ? { id: e.id, number: e.number } : null);
  return {
    id: PREFIX + slug, number: epNum(title) || epNum(slug), title: title.replace(/\s*Subtitle Indonesia\s*$/i, ''), anime: d ? anime : null,
    prev: i >= 0 ? ref(eps[i + 1]) : null, next: i > 0 ? ref(eps[i - 1]) : null,
    sources, more, downloads: [], episodes: eps,
  };
}

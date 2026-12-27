// Bentuk halaman sumber komik per Desember 2026, diringkas. Kalau situsnya berubah lagi, contoh di sini ikut diganti.
import test from 'node:test';
import assert from 'node:assert/strict';
import { _allowInternalForTest, movingSite } from '../src/fuwa/net.js';
import { SOURCES } from '../src/fuwa/manga.js';
import { detail as animeDetail, episode as animeEpisode } from '../src/fuwa/anime.js';

// Tes tidak menyentuh jaringan: alamat tujuan tidak perlu dicari di DNS.
_allowInternalForTest(true);

/** Ganti fetch dengan jawaban tiruan: { 'potongan alamat': isi | { to } | { status } }. */
function fake(t, table) {
  const real = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (url) => {
    seen.push(String(url));
    const hit = Object.entries(table).find(([k]) => String(url).includes(k))?.[1];
    if (hit === undefined) return new Response('', { status: 404 });
    const r = hit.to ? new Response('', { status: 301, headers: { location: hit.to } }) : new Response(typeof hit === 'string' ? hit : hit.body ?? '', { status: hit.status ?? 200 });
    Object.defineProperty(r, 'url', { value: String(url) });
    return r;
  };
  t.after(() => { globalThis.fetch = real; });
  return seen;
}
const asal = (u) => Buffer.from(new URL(u, 'http://x').searchParams.get('u'), 'base64url').toString();

test('situs yang pindah domain diikuti, tapi hanya bila nama situsnya sama', async (t) => {
  const seen = fake(t, { 'example.com/a': { to: 'https://example.org/a' }, 'example.org': 'ok', 'example.net/b': { to: 'https://iana.org/iklan' }, 'iana.org': 'iklan' });
  const s = movingSite('https://example.com/');
  await s.text('/a');
  assert.equal(s.base, 'https://example.org');
  await s.text('/c');
  assert.equal(seen.at(-1), 'https://example.org/c');
  const lain = movingSite('https://example.net');
  await lain.text('/b');
  assert.equal(lain.base, 'https://example.net', 'pengalihan ke situs lain (domain dijual) tidak dipelajari');
});

test('Komiku: daftar, rincian semua bab, judul bernama lama, dan halaman bab dari JSON', async (t) => {
  const c = { slug: 'one-piece', title: 'One Piece', thumbnail: { variants: { w358: 'https://image.komiku.to/a.webp' } }, type: { name: 'Manga' }, latest_chapter: { number: 3 }, status: { name: 'Ongoing' }, genres: [{ name: 'Action' }], synopsis: 'Isi.', alt_titles: ['Wan Pisu', 'One Piece'], creator: null };
  const node = [{ chapter: 1, gated: 2, pages: 3 }, { id: 4 }, false, { pages: 5 }, 9, [6, 7], { src: 8, date: 10 }, { src: 11 }, 'https://img.x/1.webp', 77, ['Date', '2026'], 'https://img.x/2.webp'];
  const seen = fake(t, {
    '/api/comics?': JSON.stringify({ items: [c, { ...c, slug: 'bayar', is_premium: true }] }),
    '/api/comics/one-piece/chapters': JSON.stringify({ chapters: [{ number: 3, slug: 'chapter-3', published_at: '2026-12-26T09:06:09.000Z' }, { number: 1.5, slug: 'chapter-1.5' }, { number: 1, slug: 'chapter-1' }, { number: 4, slug: 'chapter-4', is_premium: true }] }),
    '/api/comics/one-piece': JSON.stringify({ comic: c }),
    'komiku.org/manga/komik-one-piece-indo/': { status: 404 },
    '/api/search?q=one%20piece': JSON.stringify({ items: [{ slug: 'one-piece-party', title: 'x' }, c] }),
    '/one-piece-chapter-1/__data.json': JSON.stringify({ type: 'data', nodes: [{ data: [{ menus: 1 }, 'x'] }, null, { data: node }] }),
  });
  assert.deepEqual((await SOURCES.km.browse({ type: 'manga', page: 2 })).map((x) => [x.id, x.title, asal(x.cover), x.type, x.latest]), [['km:one-piece', 'One Piece', 'https://image.komiku.to/a.webp', 'Manga', '3']]);
  assert.match(seen[0], /sort=popular&page=2&per_page=40&tipe=manga$/);
  const d = await SOURCES.km.detail('one-piece');
  assert.deepEqual([d.status, d.description, d.genres, d.altTitles, d.chapters.map((x) => [x.id, x.number])], ['Ongoing', 'Isi.', ['Action'], ['Wan Pisu'], [['km:/one-piece-chapter-1', '1'], ['km:/one-piece-chapter-1.5', '1.5'], ['km:/one-piece-chapter-3', '3']]]);
  const old = await SOURCES.km.detail('komik-one-piece-indo');
  assert.deepEqual([old.id, old.title, old.chapters.length], ['km:komik-one-piece-indo', 'One Piece', 3], 'judul tersimpan bernama lama tetap terbuka dengan id yang sama');
  assert.deepEqual((await SOURCES.km.pages('/one-piece-chapter-1/')).map(asal), ['https://img.x/1.webp', 'https://img.x/2.webp']);
});

test('Animekompi: kiriman batch bukan episode', async (t) => {
  const eps = [{ slug: 'a-batch-sub-indo', number: 0 }, { slug: 'a-episode-01', number: 1 }, { slug: 'a-episode-02', number: 2 }];
  fake(t, {
    '/api/anime/a': JSON.stringify({ anime: { slug: 'a', title: 'A' }, episodes: eps, batchDownloads: [] }),
    '/api/episodes/a-episode-01': JSON.stringify({ episode: eps[1], anime: { slug: 'a', title: 'A' }, prev: eps[0], next: eps[2], episodeList: eps, sources: [], downloads: [] }),
  });
  assert.deepEqual((await animeDetail('a')).episodes.map((e) => e.number), ['2', '1']);
  const e = await animeEpisode('a-episode-01');
  assert.deepEqual([e.prev, e.next?.id, e.episodes.length], [null, 'a-episode-02', 2]);
});

test('Komikindo: kartu, rincian, dan halaman tema baru', async (t) => {
  fake(t, {
    '/daftar-manga/': '<article class="k3-card k3-archive" data-kind="Manhwa"><a class="k3-picture" href="https://komikindo.sh/komik/1-nano/" title="Komik Nano Machine"><img src="https://komikindo.sh/a.jpg"></a><a class="k3-ch" href="https://komikindo.sh/nano-chapter-9/">Ch. 9</a></article><article class="k3-card" data-kind="Manga"><a href="https://komikindo.sh/komik/dua/" title="Komik Dua"></a></article>',
    '/komik/1-nano/': '<meta property="og:image" content="https://komikindo.sh/a.jpg" /><h1 id="ks-series-title" class="entry-title ks-length-l" itemprop="name">Komik Nano Machine</h1><div class="ks-genres"><a href="/g" rel="tag" title="Action">Action</a></div><p itemprop="description">Isi.</p><span><b>Status:</b> Berjalan </span><li><span class="lchx" itemprop="name"> <a href="https://komikindo.sh/nano-chapter-2/">Chapter <chapter>2</chapter></a></span></li><li><span class="lchx" itemprop="name"><a href="https://komikindo.sh/nano-chapter-1/">Chapter <chapter>1</chapter></a></span></li>',
    '/nano-chapter-1/': '<h1 class="entry-title" itemprop="name">Komik Nano Machine <span class="kr-number">Chapter 1</span></h1><img src="https://blogger.googleusercontent.com/iklan.gif" alt="ARAB"><img src="https://a.lol/1.jpg?x=1&#038;y=2" alt="Nano Machine Chapter 1 — halaman 1"><img src="https://b.asia/2.jpg" alt="Nano Machine Chapter 1 — halaman 2">',
  });
  const list = await SOURCES.ki.browse({});
  assert.deepEqual(list.map((x) => [x.id, x.title, x.type, x.latest]), [['ki:1-nano', 'Nano Machine', 'Manhwa', '9'], ['ki:dua', 'Dua', 'Manga', null]]);
  const d = await SOURCES.ki.detail('1-nano');
  assert.deepEqual([d.title, d.status, d.description, d.genres, d.chapters.map((c) => c.id)], ['Nano Machine', 'Ongoing', 'Isi.', ['Action'], ['ki:/nano-chapter-1/', 'ki:/nano-chapter-2/']]);
  assert.deepEqual((await SOURCES.ki.pages('/nano-chapter-1/')).map(asal), ['https://a.lol/1.jpg?x=1&y=2', 'https://b.asia/2.jpg']);
});

test('MangaGoku: urutan atribut tautan boleh berubah', async (t) => {
  fake(t, { 'manga-list': '<img src="https://i.com/thumb/a.webp" alt="Judul A" loading="eager"/><h3><a href="/manga/judul-a" title="Judul A" class="x">Judul A</a></h3><a title="Judul B" class="x" href="/manga/judul-b">B</a><a href="/manga/tanpa-judul">x</a>' });
  assert.deepEqual((await SOURCES.kk.browse({})).map((x) => [x.id, x.title, x.cover ? asal(x.cover) : null]), [['kk:judul-a', 'Judul A', 'https://i.com/thumb/a.webp'], ['kk:judul-b', 'Judul B', null]]);
});

test('Shinigami: cukup satu urutan bab yang dijawab', async (t) => {
  fake(t, {
    'manga/detail': JSON.stringify({ data: { manga_id: 'x', title: 'T', latest_chapter_number: 90 } }),
    'sort_order=desc': JSON.stringify({ data: [{ chapter_id: 'b', chapter_number: 90 }, { chapter_id: 'a', chapter_number: 89 }] }),
    'sort_order=asc': { status: 502 },
  });
  const d = await SOURCES.sh.detail('x');
  assert.deepEqual([d.partial, d.chapters.map((c) => c.id)], [true, ['sh:a', 'sh:b']]);
});

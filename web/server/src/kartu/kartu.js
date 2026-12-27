// Pratinjau link lagu di WhatsApp, Telegram, dll. Halaman /song/<id>?t=<gaya> diberi tag Open Graph, dan
// /kartu/<id>/<gaya>.jpg menggambar layar pemutar bergaya tema pengirimnya. Judul selalu dari sumbernya, bukan dari alamat.
import { mkdirSync, readFileSync, renameSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import * as A from '../audius.js';
import * as Y from '../youtube.js';
import { heatOf } from '../moment.js';
import { limiter } from '../guard.js';
import { splitTitle } from '../lyrics.js';
import { cardSvg, esc, heatLine, softSvg, THEMES, W, H } from './gambar.js';
import { fetchPublic } from '../fuwa/net.js';
import { FILES, borrow, drawable, prune, readFont, scriptsOf, typeset } from './huruf.js';

const ROOT = path.join(process.env.DATA_DIR || path.join(tmpdir(), 'freease-web'), 'kartu');
const DIR = path.join(ROOT, '1'), FONTS = path.join(ROOT, 'huruf'); // angka naik kalau gambarnya berubah
const DAY = 86400_000, KEEP = 30 * DAY, ID = /^[A-Za-z0-9_-]{6,64}$/;

const STYLE = /^(kaca|galaksi|nusantara|piringan|hening|samudra|kota|sakura|rimba|piksel|komik|langit-(?:pagi|siang|sore|malam))(?:-([0-9a-f]{6}))?$/;
/** Gaya dari alamat: tema[-suasana][-aksen]. Yang tidak dikenal jadi tema bawaan. */
export function styleOf(t) {
  const m = STYLE.exec(typeof t === 'string' ? t : '');
  if (!m) return { key: 'kaca', theme: 'kaca' };
  if (!m[2]) return { key: m[0], theme: m[1] };
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[2].slice(i, i + 2), 16));
  return { key: m[0], theme: m[1], accent: { a: `#${m[2]}`, on: 0.299 * r + 0.587 * g + 0.114 * b > 140 ? '#0b1118' : '#ffffff' } };
}

const NOISE = /\s*[([][^)\]]*\b(official|resmi|lyrics?|lirik|video|audio|mv|m\/v|hd|4k|klip|clip|visuali[sz]er)\b[^)\]]*[)\]]/gi;
const tight = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** "Lady Gaga, Bruno Mars - Die With A Smile (Official Music Video)" / LadyGagaVEVO → judul dan artis yang bersih. */
export function tidy({ title, artist, ...rest }) {
  const bare = String(title || '').replace(NOISE, '').replace(/\s+(official\s+)?(music|lyrics?)\s+video$/i, '').trim() || title, who = String(artist || '').replace(/\s*-\s*Topic$|VEVO$/i, '');
  const quoted = bare.match(/^(.+?)\s*[「『](.+)[」』]$/); // YOASOBI「夜に駆ける」
  if (quoted && tight(who).includes(tight(quoted[1]))) return { ...rest, title: quoted[2], artist: who };
  const s = splitTitle(bare, who), first = tight(String(s.artist).split(/,|&| feat| ft/i)[0]);
  const split = s.title !== bare && (bare !== title || (first && tight(who).includes(first)));
  return { ...rest, title: split ? s.title : bare, artist: split ? s.artist : who };
}

const within = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('terlalu lama')), ms); })]).finally(() => clearTimeout(t)); };
// Info lengkap dari YouTube dijatah untuk seluruh server supaya tidak dikira bot; selebihnya oEmbed (tanpa durasi).
const full = limiter({ windowMs: 60_000, max: 20 });
/** Info lagu. YouTube yang lambat (mis. server baru menyala) tidak ditunggu lama: pengambil pratinjau cepat menyerah. */
export async function look(id, ask = Y.song) {
  if (A.isAudius(id)) return A.song(id);
  return Y.orPlain(id, full.hit('semua') ? null : await within(ask(id), 1200).catch(() => null));
}
const songs = new Map();
export const known = (id) => { const s = songs.get(id); return s && s.until > Date.now() ? s.value : undefined; };
/** Info lagu (null = tidak ditemukan), diingat sehari; yang gagal atau belum lengkap diingat 5 menit. */
export function songOf(id, find = look) {
  const hit = songs.get(id);
  if (hit && hit.until > Date.now()) return hit.busy || Promise.resolve(hit.value);
  const busy = Promise.resolve().then(() => find(id)).then((s) => (s?.title ? tidy(s) : null)).catch(() => null).then((value) => {
    songs.set(id, { value, until: Date.now() + (value?.duration ? DAY : 300_000) });
    return value;
  });
  if (songs.size > 2000) songs.delete(songs.keys().next().value);
  songs.set(id, { busy, until: Date.now() + 30_000 });
  return busy;
}

const picture = (b) => (b[0] === 0xff && b[1] === 0xd8 ? 'jpeg' : b.readUInt32BE(0) === 0x89504e47 ? 'png' : null);
/** Sampul: { uri, ratio } atau null. Gambar YouTube 16:9, sampul aslinya persegi di tengah. */
async function coverOf(song) {
  const yt = !A.isAudius(song.id);
  for (const url of yt ? ['hq720', 'mqdefault'].map((n) => `https://i.ytimg.com/vi/${song.id}/${n}.jpg`) : [song.thumbnail]) {
    if (!/^https:\/\//.test(url || '')) continue;
    try {
      const r = await (yt ? fetch(url, { signal: AbortSignal.timeout(4000) }) : fetchPublic(url, { signal: AbortSignal.timeout(4000) }));
      if (!r.ok || Number(r.headers.get('content-length')) > 4e6) continue;
      const b = Buffer.from(await r.arrayBuffer()), kind = b.length > 500 && picture(b);
      if (kind) return { uri: `data:image/${kind};base64,${b.toString('base64')}`, ratio: yt ? 16 / 9 : 1 };
    } catch { /* coba ukuran berikutnya */ }
  }
  return null;
}

// Dimuat saat pertama dipakai: kalau pustaka gambarnya tidak ada, yang hilang cuma kartunya, bukan servernya.
let tools;
const load = () => (tools ||= Promise.all([import('@resvg/resvg-js'), import('jpeg-js')]).then(([r, j]) => ({ render: r.renderAsync || r.default.renderAsync, jpeg: j.default })));
/** Titik-titik kartunya: { pixels (RGBA), width, height }. */
export async function paint({ song, style, cover, heat, fonts = [] }) {
  const { render } = await load();
  const more = fonts.map(readFont), soft = cover && `data:image/png;base64,${(await render(softSvg(cover.uri), {})).asPng().toString('base64')}`;
  const svg = cardSvg({ ...style, song: { ...song, title: drawable(song.title, more, `Kartu ${THEMES[style.theme]?.font}`), artist: drawable(song.artist, more) }, cover: cover?.uri, coverRatio: cover?.ratio, soft, heat: heatLine(heat) }, typeset(more));
  return render(svg, { font: { fontFiles: [...FILES, ...fonts], loadSystemFonts: false, defaultFontFamily: 'Kartu Teks' } });
}
/** Kartu jadi berkas JPEG 1200×630. */
export async function drawCard(card) {
  const [{ jpeg }, p] = await Promise.all([load(), paint(card)]);
  return jpeg.encode({ data: p.pixels, width: p.width, height: p.height }, 84).data;
}

let line = Promise.resolve(), queued = 0, made = 0;
const drawing = new Map();
async function make(id, style, file, secs) {
  const info = await songOf(id), song = info && { ...info, duration: info.duration || secs };
  if (!song) throw Object.assign(new Error('lagu tidak ditemukan'), { status: 404 });
  const text = `${song.title}${song.artist}`;
  const [cover, fonts] = await Promise.all([coverOf(song), borrow(text, FONTS)]);
  // Satu gambar dalam satu waktu: servernya juga sedang mengalirkan musik.
  if (queued >= 12) throw Object.assign(new Error('antrean kartu penuh'), { status: 503 });
  queued++;
  const p = line.then(() => drawCard({ song, style, cover, heat: heatOf(id), fonts }));
  line = p.catch(() => {}).finally(() => { queued--; });
  const jpg = await p;
  save(file, jpg, cover && song.duration && fonts.length === scriptsOf(text).length);
  return jpg;
}
/** Kartu yang sampul, durasi, atau hurufnya gagal diambil cuma disimpan sejam, lalu dicoba lagi. */
function save(file, jpg, whole) {
  try {
    mkdirSync(DIR, { recursive: true });
    writeFileSync(`${file}.baru`, jpg); renameSync(`${file}.baru`, file);
    if (!whole) utimesSync(file, new Date(), new Date(Date.now() - KEEP + 3600_000));
    if (++made % 50 === 1) { prune(DIR, 1500); try { prune(FONTS, 500); } catch { /* belum ada */ } }
  } catch (e) { console.error('kartu tidak tersimpan:', e.code || e.message); }
}
/** Durasi dari aplikasi pengirim, dipakai kalau servernya sendiri tidak tahu. */
export const secondsOf = (d) => (typeof d === 'string' && /^\d{1,5}$/.test(d) ? Number(d) : 0);
/** JPEG kartunya, dari simpanan kalau ada (paling lama 30 hari). */
export function cardOf(id, style, secs = 0) {
  const file = path.join(DIR, `${id}_${style.key}.jpg`);
  try { if (Date.now() - statSync(file).mtimeMs < KEEP) return Promise.resolve(readFileSync(file)); } catch { /* belum ada */ }
  if (!drawing.has(file)) drawing.set(file, make(id, style, file, secs).finally(() => drawing.delete(file)));
  return drawing.get(file);
}

/** Aplikasi & mesin yang mengambil pratinjau link. */
export const PREVIEW = /whatsapp|telegram|facebook|facebot|meta-external|discord|slack|twitter|linkedin|line-poker|kakao|viber|skype|pinterest|reddit|mastodon|bot\b|crawl|spider|preview|embed/i;

/** Tag untuk <head>. `song` boleh kosong (belum diketahui). */
export function headTags({ song, id, style, origin }) {
  const link = `${origin}/song/${id}?t=${style.key}`, image = `${origin}/kartu/${id}/${style.key}.jpg`;
  const title = song ? [song.title, song.artist].filter(Boolean).join(' — ') : 'Lagu untukmu di Freease';
  const about = 'Dengarkan di Freease: musik tanpa iklan, lengkap dengan lirik dan karaoke.';
  const tag = (k, v, n = 'property') => `<meta ${n}="${k}" content="${esc(v)}" />`;
  return [`<title>${esc(song ? `${title} · Freease` : 'Freease')}</title>`, tag('og:site_name', 'Freease'), tag('og:type', 'music.song'), tag('og:title', title), tag('og:description', about), tag('og:url', link),
    tag('og:image', image), tag('og:image:type', 'image/jpeg'), tag('og:image:width', W), tag('og:image:height', H), tag('og:image:alt', title),
    tag('twitter:card', 'summary_large_image', 'name'), tag('twitter:title', title, 'name'), tag('twitter:description', about, 'name'), tag('twitter:image', image, 'name')].join('\n    ');
}

/** Memasang kedua alamat. `may(req)` = boleh dipakai pengunjung ini; `quota` = pembatas per pengunjung. */
export function mountCards(app, { index, may, quota, card = cardOf }) {
  const page = readFileSync(index, 'utf8'), asks = limiter({ windowMs: 60_000, max: 40 });
  app.get('/kartu/:id/:style.jpg', quota(40, 'Terlalu banyak kartu diminta, tunggu sebentar'), async (req, res) => {
    const { id } = req.params;
    if (!ID.test(id) || !may(req)) return res.status(404).type('txt').send('Tidak ada');
    try {
      const jpg = await within(card(id, styleOf(req.params.style), secondsOf(req.query.d)), 12_000);
      res.set({ 'cache-control': 'public, max-age=86400', 'cross-origin-resource-policy': 'cross-origin' }).type('jpeg').send(jpg);
    } catch (e) {
      console.error('kartu', id, e.message);
      res.set('cache-control', 'no-store');
      if (e.status === 404) return res.status(404).type('txt').send('Tidak ada');
      res.redirect(302, A.isAudius(id) ? '/icon-512.png' : `https://i.ytimg.com/vi/${id}/hqdefault.jpg`); // sampul polos lebih baik daripada kosong
    }
  });
  app.get('/song/:id', async (req, res, next) => {
    const { id } = req.params, host = req.get('host') || '';
    if (!ID.test(id) || !may(req) || !/^[\w.:[\]-]+$/.test(host)) return next();
    // Orang yang membuka link tidak ikut menunggu: hanya pengambil pratinjau yang menunggu info lagunya.
    const song = PREVIEW.test(req.get('user-agent') || '') && !asks.hit(req.ip) ? await within(songOf(id), 3500).catch(() => null) : known(id);
    res.set('cache-control', 'no-cache').type('html').send(page.replace(/<title>[^<]*<\/title>/, () => headTags({ song, id, style: styleOf(req.query.t), origin: `${req.protocol}://${host}` })));
  });
}

// Pembuka server video bersama: halaman pemutar host (PixelDrain, Blogger, OK.ru, MP4Upload, Filedon, HLS) dibuka
// jadi berkas video, lalu tiap tautan diperiksa benar-benar mengirim video sebelum ditawarkan ke penonton.
import { fetchText, decodeEntities, FRESH_AFTER, LINK_TTL, ttlCache, UA_DESKTOP, UA_MOBILE } from './net.js';
import { mediaUrl, probe } from './media.js';
import { embedSource, sortSources } from './embed.js';
import { filedon, hlsSource, resolveHls } from './hosts.js';

export function qualityOf(q, label, url) {
  const m = String(q ?? '').match(/(\d{3,4})/) ?? String(label).match(/(\d{3,4})\s*p/i) ?? String(url).match(/(\d{3,4})p/i);
  return m ? `${m[1]}p` : 'Auto';
}
const tidy = (label) => String(label ?? '').replace(/\s*[[(][^\])]*[\])]\s*/g, ' ').trim() || 'Server';

/** Satu server embed → daftar berkas video yang bisa diputar <video> (kosong = tidak bisa dibuka). */
export async function resolveSource(src) {
  const url = String(src.url ?? '').trim().replace(/^\/\//, 'https://');
  const label = tidy(src.label);
  const host = (() => { try { return new URL(url).hostname; } catch { return ''; } })();
  const q = qualityOf(src.quality, label, url);
  if (/(^|\.)pixeldrain\.com$/.test(host)) {
    // Lewat server: banyak penyedia internet di Indonesia memblokir pixeldrain langsung.
    const id = url.match(/pixeldrain\.com\/(?:u|api\/file)\/([A-Za-z0-9]+)/)?.[1];
    return id ? [{ label: 'PixelDrain', quality: q, type: 'mp4', url: mediaUrl(`https://pixeldrain.com/api/file/${id}`) }] : [];
  }
  if (/^(www\.)?blogger\.com$/.test(host) && url.includes('video.g')) return blogger(url, /blog|sd|hd|gdrive/i.test(label) ? 'Blogger' : label);
  if (host === 'ok.ru' || host === 'm.ok.ru') return okru(url, 'OK.ru');
  if (/(^|\.)mp4upload\.com$/.test(host)) return mp4upload(url, 'MP4Upload');
  if (/(^|\.)filedon\.co$/.test(host)) return filedon(url, 'Filedon', q);
  if (src.kind === 'direct' && /\.(mp4|webm)(\?|$)/i.test(url)) return [{ label, quality: q, type: 'mp4', url: mediaUrl(url) }];
  // Pemutar berisi iklan (VidHide, Streamruby, Mecdn, Vidara, Dailymotion, …): daftar putarnya dibuka jadi HLS.
  const hls = await resolveHls(url, label, q).catch(() => []);
  return hls.length ? hls : embedSource(url, q);
}

const ITAG = { 17: 144, 18: 360, 22: 720, 34: 360, 35: 480, 36: 240, 37: 1080, 43: 360, 59: 480, 78: 480 };
export async function blogger(url, label) {
  const { text } = await fetchText(url, { ua: UA_DESKTOP, timeout: 12000 });
  const html = decodeEntities(text).replace(/\\u0026/g, '&').replace(/\\u003d/g, '=').replace(/\\\//g, '/');
  const start = html.indexOf('streamingData');
  if (start < 0) return [];
  const end = html.indexOf('serverAbrStreamingUrl', start);
  const seg = html.slice(start, end > 0 ? end : undefined);
  const out = new Map();
  for (const m of seg.matchAll(/https:\/\/[a-z0-9.-]+googlevideo\.com\/videoplayback\?[^"\\\s]+/g)) {
    const itag = Number(m[0].match(/[?&]itag=(\d+)/)?.[1]);
    const h = ITAG[itag];
    if (!out.has(h ?? m[0])) out.set(h ?? m[0], { label, quality: h ? `${h}p` : 'Auto', type: 'mp4', url: mediaUrl(m[0]) });
  }
  return [...out.values()];
}

const OK_NAMES = { full: 1080, hd: 720, sd: 480, low: 360 };
async function okru(url, label) {
  const id = url.match(/(?:videoembed|video)\/(\d+)/)?.[1];
  if (!id) return [];
  // OK.ru kadang menolak sesaat saat banyak permintaan beruntun: coba sekali lagi sebelum dianggap kosong.
  let raw;
  for (let i = 0; i < 2 && !raw; i++) {
    if (i) await new Promise((r) => setTimeout(r, 1500));
    const { text } = await fetchText(`https://ok.ru/videoembed/${id}`, { ua: UA_DESKTOP, timeout: 12000 });
    raw = text.match(/data-options="([^"]+)"/)?.[1];
    if (/vp_video_stub_txt/.test(text)) break;
  }
  if (!raw) return [];
  let md;
  try {
    const o = JSON.parse(decodeEntities(raw));
    md = typeof o.flashvars?.metadata === 'string' ? JSON.parse(o.flashvars.metadata) : o.flashvars?.metadata;
  } catch { return []; }
  // Aliran adaptif 240p–1080p lebih dulu: kualitasnya turun-naik mengikuti sinyal penonton, bukan berhenti.
  const auto = md?.hlsManifestUrl ? await hlsSource(md.hlsManifestUrl, 'https://ok.ru/', label, 'Auto').catch(() => []) : [];
  const vids = (md?.videos ?? []).filter((v) => v.url && OK_NAMES[v.name]);
  return [...auto, ...vids.map((v) => ({ label, quality: `${OK_NAMES[v.name]}p`, type: 'mp4', url: mediaUrl(v.url, 'https://ok.ru/') }))];
}

async function mp4upload(url, label) {
  const id = url.match(/mp4upload\.com\/(?:embed-)?([a-z0-9]{8,16})/i)?.[1];
  if (!id) return [];
  const { text } = await fetchText(`https://www.mp4upload.com/embed-${id}.html`, { ua: UA_MOBILE, timeout: 12000, headers: { referer: 'https://www.mp4upload.com/' } });
  const src = text.match(/src:\s*"(https:\/\/[^"]+\.mp4)"/)?.[1];
  return src ? [{ label, quality: qualityOf('', label, src), type: 'mp4', url: mediaUrl(src, 'https://www.mp4upload.com/') }] : [];
}

/** Buka banyak server sekaligus: satu pekerjaan per server; yang galat dicoba sekali lagi, yang tetap gagal dilewati. */
export const openAll = (list) => list.map((s) => resolveSource(s).catch(() => resolveSource(s)).catch(() => []));

const streamCache = ttlCache(300);
/** Sesudah satu server terbukti jalan, yang lain ditunggu sebentar saja; sisanya menyusul di permintaan berikutnya. */
const GRACE = 2000, LONGEST = 14_000;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Server video satu episode → { sources, more }. Tiap tautan diperiksa: yang terbukti mati dibuang, yang terbukti
 * jalan ditandai `ok` dan ditaruh di depan. `more` = masih ada server yang sedang dibuka ([all] menunggu semuanya).
 * Hasil kosong tidak disimpan (bisa cuma gangguan sesaat).
 * [load] mengembalikan daftar pekerjaan, masing-masing berisi daftar sumber.
 */
export async function servers(key, { fresh = false, all = false } = {}, load) {
  if (fresh) streamCache.drop(key, FRESH_AFTER);
  const e = await streamCache(key, LINK_TTL, async () => begin(load));
  await (all ? Promise.race([e.all, wait(LONGEST)]) : e.enough);
  if (e.done && !e.found.length) streamCache.drop(key);
  return { sources: sortSources([...e.found]), more: !e.done };
}

function begin(load) {
  const e = { found: [], done: false };
  const seen = new Set();
  let good;
  const first = new Promise((r) => { good = r; });
  const add = async (s) => {
    if (seen.has(s.url)) return;
    seen.add(s.url);
    const state = s.type === 'embed' ? null : await probe(s);
    if (state === false) return;
    e.found.push(state ? { ...s, ok: true } : s);
    if (state) good();
  };
  e.all = (async () => {
    const jobs = await load();
    await Promise.all(jobs.map(async (j) => { try { await Promise.all((await j).map(add)); } catch { /* server ini dilewati */ } }));
  })().catch(() => {}).then(() => { e.done = true; });
  e.enough = Promise.race([e.all, first.then(() => wait(GRACE)), wait(LONGEST)]);
  return e;
}

// Pengambil halaman/JSON untuk Freease Stream: batas waktu, cache kecil di memori, dan teks HTML ke teks biasa.
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';

export const UA_MOBILE = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';
export const UA_DESKTOP = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

export class SourceError extends Error {
  constructor(message, status = 502) { super(message); this.status = status; }
}

/**
 * GET dengan batas waktu; galat HTTP jadi SourceError berpesan jelas. Situs sumber kadang menggantungkan satu
 * permintaan padahal yang berikutnya dijawab seketika, jadi sesudah [hedge] ms (atau galat jaringan) dikirim satu
 * permintaan lagi dan yang lebih dulu menjawab yang dipakai.
 */
export function fetchText(url, opts = {}) {
  const { hedge = 4500 } = opts;
  return new Promise((resolve, reject) => {
    let left = 1, open = 0, timer;
    const go = () => {
      open++;
      fetchOnce(url, opts).then((r) => { clearTimeout(timer); resolve(r); }, (e) => {
        open--;
        if (e.network && left) { clearTimeout(timer); left = 0; go(); } else if (!open && (!left || !e.network)) { clearTimeout(timer); reject(e); }
      });
    };
    go();
    if (hedge) timer = setTimeout(() => { if (left) { left = 0; go(); } }, hedge);
  });
}
async function fetchOnce(url, { headers = {}, timeout = 15000, ua = UA_MOBILE, allowStatus = false } = {}) {
  let r;
  try {
    r = await fetchPublic(url, { headers: { 'user-agent': ua, 'accept-language': 'id-ID,id;q=0.9,en;q=0.8', ...headers }, signal: AbortSignal.timeout(timeout) });
  } catch (e) {
    if (e instanceof SourceError) throw e;
    throw Object.assign(new SourceError(e.name === 'TimeoutError' ? 'Sumber terlalu lama menjawab' : 'Sumber tidak bisa dihubungi'), { network: true });
  }
  const text = await r.text().catch(() => { throw Object.assign(new SourceError('Sumber memutus sambungan'), { network: true }); });
  if (!r.ok && !allowStatus) throw new SourceError(r.status === 404 ? 'Tidak ditemukan di sumber' : `Sumber menolak (HTTP ${r.status})`, r.status === 404 ? 404 : 502);
  if (/<title>Just a moment\.\.\.<\/title>/.test(text)) throw new SourceError('Sumber sedang memblokir server (Cloudflare)', 503);
  return { text, url: r.url, status: r.status };
}

/** Nama situs tanpa subdomain dan akhiran: v11.animekompi.sbs dan animekompi.id sama-sama "animekompi". */
const siteName = (origin) => {
  const p = new URL(origin).hostname.split('.');
  return p.at(-2)?.length <= 3 && p.length > 2 ? p.at(-3) : p.at(-2) ?? p[0];
};
/** Situs sumber sering pindah domain (.my jadi .cx). Alamat barunya dipelajari dari pengalihan, asal nama situsnya
 *  tetap: kiriman POST ke alamat lama ditolak, dan tautan di halamannya sudah memakai alamat baru. [mirrors] =
 *  alamat lain yang dicoba kalau yang sekarang tidak menjawab. */
export function movingSite(start, mirrors = []) {
  const site = {
    base: start.replace(/\/+$/, ''),
    async text(path, opts) {
      let first;
      for (const b of [site.base, ...mirrors.filter((m) => m !== site.base)]) {
        try {
          const r = await fetchText(b + path, opts);
          const now = new URL(r.url).origin;
          if (now !== site.base && siteName(now) === siteName(start)) site.base = now;
          return r;
        } catch (e) { first ??= e; if (e.status !== 502) throw e; }
      }
      throw first;
    },
  };
  return site;
}

export async function fetchJson(url, opts = {}) {
  const { text } = await fetchText(url, { ...opts, headers: { accept: 'application/json', ...(opts.headers || {}) } });
  try { return JSON.parse(text); } catch { throw new SourceError('Jawaban sumber tidak terbaca'); }
}

/**
 * Cache TTL berukuran tetap (urutan sisip Map = yang tertua dibuang dulu). Janji yang sedang jalan ikut dibagi.
 * [staleMs]: isi yang baru saja kedaluwarsa masih dipakai kalau sumbernya lambat atau sedang mati.
 */
export function ttlCache(max = 300) {
  const m = new Map();
  const put = (key, entry) => { m.delete(key); m.set(key, entry); if (m.size > max) m.delete(m.keys().next().value); return entry; };
  const get = async (key, ttlMs, load, staleMs = 0) => {
    const hit = m.get(key), now = Date.now();
    if (hit && hit.exp > now) return hit.v;
    if (hit && hit.exp + staleMs > now) {
      hit.next ??= load().then((v) => { put(key, { v, at: Date.now(), exp: Date.now() + ttlMs }); return v; }, () => { hit.exp = Date.now() + 30_000; return hit.v; }).finally(() => { hit.next = null; });
      return quiet(hit.next, 2500, hit.v);
    }
    const entry = put(key, { v: load(), at: now, exp: now + ttlMs });
    try { return await entry.v; } catch (e) { if (m.get(key) === entry) m.delete(key); throw e; }
  };
  /** Buang isi yang sudah berumur [olderThan] ms, supaya permintaan "ambil baru" beruntun tidak membanjiri sumber. */
  get.drop = (key, olderThan = 0) => { const h = m.get(key); if (h && Date.now() - h.at >= olderThan) m.delete(key); };
  return get;
}

/** Tautan video dari host gratisan berlaku ±1 jam: disimpan sebentar saja supaya cukup untuk satu episode. */
export const LINK_TTL = 15 * 60_000;
/** Tautan yang lebih muda dari ini tidak diambil ulang walau pemutar memintanya. */
export const FRESH_AFTER = 15_000;

/** Jalankan dengan batas waktu; gagal/terlambat → nilai cadangan (untuk gabungan banyak sumber). */
export async function quiet(p, ms, fallback) {
  let t;
  try {
    return await Promise.race([p, new Promise((res) => { t = setTimeout(() => res(fallback), ms); })]);
  } catch { return fallback; } finally { clearTimeout(t); }
}

const NAMED = { amp: '&', quot: '"', lt: '<', gt: '>', nbsp: ' ', apos: "'", rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', hellip: '…', ndash: '–', mdash: '—' };
export function decodeEntities(s) {
  return String(s ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, v) => {
    if (v[0] === '#') {
      const n = v[1] === 'x' || v[1] === 'X' ? parseInt(v.slice(2), 16) : parseInt(v.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
    }
    return NAMED[v.toLowerCase()] ?? m;
  });
}

/** Fragmen HTML → teks: <br> jadi baris baru, tag dibuang, spasi dirapikan. */
export function htmlText(s) {
  return decodeEntities(String(s ?? '').replace(/\s*<br\s*\/?>\s*/gi, '\n').replace(/<[^>]+>/g, ''))
    .split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
export const htmlLine = (s) => htmlText(s).replace(/\s+/g, ' ');

const ROMAN = { ii: 2, iii: 3, iv: 4, v: 5, vi: 6 };
/** Judul diringkas ke huruf+angka kecil, supaya "Mu Shen Ji" = "Mushen Ji!". Penulisan musim disamakan:
 *  "2nd Season", "Season 2", "S2", dan "II" di ujung judul semuanya jadi "s2". */
export const titleKey = (s) => String(s ?? '').toLowerCase()
  .replace(/\((?:tv|sub|dub|uncensored)[^)]*\)/g, ' ')
  .replace(/\b(\d+)(?:st|nd|rd|th)\s+season\b/g, ' s$1 ').replace(/\bseason\s+(\d+)\b/g, ' s$1 ').replace(/\bs0?(\d+)\b/g, ' s$1 ')
  .replace(/\s(ii|iii|iv|vi?)\s*$/, (_, r) => ` s${ROMAN[r]}`)
  .replace(/[^\p{L}\p{N}]/gu, '');
export function sameTitle(a, b, alts = []) {
  const want = titleKey(a);
  if (!want) return false;
  return titleKey(b) === want || (want.length >= 5 && alts.some((x) => titleKey(x) === want));
}

// ---------------------------------------------------------------- hanya alamat publik
// Daftar putar dan pengalihan datang dari situs lain; tanpa penjaga ini isinya bisa menunjuk layanan di dalam
// server sendiri (basis data, metadata awan) dan proxy akan mengambilkannya.
const internal = new BlockList();
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4]]) internal.addSubnet(a, n, 'ipv4');
for (const [a, n] of [['::', 128], ['::1', 128], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) internal.addSubnet(a, n, 'ipv6');
export function isInternalIp(ip) {
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  const addr = v4 || ip;
  return isIP(addr) === 0 || internal.check(addr, isIP(addr) === 6 ? 'ipv6' : 'ipv4');
}
let allowInternal = false;
/** Hanya untuk pengujian (sumber tiruan di 127.0.0.1). */
export const _allowInternalForTest = (on) => { allowInternal = on; };

async function assertPublic(url) {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol)) throw new SourceError('Alamat tidak didukung', 400);
  if (allowInternal) return;
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const ips = isIP(host) ? [host] : (await lookup(host, { all: true })).map((x) => x.address);
  if (!ips.length || ips.some(isInternalIp)) throw new SourceError('Alamat internal ditolak', 403);
}

/** fetch yang memeriksa alamat tujuan di tiap pengalihan (paling banyak 5). */
export async function fetchPublic(url, opts = {}) {
  let at = url;
  for (let i = 0; i < 6; i++) {
    await assertPublic(at);
    const r = await fetch(at, { ...opts, redirect: 'manual' });
    const to = r.status >= 300 && r.status < 400 ? r.headers.get('location') : null;
    if (!to) return r;
    r.body?.cancel().catch(() => {});
    at = new URL(to, at).href;
  }
  throw new SourceError('Terlalu banyak pengalihan');
}

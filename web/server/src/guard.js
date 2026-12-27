// Perlindungan ringan tanpa dependensi: batas permintaan per IP (jendela tetap), kunci login sementara setelah
// banyak salah, dan header keamanan. Cukup untuk server pribadi; serangan besar (DDoS) tetap butuh Cloudflare.
import { FRAME_SRC } from './fuwa/embed.js';

/** Penghitung per kunci dalam jendela `windowMs`. */
export function limiter({ windowMs, max }) {
  const hits = new Map();
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
  }, windowMs);
  sweep.unref?.();
  return {
    /** Tambah satu; kembalikan detik tunggu bila sudah lewat batas (0 = boleh). */
    hit(key, n = 1) {
      const now = Date.now();
      let v = hits.get(key);
      if (!v || v.reset <= now) { v = { count: 0, reset: now + windowMs }; hits.set(key, v); }
      v.count += n;
      return v.count > max ? Math.ceil((v.reset - now) / 1000) : 0;
    },
    blocked(key) {
      const v = hits.get(key);
      return v && v.reset > Date.now() && v.count > max ? Math.ceil((v.reset - Date.now()) / 1000) : 0;
    },
    reset(key) { hits.delete(key); },
  };
}

// Gambar, potongan video, dan subtitle: alamatnya bertanda tangan server dan jumlahnya puluhan per halaman.
const SIGNED = /^\/api\/fs\/(img|media|hls|sub|ping)(\/|$)/;
/** Kelompok jatah sebuah alamat. Satu jatah untuk semuanya membuat sampul dan video ikut tertolak saat halaman ramai gambar. */
export const kindOf = (path) => (SIGNED.test(path) ? 'signed' : path.startsWith('/api/') ? 'api' : 'page');

/** Middleware Express: tolak dengan 429 bila IP melewati jatah kelompoknya; [max] = { api, signed, page }. */
export function rateLimit({ windowMs, max }) {
  const of = Object.fromEntries(Object.entries(max).map(([k, n]) => [k, limiter({ windowMs, max: n })]));
  return (req, res, next) => {
    const wait = of[kindOf(req.path)].hit(req.ip || 'unknown');
    if (!wait) return next();
    res.setHeader('Retry-After', String(wait));
    res.status(429).json({ error: `Terlalu banyak permintaan, coba lagi ${wait} detik lagi` });
  };
}

export function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  // Iframe cuma boleh memuat host pemutar yang sudah diuji di sandbox (lihat fuwa/embed.js) dan pemutar resmi YouTube.
  res.setHeader('Content-Security-Policy', `frame-src https://www.youtube.com ${FRAME_SRC}; object-src 'none'; base-uri 'self'`);
  next();
}

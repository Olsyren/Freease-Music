// Hitungan warna: aksen yang selalu terbaca di temanya, dan warna yang diambil dari sampul lagu.
export type Rgb = [number, number, number];

export const hexRgb = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
export const rgbHex = (c: Rgb) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;

export function rgbHsl([r, g, b]: Rgb): Rgb {
  const x = [r / 255, g / 255, b / 255];
  const max = Math.max(...x), min = Math.min(...x), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === x[0] ? ((x[1] - x[2]) / d + 6) % 6 : max === x[1] ? (x[2] - x[0]) / d + 2 : (x[0] - x[1]) / d + 4;
  return [h * 60, s, l];
}
export function hslRgb([h, s, l]: Rgb): Rgb {
  const k = (n: number) => (n + h / 30) % 12;
  const f = (n: number) => l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

const lin = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export const luminance = (c: Rgb) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
export function contrast(a: Rgb, b: Rgb) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** Aksen yang terbaca sebagai teks di atas latar tema, beserta warna tulisan di atas aksen itu. */
export function fitAccent(hex: string, light: boolean): { a: string; on: string } {
  const bg: Rgb = light ? [244, 238, 226] : [14, 20, 30];
  const c = rgbHsl(hexRgb(hex));
  for (let i = 0; i < 40 && contrast(hslRgb(c), bg) < 4.6; i++) c[2] = Math.max(0.12, Math.min(0.92, c[2] + (light ? -0.02 : 0.02)));
  const a = hslRgb(c);
  const dark = hslRgb([c[0], Math.min(0.6, c[1]), 0.09]);
  return { a: rgbHex(a), on: contrast(a, dark) >= contrast(a, [255, 255, 255]) ? rgbHex(dark) : '#ffffff' };
}

/** Warna paling berkarakter dari titik-titik gambar (RGBA); null = sampulnya hitam putih. */
export function vividOf(px: ArrayLike<number>): string | null {
  const bins = Array.from({ length: 24 }, () => ({ w: 0, s: 0, l: 0, x: 0, y: 0 }));
  let total = 0;
  for (let i = 0; i + 3 < px.length; i += 4) {
    const [h, s, l] = rgbHsl([px[i], px[i + 1], px[i + 2]]);
    total++;
    if (s < 0.18 || l < 0.1 || l > 0.94) continue;
    const w = s * (1 - Math.abs(l - 0.52) * 1.4);
    if (w <= 0) continue;
    const b = bins[Math.floor(h / 15) % 24];
    b.w += w; b.s += s * w; b.l += l * w;
    b.x += Math.cos((h * Math.PI) / 180) * w; b.y += Math.sin((h * Math.PI) / 180) * w;
  }
  const top = bins.reduce((p, b) => (b.w > p.w ? b : p));
  if (!total || top.w / total < 0.015) return null;
  const h = ((Math.atan2(top.y, top.x) * 180) / Math.PI + 360) % 360;
  return rgbHex(hslRgb([h, Math.max(0.42, Math.min(0.86, top.s / top.w)), Math.max(0.5, Math.min(0.72, top.l / top.w))]));
}

const seen = new Map<string, Promise<string | null>>();
/** Warna utama sebuah sampul (server gambar YouTube mengizinkan pikselnya dibaca). */
export function coverColor(src: string): Promise<string | null> {
  const small = src.replace(/\/(hq720|maxresdefault|sddefault|hqdefault)\.jpg.*/, '/mqdefault.jpg').replace(/=w\d+-h\d+[^/]*$/, '=w120-h120-l90-rj');
  let p = seen.get(small);
  if (!p) {
    p = new Promise((done) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.referrerPolicy = 'no-referrer';
      img.onerror = () => { seen.delete(small); done(null); };
      img.onload = () => {
        try {
          const c = document.createElement('canvas');
          c.width = c.height = 40;
          const g = c.getContext('2d', { willReadFrequently: true })!;
          g.drawImage(img, 0, 0, 40, 40);
          done(vividOf(g.getImageData(0, 0, 40, 40).data));
        } catch { done(null); }
      };
      img.src = small;
    });
    seen.set(small, p);
    if (seen.size > 200) seen.delete(seen.keys().next().value!);
  }
  return p;
}

// Tema buatan sendiri: dari foto/video pengguna dan beberapa penggeser menjadi token yang sama dengan tema bawaan.
import type { OwnTheme } from '../lib/settings';
import { contrast, fitAccent, hexRgb, hslRgb, luminance, rgbHex, rgbHsl, vividOf, type Rgb } from './color';
import { OWN_FONTS } from './fonts';

const CORNERS: Record<OwnTheme['corner'], [string, string, string, string, string, string]> = {
  siku: ['2px', '3px', '4px', '8px', '3px', '6px'],
  sedang: ['8px', '12px', '18px', '26px', '14px', '999px'],
  bulat: ['12px', '18px', '26px', '34px', '26px', '999px'],
};

/** Warna dasar: rona gambarnya, terang-gelapnya menurut pilihan pengguna. */
export function ownColors(t: Pick<OwnTheme, 'light' | 'tint'>): Record<'bg' | 'solid' | 'text' | 'muted' | 'dim', Rgb> {
  const [h, s] = rgbHsl(hexRgb(t.tint)), c = (sat: number, l: number) => hslRgb([h, Math.min(s, sat), l]);
  return t.light
    ? { bg: c(0.42, 0.93), solid: c(0.5, 0.98), text: c(0.4, 0.11), muted: c(0.24, 0.28), dim: c(0.18, 0.38) }
    : { bg: c(0.4, 0.055), solid: c(0.34, 0.12), text: c(0.3, 0.97), muted: c(0.2, 0.79), dim: c(0.14, 0.64) };
}

const mix = (a: Rgb, b: Rgb, t: number) => a.map((v, i) => v * (1 - t) + b[i] * t) as Rgb;
/** Keterbacaan terburuk: tulisan utama dan tulisan kecil di bagian gambar yang paling menyulitkan. */
export function ownContrast(t: Pick<OwnTheme, 'light' | 'tint' | 'hi' | 'lo'>, fade: number): { text: number; muted: number } {
  const c = ownColors(t), under = mix(hexRgb(t.light ? t.lo : t.hi), c.bg, fade / 100);
  return { text: contrast(c.text, under), muted: contrast(c.muted, under) };
}
export const readable = (t: Pick<OwnTheme, 'light' | 'tint' | 'hi' | 'lo'>, fade: number) => { const r = ownContrast(t, fade); return r.text >= 4.5 && r.muted >= 3; };
/** Transparansi latar terkecil yang tulisannya masih terbaca. */
export function safeFade(t: Pick<OwnTheme, 'light' | 'tint' | 'hi' | 'lo'>): number {
  let f = 0;
  while (f < 100 && !readable(t, f)) f++;
  return f;
}

/** Token tema (nama sama dengan styles/themes.css) untuk dipasang sebagai gaya langsung. */
export function ownTokens(t: OwnTheme): Record<string, string> {
  const c = ownColors(t), rgb = (v: Rgb, a: number) => `rgba(${v.map(Math.round).join(',')},${Math.round(a * 1000) / 1000})`;
  const ink: Rgb = t.light ? hslRgb([rgbHsl(hexRgb(t.tint))[0], 0.4, 0.14]) : [255, 255, 255];
  const solid = 1 - t.clear / 100, a = fitAccent(t.accent ?? t.tint, t.light);
  const [, family, weight, width, track, scale] = OWN_FONTS[t.font] ?? OWN_FONTS.mona, r = CORNERS[t.corner] ?? CORNERS.sedang;
  return {
    '--ca': a.a, '--on-a': a.on,
    '--bg': rgbHex(c.bg), '--solid': rgbHex(c.solid), '--text': rgbHex(c.text), '--muted': rgbHex(c.muted), '--dim': rgbHex(c.dim),
    '--elevated': rgb(c.solid, solid), '--card': rgb(c.solid, solid * 0.68), '--card-hover': rgb(c.solid, Math.min(1, solid * 0.68 + 0.2)),
    '--line': rgb(ink, t.light ? 0.15 : 0.17), '--line-2': rgb(ink, t.light ? 0.34 : 0.36), '--fill': rgb(ink, t.light ? 0.2 : 0.26),
    '--blur': solid > 0.02 ? `blur(${Math.round(4 + 18 * solid)}px) saturate(1.25)` : 'none',
    '--font-d': `${family}, 'Plus Jakarta Sans Variable', system-ui, sans-serif`, '--d-weight': String(weight), '--d-width': width, '--d-track': track, '--d-scale': String(scale),
    '--r-xs': r[0], '--r-s': r[1], '--r-m': r[2], '--r-l': r[3], '--r-cover': r[4], '--pill': r[5],
    '--veil': String(t.fade / 100), '--own-blur': `${t.blur}px`, '--own-x': `${t.x}%`, '--own-y': `${t.y}%`,
  };
}

/** Warna utama serta bagian paling terang & paling gelap dari titik-titik gambar (RGBA). */
export function sampleOf(px: ArrayLike<number>): Pick<OwnTheme, 'tint' | 'hi' | 'lo' | 'light'> {
  const all: { l: number; c: Rgb }[] = [];
  for (let i = 0; i + 3 < px.length; i += 4) { const c: Rgb = [px[i], px[i + 1], px[i + 2]]; all.push({ l: luminance(c), c }); }
  if (!all.length) return { tint: '#6f8fae', hi: '#ffffff', lo: '#000000', light: false };
  all.sort((a, b) => a.l - b.l);
  // Rata-rata seperduabelas teratas/terbawah: satu titik silau tidak ikut menentukan, langit yang terang iya.
  const n = Math.max(1, Math.round(all.length / 12)), mean = (list: typeof all) => rgbHex([0, 1, 2].map((k) => list.reduce((s, x) => s + x.c[k], 0) / list.length) as Rgb);
  return { tint: vividOf(px) ?? mean(all), hi: mean(all.slice(-n)), lo: mean(all.slice(0, n)), light: all[all.length >> 1].l > 0.42 };
}

export const OWN_DEFAULTS: Omit<OwnTheme, 'id' | 'name' | 'kind' | 'tint' | 'hi' | 'lo' | 'light'> = { x: 50, y: 50, fade: 45, clear: 35, blur: 0, accent: null, font: 'mona', corner: 'sedang' };

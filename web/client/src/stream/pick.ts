// Memilih server dan kualitas video (murni, tanpa DOM, supaya bisa diuji).
import type { VideoSource } from './api';

export const TIERS = [2160, 1440, 1080, 720, 480, 360, 240, 144];
export const heightOf = (q: string) => Number(q.match(/\d+/)?.[0]) || 0;
/** Video layar lebar 1920×804 tetap 1080p. */
export function tier(w: number, h: number): number {
  const n = w && w < h ? w : Math.max(h, (w * 9) / 16);
  return TIERS.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a));
}
export const isDirect = (s: VideoSource) => s.type !== 'embed';
export const has = (s: VideoSource, h: number) => heightOf(s.quality) === h || !!s.heights?.includes(h);
export const serverName = (s: VideoSource) => `${s.from ? `${s.from} · ` : ''}${s.label}`;

export interface Net { downlink?: number; effectiveType?: string; saveData?: boolean; screen: number; cap?: number }
/** Kualitas awal mode Otomatis: menurut sinyal, layar, dan pengalaman tersendat barusan (cap). */
export function autoTarget(n: Net): number {
  let t = 720;
  if (n.effectiveType === 'slow-2g' || n.effectiveType === '2g') t = 360;
  else if (n.effectiveType === '3g') t = 480;
  else if (n.downlink) t = n.downlink < 1.2 ? 360 : n.downlink < 2.5 ? 480 : n.downlink < 6 ? 720 : 1080;
  if (n.saveData) t = Math.min(t, 480);
  if (n.screen < 900) t = Math.min(t, 720);
  return n.cap ? Math.min(t, n.cap) : t;
}

/**
 * Urutan coba. [want] = pilihan pemakai (0 = otomatis, sekitar [target]). Server sumber ini dulu, lalu sumber lain;
 * di dalamnya yang terbukti jalan, yang kualitasnya cocok, dan (otomatis) yang bisa menyesuaikan sinyal sendiri.
 */
export function rankSources(list: VideoSource[], want: number, target: number): VideoSource[] {
  const goal = want || target;
  const far = (s: VideoSource) => {
    if (has(s, goal)) return 0;
    const h = heightOf(s.quality) || 720;
    return h <= goal ? goal - h : (h - goal) * 2 + 1000;
  };
  const score = (s: VideoSource) => [s.type === 'embed' ? 1 : 0, s.from ? 1 : 0, s.ok ? 0 : 1, !want && s.heights ? 0 : 1, far(s)];
  return list.map((s, i) => ({ s, i, k: score(s) })).sort((a, b) => {
    for (let j = 0; j < a.k.length; j++) if (a.k[j] !== b.k[j]) return a.k[j] - b.k[j];
    return a.i - b.i;
  }).map((x) => x.s);
}

/** Satu tingkat di bawah [cur]: server yang sama didahulukan, lalu yang paling dekat kualitasnya. */
export function lowerSource(list: VideoSource[], cur: VideoSource): VideoSource | undefined {
  const now = heightOf(cur.quality) || 720;
  return list.filter((s) => isDirect(s) && s.url !== cur.url && heightOf(s.quality) > 0 && heightOf(s.quality) < now)
    .sort((a, b) => Number(serverName(b) === serverName(cur)) - Number(serverName(a) === serverName(cur)) || heightOf(b.quality) - heightOf(a.quality))[0];
}

/** Kualitas yang bisa dipilih di menu, tertinggi dulu. */
export function qualitiesOf(list: VideoSource[], levels: number[]): number[] {
  const all = new Set(levels);
  for (const s of list) if (isDirect(s)) { for (const h of s.heights ?? []) all.add(h); if (heightOf(s.quality)) all.add(heightOf(s.quality)); }
  return [...all].sort((a, b) => b - a);
}

export interface ServerGroup { name: string; items: VideoSource[]; heights: number[] }
/** Menu server: satu baris per server, bukan satu baris per kualitas. */
export function serverGroups(list: VideoSource[]): ServerGroup[] {
  const m = new Map<string, VideoSource[]>();
  for (const s of list) if (isDirect(s)) m.set(serverName(s), [...(m.get(serverName(s)) ?? []), s]);
  return [...m].map(([name, items]) => ({ name, items, heights: qualitiesOf(items, []) }));
}

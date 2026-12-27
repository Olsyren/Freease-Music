// Tema: bukan cuma warna. Tiap tema mengganti latar, bahan permukaan, bentuk sudut, huruf judul, sampul,
// bilah posisi, dan navigasi (styles/themes.css). Berkas ini memilih mana yang berlaku.
import { useEffect, useState } from 'react';
import { ACCENT_COVER, ACCENT_THEME, ACCENTS, useSettings, type Settings, type ThemeId } from '../lib/settings';
import { looksLikeTv } from '../lib/remote';
import { art } from '../lib/api';
import { usePlayer } from '../player/player';
import { coverColor, fitAccent } from './color';

export type Mood = 'pagi' | 'siang' | 'sore' | 'malam';
export const THEMES: { id: ThemeId; name: string; line: string; bar: string; light?: boolean }[] = [
  { id: 'kaca', name: 'Kaca', line: 'Es bening di atas warna lagu yang sedang diputar', bar: '#071320' },
  { id: 'langit', name: 'Langit', line: 'Langit yang ikut jam: pagi, siang, senja, malam berbintang', bar: '#bfe0fb' },
  { id: 'galaksi', name: 'Galaksi', line: 'Nebula dan bintang; sampul jadi planet yang mengorbit', bar: '#05070f' },
  { id: 'nusantara', name: 'Nusantara', line: 'Batik kawung, cokelat sogan, dan garis emas', bar: '#1a100a' },
  { id: 'piringan', name: 'Piringan', line: 'Ruang dengar tahun 70-an dengan piringan hitam berputar', bar: '#ebe0cb', light: true },
  { id: 'hening', name: 'Hening', line: 'Hitam pekat tanpa hiasan, paling hemat baterai layar OLED', bar: '#000000' },
];
const SKY_BAR: Record<Mood, string> = { pagi: '#f7d9c4', siang: '#bfe0fb', sore: '#2b2247', malam: '#060d20' };

export function moodAt(hour: number): Mood {
  return hour >= 5 && hour < 9 ? 'pagi' : hour >= 9 && hour < 16 ? 'siang' : hour >= 16 && hour < 19 ? 'sore' : 'malam';
}
export const moodOf = (s: Pick<Settings, 'skyMood'>): Mood => (s.skyMood === 'auto' ? moodAt(new Date().getHours()) : s.skyMood);
export const isLight = (theme: ThemeId, mood: Mood) => theme === 'piringan' || (theme === 'langit' && (mood === 'pagi' || mood === 'siang'));

/** Tampilan yang sedang dipakai sebagai kode pendek untuk link berbagi: tema[-suasana][-aksen], mis. "langit-siang". */
export function lookCode(el: HTMLElement = document.documentElement): string {
  const theme = el.getAttribute('data-theme') ?? 'kaca', mood = theme === 'langit' ? el.getAttribute('data-mood') : null;
  const accent = el.style.getPropertyValue('--ca').trim().match(/^#([0-9a-f]{6})$/i)?.[1].toLowerCase();
  return [theme, mood, accent].filter(Boolean).join('-');
}

/** Tanpa kaca buram & animasi latar: TV dan HP bermemori kecil tersendat olehnya. */
export function liteOn(s: Pick<Settings, 'effects' | 'navMode'>): boolean {
  if (s.effects !== 'auto') return s.effects === 'lite';
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  return mem <= 2 || s.navMode === 'dpad' || (s.navMode === 'auto' && looksLikeTv());
}

/** Atribut & warna tema untuk sebuah elemen (akar halaman, atau pratinjau kecil di Pengaturan). */
export function themeAttrs(theme: ThemeId, mood: Mood) {
  return { 'data-theme': theme, 'data-mood': theme === 'langit' ? mood : undefined, 'data-scheme': isLight(theme, mood) ? 'light' : 'dark' } as const;
}

/** Warna sampul lagu yang sedang diputar (null = belum tahu, atau sampulnya hitam putih). */
export function useCoverColor(): string | null {
  const song = usePlayer((s) => s.queue[s.index]);
  const src = song ? art(song) : undefined;
  const [c, set] = useState<{ src?: string; hex: string | null }>({ hex: null });
  useEffect(() => {
    let live = true;
    if (src && /^https:/.test(src)) void coverColor(src).then((hex) => live && set({ src, hex }));
    else set({ hex: null });
    return () => { live = false; };
  }, [src]);
  return c.src === src ? c.hex : null;
}

export function useMood(): Mood {
  const pick = useSettings((s) => s.skyMood);
  const [now, setNow] = useState(() => moodAt(new Date().getHours()));
  useEffect(() => {
    const t = setInterval(() => setNow(moodAt(new Date().getHours())), 60_000);
    return () => clearInterval(t);
  }, []);
  return pick === 'auto' ? now : pick;
}

/** Memasang tema ke seluruh halaman. */
export function ThemeRoot() {
  const theme = useSettings((s) => s.theme);
  const accent = useSettings((s) => s.accent);
  const lite = useSettings(liteOn);
  const mood = useMood();
  const cover = useCoverColor();
  useEffect(() => {
    const el = document.documentElement;
    for (const [k, v] of Object.entries(themeAttrs(theme, mood))) if (v) el.setAttribute(k, v); else el.removeAttribute(k);
    const def = THEMES.find((t) => t.id === theme) ?? THEMES[0];
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'langit' ? SKY_BAR[mood] : def.bar);
  }, [theme, mood]);
  useEffect(() => { document.documentElement.classList.toggle('lite', lite); }, [lite]);
  useEffect(() => {
    const st = document.documentElement.style;
    const hex = accent === ACCENT_THEME ? null : accent === ACCENT_COVER ? cover : ACCENTS[accent]?.a ?? null;
    if (!hex) { st.removeProperty('--ca'); st.removeProperty('--on-a'); return; }
    const f = fitAccent(hex, isLight(theme, mood));
    st.setProperty('--ca', f.a);
    st.setProperty('--on-a', f.on);
  }, [accent, cover, theme, mood]);
  return null;
}

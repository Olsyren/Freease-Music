// Tema: bukan cuma warna. Tiap tema mengganti latar, bahan permukaan, bentuk sudut, huruf judul, sampul,
// bilah posisi, dan navigasi (styles/themes.css). Berkas ini memilih mana yang berlaku.
import { useEffect, useMemo, useState } from 'react';
import { ACCENT_COVER, ACCENT_THEME, ACCENTS, useSettings, type BuiltinTheme, type Mood, type OwnTheme, type Settings, type ThemeId, type ThemeRef } from '../lib/settings';
import { looksLikeTv } from '../lib/remote';
import { art } from '../lib/api';
import type { Song } from '../lib/types';
import { usePlayer } from '../player/player';
import { coverColor, fitAccent } from './color';
import { ownTokens } from './own';

export type { Mood };
export const THEMES: { id: BuiltinTheme; name: string; line: string; bar: string; light?: boolean }[] = [
  { id: 'kaca', name: 'Kaca', line: 'Es bening di atas warna lagu yang sedang diputar', bar: '#071320' },
  { id: 'langit', name: 'Langit', line: 'Langit yang ikut jam: pagi, siang, senja, malam berbintang', bar: '#bfe0fb' },
  { id: 'samudra', name: 'Samudra', line: 'Cahaya menembus laut dalam, gelembung, dan ubur-ubur', bar: '#052a33' },
  { id: 'kota', name: 'Kota Malam', line: 'Gedung-gedung Jakarta sehabis hujan, lampu neon menyala', bar: '#0d0a1c' },
  { id: 'galaksi', name: 'Galaksi', line: 'Nebula dan bintang; sampul jadi planet yang mengorbit', bar: '#05070f' },
  { id: 'rimba', name: 'Rimba', line: 'Hutan berkabut menjelang subuh dengan kunang-kunang', bar: '#0e2119' },
  { id: 'sakura', name: 'Sakura', line: 'Dahan berbunga di langit pagi, kelopaknya gugur pelan', bar: '#fbe6ea', light: true },
  { id: 'nusantara', name: 'Nusantara', line: 'Batik kawung, cokelat sogan, dan garis emas', bar: '#1a100a' },
  { id: 'piringan', name: 'Piringan', line: 'Ruang dengar tahun 70-an dengan piringan hitam berputar', bar: '#ebe0cb', light: true },
  { id: 'komik', name: 'Komik', line: 'Titik cetak, garis tebal, dan warna berani', bar: '#ffe169', light: true },
  { id: 'piksel', name: 'Piksel', line: 'Layar gim 8-bit: semuanya kotak, tanpa lengkungan', bar: '#141a35' },
  { id: 'hening', name: 'Hening', line: 'Hitam pekat tanpa hiasan, paling hemat baterai layar OLED', bar: '#000000' },
];
const SKY_BAR: Record<Mood, string> = { pagi: '#f7d9c4', siang: '#bfe0fb', sore: '#2b2247', malam: '#060d20' };
export const MOOD_NAMES: Record<Mood, string> = { pagi: 'Pagi', siang: 'Siang', sore: 'Senja', malam: 'Malam' };

export function moodAt(hour: number): Mood {
  return hour >= 5 && hour < 9 ? 'pagi' : hour >= 9 && hour < 16 ? 'siang' : hour >= 16 && hour < 19 ? 'sore' : 'malam';
}

/** Tampilan yang berlaku: tema, suasana Langit, dan rincian tema buatan sendiri. */
export interface Look { id: ThemeId; mood: Mood; own?: OwnTheme }
/** Pilihan → tampilannya; null = temanya sudah tidak ada (tema buatan sendiri yang dihapus). */
export function lookOf(ref: ThemeRef | string, owns: OwnTheme[], mood: Mood): Look | null {
  const own = ref.startsWith('own-') ? owns.find((o) => o.id === ref) : undefined;
  if (own) return { id: 'own', mood, own };
  const sky = /^langit-(pagi|siang|sore|malam)$/.exec(ref);
  if (sky) return { id: 'langit', mood: sky[1] as Mood };
  return THEMES.some((t) => t.id === ref) ? { id: ref as BuiltinTheme, mood } : null;
}
export const isLight = (l: Look) => (l.own ? l.own.light : l.id === 'langit' ? l.mood === 'pagi' || l.mood === 'siang' : !!THEMES.find((t) => t.id === l.id)?.light);
/** Nama tema seperti yang tertulis di layar. */
export function themeName(ref: ThemeRef, owns: OwnTheme[]): string {
  const l = lookOf(ref, owns, 'siang');
  return !l ? 'Kaca' : l.own ? l.own.name : `${THEMES.find((t) => t.id === l.id)!.name}${ref.startsWith('langit-') ? ` ${MOOD_NAMES[l.mood].toLowerCase()}` : ''}`;
}

/** Tampilan sebagai kode pendek untuk link berbagi: tema[-suasana][-aksen], mis. "langit-siang". Tema dari foto sendiri
 *  tidak ikut terkirim: kartunya bergaya Kaca dengan warna aksennya. */
export function lookCode(l: Look, accent?: string | null): string {
  const hex = (accent ?? (l.own && ownTokens(l.own)['--ca']) ?? '').trim().match(/^#([0-9a-f]{6})$/i)?.[1].toLowerCase();
  return [l.own ? 'kaca' : l.id, l.id === 'langit' ? l.mood : null, hex].filter(Boolean).join('-');
}
/** Kode tampilan untuk membagikan sebuah lagu: tema yang dipasangkan padanya, atau tema utama. */
export function shareLook(song: Pick<Song, 'id'>): string {
  const s = useSettings.getState(), mood = s.skyMood === 'auto' ? moodAt(new Date().getHours()) : s.skyMood, pair = s.songThemes[song.id];
  const look = (pair && lookOf(pair.ref, s.owns, mood)) || lookOf(s.theme, s.owns, mood) || { id: 'kaca' as const, mood };
  return lookCode(look, 'own' in look || s.accent === ACCENT_THEME ? null : document.documentElement.style.getPropertyValue('--ca') || null);
}

/** Tanpa kaca buram & animasi latar: TV dan HP bermemori kecil tersendat olehnya. */
export function liteOn(s: Pick<Settings, 'effects' | 'navMode'>): boolean {
  if (s.effects !== 'auto') return s.effects === 'lite';
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  return mem <= 2 || s.navMode === 'dpad' || (s.navMode === 'auto' && looksLikeTv());
}

/** Atribut & warna tema untuk sebuah elemen (akar halaman, atau pratinjau kecil di halaman Tema). */
export function themeAttrs(l: Look) {
  return { 'data-theme': l.id, 'data-mood': l.id === 'langit' ? l.mood : undefined, 'data-scheme': isLight(l) ? 'light' : 'dark' } as const;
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

export type ActiveLook = Look & { /** Dari pasangan lagu yang sedang diputar, bukan tema utama. */ paired?: boolean };
/** Tema yang sedang berlaku: pasangan lagunya kalau ada, selain itu tema utama. */
export function useLook(): ActiveLook {
  const main = useSettings((s) => s.theme);
  const owns = useSettings((s) => s.owns);
  const id = usePlayer((s) => s.queue[s.index]?.id);
  const pair = useSettings((s) => (id ? s.songThemes[id]?.ref : undefined));
  const mood = useMood();
  return useMemo(() => {
    const own = pair && lookOf(pair, owns, mood);
    return own ? { ...own, paired: true } : lookOf(main, owns, mood) ?? { id: 'kaca', mood };
  }, [main, owns, pair, mood]);
}

const OWN_CSS = 'freease-own-css';
/** Memasang tema ke seluruh halaman. */
export function ThemeRoot() {
  const accent = useSettings((s) => s.accent);
  const lite = useSettings(liteOn);
  const look = useLook();
  const cover = useCoverColor();
  useEffect(() => {
    const el = document.documentElement;
    for (const [k, v] of Object.entries(themeAttrs(look))) if (v) el.setAttribute(k, v); else el.removeAttribute(k);
    const vars = look.own ? ownTokens(look.own) : {};
    // Disimpan supaya halaman yang dimuat ulang langsung berwarna benar (dibaca index.html).
    if (look.own && !look.paired) localStorage.setItem(OWN_CSS, Object.entries(vars).map((e) => e.join(':')).join(';'));
    // Tema buatan sendiri membawa aksennya sendiri.
    const hex = look.own || accent === ACCENT_THEME ? null : accent === ACCENT_COVER ? cover : ACCENTS[accent]?.a ?? null;
    if (hex) { const f = fitAccent(hex, isLight(look)); vars['--ca'] = f.a; vars['--on-a'] = f.on; }
    for (const k of [...el.style].filter((k) => k.startsWith('--') && !(k in vars))) el.style.removeProperty(k);
    for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', look.own ? vars['--bg'] : look.id === 'langit' ? SKY_BAR[look.mood] : THEMES.find((t) => t.id === look.id)!.bar);
  }, [look, accent, cover]);
  useEffect(() => { document.documentElement.classList.toggle('lite', lite); }, [lite]);
  return null;
}

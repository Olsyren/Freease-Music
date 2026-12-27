// Pengaturan disimpan di localStorage (per perangkat/browser).
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type Mood = 'pagi' | 'siang' | 'sore' | 'malam';
export type BuiltinTheme = 'kaca' | 'langit' | 'galaksi' | 'nusantara' | 'piringan' | 'hening' | 'samudra' | 'kota' | 'sakura' | 'rimba' | 'piksel' | 'komik';
/** Isi `data-theme`; 'own' = tema buatan pengguna. */
export type ThemeId = BuiltinTheme | 'own';
/** Pilihan tema: bawaan, Langit dengan suasana tetap, atau buatan sendiri. */
export type ThemeRef = BuiltinTheme | `langit-${Mood}` | `own-${string}`;

/** Tema dari foto/video pengguna. Berkasnya di IndexedDB browser ini (lib/ownMedia), tidak pernah dikirim ke server. */
export interface OwnTheme {
  id: `own-${string}`;
  name: string;
  kind: 'foto' | 'video';
  /** Tulisan gelap di atas latar terang. */
  light: boolean;
  /** Bagian gambar yang ditampilkan kalau tidak muat, 0..100. */
  x: number; y: number;
  /** Transparansi latar, 0 = gambar penuh, 100 = tinggal warnanya. */
  fade: number;
  /** Transparansi kotak, menu, dan bilah pemutar, 0 = padat, 100 = bening. */
  clear: number;
  blur: number; // px
  /** null = diambil dari gambarnya (`tint`). */
  accent: string | null;
  font: OwnFont;
  corner: 'siku' | 'sedang' | 'bulat';
  /** Dari gambarnya: warna utama, dan bagian yang paling terang & paling gelap (untuk menjaga tulisannya terbaca). */
  tint: string; hi: string; lo: string;
}
export type OwnFont = 'mona' | 'redhat' | 'unbounded' | 'marcellus' | 'caprasimo' | 'josefin' | 'tilt' | 'kiwi' | 'young' | 'pixel' | 'shantell';
/** Lagu yang dipasangi tema sendiri. */
export interface SongTheme { ref: ThemeRef; title: string; artist: string; thumbnail?: string | null }

/** Warna aksen pilihan; -1 = bawaan tema, -2 = mengikuti sampul lagu. */
export const ACCENTS = [
  { name: 'Es', a: '#8FD3FF' },
  { name: 'Mint', a: '#5FE0B7' },
  { name: 'Kunyit', a: '#F2B93B' },
  { name: 'Terakota', a: '#EE7B52' },
  { name: 'Jambu', a: '#F5809B' },
  { name: 'Pucuk', a: '#A7D35A' },
  { name: 'Nila', a: '#8EA2FF' },
];
export const ACCENT_THEME = -1;
export const ACCENT_COVER = -2;

export interface Settings {
  theme: ThemeRef;
  owns: OwnTheme[];
  /** Tema per lagu, menurut id lagunya. */
  songThemes: Record<string, SongTheme>;
  /** Waktu untuk tema Langit; 'auto' = mengikuti jam. */
  skyMood: 'auto' | Mood;
  accent: number;
  /** Kaca buram & latar bergerak: 'auto' = penuh kecuali di TV dan HP bermemori kecil. */
  effects: 'auto' | 'full' | 'lite';
  /** Cuplikan video lagu sebagai latar layar pemutar. */
  momentBg: boolean;
  /** Cuplikannya mengalah di tema buatan sendiri dan di lagu yang dipasangi tema. */
  themeFirst: boolean;
  /** Gelembung lirik yang bisa digeser di atas semua halaman. */
  bubble: boolean;
  /** Letak lirik melayang (bagian dari ukuran layar); null = belum pernah digeser. */
  bubbleAt: { x: number; y: number } | null;
  /** Buka jendela mini sendiri saat Freease ditinggal (laptop; Android melarangnya). */
  autoMini: boolean;
  /** Android: jendela mini ikut terbuka saat lagu diputar, sebelum Freease ditinggal. */
  miniOnPlay: boolean;
  autoplay: boolean;
  eqEnabled: boolean;
  eqBands: number[]; // dB untuk 10 band
  bass: number; // 0..12 dB
  karaokeVocal: number; // 0..100 (% vokal asli yang tersisa)
  replyVoice: 'dev' | 'tts' | 'off';
  wakeWord: boolean;
  showLyricsCard: boolean;
  /** Sumber pencarian: YouTube Music (lagu, artis, album) atau YouTube biasa (semua video, kanal). */
  searchSource: 'music' | 'youtube' | 'audius';
  /** Subtitle video: '' = mati, 'id' = Indonesia (diterjemahkan bila perlu), 'orig' = bahasa asli. */
  subtitleLang: '' | 'id' | 'orig';
  subtitleSize: number; // 80..160 (%)
  /** Lanjutkan video/lagu panjang dari posisi terakhir. */
  resumeLong: boolean;
  /** Tampilkan terjemahan Indonesia di bawah tiap baris lirik. */
  lyricsTranslate: boolean;
  /** Tampilkan video (bukan hanya audio) untuk lagu YouTube. */
  videoMode: boolean;
  /** Tinggi video maksimal; 0 = otomatis sesuai layar & koneksi. */
  videoQuality: number;
  /** Saat YouTube menolak server: tanya dulu, pakai pemutar resmi YouTube (bisa ada iklan), atau lewati lagunya. */
  ytPlayer: 'ask' | 'on' | 'off';
  /** 'high' = audio terbaik (±130–160 kbps opus), 'low' = hemat data (±50 kbps). */
  audioQuality: 'high' | 'low';
  /** Baris lirik tampil di notifikasi media & layar kunci (menggantikan nama artis). */
  lyricsInNotification: boolean;
  /** Cara memilih di layar: 'auto' (tombol arah di TV), 'pointer' (sentuh/mouse/kursor), 'dpad' (tombol arah remote). */
  navMode: 'auto' | 'pointer' | 'dpad';
  /** Suara naik/turun halus saat putar & jeda. */
  fadePlayPause: boolean;
  /** Pakai mutu hemat otomatis selama memakai kuota seluler (Chrome Android memberi tahu jenis jaringannya). */
  saverOnCellular: boolean;
  downloadWifiOnly: boolean;
  /** Antrean & lagu terakhir ditampilkan lagi saat dibuka. */
  resumeQueue: boolean;
  /** Latar layar pemutar mengikuti warna sampul. */
  dynamicColor: boolean;
  /** Cara baca huruf latin di bawah lirik Korea & Jepang. */
  romanizeLyrics: boolean;
  set: (p: Partial<Settings>) => void;
}

export const EQ_FREQS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
export const EQ_PRESETS: Record<string, number[]> = {
  Datar: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  'Bass kuat': [6, 5, 4, 2, 0, 0, 0, 0, 0, 0],
  Pop: [-1, 1, 3, 4, 3, 0, -1, -1, 0, 1],
  Rock: [4, 3, 1, -1, -2, 0, 2, 3, 4, 4],
  Vokal: [-2, -2, -1, 1, 3, 4, 3, 1, 0, -1],
  Akustik: [3, 2, 1, 0, 1, 1, 2, 3, 2, 1],
  Dangdut: [4, 4, 2, 0, -1, 1, 3, 3, 2, 1],
  'Malam (pelan)': [2, 1, 0, -1, -2, -2, -1, -2, -3, -4],
};

/** Pengaturan versi 2 (cuma warna + AMOLED) → tema. */
export function upgradeSettings(old: Record<string, unknown> | null | undefined): Record<string, unknown> {
  const { amoled, accent, ...rest } = old ?? {};
  // Aurora (bawaan lama) menjadi warna bawaan tema; yang lain dipetakan ke warna terdekat.
  const near = [ACCENT_THEME, 1, 3, 0, 5, 4];
  return { ...rest, theme: rest.theme ?? (amoled ? 'hening' : 'kaca'), accent: typeof accent === 'number' ? near[accent] ?? ACCENT_THEME : ACCENT_THEME };
}

export const useSettings = create<Settings>()(
  persist(
    (set) => ({
      theme: 'kaca',
      owns: [],
      songThemes: {},
      skyMood: 'auto',
      accent: ACCENT_THEME,
      effects: 'auto',
      momentBg: true,
      themeFirst: true,
      bubble: false,
      bubbleAt: null,
      autoMini: true,
      miniOnPlay: false,
      autoplay: true,
      eqEnabled: false,
      eqBands: EQ_PRESETS.Datar,
      bass: 0,
      karaokeVocal: 0,
      replyVoice: 'dev',
      wakeWord: false,
      showLyricsCard: true,
      lyricsInNotification: false,
      searchSource: 'music',
      subtitleLang: '',
      subtitleSize: 100,
      resumeLong: true,
      lyricsTranslate: false,
      videoMode: false,
      videoQuality: 0,
      ytPlayer: 'ask',
      audioQuality: 'high',
      navMode: 'auto',
      fadePlayPause: true,
      saverOnCellular: false,
      downloadWifiOnly: false,
      resumeQueue: true,
      dynamicColor: true,
      romanizeLyrics: true,
      set: (p) => set(p),
    }),
    { name: 'freease-settings', version: 3, migrate: (old) => upgradeSettings(old as Record<string, unknown>) as unknown as Settings },
  ),
);

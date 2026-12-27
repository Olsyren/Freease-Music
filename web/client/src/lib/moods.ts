// Suasana di Beranda & Cari. `hue` warna, `energy` 0 (tenang) sampai 1 (menghentak): menentukan bentuk garis anginnya.
export const MOODS = [
  { title: 'Pop Indonesia', query: 'lagu pop indonesia terbaru', hue: 12, energy: 0.62 },
  { title: 'Galau', query: 'lagu galau indonesia', hue: 222, energy: 0.26 },
  { title: 'Santai', query: 'lagu santai indonesia chill akustik', hue: 156, energy: 0.22 },
  { title: 'Lo-fi', query: 'lofi hip hop beats', hue: 34, energy: 0.18 },
  { title: 'Workout', query: 'lagu semangat workout', hue: 356, energy: 0.96 },
  { title: 'Fokus', query: 'lagu fokus belajar lofi instrumental', hue: 200, energy: 0.14 },
  { title: 'Tidur', query: 'musik tidur relaksasi tenang', hue: 236, energy: 0.06 },
  { title: 'K-Pop', query: 'kpop hits', hue: 326, energy: 0.78 },
  { title: 'Dangdut', query: 'dangdut koplo terbaru', hue: 24, energy: 0.84 },
  { title: 'Rock', query: 'rock indonesia legendaris', hue: 4, energy: 0.9 },
  { title: 'Jazz', query: 'jazz playlist', hue: 190, energy: 0.42 },
  { title: 'Hip-Hop', query: 'hip hop hits', hue: 46, energy: 0.7 },
  { title: 'Indie', query: 'indie indonesia', hue: 170, energy: 0.48 },
  { title: 'Religi', query: 'lagu religi islami', hue: 142, energy: 0.24 },
  { title: '90-an & 2000-an', query: 'lagu indonesia 2000an', hue: 300, energy: 0.56 },
  { title: 'EDM', query: 'edm hits', hue: 182, energy: 1 },
  { title: 'Anime', query: 'anime songs opening', hue: 342, energy: 0.88 },
  { title: 'Romantis', query: 'lagu romantis indonesia', hue: 350, energy: 0.36 },
];

export function greeting() {
  const h = new Date().getHours();
  if (h < 4) return 'Selamat malam';
  if (h < 11) return 'Selamat pagi';
  if (h < 15) return 'Selamat siang';
  if (h < 19) return 'Selamat sore';
  return 'Selamat malam';
}

// Lirik di luar halaman Freease:
//  - Jendela mini: jendela Picture-in-Picture yang tetap tampil di atas aplikasi lain saat browser ditinggal
//    (Chrome/Edge di HP & komputer). Sampul & liriknya digambar ke <canvas>, lalu canvas itu diputar sebagai video.
//  - Lirik di notifikasi & layar kunci: baris yang sedang dinyanyikan dikirim lewat Media Session.
// Keduanya tidak butuh izin khusus dari browser.
import { create } from 'zustand';
import { lineAt, loadLyrics, lyricsOffset, parseLrc, type LrcLine } from '../lib/lyrics';
import { art } from '../lib/api';
import { useSettings } from '../lib/settings';
import { toast } from '../lib/toast';
import { currentSong, pause, position, resume, setMediaLine, usePlayer } from './player';

export const useLiveLyrics = create<{ floating: boolean }>(() => ({ floating: false }));

let songId: string | null = null;
let lines: LrcLine[] = [];
let plain = false;
let lastSentLine: string | null = null;
let timer = 0;

async function prepare() {
  const s = currentSong();
  if (!s || s.id === songId) return;
  songId = s.id;
  lines = [];
  plain = false;
  try {
    const l = await loadLyrics(s);
    if (songId !== s.id) return;
    lines = l?.synced ? parseLrc(l.synced) : [];
    plain = !lines.length && !!l?.plain;
  } catch { /* tanpa lirik */ }
}

function textOf(i: number): string {
  const t = lines[i]?.text;
  return t && t !== '♪' ? t : '';
}

function tick() {
  void prepare();
  const idx = lineAt(lines, position() - (songId ? lyricsOffset(songId) : 0));
  if (useSettings.getState().lyricsInNotification) {
    const line = idx >= 0 ? textOf(idx) || null : null;
    if (line !== lastSentLine) { lastSentLine = line; setMediaLine(line); }
  }
  if (useLiveLyrics.getState().floating) draw(idx);
}

function syncTimer() {
  const need = useSettings.getState().lyricsInNotification || useLiveLyrics.getState().floating;
  if (need && !timer) timer = window.setInterval(tick, 250);
  if (!need && timer) { clearInterval(timer); timer = 0; }
}

useSettings.subscribe((s, p) => {
  if (s.lyricsInNotification === p.lyricsInNotification) return;
  if (!s.lyricsInNotification && lastSentLine !== null) { lastSentLine = null; setMediaLine(null); }
  syncTimer();
});
useLiveLyrics.subscribe(syncTimer);
usePlayer.subscribe((s, p) => {
  if (s.index !== p.index || s.queue !== p.queue) { lastSentLine = null; }
});
syncTimer();

// ---------------------------------------------------------------- jendela mini (PiP)
const W = 640, H = 360;
let canvas: HTMLCanvasElement | null = null;
let video: HTMLVideoElement | null = null;
let cover: { src: string; img: HTMLImageElement | null } = { src: '', img: null };
/** Jendelanya terbuka karena Freease ditinggal, jadi tertutup lagi saat pengguna kembali. */
let selfOpened = false;

/** Di Android, permintaan sesudah Freease ditinggal ditahan sistem, lalu muncul sebagai jendela kosong saat pengguna kembali. */
export const onAndroid = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);

export function floatingSupported(): boolean {
  return typeof document !== 'undefined' && 'pictureInPictureEnabled' in document && document.pictureInPictureEnabled
    && typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype;
}

function setUp() {
  if (canvas) return;
  canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.srcObject = canvas.captureStream(10);
  // Tombol putar/jeda di jendela mini mengendalikan lagu, bukan video gambarnya.
  video.addEventListener('pause', () => {
    if (document.pictureInPictureElement !== video) return;
    if (usePlayer.getState().playing) pause(); else resume();
    void video!.play();
  });
  video.addEventListener('leavepictureinpicture', () => useLiveLyrics.setState({ floating: false }));
}

async function openMini(self = false): Promise<void> {
  setUp();
  selfOpened = self;
  useLiveLyrics.setState({ floating: true });
  draw(lineAt(lines, position() - (songId ? lyricsOffset(songId) : 0)));
  await video!.play();
  await video!.requestPictureInPicture();
  if (self && !selfOpened) await closeMini(); // pengguna keburu kembali
}

async function closeMini() {
  selfOpened = false;
  useLiveLyrics.setState({ floating: false });
  if (video && document.pictureInPictureElement === video) await document.exitPictureInPicture().catch(() => {});
}

/** Harus dipanggil dari ketukan pengguna (aturan browser untuk PiP). */
export async function toggleMiniWindow() {
  if (useLiveLyrics.getState().floating) return closeMini();
  if (!floatingSupported()) {
    toast('Browser ini belum mendukung jendela mini. Musiknya tetap jalan di latar belakang, dan liriknya bisa tampil di notifikasi (Pengaturan).');
    return;
  }
  if (!currentSong()) { toast('Putar lagu dulu'); return; }
  try {
    await openMini();
    toast('Jendela mini terbuka. Browsernya boleh ditinggal, lagunya tetap di sana');
  } catch (e) {
    useLiveLyrics.setState({ floating: false });
    toast('Jendela mini tidak bisa dibuka di browser ini');
    console.warn(e);
  }
}

/**
 * Terbuka tanpa tombolnya ditekan. Browser cuma mengizinkannya di dua keadaan: ia yang memintanya
 * (tindakan media "enterpictureinpicture"), atau layarnya baru saja disentuh. Selain itu ditolak diam-diam.
 */
function autoMini(self: boolean, asked = false) {
  if (!usePlayer.getState().playing || !floatingSupported() || document.pictureInPictureElement || useLiveLyrics.getState().floating) return;
  if (!asked && !(navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation?.isActive) return;
  openMini(self).catch(() => useLiveLyrics.setState({ floating: false }));
}
if (onAndroid) {
  usePlayer.subscribe((s, p) => { if (s.playing && !p.playing && !document.hidden && useSettings.getState().miniOnPlay) autoMini(false); });
} else if (typeof document !== 'undefined') {
  const left = (asked: boolean) => { if (useSettings.getState().autoMini) autoMini(true, asked); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) left(false); else if (selfOpened) void closeMini(); });
  try { navigator.mediaSession?.setActionHandler('enterpictureinpicture' as MediaSessionAction, () => left(true)); } catch { /* belum dikenal browser ini */ }
}

function wrap(g: CanvasRenderingContext2D, text: string, max: number): string[] {
  const out: string[] = [];
  let cur = '';
  for (const w of text.split(/\s+/)) {
    const t = cur ? `${cur} ${w}` : w;
    if (g.measureText(t).width > max && cur) { out.push(cur); cur = w; } else cur = t;
  }
  if (cur) out.push(cur);
  return out;
}
function clip(g: CanvasRenderingContext2D, text: string, max: number): string {
  if (g.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && g.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

/** Sampul untuk jendela mini. Server gambarnya mengizinkan dibaca kanvas (CORS). */
function coverOf(src: string | undefined): HTMLImageElement | null {
  if (!src) return null;
  if (cover.src !== src) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => { if (cover.src === src) cover = { src, img }; };
    cover = { src, img: null };
    img.src = src;
  }
  return cover.img;
}
function fill(g: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const k = Math.max(w / img.width, h / img.height), sw = w / k, sh = h / k;
  g.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}

const FONT = '"Plus Jakarta Sans Variable", system-ui, sans-serif';
function draw(idx: number) {
  if (!canvas) return;
  const g = canvas.getContext('2d')!;
  const s = currentSong();
  const img = coverOf(s ? art(s) : undefined);
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--a').trim() || '#9bd8ff';
  g.fillStyle = '#0b0f15';
  g.fillRect(0, 0, W, H);
  if (img) {
    g.save();
    if ('filter' in g) g.filter = 'blur(26px) saturate(1.4)';
    fill(g, img, -40, -40, W + 80, H + 80);
    g.restore();
  }
  g.fillStyle = img ? 'rgba(6,9,14,.62)' : 'rgba(0,0,0,0)';
  g.fillRect(0, 0, W, H);

  // Kepala: sampul kecil, judul, artis.
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  if (img) {
    g.save();
    g.beginPath(); if (g.roundRect) g.roundRect(28, 26, 72, 72, 12); else g.rect(28, 26, 72, 72);
    g.clip();
    fill(g, img, 28, 26, 72, 72);
    g.restore();
  }
  const tx = img ? 118 : 30;
  g.fillStyle = '#fff';
  g.font = `700 25px ${FONT}`;
  g.fillText(clip(g, s?.title || 'Freease', W - tx - 30), tx, 57);
  g.fillStyle = 'rgba(255,255,255,.72)';
  g.font = `500 20px ${FONT}`;
  g.fillText(clip(g, s?.artist || '', W - tx - 30), tx, 87);

  let main = '', after = '';
  if (s && lines.length) { main = idx < 0 ? '• • •' : textOf(idx) || '• • •'; after = textOf(idx + 1); }
  else if (s) main = plain ? 'Lirik lagu ini tidak berwaktu' : 'Tanpa lirik';
  const quiet = !lines.length;
  g.fillStyle = quiet ? 'rgba(255,255,255,.6)' : '#fff';
  g.font = `800 ${quiet ? 28 : 40}px ${FONT}`;
  const rows = wrap(g, main, W - 58).slice(0, 3);
  const top = 172 + (rows.length === 1 ? 26 : 0);
  rows.forEach((r, i) => g.fillText(clip(g, r, W - 56), 28, top + i * 48));
  if (after && rows.length < 3) {
    g.fillStyle = 'rgba(255,255,255,.6)';
    g.font = `600 24px ${FONT}`;
    g.fillText(clip(g, after, W - 56), 28, top + rows.length * 48 + 6);
  }

  const d = usePlayer.getState().duration;
  g.fillStyle = 'rgba(255,255,255,.22)';
  g.fillRect(0, H - 6, W, 6);
  g.fillStyle = accent;
  g.fillRect(0, H - 6, W * (d > 0 ? Math.min(1, position() / d) : 0), 6);
}

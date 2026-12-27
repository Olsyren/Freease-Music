// Begitu sebuah lagu habis, Chrome Android melepas sesi suaranya. Sejak Android 17, suara baru yang dimulai selagi layar
// mati ditolak diam-diam, jadi lagu berikutnya bisu. Nada 40 Hz yang tidak terdengar menemani lagunya supaya sesi itu
// tidak pernah putus; ia berhenti saat dijeda.
import { onAndroid } from './liveLyrics';
import { usePlayer } from './player';

const RATE = 8000, SEC = 30; // Chrome menganggap suara di bawah 5 detik sekadar bunyi pemberitahuan
/** WAV 16 bit, sekitar -57 dB: di bawah pendengaran, tapi tidak dianggap hening oleh browser. */
export function hum(): ArrayBuffer {
  const n = RATE * SEC, buf = new ArrayBuffer(44 + n * 2), d = new DataView(buf);
  const text = (p: number, s: string) => [...s].forEach((c, i) => d.setUint8(p + i, c.charCodeAt(0)));
  text(0, 'RIFF'); d.setUint32(4, 36 + n * 2, true); text(8, 'WAVEfmt '); d.setUint32(16, 16, true);
  d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, RATE, true); d.setUint32(28, RATE * 2, true);
  d.setUint16(32, 2, true); d.setUint16(34, 16, true); text(36, 'data'); d.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) d.setInt16(44 + i * 2, Math.round(45 * Math.sin((2 * Math.PI * 40 * i) / RATE)), true);
  return buf;
}

let el: HTMLAudioElement | null = null;
function sync() {
  const { playing, mode } = usePlayer.getState();
  const want = playing && mode !== 'official';
  if (want && !el) { el = new Audio(URL.createObjectURL(new Blob([hum()], { type: 'audio/wav' }))); el.loop = true; }
  if (!el || want !== el.paused) return;
  if (want) void el.play().catch(() => { /* belum diizinkan browser: dicoba lagi saat lagunya mulai */ });
  else el.pause();
}
if (onAndroid) usePlayer.subscribe(sync);

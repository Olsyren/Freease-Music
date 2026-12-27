// Mesin pemutar Freease Web: satu <audio> (lewat server / unduhan / berkas lokal) dengan grafik Web Audio
// (EQ, bass, karaoke) yang dibuat hanya kalau dipakai. Gambar video selalu di elemen terpisah (video.ts).
import { create } from 'zustand';
import { api, ApiError, art } from '../lib/api';
import * as db from '../lib/db';
import { EQ_FREQS, useSettings } from '../lib/settings';
import { toast } from '../lib/toast';
import { isAudius, isLocalFile, type Song } from '../lib/types';
import { buildKaraoke, type KaraokeGraph } from './karaoke';
import { officialPlayer } from './resmi';

export type Repeat = 'off' | 'all' | 'one';
// official = pemutar resmi YouTube (lihat resmi.ts); selain itu semuanya berkas mentah tanpa iklan.
export type Mode = 'stream' | 'file' | 'offline' | 'official' | null;

export interface PlayerState {
  queue: Song[];
  index: number;
  from: string;
  playing: boolean;
  buffering: boolean;
  duration: number;
  mode: Mode;
  shuffle: boolean;
  repeat: Repeat;
  volume: number;
  speed: number;
  keepPitch: boolean;
  karaoke: boolean;
  /** Sedang menunggu untuk mencoba lagu yang sama lagi (null = tidak menunggu). */
  waiting: { why: WaitWhy; until: number } | null;
  sleepAt: number | null;
  sleepEndOfSong: boolean;
  /** Naik setiap kali lagu dimuat; penanda "lagu berganti" untuk video, subtitle, dan SponsorBlock. */
  loadSeq: number;
  /** Naik setiap kali sumber suara dipasang (sesudah loadSeq, begitu jenis sumbernya diketahui). */
  srcSeq: number;
}
/** ask = menunggu jawaban soal pemutar resmi; blocked = YouTube membatasi server; busy = server ramai; network = internet putus; error = gangguan lain. */
export type WaitWhy = 'ask' | 'blocked' | 'busy' | 'network' | 'error';

export const usePlayer = create<PlayerState>(() => ({
  queue: [],
  index: -1,
  from: '',
  playing: false,
  buffering: false,
  duration: 0,
  mode: null,
  shuffle: false,
  repeat: 'off',
  volume: Number(localStorage.getItem('freease-volume') ?? 1),
  speed: 1,
  keepPitch: true,
  karaoke: false,
  waiting: null,
  sleepAt: null,
  sleepEndOfSong: false,
  loadSeq: 0,
  srcSeq: 0,
}));

const set = usePlayer.setState;
const get = usePlayer.getState;
export const currentSong = () => {
  const s = get();
  return s.queue[s.index] ?? null;
};

// ---------------------------------------------------------------- elemen & grafik audio
// <audio>, bukan <video>: browser HP menjeda <video> begitu aplikasinya ditinggal atau layar dimatikan.
export const media: HTMLAudioElement = document.createElement('audio');
media.preload = 'auto';
media.className = 'media-el';
document.body.appendChild(media);
/** Wadah gambar video, tetap di <body> (lihat VideoSlot). */
export const videoHost: HTMLDivElement = document.createElement('div');
videoHost.className = 'video-host';
document.body.appendChild(videoHost);
// Safari iPhone: perlakukan sebagai pemutar musik (tetap bunyi di latar belakang dan saat mode senyap).
try { (navigator as Navigator & { audioSession?: { type: string } }).audioSession!.type = 'playback'; } catch { /* browser lain */ }

/** Berkas yang dibuka dari perangkat (id "file:…") → File. */
const localFiles = new Map<string, File>();
let objectUrl: string | null = null;
/** Alamat berkas video dari perangkat yang sedang diputar, untuk ditampilkan gambarnya. */
export const localVideoUrl = () => (localVideo ? objectUrl : null);
let localVideo = false;

let ctx: AudioContext | null = null;
let eqNodes: BiquadFilterNode[] = [];
let bassNode: BiquadFilterNode | null = null;
let master: GainNode | null = null;
let normal: GainNode | null = null; // jalur stereo biasa
let karaokeOut: GainNode | null = null; // jalur tanpa vokal
let vocalBack: GainNode | null = null; // sebagian vokal asli dikembalikan
let karaoke: KaraokeGraph | null = null;
let balanceTimer = 0;
let monoWarned = '';

/** Dibangun saat pemutaran pertama (butuh gestur pengguna). */
function ensureGraph() {
  if (ctx) return;
  try {
    ctx = new AudioContext();
    // Panggilan masuk / layar mati bisa menghentikan Web Audio; nyalakan lagi begitu diizinkan.
    ctx.addEventListener('statechange', wakeAudio);
    const src = ctx.createMediaElementSource(media);
    master = ctx.createGain();
    bassNode = ctx.createBiquadFilter();
    bassNode.type = 'lowshelf';
    bassNode.frequency.value = 110;
    eqNodes = EQ_FREQS.map((f, i) => {
      const n = ctx!.createBiquadFilter();
      n.type = i === 0 ? 'lowshelf' : i === EQ_FREQS.length - 1 ? 'highshelf' : 'peaking';
      n.frequency.value = f;
      n.Q.value = 1.1;
      return n;
    });
    // Rantai: [jalur biasa | jalur karaoke] → EQ → bass → master → speaker
    let chain: AudioNode = eqNodes[0];
    for (let i = 1; i < eqNodes.length; i++) { chain.connect(eqNodes[i]); chain = eqNodes[i]; }
    chain.connect(bassNode);
    bassNode.connect(master);
    master.connect(ctx.destination);

    normal = ctx.createGain();
    src.connect(normal);
    normal.connect(eqNodes[0]);

    // Karaoke cepat (tanpa AI) — lihat karaoke.ts.
    karaoke = buildKaraoke(ctx, src);
    karaokeOut = ctx.createGain();
    karaoke.out.connect(karaokeOut);
    karaokeOut.connect(eqNodes[0]);
    vocalBack = ctx.createGain();
    karaoke.mid.connect(vocalBack);
    vocalBack.connect(eqNodes[0]);
    applyAudioSettings();
  } catch (e) {
    console.warn('Web Audio tidak tersedia', e);
    ctx = null;
  }
}

function wakeAudio() {
  if (ctx && ctx.state !== 'running' && ctx.state !== 'closed' && get().playing) void ctx.resume().catch(() => {});
}

/** Terapkan EQ, bass, dan karaoke dari pengaturan & status pemutar. */
export function applyAudioSettings() {
  if (!ctx || !normal || !karaokeOut || !vocalBack || !bassNode || !master) return;
  const s = useSettings.getState();
  const t = ctx.currentTime;
  eqNodes.forEach((n, i) => n.gain.setTargetAtTime(s.eqEnabled ? s.eqBands[i] ?? 0 : 0, t, 0.05));
  bassNode.gain.setTargetAtTime(s.eqEnabled ? s.bass : 0, t, 0.05);
  // Ruang kepala supaya EQ/bass yang dinaikkan tidak pecah.
  const boost = s.eqEnabled ? Math.max(0, s.bass, ...s.eqBands) : 0;
  master.gain.setTargetAtTime(Math.pow(10, -Math.min(boost, 12) * 0.6 / 20), t, 0.05);
  const k = get().karaoke;
  normal.gain.setTargetAtTime(k ? 0 : 1, t, 0.05);
  karaokeOut.gain.setTargetAtTime(k ? 1 : 0, t, 0.05);
  vocalBack.gain.setTargetAtTime(k ? s.karaokeVocal / 100 : 0, t, 0.05);
  clearInterval(balanceTimer);
  if (k) {
    balanceTimer = window.setInterval(() => {
      if (!karaoke || !get().playing) return;
      const ratio = karaoke.balance();
      const id = currentSong()?.id ?? '';
      if (ratio < 0.12 && media.currentTime > 3 && monoWarned !== id) {
        monoWarned = id;
        toast('Lagu ini dicampur hampir mono: vokal dikurangi, tapi tidak bisa hilang total');
      }
    }, 500);
  }
}
useSettings.subscribe((s) => {
  if (s.eqEnabled && !ctx && currentSong()) ensureGraph();
  applyAudioSettings();
});

// ---------------------------------------------------------------- posisi
/** Posisi yang dituju begitu lagu siap (lanjut sesudah gangguan, atau antrean yang dipulihkan). */
let pendingSeek = 0;
/** Antrean dipulihkan tapi lagunya belum diambil dari server; diambil saat tombol putar ditekan. */
let lazy = false;
export function position(): number {
  return pendingSeek || media.currentTime || 0;
}
export function seek(sec: number) {
  const t = Math.max(0, sec);
  if (lazy) { pendingSeek = t; return; }
  pendingSeek = 0;
  media.currentTime = t;
  updatePositionState();
}

// ---------------------------------------------------------------- waktu dengar & riwayat
let listenedMs = 0;
let tracked: Song | null = null;
let lastTick = 0;
setInterval(() => {
  const s = get();
  const now = Date.now();
  if (s.playing && !s.buffering && lastTick) listenedMs += now - lastTick;
  lastTick = s.playing ? now : 0;
  checkSleep();
  if (!s.playing) return;
  updatePositionState();
  watchStall();
  prepareAhead();
}, 1000);

function flushListening() {
  const s = tracked;
  const ms = listenedMs;
  listenedMs = 0;
  if (s && ms >= 15_000 && !isLocalFile(s.id)) db.recordPlay(s, ms).catch(() => {});
}

// ---------------------------------------------------------------- memuat lagu
let loadToken = 0;

async function loadCurrent(startAt = 0): Promise<void> {
  const s = currentSong();
  const token = ++loadToken;
  lazy = false;
  endWait();
  clearInterval(rampTimer);
  ramp = 1;
  pausing = false;
  recovering = false;
  tries = bad = 0;
  failedAt = -1;
  pendingSeek = startAt;
  flushListening();
  tracked = s;
  official.stop();
  const ready = takeAhead(s);
  if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; }
  localVideo = false;
  if (!s) { media.removeAttribute('src'); media.load(); set({ playing: false, buffering: false, mode: null }); return; }
  // playing = niat memutar: tombolnya langsung jadi Jeda, dan bisa ditekan walau lagunya masih dimuat.
  set({ duration: s.duration || 0, buffering: true, playing: true, loadSeq: get().loadSeq + 1 });
  updateMediaSession(s);
  if (!isLocalFile(s.id)) db.touchSong(s).catch(() => {});

  // 1. Berkas dari perangkat
  const file = localFiles.get(s.id);
  if (file) { localVideo = isVideoFile(file); return startMedia(URL.createObjectURL(file), 'file', true); }
  // 2. Sudah disiapkan sebelum lagu tadi habis: langsung bunyi, tanpa menunggu jaringan
  if (ready) return startMedia(URL.createObjectURL(ready), 'stream', true);
  // 3. Unduhan offline
  const dl = await db.getDownload(s.id).catch(() => undefined);
  if (token !== loadToken) return;
  if (dl) return startMedia(URL.createObjectURL(dl.blob), 'offline', true);
  // 4. Lewat server (file mentah dari YouTube, tanpa iklan)
  if (isLocalFile(s.id)) { toast('Berkas ini perlu dibuka lagi dari perangkat'); return next(true); }
  startMedia(api.streamUrl(s, lowQuality()), 'stream', false);
}

const official = officialPlayer(media, videoHost, (msg) => failAndSkip(msg), () => toast('Ketuk videonya untuk mulai memutar'));
/** Putar lewat pemutar resmi YouTube, di browser pengguna sendiri. */
function startOfficial(s: Song) {
  const at = position();
  endWait();
  recovering = false;
  if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; }
  media.removeAttribute('src');
  media.load();
  media.dataset.song = s.id;
  pendingSeek = 0;
  official.start(s.id, at);
  set({ mode: 'official', srcSeq: get().srcSeq + 1, buffering: true });
  applySpeed();
  applyVolume();
}

const isVideoFile = (f: File) => /^video\//.test(f.type) || /\.(mp4|mkv|mov|webm|3gp|m4v)$/i.test(f.name);
type Connection = { type?: string; saveData?: boolean };
const connection = () => (navigator as Navigator & { connection?: Connection }).connection;
export const onCellular = () => connection()?.type === 'cellular';
/** Mutu hemat: dipilih pengguna, atau otomatis selama memakai kuota seluler. */
function lowQuality() {
  const s = useSettings.getState();
  return s.audioQuality === 'low' || (s.saverOnCellular && onCellular());
}

function startMedia(url: string, mode: Mode, isObject: boolean) {
  if (isObject) objectUrl = url;
  media.dataset.song = currentSong()?.id ?? '';
  media.src = url;
  set({ mode, srcSeq: get().srcSeq + 1 });
  applySpeed();
  applyVolume();
  stallAt = { t: -1, since: Date.now() };
  if (get().playing) resume();
}

// ---------------------------------------------------------------- siapkan lagu berikutnya lebih dulu
// Saat layar mati, jeda hening beberapa detik di antara dua lagu cukup bagi HP untuk menidurkan browser. Jadi
// lagu berikutnya sudah diunduh ke memori sebelum yang sekarang habis.
interface Ahead { id: string; song: Song; low: boolean; ac: AbortController; blob: Blob | null; busy: boolean; fails: number; retryAt: number }
let ahead: Ahead | null = null;
let warmed = '';
const AHEAD_MAX_SEC = 15 * 60;
const AHEAD_MAX_BYTES = 30 * 1024 * 1024;

function takeAhead(s: Song | null): Blob | null {
  const a = ahead;
  if (!a) return null;
  ahead = null;
  if (s && a.id === s.id && a.blob && a.low === lowQuality()) return a.blob;
  a.ac.abort();
  return null;
}
/** Lagu yang akan diputar sesudah ini, dengan aturan yang sama seperti next(). */
function upcoming(): Song | null {
  const s = get();
  if (s.repeat === 'one' || s.sleepEndOfSong) return null;
  const ok = db.skipFilterNow() ?? (() => true);
  const fits = (x: Song) => isLocalFile(x.id) || ok(x.id);
  return s.queue.find((x, k) => k > s.index && fits(x)) ?? (s.repeat === 'all' ? s.queue.find(fits) ?? null : null);
}
function prepareAhead() {
  const s = get();
  if (s.waiting || media.paused || !s.duration) return;
  const n = upcoming();
  if (!n || isLocalFile(n.id) || n.id === currentSong()?.id) return;
  const t = media.currentTime, left = s.duration - t;
  // Sesudah 15 detik (lagunya memang didengarkan): server mulai mencari alamat lagu berikutnya.
  if (warmed !== n.id && (t > 15 || left < 30)) { warmed = n.id; void api.playable(n).catch(() => {}); }
  const end = media.buffered.length ? media.buffered.end(media.buffered.length - 1) : 0;
  const full = s.mode !== 'stream' || !!objectUrl || end >= s.duration - 2;
  // Di layar menunggu dekat akhir (lagu yang batal diputar tidak memboroskan kuota); di latar belakang secepatnya.
  if (!(full && (document.hidden || left < 45)) && left > 20) return;
  if (n.duration > AHEAD_MAX_SEC || connection()?.saveData) return;
  const low = lowQuality();
  if (ahead && (ahead.id !== n.id || ahead.low !== low)) { ahead.ac.abort(); ahead = null; }
  ahead ??= { id: n.id, song: n, low, ac: new AbortController(), blob: null, busy: false, fails: 0, retryAt: 0 };
  if (ahead.blob || ahead.busy || ahead.fails >= 4 || Date.now() < ahead.retryAt) return;
  void fetchAhead(ahead);
}
async function fetchAhead(a: Ahead) {
  a.busy = true;
  try {
    if (await db.getDownload(a.id).catch(() => undefined)) { a.fails = 99; return; } // sudah ada di perangkat
    const r = await fetch(api.streamUrl(a.song, a.low), { signal: a.ac.signal });
    if (!r.ok) throw new Error(String(r.status));
    if (Number(r.headers.get('content-length')) > AHEAD_MAX_BYTES) { a.ac.abort(); a.fails = 99; return; }
    a.blob = await r.blob();
  } catch { a.fails++; a.retryAt = Date.now() + 8000 * a.fails; } finally { a.busy = false; }
}

function applySpeed() {
  // defaultPlaybackRate ikut diisi: media.load() mengembalikan kecepatan ke nilai itu.
  media.defaultPlaybackRate = media.playbackRate = get().speed;
  media.preservesPitch = get().keepPitch;
}
/** Peredam sementara (asisten mendengarkan, timer tidur memudar); volume pilihan pengguna tidak ikut berubah. */
let duck = 1;
let fade = 1;
/** Naik/turun halus ±0,2 detik saat putar/jeda. */
let ramp = 1;
let rampTimer = 0;
/** Sedang memudar menuju jeda: peristiwa `playing` dari browser di sela itu bukan tanda pengguna memutar lagi. */
let pausing = false;
function rampTo(to: 0 | 1, done?: () => void) {
  clearInterval(rampTimer);
  rampTimer = 0;
  // Di latar belakang pewaktu browser melambat, jadi langsung saja.
  if (!useSettings.getState().fadePlayPause || document.hidden || ramp === to) { ramp = 1; applyVolume(); done?.(); return; }
  rampTimer = window.setInterval(() => {
    ramp = Math.max(0, Math.min(1, ramp + (to ? 0.125 : -0.125)));
    applyVolume();
    if (ramp !== to) return;
    clearInterval(rampTimer);
    rampTimer = 0;
    done?.();
    ramp = 1;
    applyVolume();
  }, 25);
}
function applyVolume() {
  media.volume = Math.max(0, Math.min(1, get().volume * duck * fade * ramp));
}
export function setDucked(on: boolean) {
  duck = on ? 0.2 : 1;
  applyVolume();
}

let failStreak = 0;
let recovering = false;
/** Berapa kali lagu ini gagal tanpa maju, dan di detik berapa terakhir gagal. */
let tries = 0;
/** Di antaranya, yang salahnya di lagu itu sendiri (bukan karena YouTube, server, atau internet). */
let bad = 0;
let failedAt = -1;
let waitTimer = 0;
const BACKOFF = [2, 4, 8, 15, 30, 60];

function endWait() {
  clearTimeout(waitTimer);
  waitTimer = 0;
  if (get().waiting) set({ waiting: null });
}
/**
 * Lagu yang memang tidak bisa diputar (dihapus YouTube, berkas rusak) → lewati. Berhenti setelah 5 kegagalan
 * beruntun. Pembatasan sebentar dan internet putus TIDAK lewat sini: lagunya ditunggu (lihat recover). Pembatasan
 * panjang lewat sini, karena lagu berikutnya mungkin ada di Audius; server tidak meminta ke YouTube selama itu.
 */
function failAndSkip(msg: string, blocked = false) {
  failStreak++;
  endWait();
  recovering = false;
  set({ buffering: false });
  if (!get().playing) { toast(msg.replace(' — dilewati', '')); return; }
  // Selama YouTube menolak, yang bisa diputar mungkin agak jauh di antrean; memeriksanya tidak membebani YouTube.
  if (failStreak >= (blocked ? 20 : 5)) {
    failStreak = 0;
    pause();
    toast(blocked ? 'YouTube sedang menolak server. Coba lagi nanti, atau cari lagu di Audius' : 'Beberapa lagu berturut-turut tidak bisa diputar, jadi dihentikan dulu');
    return;
  }
  if (!blocked || failStreak === 1) toast(msg);
  const token = loadToken;
  // Pengguna keburu memilih lagu lain atau menjeda → jangan dilewati.
  setTimeout(() => { if (token === loadToken && get().playing) void next(true); }, blocked ? 300 : 1200);
}

/** Pembatasan YouTube yang lebih lama dari ini (detik) tidak ditunggu di lagu yang sama. */
const LONG_BLOCK = 60;
/** Tanya server kenapa lagunya gagal, lalu: lanjut dari posisi yang sama, tunggu dan coba lagi, atau lewati. */
async function recover() {
  const s = currentSong();
  if (!s) return;
  const token = loadToken;
  recovering = true;
  endWait();
  set({ buffering: true });
  type Answer = { ok: boolean; gone?: boolean; blocked?: boolean; long?: boolean; busy?: boolean; retryAfter?: number };
  const r = await api.playable(s).catch((e): Answer & { why?: WaitWhy } => {
    if (e instanceof ApiError) return { ok: false, busy: e.status === 429 || e.status === 503, retryAfter: 5 };
    return { ok: false, why: 'network' };
  }) as Answer & { why?: WaitWhy };
  if (token !== loadToken || !recovering) return;
  if (r.gone) return failAndSkip('Lagu ini sudah tidak ada di YouTube — dilewati');
  const { ytPlayer } = useSettings.getState();
  // Layar mati: pemutar resmi YouTube tidak boleh bunyi di sana dan tidak ada yang bisa menjawab pertanyaan.
  const seen = !document.hidden && get().playing && !isAudius(s.id);
  const own = ytPlayer === 'on' && seen;
  if (r.blocked && own) return startOfficial(s);
  if (r.blocked && ytPlayer === 'ask' && seen) { set({ buffering: false, waiting: { why: 'ask', until: 0 } }); return; }
  if (r.blocked && (r.long || (r.retryAfter ?? 0) > LONG_BLOCK)) return failAndSkip('YouTube sedang menolak lagu ini, dicarikan yang bisa diputar', true);
  tries++;
  const why: WaitWhy = r.why ?? (r.blocked ? 'blocked' : r.busy ? 'busy' : 'error');
  if (why === 'error') bad++;
  if (r.ok && bad === 1) return reload();
  if (bad > 2 && own) return startOfficial(s);
  if (bad > 2) return failAndSkip('Lagu ini tidak bisa diputar — dilewati');
  if (!get().playing) { recovering = false; set({ buffering: false }); return; }
  if (tries > 25) { recovering = false; pause(); toast('Lagunya belum bisa diambil. Coba putar lagi nanti'); return; }
  const sec = Math.min(90, Math.max(r.retryAfter ?? 0, BACKOFF[Math.min(tries - 1, BACKOFF.length - 1)]));
  set({ waiting: { why, until: Date.now() + sec * 1000 } });
  waitTimer = window.setTimeout(() => { if (token === loadToken) { if (r.ok) reload(); else void recover(); } }, sec * 1000);
}
/** Ambil ulang lagu yang sama dan lanjut dari detik terakhir. */
function reload() {
  const s = currentSong();
  if (!s) return;
  endWait();
  recovering = false;
  stallAt = { t: -1, since: Date.now() };
  if (objectUrl && get().mode === 'stream') {
    // Salinan di memori ternyata rusak → minta langsung ke server.
    URL.revokeObjectURL(objectUrl);
    objectUrl = null;
    media.src = api.streamUrl(s, lowQuality());
  } else media.load();
  applySpeed();
  if (get().playing) resume();
}
/** Jawaban pengguna: boleh memakai pemutar resmi YouTube atau tidak. */
export function answerOfficial(yes: boolean) {
  useSettings.getState().set({ ytPlayer: yes ? 'on' : 'off' });
  toast('Bisa diubah di Pengaturan');
  retryNow();
}
/** Tombol "Coba sekarang", internet tersambung lagi, atau aplikasinya dibuka lagi. */
export function retryNow() {
  if (get().waiting) void recover();
}
window.addEventListener('online', () => { if (get().waiting) { tries = bad = 0; retryNow(); } });

function onBroken() {
  const at = position();
  if (at > failedAt + 5) tries = bad = 0; // sejak gangguan terakhir lagunya sudah maju
  failedAt = at;
  pendingSeek = at;
  void recover();
}
media.addEventListener('error', () => {
  if (!currentSong() || !media.getAttribute('src') || recovering) return;
  if (get().mode !== 'stream') { failAndSkip('Berkas ini rusak atau formatnya tidak didukung browser — dilewati'); return; }
  onBroken();
});

/** Sambungan yang menggantung (pindah dari Wi-Fi ke seluler) tidak memberi galat apa pun; dikenali dari diamnya. */
let stallAt = { t: -1, since: 0 };
function watchStall() {
  const t = media.currentTime;
  if (t !== stallAt.t || media.readyState >= 3 || recovering || lazy || get().mode !== 'stream') { stallAt = { t, since: Date.now() }; return; }
  // Awal lagu boleh lama (server sedang mencari alamatnya); di tengah lagu 12 detik diam berarti putus.
  if (Date.now() - stallAt.since < (t > 0 ? 12_000 : 45_000)) return;
  stallAt = { t, since: Date.now() };
  onBroken();
}

let hiddenAt = 0;
let resumedAfterHide = true;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); resumedAfterHide = false; return; }
  wakeAudio();
  if (/network|blocked/.test(get().waiting?.why ?? '')) retryNow();
});
media.addEventListener('playing', () => { failStreak = 0; stallAt = { t: -1, since: Date.now() }; set(pausing ? { buffering: false } : { playing: true, buffering: false }); });
media.addEventListener('pause', () => {
  // Browser juga mengirim `pause` saat lagu gagal dimuat atau habis; itu bukan pengguna yang menjeda.
  if (!media.paused || media.error || media.ended || recovering) return;
  // Dijeda browser tepat saat aplikasinya ditinggal (bukan oleh pengguna, telepon, atau earphone dicabut) → lanjutkan.
  if (get().playing && document.hidden && !resumedAfterHide && Date.now() - hiddenAt < 2000) {
    resumedAfterHide = true;
    media.play().catch(() => set({ playing: false }));
    return;
  }
  set({ playing: false });
  savePosition();
});
media.addEventListener('waiting', () => set({ buffering: true }));
media.addEventListener('canplay', () => { if (!recovering) set({ buffering: false }); });
media.addEventListener('loadedmetadata', () => {
  set({ duration: isFinite(media.duration) && media.duration ? media.duration : get().duration });
  if (pendingSeek) seek(pendingSeek);
});
media.addEventListener('ended', () => {
  // Aliran yang terpotong dilaporkan sebagian browser sebagai "habis": kalau jauh dari ujung, sambung lagi.
  const d = currentSong()?.duration || 0;
  if (get().mode === 'stream' && !objectUrl && d > 30 && media.currentTime < d - 15 && media.currentTime > failedAt + 1) { onBroken(); return; }
  onEnded();
});

// ---------------------------------------------------------------- kontrol
export function resume() {
  if (lazy || media.error) { void loadCurrent(position()); return; }
  pausing = false;
  set({ playing: true });
  const soft = media.paused && media.currentTime > 0.5;
  // Grafik Web Audio hanya dibuat bila EQ/karaoke dipakai: di beberapa HP (iOS) audio lewat Web Audio
  // berhenti saat layar mati, jadi pemutaran biasa tetap memakai jalur bawaan browser.
  if (!ctx && (useSettings.getState().eqEnabled || get().karaoke)) ensureGraph();
  ctx?.resume();
  // Hanya larangan autoplay yang berarti "tidak jadi putar"; lagu yang gagal dimuat diurus peristiwa error.
  if (soft && useSettings.getState().fadePlayPause && !document.hidden) { ramp = 0; applyVolume(); }
  // Dijeda sebelum putarannya sempat mulai: jangan dinaikkan lagi, nanti jedanya batal tanpa kelihatan.
  media.play().then(() => { if (!pausing) rampTo(1); }, (e) => { ramp = 1; applyVolume(); if (e.name === 'NotAllowedError') set({ playing: false }); });
}
export function pause() {
  set({ playing: false });
  if (get().waiting || recovering) { endWait(); recovering = false; set({ buffering: false }); }
  if (media.paused) { media.pause(); return; }
  pausing = true;
  rampTo(0, () => { if (pausing) media.pause(); pausing = false; });
}
export function toggle() {
  if (get().playing) pause(); else if (currentSong()) resume();
}

/** Putar [songs] mulai [start]. */
export function play(songs: Song[], start = 0, from = '', shuffle = false) {
  if (!songs.length) return;
  let queue = songs.slice(0, 1000);
  original = shuffle ? queue : null;
  queueGen++;
  let index = Math.max(0, Math.min(start, queue.length - 1));
  if (shuffle) {
    const first = queue[Math.floor(Math.random() * queue.length)];
    queue = [first, ...shuffled(queue.filter((s) => s !== first))];
    index = 0;
  }
  set({ queue, index, from, shuffle });
  void loadCurrent();
}

export function playNext(songs: Song[]) {
  const s = get();
  if (s.index < 0) return play(songs);
  const q = [...s.queue];
  q.splice(s.index + 1, 0, ...songs);
  set({ queue: q });
}
export function addToQueue(songs: Song[]) {
  const s = get();
  if (s.index < 0) return play(songs);
  set({ queue: [...s.queue, ...songs] });
}
/**
 * Taruh `song` tepat sesudah yang diputar (atau sesudah `after`, kalau itu masih menunggu), atau di ujung antrean.
 * Yang sudah menunggu dipindah ke sana, bukan digandakan.
 */
export function enqueue(song: Song, spot: 'next' | 'last', after?: string) {
  const s = get();
  if (s.index < 0) return play([song]);
  const q = s.queue.filter((x, i) => i <= s.index || x.id !== song.id);
  const k = spot === 'last' ? q.length - 1 : q.findIndex((x, i) => i > s.index && x.id === after);
  q.splice((k < 0 ? s.index : k) + 1, 0, song);
  set({ queue: q });
}
export function removeAt(i: number) {
  const s = get();
  if (i === s.index) return;
  const q = s.queue.filter((_, k) => k !== i);
  set({ queue: q, index: i < s.index ? s.index - 1 : s.index });
}
export function move(from: number, to: number) {
  const s = get();
  if (from === to || to < 0 || to >= s.queue.length) return;
  const q = [...s.queue];
  const [x] = q.splice(from, 1);
  q.splice(to, 0, x);
  let index = s.index;
  if (from === s.index) index = to;
  else if (from < s.index && to >= s.index) index--;
  else if (from > s.index && to <= s.index) index++;
  set({ queue: q, index });
}
export function skipTo(i: number) {
  if (i < 0 || i >= get().queue.length) return;
  set({ index: i });
  void loadCurrent();
}
export function clearUpcoming() {
  const s = get();
  set({ queue: s.queue.slice(0, s.index + 1) });
}

/** Naik saat antrean diganti seluruhnya: rekomendasi untuk antrean lama tidak boleh masuk ke yang baru. */
let queueGen = 0;
void db.skipFilter().catch(() => {}); // dimuat dari awal supaya Next tidak perlu menunggu
let radio: { gen: number; done: Promise<void> } | null = null;
/** Lagu yang baru diputar dalam rentang ini tidak diambil lagi oleh radio (kecuali rekomendasinya habis). */
const FRESH_MS = 8 * 3600_000;
/**
 * Lanjutan otomatis: video YouTube → video terkait YouTube (tetap di layar tonton); lagu → radio YouTube Music.
 * Lagu yang ditandai "Bosan" dan yang ada di antrean dibuang; yang baru saja didengar ditaruh paling belakang.
 */
async function relatedOf(cur: Song, have: Set<string>): Promise<Song[]> {
  const raw = await api.related(cur.id, !!cur.yt);
  const list = cur.yt ? raw.map((x) => ({ ...x, yt: true })) : raw;
  const [ok, recent] = await Promise.all([db.skipFilter(), db.playedSince(Date.now() - FRESH_MS)]);
  const left = list.filter((x) => !have.has(x.id) && ok(x.id));
  const fresh = left.filter((x) => !recent.has(x.id));
  return fresh.length >= 5 ? fresh : [...fresh, ...left.filter((x) => recent.has(x.id))];
}

/** Tambah lagu serupa ke ujung antrean. Permintaan yang masih berjalan dipakai bersama, tidak diulang. */
function fillRadio(cur: Song): Promise<void> {
  if (radio?.gen === queueGen) return radio.done;
  const gen = queueGen;
  const ids = () => new Set(get().queue.map((x) => x.id));
  const done = relatedOf(cur, ids())
    .then((more) => {
      if (gen !== queueGen) return;
      const have = ids();
      const add = more.filter((x) => !have.has(x.id)).slice(0, 25);
      if (add.length) set({ queue: [...get().queue, ...add] });
    })
    .catch(() => { /* tidak ada rekomendasi */ })
    .finally(() => { if (radio?.done === done) radio = null; });
  radio = { gen, done };
  return done;
}
const canAutoplay = (cur: Song | null): cur is Song => useSettings.getState().autoplay && !!cur && !isLocalFile(cur.id);

/** "Bosan": lagu ini tidak diputar otomatis & tidak disarankan selama SKIP_DAYS hari; kalau sedang diputar, langsung lewati. */
export async function dislike(song: Song) {
  await db.setSkipped(song, true);
  const s = get();
  const keep = s.queue.filter((x, i) => i <= s.index || x.id !== song.id);
  if (keep.length !== s.queue.length) set({ queue: keep });
  if (currentSong()?.id === song.id) await next();
}

export async function next(auto = false): Promise<void> {
  const token = loadToken;
  const ok = db.skipFilterNow() ?? (await db.skipFilter());
  if (token !== loadToken) return; // selagi menunggu, pengguna sudah memilih lagu lain
  /** Putar lagu pertama sesudah `after` yang tidak ditandai "Bosan" (antrean dari radio bisa memuatnya). */
  const go = (after: number) => {
    const i = get().queue.findIndex((x, k) => k > after && (isLocalFile(x.id) || ok(x.id)));
    if (i < 0) return false;
    set({ index: i });
    void loadCurrent();
    return true;
  };
  if (go(get().index)) return;
  if (get().repeat === 'all' && go(-1)) return;
  const cur = currentSong();
  if (canAutoplay(cur)) {
    if (!auto) toast('Menyiapkan lagu berikutnya…');
    await fillRadio(cur);
    if (token !== loadToken) return;
    if (go(get().index)) return;
  }
  if (auto) { pause(); seek(0); } else toast('Tidak ada lagu berikutnya');
}
export function prev() {
  if (position() > 4) return seek(0);
  const s = get();
  if (s.index > 0) { set({ index: s.index - 1 }); void loadCurrent(); } else seek(0);
}

function onEnded() {
  if (get().sleepEndOfSong) { set({ sleepEndOfSong: false }); pause(); toast('Timer tidur: musik dihentikan'); return; }
  if (get().repeat === 'one') { flushListening(); seek(0); resume(); return; }
  void next(true);
}

// Isi antrean berikutnya lebih awal supaya "putar otomatis" tidak berhenti.
usePlayer.subscribe((s, p) => {
  if (s.loadSeq === p.loadSeq || s.index < s.queue.length - 2 || s.repeat !== 'off') return;
  const cur = currentSong();
  if (canAutoplay(cur)) void fillRadio(cur);
});

/** Urutan sebelum diacak. */
let original: Song[] | null = null;
function shuffled<T>(a: T[]): T[] {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}
export function toggleShuffle() {
  const s = get();
  const cur = currentSong();
  if (!s.shuffle) {
    original = s.queue;
    const rest = shuffled(s.queue.filter((_, i) => i !== s.index));
    set({ shuffle: true, queue: cur ? [cur, ...rest] : rest, index: cur ? 0 : -1 });
  } else {
    // Kembali ke urutan asli tanpa membuang perubahan selama diacak: yang dihapus tetap hilang, yang ditambah tetap ada.
    const left = [...s.queue];
    const base = (original ?? []).filter((x) => { const i = left.indexOf(x); if (i >= 0) left.splice(i, 1); return i >= 0; });
    base.push(...left);
    original = null;
    set({ shuffle: false, queue: base, index: cur ? base.indexOf(cur) : -1 });
  }
}
export function cycleRepeat() {
  const order: Repeat[] = ['off', 'all', 'one'];
  set({ repeat: order[(order.indexOf(get().repeat) + 1) % 3] });
}
export function setVolume(v: number) {
  const vol = Math.max(0, Math.min(1, v));
  localStorage.setItem('freease-volume', String(vol));
  set({ volume: vol });
  applyVolume();
}
export function setSpeed(speed: number, keepPitch = get().keepPitch) {
  set({ speed, keepPitch });
  applySpeed();
}
export function setKaraoke(on: boolean) {
  ensureGraph();
  if (!ctx) { toast('Browser ini tidak mendukung karaoke'); return; }
  void ctx.resume();
  set({ karaoke: on });
  applyAudioSettings();
}

// ---------------------------------------------------------------- timer tidur
let fadeTimer = 0;
function endFade() {
  clearInterval(fadeTimer);
  fadeTimer = 0;
  fade = 1;
  applyVolume();
}
export function setSleep(minutes: number | 'end' | null) {
  if (fadeTimer) endFade(); // timer diubah/dibatalkan selagi suara memudar
  if (minutes === 'end') set({ sleepAt: null, sleepEndOfSong: true });
  else set({ sleepAt: minutes ? Date.now() + minutes * 60_000 : null, sleepEndOfSong: false });
}
function checkSleep() {
  const at = get().sleepAt;
  if (!at || fadeTimer || Date.now() < at) return;
  let step = 0;
  fadeTimer = window.setInterval(() => {
    fade = Math.max(0, 1 - ++step / 20);
    applyVolume();
    if (step < 20) return;
    pause();
    endFade();
    set({ sleepAt: null });
    toast('Timer tidur: musik dihentikan');
  }, 500);
}

// ---------------------------------------------------------------- berkas dari perangkat
export function addLocalFiles(files: File[]): Song[] {
  return files.filter((f) => /^(audio|video)\//.test(f.type) || /\.(mp3|m4a|aac|flac|ogg|opus|wav|webm|mp4|mkv|mov|3gp)$/i.test(f.name)).map((f) => {
    const id = `file:${f.name}:${f.size}:${f.lastModified}`;
    localFiles.set(id, f);
    const base = f.name.replace(/\.[^.]+$/, '');
    const m = base.match(/^(.+?)\s+-\s+(.+)$/);
    return { id, title: m ? m[2] : base, artist: m ? m[1] : 'Berkas di perangkat', duration: 0, thumbnail: null };
  });
}

// ---------------------------------------------------------------- Media Session (layar kunci, notifikasi, tombol media)
function updateMediaSession(s: Song, line: string | null = null) {
  if (!('mediaSession' in navigator)) return;
  const a = art(s, true);
  navigator.mediaSession.metadata = new MediaMetadata({
    title: s.title, artist: line || s.artist, album: s.album || 'Freease',
    artwork: a ? [{ src: a, sizes: '512x512' }] : [{ src: '/icon-512.png', sizes: '512x512', type: 'image/png' }],
  });
}
/** Lirik di notifikasi & layar kunci: baris yang sedang dinyanyikan menggantikan nama artis (null = kembalikan). */
export function setMediaLine(line: string | null) {
  const s = currentSong();
  if (s) updateMediaSession(s, line);
}
function updatePositionState() {
  if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
  const d = get().duration;
  if (!d || !isFinite(d)) return;
  try { navigator.mediaSession.setPositionState({ duration: d, position: Math.min(position(), d), playbackRate: get().speed }); } catch { /* abaikan */ }
}
if ('mediaSession' in navigator) {
  const ms = navigator.mediaSession;
  const h = (a: MediaSessionAction, fn: MediaSessionActionHandler) => { try { ms.setActionHandler(a, fn); } catch { /* tidak didukung */ } };
  h('play', () => resume());
  h('pause', () => pause());
  h('stop', () => pause());
  h('nexttrack', () => next());
  h('previoustrack', () => prev());
  h('seekto', (d) => d.seekTime != null && seek(d.seekTime));
  h('seekforward', (d) => seek(position() + (d.seekOffset || 10)));
  h('seekbackward', (d) => seek(position() - (d.seekOffset || 10)));
  usePlayer.subscribe((s) => { ms.playbackState = s.playing ? 'playing' : s.index >= 0 ? 'paused' : 'none'; });
}

// ---------------------------------------------------------------- simpan antrean (lanjut saat dibuka lagi)
usePlayer.subscribe((s, p) => {
  if (s.queue !== p.queue || s.index !== p.index || s.shuffle !== p.shuffle || s.repeat !== p.repeat) {
    try {
      const cur = s.queue[s.index];
      const all = s.queue.filter((x) => !isLocalFile(x.id));
      const at = cur ? all.indexOf(cur) : -1;
      // Antrean panjang: simpan 300 lagu di sekitar yang sedang diputar.
      const start = Math.max(0, Math.min(at - 50, all.length - 300));
      localStorage.setItem('freease-queue', JSON.stringify({ queue: all.slice(start, start + 300), index: at < 0 ? -1 : at - start, from: s.from, shuffle: s.shuffle, repeat: s.repeat }));
    } catch { /* penuh */ }
  }
});
/** Posisi disimpan bersama id lagunya, supaya tidak terpakai untuk lagu lain. */
function savePosition() {
  const s = currentSong();
  if (!s) return;
  try { localStorage.setItem('freease-pos', JSON.stringify({ id: s.id, t: media.ended ? 0 : position() })); } catch { /* abaikan */ }
}
setInterval(() => { if (get().playing && !get().buffering) savePosition(); }, 5000);
window.addEventListener('pagehide', () => { flushListening(); savePosition(); });
/** Pulihkan antrean terakhir. Lagunya baru diambil dari server saat diputar. */
export function restoreQueue() {
  try {
    if (get().index >= 0 || !useSettings.getState().resumeQueue) return;
    const saved = JSON.parse(localStorage.getItem('freease-queue') || 'null');
    const cur: Song | undefined = saved?.queue?.[saved.index];
    if (!cur) return;
    const pos = JSON.parse(localStorage.getItem('freease-pos') || 'null');
    lazy = true;
    pendingSeek = pos?.id === cur.id ? Number(pos.t) || 0 : 0;
    set({ queue: saved.queue, index: saved.index, from: saved.from || '', shuffle: !!saved.shuffle, repeat: saved.repeat || 'off', duration: cur.duration || 0 });
    updateMediaSession(cur);
  } catch { /* abaikan */ }
}

// ---------------------------------------------------------------- unduh untuk offline
export async function download(song: Song): Promise<boolean> {
  if (isLocalFile(song.id)) return false;
  if (useSettings.getState().downloadWifiOnly && onCellular()) { toast('Unduhan ditahan: sedang memakai kuota seluler (bisa diubah di Pengaturan)'); return false; }
  try {
    const r = await fetch(api.streamUrl(song));
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Gagal (${r.status})`);
    const blob = await r.blob();
    void navigator.storage?.persist?.().catch(() => {}); // supaya browser tidak membuang unduhan saat memori penuh
    await db.saveDownload(song, blob);
    api.lyrics(song).then((l) => db.saveLyrics(song.id, l)).catch(() => {});
    return true;
  } catch (e) {
    toast(`Gagal mengunduh "${song.title}": ${(e as Error).message}`);
    return false;
  }
}

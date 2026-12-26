// Mesin pemutar Freease Stream: memasang sumber ke <video>, membedakan sinyal lambat, internet putus, dan server
// mati, lalu mengurusnya sendiri. Lambat → kualitas turun di posisi yang sama; internet putus → menunggu lalu
// melanjutkan server yang sama; server mati → pindah. Semua habis → tautan baru, sumber lain, baru pemutar luar.
import type HlsType from 'hls.js';
import type { Fragment } from 'hls.js';
import { fs, type EpisodeData, type VideoSource } from './api';
import { autoTarget, heightOf, isDirect, lowerSource, rankSources, serverName, tier } from './pick';

export type Phase = 'idle' | 'loading' | 'play' | 'search' | 'offline' | 'embed' | 'failed';
export interface EngineState {
  phase: Phase; list: VideoSource[]; src: VideoSource | null;
  /** Kalimat di bawah pemutar yang sedang memuat. */
  note: string;
  /** Pemberitahuan singkat di dalam pemutar (toast biasa tidak terlihat di layar penuh). */
  notice: { text: string; k: number } | null;
  levels: number[]; level: number; height: number;
  blocked: boolean; slow: boolean; looking: boolean;
}
const EMPTY: EngineState = { phase: 'idle', list: [], src: null, note: '', notice: null, levels: [], level: 0, height: 0, blocked: false, slow: false, looking: false };

const store = {
  get want() { try { return heightOf(localStorage.getItem('fs-quality') ?? ''); } catch { return 0; } },
  set want(h: number) { try { if (h) localStorage.setItem('fs-quality', `${h}p`); else localStorage.removeItem('fs-quality'); } catch { /* */ } },
};
export const wantedQuality = () => store.want;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Tersendat barusan: episode berikutnya mulai dari kualitas yang terbukti lancar (30 menit). */
let cap: { h: number; at: number } | null = null;
function target(): number {
  const c = (navigator as Navigator & { connection?: { downlink?: number; effectiveType?: string; saveData?: boolean } }).connection;
  return autoTarget({
    downlink: c?.downlink, effectiveType: c?.effectiveType, saveData: c?.saveData,
    screen: Math.min(screen.width, screen.height) * (devicePixelRatio || 1), cap: cap && Date.now() - cap.at < 30 * 60_000 ? cap.h : undefined,
  });
}

async function reachable(): Promise<boolean> {
  try { return (await fetch('/api/fs/ping', { cache: 'no-store', signal: AbortSignal.timeout(6000) })).status < 500; } catch { return false; }
}

export class Engine {
  state = EMPTY;
  private subs = new Set<() => void>();
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  get = () => this.state;
  private set(p: Partial<EngineState>) { this.state = { ...this.state, ...p }; this.subs.forEach((f) => f()); }
  private say(text: string) { this.set({ notice: { text, k: Date.now() } }); }

  private ep: EpisodeData | null = null;
  private own: VideoSource[] = [];
  private extra: VideoSource[] = [];
  private bad = new Map<string, 'dead' | 'stuck'>();
  private hls: HlsType | null = null;
  private frag: Fragment | null = null;
  private fragBytes = 0;
  /** Nomor pemasangan sumber: jawaban yang datang untuk pemasangan lama diabaikan. */
  private token = 0;
  private round = 0;
  private at = 0;
  private last = 0;
  private started = false;
  private paused = false;
  private bytesAt = 0;
  private since = 0;
  private stalls: number[] = [];
  private seekAt = 0;
  private goodAt = 0;
  private tries = 0;
  private recovered = 0;
  private checking = false;
  private renewed = false;
  private rest: Promise<void> | null = null;
  private elsewhere: Promise<void> | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  private off: (() => void)[] = [];

  constructor(private v: HTMLVideoElement) {
    const on = (n: string, f: () => void) => { v.addEventListener(n, f); this.off.push(() => v.removeEventListener(n, f)); };
    on('progress', () => { this.bytesAt = Date.now(); });
    on('loadedmetadata', () => { if (this.at > 0 && !this.hls) v.currentTime = Math.min(this.at, Math.max(0, (v.duration || Infinity) - 5)); this.size(); });
    on('resize', () => this.size());
    on('playing', () => this.ready());
    on('canplay', () => this.ready());
    on('play', () => { this.since = 0; this.bytesAt = Date.now(); if (this.state.blocked) this.set({ blocked: false }); });
    on('seeking', () => { this.seekAt = Date.now(); if (this.started) this.last = v.currentTime; });
    on('timeupdate', () => {
      if (!this.started || v.seeking || v.error || !v.currentTime) return;
      this.last = v.currentTime;
      if (this.goodAt && Date.now() - this.goodAt > 30_000) this.tries = 0;
    });
    on('waiting', () => {
      const now = Date.now();
      this.goodAt = 0;
      if (!this.started || now - this.seekAt < 6000) return;
      this.stalls = [...this.stalls.filter((t) => now - t < 90_000), now];
      if (this.stalls.length >= 3) { this.stalls = []; this.lowerAuto(); }
    });
    on('error', () => { if (this.state.src?.type === 'mp4' || !this.hls) { if (v.getAttribute('src')) void this.trouble(); } });
    this.timer = setInterval(() => this.tick(), 1000);
  }

  destroy() { this.token++; this.round++; clearInterval(this.timer); this.off.forEach((f) => f()); this.unload(); }

  get position() { return this.started ? this.last : this.at; }
  /** Posisi di video sudah milik episode ini (aman disimpan sebagai riwayat tonton). */
  get live() { return this.started; }
  get episodeId() { return this.ep?.id; }

  // ------------------------------------------------------------------ dibuka & dipilih pemakai
  open(ep: EpisodeData, at: number) {
    this.ep = ep;
    this.own = ep.sources;
    this.renewed = false;
    this.reset(at);
    this.rest = ep.more ? this.addRest(this.round) : null;
    const first = this.best();
    if (first) this.start(first, at); else void this.exhausted();
  }
  private reset(at: number) {
    this.round++;
    this.extra = [];
    this.elsewhere = null;
    this.bad.clear();
    this.tries = 0;
    this.paused = false;
    this.at = at;
    this.started = false;
    this.set({ ...EMPTY, list: this.own });
  }
  private async addRest(round: number) {
    const d = await fs.episode(this.ep!.id, undefined, 'all').catch(() => null);
    if (d && round === this.round) this.publish([...this.own, ...d.sources.filter((s) => !this.own.some((o) => o.url === s.url))]);
  }
  private publish(own = this.own, extra = this.extra) { this.own = own; this.extra = extra; this.set({ list: [...own, ...extra] }); }

  pick(s: VideoSource) { this.bad.delete(s.url); this.tries = 0; this.start(s, this.position, this.keepPaused()); }

  setQuality(h: number) {
    store.want = h;
    if (!h) cap = null;
    const { src, levels } = this.state;
    if (this.hls && (!h || levels.includes(h))) {
      const i = h ? this.hls.levels.findIndex((l) => tier(l.width, l.height) === h) : -1;
      this.hls.autoLevelCapping = -1;
      this.hls.currentLevel = i;
      this.set({ level: h });
      return;
    }
    const all = this.alive();
    const same = src ? all.filter((s) => serverName(s) === serverName(src) && heightOf(s.quality) === h) : [];
    const next = (h && same[0]) || rankSources(all, h, target())[0];
    if (next && next.url !== src?.url) this.start(next, this.position, this.keepPaused());
  }

  /** "Coba lagi": semua diulang dengan tautan baru dari sumbernya. */
  retry() {
    const at = this.position;
    this.reset(at);
    this.renewed = false;
    this.rest = null;
    this.set({ phase: 'search', note: 'Meminta tautan baru…' });
    void this.exhausted();
  }

  /** Cari episode yang sama di sumber lain (sekali per episode). */
  look(): Promise<void> {
    if (!this.ep?.anime) return Promise.resolve();
    if (this.elsewhere) return this.elsewhere;
    const round = this.round;
    this.set({ looking: true });
    return (this.elsewhere = fs.episodeElsewhere(this.ep.anime, this.ep.number).catch(() => []).then((r) => {
      if (round !== this.round) return;
      this.publish(this.own, r.flatMap((e) => e.sources.map((s) => ({ ...s, from: e.source }))));
      this.set({ looking: false });
    }));
  }

  // ------------------------------------------------------------------ memasang sumber
  private alive() { return [...this.own, ...this.extra].filter((s) => isDirect(s) && !this.bad.has(s.url)); }
  private best() { return rankSources(this.alive(), store.want, target())[0]; }
  private keepPaused() { return this.started && this.v.paused && !this.v.ended; }

  private unload() {
    this.hls?.destroy();
    this.hls = null;
    this.frag = null;
    if (this.v.getAttribute('src')) { this.v.removeAttribute('src'); this.v.load(); }
  }

  private start(src: VideoSource, at: number, paused = false) {
    const my = ++this.token;
    if (src.url !== this.state.src?.url) this.tries = 0;
    this.unload();
    this.at = at;
    this.last = at;
    this.started = false;
    this.paused = paused;
    this.checking = false;
    this.recovered = 0;
    this.stalls = [];
    this.goodAt = 0;
    this.since = this.bytesAt = Date.now();
    this.set({ src, phase: src.type === 'embed' ? 'embed' : 'loading', note: `${serverName(src)}${heightOf(src.quality) ? ` · ${src.quality}` : ''}`, levels: [], level: 0, height: 0, slow: false, blocked: false });
    if (src.type === 'embed') return;
    if (src.type === 'hls') void this.startHls(src, at, my);
    else { this.v.src = src.url; this.play(); }
  }

  private play() {
    if (this.paused) return;
    this.v.play()?.catch((e: Error) => { if (e.name === 'NotAllowedError') this.set({ blocked: true }); });
  }

  private async startHls(src: VideoSource, at: number, my: number) {
    const mod = await import('hls.js/dist/hls.light.mjs').catch(() => null);
    if (my !== this.token) return;
    if (!mod) { void this.trouble(); return; }
    const Hls = mod.default;
    if (!Hls.isSupported()) { this.v.src = src.url; this.play(); return; }
    const dl = (navigator as Navigator & { connection?: { downlink?: number } }).connection?.downlink;
    const h = new Hls({ startPosition: at > 0 ? at : -1, maxBufferLength: 60, maxMaxBufferLength: 180, capLevelToPlayerSize: true, abrEwmaDefaultEstimate: dl ? Math.max(400_000, dl * 600_000) : 2_000_000 });
    this.hls = h;
    const bytes = () => { this.bytesAt = Date.now(); };
    h.on(Hls.Events.MANIFEST_PARSED, () => {
      bytes();
      const levels = [...new Set(h.levels.filter((l) => l.height > 0).map((l) => tier(l.width, l.height)))].sort((a, b) => b - a);
      const want = store.want;
      const i = want ? h.levels.findIndex((l) => l.height > 0 && tier(l.width, l.height) === want) : -1;
      if (i >= 0) h.currentLevel = i;
      this.set({ levels: levels.length > 1 ? levels : [], level: i >= 0 ? want : 0 });
      this.play();
    });
    h.on(Hls.Events.LEVEL_LOADED, bytes);
    h.on(Hls.Events.FRAG_LOADING, (_e, d) => { this.frag = d.frag; this.fragBytes = 0; });
    h.on(Hls.Events.FRAG_LOADED, bytes);
    h.on(Hls.Events.ERROR, (_e, d) => {
      if (!d.fatal || my !== this.token) return;
      if (d.type === Hls.ErrorTypes.MEDIA_ERROR && this.recovered++ < 2) { h.recoverMediaError(); return; }
      void this.trouble();
    });
    h.loadSource(src.url);
    h.attachMedia(this.v);
  }

  private size() { if (this.v.videoHeight) this.set({ height: tier(this.v.videoWidth, this.v.videoHeight) }); }
  private ready() {
    this.since = 0;
    if (!this.started) { this.started = true; this.goodAt = Date.now(); }
    this.goodAt ||= Date.now();
    if (this.state.phase !== 'play' || this.state.slow) this.set({ phase: 'play', slow: false });
  }

  // ------------------------------------------------------------------ mengawasi
  private tick() {
    const { src, phase, blocked, slow } = this.state;
    if (!src || (phase !== 'loading' && phase !== 'play') || blocked || this.checking) return;
    const v = this.v, now = Date.now();
    const got = this.frag?.stats.loaded ?? 0;
    if (got > this.fragBytes) { this.fragBytes = got; this.bytesAt = now; }
    if (v.error || v.ended || v.readyState >= 3 || (v.paused && this.started)) { this.since = 0; return; }
    this.since ||= now;
    const waited = now - this.since, silent = now - this.bytesAt;
    if (waited > 6000 && !slow) this.set({ slow: true });
    // Data mengalir tapi tidak cukup cepat: sinyalnya yang lambat, bukan servernya yang mati.
    if (silent < 5000) { if (waited > (this.started ? 8000 : 11_000)) { this.lowerAuto(); this.since = now; } return; }
    if (waited > 14_000 && silent > 14_000) void this.trouble();
  }

  /** Mode otomatis: turun satu tingkat. false = sudah paling rendah, atau kualitasnya dipilih pemakai. */
  private lowerAuto(): boolean { return !store.want && this.lower(true); }
  canLower(): boolean {
    const { src } = this.state;
    if (!src || !isDirect(src)) return false;
    if (this.hls && this.hls.levels.length > 1) return this.hls.loadLevel > 0;
    return !!lowerSource(this.alive(), src);
  }
  lower(auto = false): boolean {
    const { src } = this.state;
    if (!src || !this.canLower()) return false;
    if (this.hls && this.hls.levels.length > 1) {
      const i = Math.max(0, this.hls.loadLevel - 1);
      const l = this.hls.levels[i];
      this.hls.autoLevelCapping = i;
      this.hls.nextLoadLevel = i;
      if (!auto) this.hls.currentLevel = i;
      cap = { h: tier(l.width, l.height), at: Date.now() };
      this.say(`Sinyal lambat, gambar diturunkan ke ${cap.h}p`);
      return true;
    }
    const next = lowerSource(this.alive(), src)!;
    cap = { h: heightOf(next.quality), at: Date.now() };
    this.say(`Sinyal lambat, gambar diturunkan ke ${next.quality}`);
    this.start(next, this.position, this.keepPaused());
    return true;
  }

  /** Video berhenti dengan galat atau diam: tanya dulu apa yang sebenarnya putus. */
  private async trouble() {
    const { src } = this.state;
    if (!src || this.checking) return;
    const my = this.token, at = this.position, code = this.v.error?.code, paused = this.keepPaused();
    this.checking = true;
    const r = await this.check(src.url);
    if (my !== this.token) return;
    this.checking = false;
    if (r === 'offline') { await this.waitOnline(src, at, paused); return; }
    if (r === 'dead') { this.skip('dead'); return; }
    if (this.tries++ < (r === 'busy' ? 1 : 2)) { this.start(src, at, paused); return; }
    this.skip(r === 'ok' && (code === 3 || code === 4) ? 'dead' : 'stuck');
  }
  private async check(url: string): Promise<'ok' | 'dead' | 'busy' | 'offline'> {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), 9000);
    try {
      const r = await fetch(url, { headers: { range: 'bytes=0-1' }, cache: 'no-store', signal: ac.signal });
      ac.abort();
      return r.ok ? 'ok' : r.status >= 500 || r.status === 429 ? 'busy' : 'dead';
    } catch {
      return (await reachable()) ? 'busy' : 'offline';
    } finally { clearTimeout(t); }
  }
  private async waitOnline(src: VideoSource, at: number, paused: boolean) {
    const my = this.token;
    this.set({ phase: 'offline' });
    while (my === this.token) {
      await new Promise<void>((r) => { const f = () => { removeEventListener('online', f); r(); }; addEventListener('online', f); void sleep(2000).then(f); });
      if (my === this.token && await reachable() && my === this.token) { this.say('Tersambung lagi'); this.start(src, at, paused); return; }
    }
  }

  private skip(why: 'dead' | 'stuck') {
    const { src } = this.state;
    if (!src) return;
    const mid = this.started, at = this.position, paused = this.keepPaused();
    this.bad.set(src.url, why);
    void this.look();
    const next = this.best();
    if (!next) { void this.exhausted(at); return; }
    if (mid) this.say(`${serverName(src)} terputus, pindah ke ${serverName(next)} ${heightOf(next.quality) ? next.quality : ''}`);
    this.start(next, at, paused);
  }

  /** Server di tangan habis: tunggu yang masih dibuka → tautan baru → sumber lain → pemutar luar → menyerah. */
  private async exhausted(at = this.position) {
    const my = ++this.token;
    this.unload();
    this.at = at;
    this.started = false;
    const go = (s?: VideoSource) => { if (s) this.start(s, at); return !!s; };
    this.set({ phase: 'search', src: null, note: 'Menyiapkan server lain…' });
    await this.rest;
    if (my !== this.token || go(this.best())) return;
    if (!this.renewed) {
      this.renewed = true;
      this.set({ note: 'Meminta tautan baru…' });
      const d = await fs.episode(this.ep!.id, undefined, 'fresh').catch(() => null);
      if (my !== this.token) return;
      if (d) this.publish(d.sources);
      for (const [u, why] of this.bad) if (why === 'stuck') this.bad.delete(u);
      if (go(this.best())) return;
    }
    this.set({ note: 'Mencari episode ini di sumber lain…' });
    await this.look();
    if (my !== this.token || go(this.best())) return;
    const luar = [...this.own, ...this.extra].find((s) => s.type === 'embed');
    if (go(luar)) return;
    if (!(await reachable())) {
      if (my !== this.token) return;
      this.set({ phase: 'offline' });
      while (my === this.token && !(await reachable())) await sleep(2000);
      if (my === this.token) this.retry();
      return;
    }
    if (my === this.token) this.set({ phase: 'failed' });
  }
}

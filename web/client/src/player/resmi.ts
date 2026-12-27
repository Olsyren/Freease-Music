// Pemutar resmi YouTube: jalan terakhir saat YouTube menolak server. Videonya dimuat browser pengguna sendiri, jadi
// alamat IP server tidak dilibatkan. Bisa menayangkan iklan, maka hanya dipakai sesudah pengguna setuju (`ytPlayer`).
// Elemen <audio> "dipinjam": waktu, volume, putar/jeda, dan peristiwanya diteruskan; lirik & tombol tetap jalan.
interface Yt {
  loadVideoById(o: { videoId: string; startSeconds?: number }): void;
  playVideo(): void; pauseVideo(): void; stopVideo(): void;
  seekTo(sec: number, ahead: boolean): void;
  getCurrentTime(): number; getDuration(): number; getVideoLoadedFraction(): number;
  setVolume(v: number): void; setPlaybackRate(r: number): void;
}
interface YtApi { Player: new (el: HTMLElement, o: object) => Yt }
type Win = Window & { YT?: Partial<YtApi>; onYouTubeIframeAPIReady?: () => void };

let api: Promise<YtApi> | null = null;
function loadApi(): Promise<YtApi> {
  return (api ??= new Promise<YtApi>((ok, no) => {
    const w = window as Win;
    if (w.YT?.Player) { ok(w.YT as YtApi); return; }
    w.onYouTubeIframeAPIReady = () => ok(w.YT as YtApi);
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { api = null; s.remove(); no(new Error('iframe_api')); };
    document.head.appendChild(s);
  }));
}

const ENDED = 0, PLAYING = 1, PAUSED = 2, BUFFERING = 3;
const WHY: Record<number, string> = {
  100: 'Lagu ini sudah tidak ada di YouTube — dilewati',
  101: 'Pemiliknya melarang lagu ini diputar di luar YouTube — dilewati',
  150: 'Pemiliknya melarang lagu ini diputar di luar YouTube — dilewati',
};

export interface Official { start(id: string, at: number): void; stop(): void }

/** `fail`: videonya tidak bisa diputar. `needTap`: browser baru mau memutar sesudah videonya diketuk. */
export function officialPlayer(media: HTMLAudioElement, host: HTMLElement, fail: (msg: string) => void, needTap: () => void): Official {
  const box = document.createElement('div');
  box.className = 'official';
  host.appendChild(box);
  let yt: Yt | null = null, making = false, ready = false;
  let id = '', from = 0, state = -1, want = false, begun = false, rate = 1, volume = 1;
  let ticker = 0, guard = 0;
  let seen = { t: 0, at: 0 };
  const tell = (...names: string[]) => names.forEach((n) => media.dispatchEvent(new Event(n)));

  /** YouTube mengabarkan waktunya beberapa kali sedetik; di antaranya dihitung sendiri supaya lirik tidak patah-patah. */
  const now = () => {
    if (!ready || !yt || !begun) return from;
    const t = yt.getCurrentTime() || 0;
    if (t !== seen.t) seen = { t, at: performance.now() };
    return seen.t + (state === PLAYING ? Math.min(1, (performance.now() - seen.at) / 1000) * rate : 0);
  };
  const length = () => (ready && begun && yt?.getDuration()) || NaN;
  const load = () => {
    if (!yt || !ready || !id) return;
    yt.setVolume(Math.round(volume * 100));
    yt.loadVideoById({ videoId: id, startSeconds: from });
    if (rate !== 1) yt.setPlaybackRate(rate);
    // Longgar: iklan pembuka bisa jalan dulu sebelum lagunya mulai.
    clearTimeout(guard);
    guard = window.setTimeout(stuck, 45_000);
  };

  const borrowed: Record<string, PropertyDescriptor> = {
    currentTime: { get: now, set: (v: number) => { from = v; seen = { t: v, at: performance.now() }; if (ready && begun) { yt!.seekTo(v, true); tell('seeked'); } } },
    duration: { get: length },
    paused: { get: () => !want || state === PAUSED || state === ENDED },
    ended: { get: () => state === ENDED },
    error: { get: () => null },
    readyState: { get: () => (state === PLAYING || state === PAUSED ? 4 : 1) },
    buffered: { get: () => ({ length: 1, start: () => 0, end: () => (yt && begun ? yt.getVideoLoadedFraction() * (length() || 0) : 0) }) },
    volume: { get: () => volume, set: (v: number) => { volume = v; if (ready) yt!.setVolume(Math.round(v * 100)); } },
    playbackRate: { get: () => rate, set: (v: number) => { rate = v; if (ready && begun) yt!.setPlaybackRate(v); } },
    play: { value: () => { want = true; if (ready) yt!.playVideo(); return Promise.resolve(); } },
    pause: { value: () => { want = false; if (ready) yt!.pauseVideo(); tell('pause'); } },
  };

  const onState = (s: number) => {
    // Kabar "habis"/"dijeda" sebelum lagu ini mulai adalah sisa lagu sebelumnya.
    if (!id || (!begun && s !== PLAYING && s !== BUFFERING)) return;
    if (!begun) { begun = true; seen = { t: from, at: performance.now() }; clearTimeout(guard); }
    state = s;
    if (s === PLAYING) { want = true; tell('loadedmetadata', 'canplay', 'play', 'playing'); }
    else if (s === PAUSED) { want = false; tell('pause'); }
    else if (s === BUFFERING) tell('waiting');
    else if (s === ENDED) tell('ended');
  };
  const stuck = () => {
    if (!ready) { fail('Pemutar YouTube tidak bisa dibuka (mungkin diblokir ekstensi browser) — dilewati'); return; }
    want = false;
    tell('pause');
    needTap();
  };

  return {
    start(song, at) {
      for (const [k, d] of Object.entries(borrowed)) Object.defineProperty(media, k, { ...d, configurable: true });
      id = song; from = at; state = -1; begun = false; want = true;
      host.classList.add('with-official');
      clearTimeout(guard);
      guard = window.setTimeout(stuck, 20_000);
      clearInterval(ticker);
      ticker = window.setInterval(() => { if (state === PLAYING) tell('timeupdate'); }, 250);
      if (yt) { load(); return; }
      if (making) return;
      making = true;
      loadApi().then(({ Player }) => {
        const el = document.createElement('div');
        box.appendChild(el);
        yt = new Player(el, {
          width: '100%', height: '100%', playerVars: { autoplay: 1, playsinline: 1, rel: 0, hl: 'id', iv_load_policy: 3, origin: location.origin },
          events: {
            onReady: () => { ready = true; load(); },
            onStateChange: (e: { data: number }) => onState(e.data),
            onError: (e: { data: number }) => { if (!id) return; clearTimeout(guard); fail(WHY[e.data] ?? 'Lagu ini tidak bisa diputar — dilewati'); },
            onAutoplayBlocked: () => { if (id && !begun) { clearTimeout(guard); stuck(); } },
          },
        });
      }).catch(() => { making = false; if (id) { clearTimeout(guard); stuck(); } });
    },
    stop() {
      if (!id) return;
      id = '';
      want = false;
      clearTimeout(guard);
      clearInterval(ticker);
      if (ready) yt!.stopVideo();
      for (const k of Object.keys(borrowed)) delete (media as unknown as Record<string, unknown>)[k];
      host.classList.remove('with-official');
    },
  };
}

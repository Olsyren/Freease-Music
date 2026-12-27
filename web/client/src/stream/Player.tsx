// Tampilan pemutar Freease Stream di atas engine.ts: kontrol, menu kualitas/server, subtitle, daftar episode di dalam
// pemutar, pintasan papan ketik, gestur HP, dan remote TV. Elemen <video>-nya bertahan saat pindah episode, jadi layar
// penuh tidak keluar.
import { leave, useBack } from '../lib/back';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle, Captions, Check, ChevronLeft, ChevronRight, FastForward, ListVideo, Maximize, Minimize, Pause, PictureInPicture2, Play,
  RectangleHorizontal, RotateCcw, RotateCw, Search, Settings2, SkipForward, Volume1, Volume2, VolumeX, WifiOff, X,
} from 'lucide-react';
import { toast } from '../lib/toast';
import { dpadOn, point, videoKeys } from '../lib/remote';
import { toggle as toggleMusic, usePlayer } from '../player/player';
import { fs, fmtClock, routes, type EpisodeData } from './api';
import { Engine, wantedQuality } from './engine';
import { heightOf, qualitiesOf, serverGroups } from './pick';
import { saveProgress, seenItem } from './store';
import { EpisodeList, type SeenMap } from './EpisodeList';

const ls = {
  get: (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* */ } },
};
const flag = (k: string, d: boolean) => ls.get(k, d ? '1' : '0') === '1';
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const SUB_SIZES = [['kecil', 'Kecil'], ['sedang', 'Sedang'], ['besar', 'Besar']] as const;
const hover = () => matchMedia('(hover: hover)').matches;

/** Sandbox tanpa allow-popups/top-navigation/downloads/forms/modals: iklan pop-up, pengalihan & unduhan diblokir. */
const SANDBOX = 'allow-scripts allow-same-origin allow-presentation';

function SeekBar({ v, onSeek }: { v: HTMLVideoElement | null; onSeek: (t: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [, force] = useState(0);
  const [drag, setDrag] = useState<number | null>(null);
  const [hov, setHov] = useState<number | null>(null);
  useEffect(() => { const t = setInterval(() => force((x) => x + 1), 250); return () => clearInterval(t); }, []);
  const dur = v?.duration && isFinite(v.duration) ? v.duration : 0;
  const cur = drag ?? v?.currentTime ?? 0;
  let buf = 0;
  if (v && dur) for (let i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= v.currentTime + 1) buf = Math.max(buf, v.buffered.end(i));
  const at = (x: number) => { const r = ref.current!.getBoundingClientRect(); return Math.max(0, Math.min(1, (x - r.left) / r.width)) * dur; };
  const pct = (t: number) => `${dur ? (t / dur) * 100 : 0}%`;
  return (
    <div
      ref={ref} className={`vseek ${drag != null ? 'drag' : ''}`} role="slider" tabIndex={0} aria-label="Posisi video"
      aria-valuemin={0} aria-valuemax={Math.round(dur)} aria-valuenow={Math.round(cur)} aria-valuetext={`${fmtClock(cur)} dari ${fmtClock(dur)}`}
      onPointerDown={(e) => { if (!dur) return; e.stopPropagation(); (e.target as HTMLElement).setPointerCapture(e.pointerId); setDrag(at(e.clientX)); }}
      onPointerMove={(e) => { if (!dur) return; const t = at(e.clientX); setHov(t); if (drag != null) setDrag(t); }}
      onPointerLeave={() => setHov(null)}
      onPointerUp={(e) => { if (drag == null) return; onSeek(at(e.clientX)); setDrag(null); setHov(null); }}
      onPointerCancel={() => setDrag(null)}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="track"><div className="buf" style={{ width: pct(buf) }} /><div className="fill" style={{ width: pct(cur) }} /></div>
      <div className="knob" style={{ left: pct(cur) }} />
      {(drag ?? hov) != null && <div className="tip" style={{ left: `clamp(28px, ${pct(drag ?? hov!)}, calc(100% - 28px))` }}>{fmtClock(drag ?? hov!)}</div>}
    </div>
  );
}

/** Subtitle digambar sendiri: gayanya sama di semua browser dan naik saat kontrol tampil. */
function useCues(v: HTMLVideoElement | null, on: boolean, key: string) {
  const [text, setText] = useState('');
  useEffect(() => {
    setText('');
    if (!v || !on || !key) return;
    const tt = v.textTracks[0];
    if (!tt) return;
    tt.mode = 'hidden';
    const show = () => setText([...(tt.activeCues ?? [])].map((c) => (c as VTTCue).text.replace(/<[^>]+>/g, '')).join('\n'));
    // Layar penuh bawaan iPhone cuma menampilkan <video>-nya, jadi di sana subtitle browser yang dipakai.
    const inn = () => { tt.mode = 'showing'; }, out = () => { tt.mode = 'hidden'; };
    tt.addEventListener('cuechange', show);
    v.addEventListener('webkitbeginfullscreen', inn);
    v.addEventListener('webkitendfullscreen', out);
    return () => { tt.removeEventListener('cuechange', show); v.removeEventListener('webkitbeginfullscreen', inn); v.removeEventListener('webkitendfullscreen', out); tt.mode = 'disabled'; };
  }, [v, on, key]);
  return text;
}

function Row({ on, onClick, children, sub, arrow }: { on?: boolean; onClick: () => void; children: React.ReactNode; sub?: React.ReactNode; arrow?: boolean }) {
  return <button className={on ? 'on' : ''} data-tv-first={on || undefined} onClick={onClick}><span>{children}</span><span className="sub">{sub}{on && <Check size={16} />}{arrow && <ChevronRight size={16} />}</span></button>;
}

type Panel = null | 'menu' | 'quality' | 'server' | 'speed' | 'sub' | 'episodes';

export function Player({ ep, pending, episodes, seen, theater, setTheater }: {
  ep: EpisodeData; pending: string | null; episodes: EpisodeData['episodes']; seen: SeenMap; theater: boolean; setTheater: (v: boolean) => void;
}) {
  const nav = useNavigate();
  const box = useRef<HTMLDivElement>(null);
  const [v, setV] = useState<HTMLVideoElement | null>(null);
  const eng = useRef<Engine | null>(null);
  const anime = ep.anime;

  const [playing, setPlaying] = useState(false);
  const [idle, setIdle] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [flash, setFlash] = useState<{ t: string; side: 'l' | 'r' | 'c'; k: number } | null>(null);
  const [notice, setNotice] = useState('');
  const [full, setFull] = useState(false);
  const [vol, setVol] = useState(() => Number(ls.get('fs-volume', '1')));
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [fast, setFast] = useState(false);
  const [fill, setFill] = useState(() => flag('fs-fill', false));
  const [autoNext, setAutoNext] = useState(() => flag('fs-autonext', true));
  const [subOn, setSubOn] = useState(() => flag('fs-sub', true));
  const [subLang, setSubLang] = useState(() => ls.get('fs-sublang', 'id'));
  const [subSize, setSubSize] = useState(() => ls.get('fs-subsize', 'sedang'));
  const [resumed, setResumed] = useState(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [, tick] = useState(0);

  const noop = useRef({ sub: () => () => {}, get: () => null as null | Engine['state'] });
  const st = useSyncExternalStore(eng.current?.subscribe ?? noop.current.sub, eng.current?.get ?? noop.current.get);
  const src = st?.src ?? null;
  const list = st?.list ?? [];
  // Sampai mesin membuka episode ini, yang tampil masih video episode sebelumnya.
  const phase = pending || eng.current?.episodeId !== ep.id ? 'loading' : st?.phase ?? 'loading';
  const embed = phase === 'embed';
  const waiting = phase === 'loading' || phase === 'search' || (phase === 'play' && !!v && v.readyState < 3 && playing);
  const controls = !embed && phase !== 'failed';

  // ------------------------------------------------------------------ mesin & episode
  useEffect(() => {
    if (!v) return;
    const e = new Engine(v);
    eng.current = e;
    tick((n) => n + 1);
    return () => { e.destroy(); eng.current = null; };
  }, [v]);

  const save = useCallback(() => {
    const e = eng.current;
    if (!v || !anime || !e?.live || e.episodeId !== ep.id || !v.duration || !isFinite(v.duration) || v.currentTime < 3) return;
    void saveProgress({ kind: 'anime', id: anime.id, title: anime.title, cover: anime.cover, itemId: ep.id, itemLabel: `Episode ${ep.number}`, pos: v.currentTime, dur: v.duration });
  }, [v, anime, ep]);
  useEffect(() => {
    const t = setInterval(() => { if (v && !v.paused) save(); }, 5000);
    // Saat dijeda juga: menulis ketika halaman ditutup sering tidak sempat selesai.
    window.addEventListener('pagehide', save);
    v?.addEventListener('pause', save);
    return () => { clearInterval(t); window.removeEventListener('pagehide', save); v?.removeEventListener('pause', save); save(); };
  }, [save, v]);

  useEffect(() => {
    if (!v) return;
    let alive = true;
    setCountdown(null); setPanel(null); setResumed(0); setNotice('');
    const old = Promise.race([seenItem('anime', ep.id).catch(() => undefined), new Promise<undefined>((r) => setTimeout(r, 600))]);
    void old.then((s) => {
      if (!alive) return;
      const at = s && s.pos > 15 && (!s.dur || s.pos < s.dur - Math.min(45, s.dur * 0.1)) ? s.pos : 0;
      eng.current?.open(ep, at);
      if (at) setResumed(at);
    });
    return () => { alive = false; };
  }, [ep, v]);
  useEffect(() => { if (pending) v?.pause(); }, [pending, v]);

  // Pemutar luar tidak memberi tahu posisinya: cukup catat bahwa episode ini sedang ditonton.
  useEffect(() => {
    if (embed && anime) void saveProgress({ kind: 'anime', id: anime.id, title: anime.title, cover: anime.cover, itemId: ep.id, itemLabel: `Episode ${ep.number}`, pos: 0, dur: 0 });
  }, [embed, anime, ep]);

  useEffect(() => { if (!st?.notice) return; setNotice(st.notice.text); const t = setTimeout(() => setNotice(''), 4500); return () => clearTimeout(t); }, [st?.notice]);
  useEffect(() => { if (!resumed || phase !== 'play') return; const t = setTimeout(() => setResumed(0), 9000); return () => clearTimeout(t); }, [resumed, phase]);

  // ------------------------------------------------------------------ kontrol
  const idleTimer = useRef<ReturnType<typeof setTimeout>>();
  const show = useCallback(() => {
    setIdle(false);
    clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => { if (v && !v.paused) setIdle(true); }, dpadOn() ? 5000 : 3000);
  }, [v]);
  useEffect(() => { show(); return () => clearTimeout(idleTimer.current); }, [show, ep.id]);
  const hidden = idle && playing && !panel && phase === 'play';
  const say = (t: string, side: 'l' | 'r' | 'c' = 'c') => setFlash({ t, side, k: Date.now() });
  useEffect(() => { if (!flash) return; const t = setTimeout(() => setFlash(null), 700); return () => clearTimeout(t); }, [flash]);

  const go = (id: string) => { setCountdown(null); setPanel(null); if (id !== ep.id) leave(() => nav(routes.watch(id), { replace: true })); };
  useBack(!!panel, () => setPanel(null));
  const toggle = () => { if (!v) return; if (v.paused) void v.play().catch(() => {}); else v.pause(); };
  const seekTo = (t: number) => { if (v?.duration) v.currentTime = Math.max(0, Math.min(v.duration - 0.5, t)); };
  // Ketukan beruntun dijumlahkan: +10, +20, +30.
  const run = useRef({ at: 0, sum: 0 });
  const seekBy = (d: number) => {
    if (!v?.duration) return;
    const now = Date.now(), r = run.current;
    run.current = { at: now, sum: now - r.at < 700 && Math.sign(r.sum) === Math.sign(d) ? r.sum + d : d };
    seekTo(v.currentTime + d);
    say(`${run.current.sum > 0 ? '+' : ''}${run.current.sum} dtk`, d > 0 ? 'r' : 'l');
    show();
  };
  const setVolume = (n: number) => { n = Math.max(0, Math.min(1, n)); setVol(n); if (n) ls.set('fs-volume', String(n)); if (v) { v.volume = n; v.muted = n === 0; } setMuted(n === 0); };
  const setRate = (r: number) => { if (v) v.playbackRate = r; setSpeed(r); };
  const byTurn = useRef(false);
  const fullscreen = useCallback(async (turned = false) => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (box.current?.requestFullscreen) {
        await box.current.requestFullscreen();
        byTurn.current = turned;
        if (!turned) await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })?.lock?.('landscape').catch(() => {});
      } else (v as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null)?.webkitEnterFullscreen?.();
    } catch { /* tidak diizinkan browser */ }
  }, [v]);
  useEffect(() => { const h = () => setFull(!!document.fullscreenElement); document.addEventListener('fullscreenchange', h); return () => document.removeEventListener('fullscreenchange', h); }, []);
  // HP dimiringkan saat menonton → layar penuh; ditegakkan lagi → kembali.
  useEffect(() => {
    if (hover() || !screen.orientation) return;
    const h = () => {
      const wide = screen.orientation.type.startsWith('landscape');
      if (wide && !document.fullscreenElement && v && !v.paused) void fullscreen(true);
      else if (!wide && document.fullscreenElement && byTurn.current) void document.exitFullscreen().catch(() => {});
    };
    screen.orientation.addEventListener('change', h);
    return () => screen.orientation.removeEventListener('change', h);
  }, [v, fullscreen]);
  const pip = async () => {
    try { if (document.pictureInPictureElement) await document.exitPictureInPicture(); else await v?.requestPictureInPicture(); } catch { toast('Gambar-dalam-gambar tidak didukung browser ini'); }
  };
  const goBack = () => { if (document.fullscreenElement) void document.exitFullscreen(); else nav(anime ? routes.anime(anime.id) : '/stream'); };

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key === 'Escape' && panel) { e.preventDefault(); setPanel(null); return; }
      if ((el.closest('input, textarea, select, [contenteditable]') && !el.closest('[data-remote-trap]')) || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 't' && !e.shiftKey) { setTheater(!theater); return; }
      if (k === 'n' && e.shiftKey && ep.next) { go(ep.next.id); return; }
      if (k === 'p' && e.shiftKey && ep.prev) { go(ep.prev.id); return; }
      if (!v || embed) return;
      if (panel && k.startsWith('arrow')) {
        // Panah memilih isi panel yang terbuka.
        const all = [...box.current!.querySelectorAll<HTMLElement>('.vmenu button:not(:disabled), .vmenu input')];
        const i = all.indexOf(document.activeElement as HTMLElement);
        e.preventDefault(); all[Math.max(0, Math.min(all.length - 1, i + (k === 'arrowdown' || k === 'arrowright' ? 1 : -1)))]?.focus(); return;
      }
      if (k === ' ' || k === 'k') { if (k === ' ' && el.closest('button')) return; e.preventDefault(); toggle(); }
      else if (k === 'arrowright' || k === 'l') { e.preventDefault(); seekBy(k === 'l' ? 10 : 5); }
      else if (k === 'arrowleft' || k === 'j') { e.preventDefault(); seekBy(k === 'j' ? -10 : -5); }
      else if (k === 'arrowup') { e.preventDefault(); setVolume(vol + 0.1); say(`Volume ${Math.round(Math.min(1, vol + 0.1) * 100)}%`); }
      else if (k === 'arrowdown') { e.preventDefault(); setVolume(vol - 0.1); say(`Volume ${Math.round(Math.max(0, vol - 0.1) * 100)}%`); }
      else if (k === 'f') void fullscreen();
      else if (k === 'm') setVolume(muted || vol === 0 ? Number(ls.get('fs-volume', '1')) || 1 : 0);
      else if (k === 'c' && src?.subs?.length) { setSubOn(!subOn); ls.set('fs-sub', subOn ? '0' : '1'); say(subOn ? 'Subtitle mati' : 'Subtitle nyala'); }
      else if (k === 'e' && episodes.length) setPanel(panel === 'episodes' ? null : 'episodes');
      else if (k === 'i') void pip();
      else if (k === '>' || k === '<') { const r = SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, SPEEDS.indexOf(v.playbackRate) + (k === '>' ? 1 : -1)))] ?? 1; setRate(r); say(`${r}×`); }
      else if (/^[0-9]$/.test(k)) seekTo((Number(k) / 10) * v.duration);
      else return;
      show();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });

  // Remote TV: selama kontrol tersembunyi, kiri/kanan memundur-majukan; OK dan atas/bawah memunculkan kontrol.
  useEffect(() => {
    videoKeys.on = (k) => {
      if (!hidden) { show(); return false; }
      if (k === 'left' || k === 'right') seekBy(k === 'right' ? 10 : -10);
      else { show(); point(box.current?.querySelector<HTMLElement>('.vctl [data-tv-first]')); }
      return true;
    };
    return () => { videoKeys.on = null; };
  });

  // ------------------------------------------------------------------ episode berikutnya
  const next = ep.next;
  const onTime = () => {
    if (!v || !next || !v.duration || !isFinite(v.duration)) return;
    if (v.duration - v.currentTime < 150) fs.prepare(next.id);
  };
  useEffect(() => {
    if (countdown == null) return;
    if (countdown <= 0) { setCountdown(null); if (next) go(next.id); return; }
    const t = setTimeout(() => setCountdown((c) => (c == null ? null : c - 1)), 1000);
    return () => clearTimeout(t);
  }, [countdown]); // eslint-disable-line react-hooks/exhaustive-deps

  // Media Session (kontrol di layar kunci / notifikasi)
  useEffect(() => {
    if (!('mediaSession' in navigator) || !anime) return;
    const ms = navigator.mediaSession;
    ms.metadata = new MediaMetadata({ title: `${anime.title} — Episode ${ep.number}`, artist: 'Freease Stream', artwork: anime.cover ? [{ src: new URL(anime.cover, location.href).href, sizes: '512x512' }] : [] });
    const set = (a: MediaSessionAction, f: MediaSessionActionHandler | null) => { try { ms.setActionHandler(a, f); } catch { /* tidak dikenal browser ini */ } };
    set('play', () => void v?.play());
    set('pause', () => v?.pause());
    set('seekbackward', () => seekBy(-10));
    set('seekforward', () => seekBy(10));
    set('seekto', (d) => { if (d.seekTime != null) seekTo(d.seekTime); });
    set('nexttrack', ep.next ? () => go(ep.next!.id) : null);
    set('previoustrack', ep.prev ? () => go(ep.prev!.id) : null);
  }, [anime, ep, v]); // eslint-disable-line react-hooks/exhaustive-deps

  // ------------------------------------------------------------------ sentuhan
  // Ketuk = tampil/sembunyikan kontrol, ketuk dua kali di sisi = ±10 dtk, tahan = 2× cepat.
  const lastTap = useRef(0);
  const hold = useRef<{ t: ReturnType<typeof setTimeout> | null; on: boolean; rate: number }>({ t: null, on: false, rate: 1 });
  const ignore = (e: { target: EventTarget }) => !!(e.target as HTMLElement).closest('button, input, .vseek, .vmenu, .vback, .vnext, .verr, .vembed-bar');
  const onDown = (e: React.PointerEvent) => {
    if (ignore(e) || !v || embed) return;
    hold.current.t = setTimeout(() => {
      if (v.paused) return;
      hold.current = { t: null, on: true, rate: v.playbackRate };
      v.playbackRate = 2; setFast(true);
    }, 500);
  };
  const onUp = () => {
    if (hold.current.t) clearTimeout(hold.current.t);
    hold.current.t = null;
    if (hold.current.on) { if (v) v.playbackRate = hold.current.rate; setFast(false); setTimeout(() => { hold.current.on = false; }, 50); }
  };
  const onTap = (e: React.MouseEvent) => {
    if (ignore(e) || hold.current.on || embed) return;
    if (panel) { setPanel(null); return; }
    const r = box.current!.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const now = Date.now();
    if (now - lastTap.current < 320 && (x < 0.35 || x > 0.65)) { seekBy(x < 0.5 ? -10 : 10); lastTap.current = now; return; }
    lastTap.current = now;
    if (hover()) { toggle(); show(); } else if (idle || !playing) show(); else setIdle(true);
  };

  // ------------------------------------------------------------------ isi layar
  const dur = v?.duration && isFinite(v.duration) ? v.duration : 0;
  const left = dur - (v?.currentTime ?? 0);
  const VolIcon = muted || vol === 0 ? VolumeX : vol < 0.5 ? Volume1 : Volume2;
  const subs = src?.subs ?? [];
  const track = subs.find((s) => s.lang === subLang) ?? subs[0];
  const cue = useCues(v, subOn, track?.url ?? '');
  const want = wantedQuality();
  const shownQ = st?.height || heightOf(src?.quality ?? '');
  const qLabel = shownQ ? `${shownQ}p` : 'Auto';
  const quals = qualitiesOf(list, st?.levels ?? []);
  const groups = serverGroups(list);
  const outside = list.filter((s) => s.type === 'embed');
  const showIntro = phase === 'play' && playing && (v?.currentTime ?? 0) > 5 && (v?.currentTime ?? 0) < 240 && dur > 600;
  const showNext = !!next && phase === 'play' && dur > 600 && left < 90 && left > 1 && countdown == null;
  const stop = (f: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); f(); };
  const head = (t: string) => <div className="vhead"><button className="icon-btn sm" data-tv-last aria-label="Kembali ke menu" onClick={() => setPanel('menu')}><ChevronLeft size={20} /></button><b>{t}</b></div>;
  const lookBtn = anime && !list.some((s) => s.from) && (st?.looking ? <button disabled><span>Mencari di sumber lain…</span></button>
    : <button onClick={() => void eng.current?.look()}><span><Search size={14} style={{ verticalAlign: -2, marginRight: 6 }} />Cari server di sumber lain</span></button>);

  return (
    <div
      ref={box} data-ep={ep.id} data-phase={phase} data-server={src ? `${src.label} ${src.quality}` : ''} className={`vplayer on-media ${hidden ? 'idle' : ''} ${fill ? 'fill' : ''}`} tabIndex={-1}
      onMouseMove={() => hover() && show()} onClick={onTap} onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={onUp} onContextMenu={(e) => hold.current.on && e.preventDefault()}
      onDoubleClick={(e) => { if (hover() && !ignore(e) && !embed) void fullscreen(); }}
    >
      <video
        ref={setV} playsInline preload="auto" style={{ display: embed ? 'none' : 'block' }}
        onLoadedMetadata={(e) => { e.currentTarget.volume = vol; e.currentTarget.muted = muted; e.currentTarget.playbackRate = speed; }}
        onPlay={() => { setPlaying(true); setCountdown(null); if (usePlayer.getState().playing) toggleMusic(); show(); }}
        onPause={() => { setPlaying(false); setIdle(false); save(); }}
        onWaiting={() => tick((n) => n + 1)} onPlaying={() => tick((n) => n + 1)} onCanPlay={() => tick((n) => n + 1)}
        onTimeUpdate={onTime}
        onEnded={() => { save(); setPlaying(false); if (next && autoNext) setCountdown(6); }}
        onRateChange={(e) => { if (!hold.current.on) setSpeed(e.currentTarget.playbackRate); }}
      >
        {track && !embed && <track key={track.url} kind="subtitles" src={track.url} srcLang={track.lang} label={track.label} default />}
      </video>
      {cue && subOn && <div className={`vsub ${subSize} ${hidden ? '' : 'up'}`}><span>{cue}</span></div>}

      {embed && src && (
        <>
          <iframe key={src.url} src={src.url} sandbox={SANDBOX} allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowFullScreen referrerPolicy="origin" title={`Server ${src.label}`} className="vembed" />
          <div className="vembed-bar" onClick={(e) => e.stopPropagation()}>
            <span className="tag" title="Pemutar dari situs lain, dikunci sandbox: pop-up, pengalihan & unduhan diblokir">{src.label} · pemutar luar</span>
            <button className="btn sm" onClick={() => eng.current?.retry()}><RotateCw size={14} />Coba tanpa iklan</button>
            <button className={`icon-btn sm ${panel ? 'on' : ''}`} aria-label="Ganti server" onClick={() => setPanel(panel ? null : 'server')}><Settings2 size={18} /></button>
          </div>
        </>
      )}

      {waiting && !st?.blocked && (
        <div className="vwait">
          <div className="spinner" style={{ width: 44, height: 44 }} />
          {pending ? <span>{pending}</span> : phase !== 'play' && st?.note ? <span>{st.note}</span> : null}
          {st?.slow && phase !== 'search' && !pending && (
            <div className="vslow">
              <span>Sinyal lambat, sabar sebentar…</span>
              {eng.current?.canLower() && <button className="btn sm" onClick={stop(() => { eng.current?.lower(); })}>Turunkan kualitas</button>}
            </div>
          )}
        </div>
      )}
      {phase === 'offline' && <div className="vwait"><WifiOff size={34} /><span>Internet terputus. Video dilanjutkan sendiri begitu tersambung.</span></div>}
      {notice && <div className="vtoast" role="status">{notice}</div>}
      {flash && <div key={flash.k} className={`vflash ${flash.side}`}>{flash.side === 'l' ? <RotateCcw size={18} /> : flash.side === 'r' ? <RotateCw size={18} /> : null}{flash.t}</div>}
      {fast && <div className="vfast"><FastForward size={16} />2× cepat</div>}

      {controls && <div className="vctl">
        <div className="vtop">
          <button className="icon-btn" aria-label="Kembali" onClick={stop(goBack)}><ChevronLeft size={24} /></button>
          <div className="t ellipsis">{anime?.title} · Episode {ep.number}</div>
          {phase === 'play' && <button className="tag vq" aria-label="Kualitas gambar" onClick={stop(() => setPanel(panel === 'quality' ? null : 'quality'))}>{want ? qLabel : `Auto · ${qLabel}`}</button>}
        </div>
        {(!waiting || st?.blocked) && phase !== 'offline' && <div className="vmid">
          <button className="icon-btn" aria-label="Mundur 10 detik" onClick={stop(() => seekBy(-10))}><RotateCcw size={24} /></button>
          <button className="play-btn grad" aria-label={playing ? 'Jeda' : 'Putar'} onClick={stop(() => { toggle(); show(); })}>{playing ? <Pause size={30} fill="currentColor" /> : <Play size={30} fill="currentColor" style={{ marginLeft: 3 }} />}</button>
          <button className="icon-btn" aria-label="Maju 10 detik" onClick={stop(() => seekBy(10))}><RotateCw size={24} /></button>
        </div>}
        <div className="vbottom">
          <div className="vskip">
            {resumed > 0 && phase === 'play' && <button className="btn sm" onClick={stop(() => { seekTo(0); setResumed(0); })}><RotateCcw size={15} />Mulai dari awal</button>}
            {showIntro && !resumed && <button className="btn sm" onClick={stop(() => seekBy(85))}><FastForward size={15} />Lewati intro</button>}
            {showNext && <button className="btn sm" onClick={stop(() => go(next!.id))}><SkipForward size={15} />Episode {next!.number}</button>}
          </div>
          <SeekBar v={v} onSeek={seekTo} />
          <div className="row">
            <button className="icon-btn sm" data-tv-first aria-label={playing ? 'Jeda' : 'Putar'} onClick={stop(toggle)}>{playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}</button>
            {next && <button className="icon-btn sm" aria-label="Episode berikutnya" title="Episode berikutnya (Shift+N)" onClick={stop(() => go(next.id))}><SkipForward size={19} fill="currentColor" /></button>}
            <button className="icon-btn sm vmute" aria-label="Bisukan" onClick={stop(() => setVolume(muted || vol === 0 ? Number(ls.get('fs-volume', '1')) || 1 : 0))}><VolIcon size={19} /></button>
            <input type="range" min={0} max={1} step={0.05} value={muted ? 0 : vol} onChange={(e) => setVolume(Number(e.target.value))} onClick={(e) => e.stopPropagation()} aria-label="Volume" className="vvol" />
            <span className="time">{fmtClock(v?.currentTime ?? 0)} / {fmtClock(dur)}</span>
            <span className="sp" />
            {speed !== 1 && <button className="tag vq" onClick={stop(() => setPanel('speed'))}>{speed}×</button>}
            {subs.length > 0 && <button className={`icon-btn sm ${subOn ? 'on' : ''}`} aria-label="Subtitle" title="Subtitle (C)" onClick={stop(() => setPanel(panel === 'sub' ? null : 'sub'))}><Captions size={20} /></button>}
            {episodes.length > 1 && <button className={`icon-btn sm ${panel === 'episodes' ? 'on' : ''}`} aria-label="Daftar episode" title="Daftar episode (E)" onClick={stop(() => setPanel(panel === 'episodes' ? null : 'episodes'))}><ListVideo size={20} /></button>}
            <button className={`icon-btn sm ${panel === 'menu' ? 'on' : ''}`} aria-label="Pengaturan pemutar" title="Kualitas, server, kecepatan" onClick={stop(() => setPanel(panel ? null : 'menu'))}><Settings2 size={19} /></button>
            {'pictureInPictureEnabled' in document && document.pictureInPictureEnabled && <button className="icon-btn sm hide-mobile" aria-label="Gambar dalam gambar" title="Gambar dalam gambar (I)" onClick={stop(() => void pip())}><PictureInPicture2 size={19} /></button>}
            <button className={`icon-btn sm theater-btn ${theater ? 'on' : ''}`} aria-label="Mode bioskop" title="Mode bioskop (T)" onClick={stop(() => setTheater(!theater))}><RectangleHorizontal size={19} /></button>
            <button className="icon-btn sm" aria-label="Layar penuh" title="Layar penuh (F)" onClick={stop(() => void fullscreen())}>{full ? <Minimize size={20} /> : <Maximize size={20} />}</button>
          </div>
        </div>
      </div>}

      {panel && <div className="vback" onClick={stop(() => setPanel(null))} />}
      {panel && (
        <div className={`vmenu ${panel === 'episodes' ? 'veps' : ''}`} role="dialog" aria-label="Pengaturan pemutar" onClick={(e) => e.stopPropagation()}>
          <button className="icon-btn sm vclose" data-tv-last aria-label="Tutup" onClick={() => setPanel(null)}><X size={18} /></button>
          {panel === 'menu' && <>
            <div className="vhead"><b>Pengaturan pemutar</b></div>
            <Row onClick={() => setPanel('quality')} sub={want ? `${want}p` : `Otomatis · ${qLabel}`} arrow>Kualitas</Row>
            <Row onClick={() => setPanel('server')} sub={src ? `${src.from ? `${src.from} · ` : ''}${src.label}` : ''} arrow>Server</Row>
            {subs.length > 0 && <Row onClick={() => setPanel('sub')} sub={subOn ? track?.label : 'Mati'} arrow>Subtitle</Row>}
            <Row onClick={() => setPanel('speed')} sub={`${speed}×`} arrow>Kecepatan</Row>
            <Row onClick={() => { ls.set('fs-fill', fill ? '0' : '1'); setFill(!fill); }} sub={fill ? 'Nyala' : 'Mati'}>Penuhi layar</Row>
            <Row onClick={() => { ls.set('fs-autonext', autoNext ? '0' : '1'); setAutoNext(!autoNext); }} sub={autoNext ? 'Nyala' : 'Mati'}>Lanjut episode otomatis</Row>
          </>}
          {panel === 'quality' && <>
            {head('Kualitas')}
            <Row on={!want} onClick={() => { eng.current?.setQuality(0); setPanel(null); }} sub={want ? 'sesuai sinyal' : qLabel}>Otomatis</Row>
            {quals.map((h) => <Row key={h} on={want === h} onClick={() => { eng.current?.setQuality(h); setPanel(null); }}>{h}p{h >= 1080 ? ' HD' : ''}</Row>)}
            <p className="sub vnote">Otomatis menurunkan gambar saat sinyal lambat. Pilihan lain dipakai terus, juga di episode berikutnya.</p>
          </>}
          {panel === 'server' && <>
            {head('Server')}
            {groups.map((g) => <Row key={g.name} on={!!src && g.items.some((s) => s.url === src.url)} sub={g.heights.length ? `${g.heights[0]}p` : 'Auto'}
              onClick={() => { const s = g.items.find((x) => heightOf(x.quality) === shownQ) ?? g.items.find((x) => heightOf(x.quality) <= 720) ?? g.items[0]; eng.current?.pick(s); setPanel(null); }}>{g.name}</Row>)}
            {!groups.length && <p className="sub vnote">Belum ada server tanpa iklan untuk episode ini.</p>}
            {lookBtn}
            {outside.length > 0 && <>
              <h4>Pemutar luar</h4>
              {outside.map((s) => <Row key={s.url} on={s.url === src?.url} onClick={() => { eng.current?.pick(s); setPanel(null); }} sub={heightOf(s.quality) ? s.quality : ''}>{s.from ? `${s.from} · ` : ''}{s.label}</Row>)}
              <p className="sub vnote">Pemutar situs lain bisa meminta iklan; pop-up, pengalihan dan unduhan sudah diblokir. Pakai kalau server di atas habis.</p>
            </>}
          </>}
          {panel === 'speed' && <>{head('Kecepatan')}{SPEEDS.map((r) => <Row key={r} on={speed === r} onClick={() => { setRate(r); setPanel(null); }}>{r === 1 ? 'Normal' : `${r}×`}</Row>)}</>}
          {panel === 'sub' && <>
            {head('Subtitle')}
            <Row on={!subOn} onClick={() => { ls.set('fs-sub', '0'); setSubOn(false); }}>Mati</Row>
            {subs.map((s) => <Row key={s.url} on={subOn && s.url === track?.url} onClick={() => { ls.set('fs-sub', '1'); ls.set('fs-sublang', s.lang); setSubOn(true); setSubLang(s.lang); }}>{s.label}</Row>)}
            <h4>Ukuran huruf</h4>
            <div className="vspeeds">{SUB_SIZES.map(([k, l]) => <button key={k} className={`chip ${subSize === k ? 'on' : ''}`} onClick={() => { ls.set('fs-subsize', k); setSubSize(k); }}>{l}</button>)}</div>
          </>}
          {panel === 'episodes' && <EpisodeList eps={episodes} id={ep.id} seen={seen} onPick={go} />}
        </div>
      )}

      {countdown != null && next && (
        <div className="vnext" onClick={(e) => e.stopPropagation()}>
          <div><div className="sub">Berikutnya dalam {countdown} detik</div><b>Episode {next.number}</b></div>
          <button className="btn sm primary" autoFocus onClick={() => go(next.id)}><Play size={14} fill="currentColor" />Putar</button>
          <button className="btn sm" onClick={() => setCountdown(null)}>Batal</button>
        </div>
      )}

      {phase === 'failed' && (
        <div className="verr" onClick={(e) => e.stopPropagation()}>
          <button className="icon-btn verr-back" aria-label="Kembali" onClick={goBack}><ChevronLeft size={24} /></button>
          <AlertTriangle size={36} />
          <b>Episode ini belum bisa diputar</b>
          <span className="sub">Sudah dicoba semua server, tautan baru, dan sumber lain. Biasanya karena videonya dihapus atau belum selesai diunggah.{ep.downloads.length ? ' Tautan unduhnya ada di bawah pemutar.' : ''}</span>
          <div className="vbtns">
            <button className="btn primary" autoFocus onClick={() => eng.current?.retry()}><RotateCw size={16} />Coba lagi</button>
            {next && <button className="btn" onClick={() => go(next.id)}>Episode {next.number}<SkipForward size={16} /></button>}
          </div>
        </div>
      )}
    </div>
  );
}

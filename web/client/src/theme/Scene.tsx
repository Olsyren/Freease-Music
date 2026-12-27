// Latar halaman tiap tema. Yang bergerak cuma transform/opacity, dan berhenti saat tab tidak terlihat,
// layar pemutar menutupinya, atau efek ringan dipilih.
import { useEffect, useRef, useState } from 'react';
import { art } from '../lib/api';
import { useOwnMedia } from '../lib/ownMedia';
import { useSettings, type OwnTheme } from '../lib/settings';
import { usePlayer } from '../player/player';
import { useUi } from '../components/uiState';
import { Komik, Kota, Piksel, Rimba, Sakura, Samudra } from './scenes';
import { liteOn, useLook, type Look } from './themes';
import { windPaths } from './wind';

const WIND = windPaths({ lines: 13, amp: 74, waves: 0.8, w: 1600, h: 900, seed: 0.37, spread: 0.5 });

/** Bintang digambar sekali ke kanvas: ribuan titik tanpa ribuan elemen. */
function Stars({ count, seed = 7 }: { count: number; seed?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const draw = () => {
      const w = el.clientWidth, h = el.clientHeight, dpr = Math.min(2, devicePixelRatio || 1);
      if (!w || !h) return;
      el.width = w * dpr; el.height = h * dpr;
      const g = el.getContext('2d')!;
      g.scale(dpr, dpr);
      let s = seed;
      const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
      const n = Math.round((count * w * h) / 900_000) + 30;
      for (let i = 0; i < n; i++) {
        const x = rnd() * w, y = rnd() * h, m = rnd() ** 5, r = 0.35 + m * 1.35, warm = rnd();
        g.globalAlpha = 0.25 + rnd() * 0.6;
        g.fillStyle = warm > 0.82 ? '#ffd9ae' : warm < 0.2 ? '#a9d4ff' : '#ffffff';
        g.beginPath(); g.arc(x, y, r, 0, 6.3); g.fill();
        if (m > 0.55) { // bintang terang: garis silang tipis seperti foto teleskop
          g.globalAlpha *= 0.55; g.strokeStyle = g.fillStyle; g.lineWidth = 0.6;
          const L = r * 5.5;
          g.beginPath(); g.moveTo(x - L, y); g.lineTo(x + L, y); g.moveTo(x, y - L); g.lineTo(x, y + L); g.stroke();
        }
      }
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    return () => ro.disconnect();
  }, [count, seed]);
  return <canvas ref={ref} className="sc-stars" />;
}

function Cloud({ style }: { style: React.CSSProperties }) {
  return (
    <svg className="sc-cloud" viewBox="0 0 620 190" style={style} aria-hidden="true">
      <defs><linearGradient id="awan" x1="0" y1="0" x2="0" y2="1"><stop offset=".25" stopColor="currentColor" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></linearGradient></defs>
      <path fill="url(#awan)" d="M92 176c-46 0-80-22-80-52s30-50 68-50c8-38 46-62 92-58C206-8 268-4 296 30c34-18 84-10 104 22 46-12 96 8 104 44 50-2 104 14 104 42 0 26-40 38-92 38Z" />
    </svg>
  );
}

function CoverLight() {
  const song = usePlayer((s) => s.queue[s.index]);
  const src = song ? art(song) : undefined;
  const [layers, setLayers] = useState<[string?, string?]>([]);
  const [top, setTop] = useState(0);
  useEffect(() => {
    if (!src || layers[top] === src) return;
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.onload = () => { const n = top ? 0 : 1; setLayers((l) => (n ? [l[0], src] : [src, l[1]])); setTop(n); };
    img.src = src;
    return () => { img.onload = null; };
  }, [src]); // eslint-disable-line react-hooks/exhaustive-deps
  return <>{[0, 1].map((i) => <div key={i} className={`sc-cover ${layers[i] && top === i && src ? 'show' : ''}`} style={{ backgroundImage: layers[i] ? `url("${layers[i]}")` : undefined }} />)}</>;
}

/** Foto atau video pengguna, lalu kerudung warnanya. `live` = videonya diputar; selain itu gambar diamnya. `held` = dijeda dulu. */
function OwnScene({ own, live, held }: { own: OwnTheme; live: boolean; held?: boolean }) {
  const media = useOwnMedia(own.id);
  const lite = useSettings(liteOn);
  const ref = useRef<HTMLVideoElement>(null);
  const moving = own.kind === 'video' && live && !lite && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  useEffect(() => {
    if (!moving || !media) return;
    const f = () => { const el = ref.current; if (el) document.hidden || held ? el.pause() : void el.play().catch(() => {}); };
    f();
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, [moving, media, held]);
  return (
    <>
      <div className={`sc-own ${own.blur ? 'soft' : ''}`}>
        {media && (moving ? <video ref={ref} src={media.url} poster={media.poster} muted loop playsInline autoPlay disablePictureInPicture tabIndex={-1} /> : <img src={own.kind === 'video' ? media.poster : media.url} alt="" />)}
      </div>
      <div className="sc-veil" />
    </>
  );
}

export function SceneArt({ look, live = true, held }: { look: Look; live?: boolean; held?: boolean }) {
  const theme = look.id;
  if (look.own) return <OwnScene own={look.own} live={live} held={held} />;
  if (theme === 'kaca') {
    return (
      <>
        {live && <CoverLight />}
        <div className="sc-frost" />
        <svg className="sc-wind" viewBox="0 0 1600 900" preserveAspectRatio="none" aria-hidden="true">
          <g>{WIND.map((d, i) => <path key={i} d={d} opacity={0.1 + 0.34 * Math.sin((i / WIND.length) * Math.PI)} transform="scale(1.14 1)" />)}</g>
        </svg>
      </>
    );
  }
  if (theme === 'langit') {
    return (
      <>
        <div className="sc-sky" />
        <div className="sc-night"><Stars count={420} seed={91} /></div>
        <div className="sc-orb" />
        <Cloud style={{ left: '-8%', top: '16%' }} />
        <Cloud style={{ left: '56%', top: '34%', scale: '.72' }} />
        <Cloud style={{ left: '14%', top: '64%', scale: '1.25' }} />
      </>
    );
  }
  if (theme === 'galaksi') return <><div className="sc-nebula n1" /><div className="sc-nebula n2" /><Stars count={900} /></>;
  if (theme === 'nusantara') return <><div className="sc-soga" /><div className="sc-batik" /></>;
  if (theme === 'piringan') return <><div className="sc-stripes" /><div className="sc-paper" /></>;
  if (theme === 'samudra') return <Samudra />;
  if (theme === 'kota') return <Kota />;
  if (theme === 'sakura') return <Sakura />;
  if (theme === 'rimba') return <Rimba />;
  if (theme === 'piksel') return <Piksel />;
  if (theme === 'komik') return <Komik />;
  return null;
}

export function Scene() {
  const look = useLook();
  const covered = useUi((s) => s.nowPlaying); // layar pemutar punya latarnya sendiri
  useEffect(() => {
    const f = () => document.documentElement.classList.toggle('still', document.hidden);
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, []);
  return <div className="scene" key={look.own?.id ?? look.id} aria-hidden="true"><SceneArt look={look} held={covered} /></div>;
}

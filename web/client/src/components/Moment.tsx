// Latar "momen": potongan klip lagu yang sedang diputar, diambil dari bagian yang paling sering diputar ulang
// penontonnya. Lagu tanpa klip memakai sampulnya. Kliknya, suaranya, dan waktunya terpisah dari pemutar utama.
import { useEffect, useRef, useState } from 'react';
import { api, type Moment } from '../lib/api';
import { useSettings } from '../lib/settings';
import { isAudius, isLocalFile, type Song } from '../lib/types';
import { liteOn } from '../theme/themes';
import { CODECS } from '../player/video';

const known = new Map<string, Moment>();
const LOOP = 14;

type Net = Navigator & { connection?: { saveData?: boolean; effectiveType?: string } };
/** Hemat data atau sambungan lambat: tidak mengunduh klip hanya untuk latar. */
const thrifty = () => { const c = (navigator as Net).connection; return !!c?.saveData || /2g|3g/.test(c?.effectiveType || ''); };

/** Momen lagu ini; diminta sebentar sesudah layar pemutar terbuka supaya lagu yang cuma lewat tidak membebani server. */
export function useMoment(song: Song | undefined, open: boolean): Moment | null {
  const on = useSettings((s) => s.momentBg);
  const id = song && !isLocalFile(song.id) && !isAudius(song.id) && !song.yt ? song.id : '';
  const [got, setGot] = useState<{ id: string; m: Moment | null }>({ id: '', m: null });
  useEffect(() => {
    if (!id || !song || !open || !on || navigator.onLine === false) return;
    const hit = known.get(id);
    if (hit) { setGot({ id, m: hit }); return; }
    const ac = new AbortController();
    let t = 0;
    const ask = (left: number) => {
      api.moment(song, ac.signal).then((m) => {
        known.set(id, m);
        if (known.size > 60) known.delete(known.keys().next().value!);
        setGot({ id, m });
      }).catch((e) => { if (left && !ac.signal.aborted && e?.status === 503) t = window.setTimeout(() => ask(left - 1), 20_000); });
    };
    t = window.setTimeout(() => ask(1), 1200);
    return () => { clearTimeout(t); ac.abort(); };
  }, [id, open, on]); // eslint-disable-line react-hooks/exhaustive-deps
  return on && got.id === id ? got.m : null;
}

/** Klip bisu yang berulang mulai dari momennya. `onShow(true)` saat gambarnya benar-benar bergerak. */
export function MomentClip({ moment, onShow }: { moment: Moment; onShow: (v: boolean) => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [show, setShow] = useState(false);
  useEffect(() => { onShow(show); return () => onShow(false); }, [show]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const v = ref.current!;
    v.src = api.videoUrl(moment.video!, 720, CODECS);
    const f = () => { if (document.hidden) v.pause(); else void v.play().catch(() => {}); };
    document.addEventListener('visibilitychange', f);
    return () => { document.removeEventListener('visibilitychange', f); v.removeAttribute('src'); v.load(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <video
      ref={ref}
      className={`moment-clip ${show ? 'show' : ''}`}
      muted
      playsInline
      autoPlay
      aria-hidden="true"
      tabIndex={-1}
      onLoadedMetadata={(e) => { const v = e.currentTarget; v.currentTime = Math.min(moment.start, Math.max(0, v.duration - LOOP - 1)); }}
      onTimeUpdate={(e) => {
        const v = e.currentTarget, at = v.currentTime - Math.min(moment.start, Math.max(0, v.duration - LOOP - 1));
        if (at >= LOOP || at < -2) { v.currentTime -= at; return; }
        // Meredup sebentar di sambungan putarannya, jadi lompatannya tidak terlihat.
        setShow(at > 0.05 && at < LOOP - 1.1);
      }}
      onError={() => setShow(false)}
    />
  );
}

export function useMomentClip(moment: Moment | null, busy: boolean): boolean {
  const lite = useSettings(liteOn);
  return !!moment?.video && !busy && !lite && !thrifty() && !matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Kontur "paling sering diputar ulang" di atas bilah posisi. Penonton selalu berkurang dari awal ke akhir, jadi
 * kemiringan itu dibuang dulu; yang tersisa adalah bagian yang memang menonjol.
 */
export function heatPath(heat: number[], w = 300, h = 26): string {
  const n = heat.length;
  if (n < 20) return '';
  const skip = Math.ceil(n * 0.04), body = heat.slice(skip), mid = (body.length - 1) / 2;
  const mean = body.reduce((a, b) => a + b, 0) / body.length;
  const slope = body.reduce((a, v, i) => a + (i - mid) * (v - mean), 0) / body.reduce((a, _, i) => a + (i - mid) ** 2, 0);
  const rest = heat.map((v, i) => v - mean - slope * (i - skip - mid));
  rest.fill(rest[skip], 0, skip); // awal lagu selalu penuh karena semua orang mulai dari sana
  const lo = Math.min(...rest), span = Math.max(1, Math.max(...rest) - lo);
  const pts = rest.map((v, i) => [(i / (n - 1)) * w, h - ((v - lo) / span) * (h - 2)]);
  let d = `M0 ${h}L0 ${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const [x, y] = pts[i - 1], [nx, ny] = pts[i];
    d += `Q${x.toFixed(1)} ${y.toFixed(1)} ${((x + nx) / 2).toFixed(1)} ${((y + ny) / 2).toFixed(1)}`;
  }
  return `${d}L${w} ${pts[n - 1][1].toFixed(1)}L${w} ${h}Z`;
}

// Lirik melayang seperti di aplikasi Android: gelembung yang bisa digeser, di atas semua halaman Freease.
// Ketuk untuk membuka layar pemutar; letaknya diingat (disimpan sebagai bagian dari ukuran layar).
import { useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import { useSettings } from '../lib/settings';
import { pageZoom } from '../lib/zoom';
import { usePlayer } from '../player/player';
import { useLiveLines } from './Lyrics';
import { useUi } from './uiState';

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(lo, hi), Math.max(lo, v));

export function LyricBubble() {
  const on = useSettings((s) => s.bubble);
  const song = usePlayer((s) => s.queue[s.index]);
  const hidden = useUi((s) => s.nowPlaying);
  if (!on || !song || hidden) return null;
  return <Bubble />;
}

function Bubble() {
  const song = usePlayer((s) => s.queue[s.index]);
  const live = useLiveLines(song, 250);
  const set = useSettings((s) => s.set);
  const saved = useSettings((s) => s.bubbleAt);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number; to: { left: number; top: number } | null } | null>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const [held, setHeld] = useState(false);
  const { pathname } = useLocation();
  const nav = useNavigate();

  const fit = (left: number, top: number) => {
    const z = pageZoom(), w = innerWidth / z, h = innerHeight / z, r = box.current!;
    return { left: clamp(left, 8, w - r.offsetWidth - 8), top: clamp(top, 8, h - r.offsetHeight - 8) };
  };
  useLayoutEffect(() => {
    const place = () => {
      if (drag.current) return;
      const z = pageZoom(), w = innerWidth / z, h = innerHeight / z;
      // Letak awal: di HP di tengah, di atas tempat pemberitahuan muncul; di layar lebar di pojok kanan bawah.
      if (saved) setAt(fit(saved.x * w, saved.y * h));
      else if (w >= 900) setAt(fit(w - box.current!.offsetWidth - 28, h - box.current!.offsetHeight - 128));
      else setAt(fit((w - box.current!.offsetWidth) / 2, h * 0.42));
    };
    place();
    window.addEventListener('resize', place);
    // Di TV perbesaran halaman (kelas di <html>) baru terpasang sesudah halaman terbuka, tanpa peristiwa `resize`.
    const mo = new MutationObserver(place);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => { window.removeEventListener('resize', place); mo.disconnect(); };
  }, [saved]);

  const open = () => {
    if (/^\/stream|^\/$/.test(pathname)) nav('/music');
    useUi.getState().set({ nowPlaying: true });
  };
  return (
    <div
      ref={box}
      className={`bubble ${held ? 'held' : ''}`}
      role="button"
      tabIndex={0}
      aria-label="Lirik melayang; ketuk untuk membuka pemutar"
      style={at ? { left: at.left, top: at.top } : { visibility: 'hidden' }}
      onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) open(); }}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('button') || !at) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, y: e.clientY, ...at, to: null };
        setHeld(true);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const z = pageZoom(), dx = (e.clientX - d.x) / z, dy = (e.clientY - d.y) / z;
        if (d.to || Math.abs(dx) + Math.abs(dy) > 6) setAt(d.to = fit(d.left + dx, d.top + dy));
      }}
      onPointerUp={() => {
        const d = drag.current;
        drag.current = null;
        setHeld(false);
        if (!d) return;
        const z = pageZoom();
        if (d.to) set({ bubbleAt: { x: (d.to.left * z) / innerWidth, y: (d.to.top * z) / innerHeight } });
        else open();
      }}
      onPointerCancel={() => { drag.current = null; setHeld(false); }}
    >
      <b>{live ? live.now : song.title}</b>
      <span>{live ? live.next || song.title : song.artist}</span>
      <button aria-label="Tutup lirik melayang" onClick={() => set({ bubble: false })}><X size={16} /></button>
    </div>
  );
}

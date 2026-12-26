import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { pageZoom } from '../lib/zoom';

// Baris yang bisa digeser ke samping. Satu pasang tombol untuk semuanya, jadi tidak ada baris yang lupa diberi.
const ROWS = '.shelf, .chips, .watch-actions, .chapter-row, .ep-row';

interface Spot { row: HTMLElement; left: number; right: number; y: number; canL: boolean; canR: boolean }

function spotOf(row: HTMLElement): Spot | null {
  if (row.scrollWidth <= row.clientWidth + 4) return null;
  const r = row.getBoundingClientRect();
  const cover = row.querySelector('.cover, .vthumb, .poster, img');
  const c = cover?.getBoundingClientRect();
  const y = c && c.height > 20 ? c.top + c.height / 2 : r.top + r.height / 2;
  const z = pageZoom();
  return { row, left: r.left / z, right: r.right / z, y: y / z, canL: row.scrollLeft > 4, canR: row.scrollLeft + row.clientWidth < row.scrollWidth - 4 };
}

/**
 * Panah kiri/kanan di tepi baris yang sedang ditunjuk mouse/kursor remote. Menggeser baris dengan kursor TV
 * (atau mouse tanpa roda samping) dulu nyaris mustahil; di layar sentuh tidak tampil karena cukup digeser jari.
 */
export function RowArrows() {
  const [spot, setSpot] = useState<Spot | null>(null);
  useEffect(() => {
    if (!matchMedia('(hover: hover)').matches) return;
    let cur: HTMLElement | null = null;
    const refresh = () => setSpot(cur ? spotOf(cur) : null);
    const over = (e: PointerEvent) => {
      const t = e.target as Element;
      if (t.closest?.('.row-arrow')) return;
      const row = t.closest?.(ROWS) as HTMLElement | null;
      if (row === cur) return;
      cur?.removeEventListener('scroll', refresh);
      cur = row;
      cur?.addEventListener('scroll', refresh, { passive: true });
      refresh();
    };
    const scroll = () => { if (cur) refresh(); };
    document.addEventListener('pointerover', over);
    document.addEventListener('scroll', scroll, { capture: true, passive: true });
    window.addEventListener('resize', scroll);
    return () => {
      document.removeEventListener('pointerover', over);
      document.removeEventListener('scroll', scroll, { capture: true });
      window.removeEventListener('resize', scroll);
      cur?.removeEventListener('scroll', refresh);
    };
  }, []);
  if (!spot) return null;
  const go = (d: number) => spot.row.scrollBy({ left: d * Math.max(200, spot.row.clientWidth * 0.8), behavior: 'smooth' });
  return (
    <>
      {spot.canL && <button className="row-arrow" tabIndex={-1} aria-hidden style={{ left: spot.left + 6, top: spot.y }} onClick={() => go(-1)}><ChevronLeft size={26} /></button>}
      {spot.canR && <button className="row-arrow" tabIndex={-1} aria-hidden style={{ left: spot.right - 50, top: spot.y }} onClick={() => go(1)}><ChevronRight size={26} /></button>}
    </>
  );
}

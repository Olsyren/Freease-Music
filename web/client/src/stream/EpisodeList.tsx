// Daftar episode: seri panjang dipecah per 50, bisa langsung lompat ke nomor episode. Dipakai di samping dan di dalam pemutar.
import { useEffect, useRef, useState } from 'react';
import type { EpisodeRef } from './api';

export type SeenMap = Map<string, { pos: number; dur: number }>;
const SIZE = 50;

export function EpisodeList({ eps, id, seen, onPick }: { eps: EpisodeRef[]; id: string; seen: SeenMap; onPick: (id: string) => void }) {
  const grid = useRef<HTMLDivElement>(null);
  const chunks = Math.ceil(eps.length / SIZE);
  const curIdx = Math.max(0, eps.findIndex((e) => e.id === id));
  const [chunk, setChunk] = useState(Math.floor(curIdx / SIZE));
  const [q, setQ] = useState('');
  useEffect(() => { setChunk(Math.floor(curIdx / SIZE)); }, [curIdx]);
  const shown = q.trim() ? eps.filter((e) => e.number.startsWith(q.trim())) : chunks > 1 ? eps.slice(chunk * SIZE, chunk * SIZE + SIZE) : eps;
  // Gulir di dalam kotak daftar saja (scrollIntoView ikut menggulir seluruh halaman).
  useEffect(() => {
    const g = grid.current;
    const b = g?.querySelector<HTMLElement>('.ep-btn.cur');
    if (g && b && g.scrollHeight > g.clientHeight) g.scrollTop = b.offsetTop - g.offsetTop - g.clientHeight / 2 + b.offsetHeight / 2;
  }, [id, chunk]);
  return (
    <div className="box">
      <div className="ep-head">
        <b>Episode ({eps.length})</b>
        {eps.length > 24 && <input className="ep-find" inputMode="decimal" placeholder="No." value={q} onChange={(e) => setQ(e.target.value.replace(/[^\d.]/g, ''))} onKeyDown={(e) => { if (e.key === 'Enter' && shown[0]) onPick((shown.find((x) => x.number === q) ?? shown[0]).id); }} aria-label="Cari nomor episode" />}
      </div>
      {chunks > 1 && !q && (
        <div className="ep-chunks">
          {Array.from({ length: chunks }, (_, i) => {
            const a = eps[i * SIZE]?.number, b = eps[Math.min(eps.length, (i + 1) * SIZE) - 1]?.number;
            return <button key={i} className={`chip ${i === chunk ? 'on' : ''}`} onClick={() => setChunk(i)}>{a}–{b}</button>;
          })}
        </div>
      )}
      <div className="ep-grid" ref={grid}>
        {shown.map((e) => {
          const s = seen.get(e.id);
          return (
            <button key={e.id} data-id={e.id} data-tv-first={e.id === id || undefined} aria-current={e.id === id ? 'true' : undefined} className={`ep-btn ${e.id === id ? 'cur' : s ? 'seen' : ''}`} title={e.title} onClick={() => onPick(e.id)}>
              {e.number || '?'}{s && e.id !== id && s.dur > 0 && <i style={{ width: `${Math.min(100, (s.pos / s.dur) * 100)}%` }} />}
            </button>
          );
        })}
        {!shown.length && <div className="sub">Tidak ada episode {q}.</div>}
      </div>
    </div>
  );
}

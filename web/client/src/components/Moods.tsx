import { useNavigate } from 'react-router-dom';
import { MOODS } from '../lib/moods';
import { seedOf, windPaths } from '../theme/wind';

const ART = new Map(MOODS.map((m) => [m.title, windPaths({
  lines: 9, amp: 7 + m.energy * 24, waves: 0.5 + m.energy * 1.9, w: 220, h: 120, seed: seedOf(m.title), spread: 0.62 - m.energy * 0.28,
})]));

/** Ubin suasana: garis anginnya tenang untuk Tidur dan bergelora untuk EDM. */
export function MoodGrid() {
  const nav = useNavigate();
  return (
    <div className="mood-grid">
      {MOODS.map((m) => (
        <button key={m.title} className="mood" style={{ '--h': m.hue } as React.CSSProperties} onClick={() => nav(`/category?title=${encodeURIComponent(m.title)}&q=${encodeURIComponent(m.query)}`)}>
          <svg viewBox="0 0 220 120" preserveAspectRatio="none" aria-hidden="true">{ART.get(m.title)!.map((d, i) => <path key={i} d={d} opacity={0.25 + 0.75 * (i / 8)} />)}</svg>
          <b>{m.title}</b>
        </button>
      ))}
    </div>
  );
}

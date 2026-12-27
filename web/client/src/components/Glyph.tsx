import type { LucideIcon } from 'lucide-react';
import { seedOf, windPaths } from '../theme/wind';

const memo = new Map<string, string[]>();
/** Garis angin yang selalu sama untuk teks yang sama: tiap lagu dan tiap koleksi punya polanya sendiri. */
export function Wind({ of, lines = 9, amp = 20 }: { of: string; lines?: number; amp?: number }) {
  const key = `${of}|${lines}|${amp}`;
  let d = memo.get(key);
  if (!d) {
    if (memo.size > 200) memo.clear();
    memo.set(key, d = windPaths({ lines, amp, waves: 1.1, w: 400, h: 200, seed: seedOf(of), spread: 0.55 }));
  }
  return <svg className="wind" viewBox="0 0 400 200" preserveAspectRatio="none" aria-hidden="true">{d.map((p, i) => <path key={i} d={p} opacity={0.18 + (0.72 * i) / lines} />)}</svg>;
}

/** Sampul untuk koleksi yang tidak punya gambar sendiri (Disukai, Unduhan, Riwayat, …). */
export function Glyph({ icon: Icon, of }: { icon: LucideIcon; of: string }) {
  return <div className="glyph"><Wind of={of} /><Icon strokeWidth={1.6} /></div>;
}

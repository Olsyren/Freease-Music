// Pindah Freease Musik ⇄ Freease Stream (rel samping laptop & bagian atas beranda HP).
import { Link } from 'react-router-dom';
import { Clapperboard, Music2 } from 'lucide-react';

export function Switcher({ active, top }: { active: 'music' | 'stream'; top?: boolean }) {
  return (
    <div className={`switcher${top ? ' top' : ''}`} role="tablist" aria-label="Pilih Freease">
      <Link to="/music" className={active === 'music' ? 'on' : ''} role="tab" aria-selected={active === 'music'} aria-label="Musik" title="Freease Musik"><Music2 size={16} /><b>Musik</b></Link>
      <Link to="/stream" className={active === 'stream' ? 'on' : ''} role="tab" aria-selected={active === 'stream'} aria-label="Stream" title="Freease Stream"><Clapperboard size={16} /><b>Stream</b></Link>
    </div>
  );
}

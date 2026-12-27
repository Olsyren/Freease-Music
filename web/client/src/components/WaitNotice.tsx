import { useEffect, useState } from 'react';
import { Play, RotateCw, SkipForward } from 'lucide-react';
import { answerOfficial, next, retryNow, usePlayer, type WaitWhy } from '../player/player';

const WHY: Record<WaitWhy, string> = {
  ask: 'YouTube sedang menolak server',
  blocked: 'YouTube sedang membatasi server',
  busy: 'Server sedang ramai',
  network: 'Internet terputus',
  error: 'Lagunya belum bisa diambil',
};

/** Pemberitahuan saat pemutar menunggu untuk mencoba lagu yang sama lagi, lengkap dengan pilihannya. */
export function WaitNotice() {
  const waiting = usePlayer((s) => s.waiting);
  const more = usePlayer((s) => s.queue.length > 1);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [waiting]);
  if (!waiting) return null;
  if (waiting.why === 'ask') return (
    <div className="wait-note ask" role="alertdialog" aria-label="Putar lewat YouTube">
      <div className="txt"><b>{WHY.ask}</b><span>Putar lewat pemutar resmi YouTube? Memakai koneksimu sendiri, kadang ada iklan.</span></div>
      <div className="acts">
        <button className="btn sm" onClick={() => answerOfficial(false)}>Lewati saja</button>
        <button className="btn sm primary" autoFocus onClick={() => answerOfficial(true)}><Play size={15} fill="currentColor" />Ya, putar</button>
      </div>
    </div>
  );
  const left = Math.max(1, Math.ceil((waiting.until - Date.now()) / 1000));
  return (
    <div className="wait-note" role="status">
      <div className="txt"><b>{WHY[waiting.why]}</b><span>{waiting.why === 'network' ? 'Musik lanjut sendiri begitu tersambung' : `Dicoba lagi dalam ${left} detik`}</span></div>
      <button className="btn sm" onClick={retryNow}><RotateCw size={15} />Coba sekarang</button>
      {more && <button className="icon-btn sm" aria-label="Lewati lagu ini" title="Lewati lagu ini" onClick={() => void next()}><SkipForward size={18} /></button>}
    </div>
  );
}

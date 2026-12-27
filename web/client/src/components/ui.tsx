import { useBack } from '../lib/back';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronDown, MoreVertical, Music2, Pause, Play, X } from 'lucide-react';
import { art, fmtTime, smaller } from '../lib/api';
import type { Song } from '../lib/types';
import { currentSong, usePlayer } from '../player/player';
import { useUi } from './uiState';

export function Artwork({ src, className = 'thumb', alt = '', round, style }: { src?: string | null; className?: string; alt?: string; round?: boolean; style?: React.CSSProperties }) {
  // Gambar besar kadang tidak ada atau ditolak: coba ukuran lebih kecil dulu sebelum menyerah.
  const [tries, setTries] = useState(0);
  useEffect(() => setTries(0), [src]);
  const use = src && tries ? smaller(src) : src;
  if (!use || tries > 1) {
    return (
      <div className={`${className} none`} style={{ borderRadius: round ? '50%' : undefined, ...style }}>
        <Music2 size={20} />
      </div>
    );
  }
  return <img className={className} src={use} alt={alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setTries((n) => n + 1)} style={{ borderRadius: round ? '50%' : undefined, ...style }} />;
}

export function PlayingBars({ paused }: { paused?: boolean }) {
  return <span className={`bars ${paused ? 'paused' : ''}`}><i /><i /><i /></span>;
}

export function SongRow({ song, onPlay, index, wide, extra }: { song: Song; onPlay: () => void; index?: number; wide?: boolean; extra?: ReactNode }) {
  const cur = usePlayer((s) => s.queue[s.index]?.id === song.id);
  const playing = usePlayer((s) => s.playing);
  const openMenu = useUi((s) => s.openMenu);
  return (
    <div
      className={`song-row ${wide ? 'wide' : ''} ${cur ? 'playing' : ''}`}
      onClick={onPlay}
      onContextMenu={(e) => { e.preventDefault(); openMenu(song); }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && onPlay()}
    >
      {index != null ? (
        <div className="num">{cur ? <PlayingBars paused={!playing} /> : index + 1}</div>
      ) : (
        <div style={{ position: 'relative' }}>
          <Artwork src={art(song)} />
          {cur && (
            <div className="art-on"><PlayingBars paused={!playing} /></div>
          )}
        </div>
      )}
      <div style={{ minWidth: 0 }}>
        <div className="title ellipsis">{song.title}</div>
        <div className="sub ellipsis">
          {song.artistId ? <Link to={`/artist/${song.artistId}`} onClick={(e) => e.stopPropagation()} className="hover-u">{song.artist}</Link> : song.artist}
        </div>
      </div>
      {wide && <div className="album ellipsis hide-mobile">{song.album || ''}</div>}
      <div className="dur">{extra ?? (song.duration ? fmtTime(song.duration) : '')}</div>
      <button className="icon-btn sm menu-btn" aria-label="Menu lagu" onClick={(e) => { e.stopPropagation(); openMenu(song); }}>
        <MoreVertical size={18} />
      </button>
    </div>
  );
}

export function Slider({ value, max, onChange, onCommit, className = '', label }: { value: number; max: number; onChange?: (v: number) => void; onCommit: (v: number) => void; className?: string; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const pct = max > 0 ? Math.min(100, ((drag ?? value) / max) * 100) : 0;
  const at = (x: number) => {
    const r = ref.current!.getBoundingClientRect();
    return Math.max(0, Math.min(1, (x - r.left) / r.width)) * max;
  };
  return (
    <div
      ref={ref}
      className={`slider ${drag != null ? 'drag' : ''} ${className}`}
      role="slider"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.round(max)}
      aria-valuenow={Math.round(value)}
      tabIndex={0}
      onKeyDown={(e) => {
        const step = max / 50;
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault(); // pintasan panah global (maju/mundur lagu) tidak ikut jalan
        onCommit(e.key === 'ArrowRight' ? Math.min(max, value + step) : Math.max(0, value - step));
      }}
      onPointerDown={(e) => {
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        const v = at(e.clientX);
        setDrag(v);
        onChange?.(v);
      }}
      onPointerMove={(e) => {
        if (drag == null) return;
        const v = at(e.clientX);
        setDrag(v);
        onChange?.(v);
      }}
      onPointerUp={(e) => {
        if (drag == null) return;
        onCommit(at(e.clientX));
        setDrag(null);
      }}
      onPointerCancel={() => setDrag(null)}
    >
      <div className="track"><div className="fill" style={{ width: `${pct}%` }} /></div>
      <div className="knob" style={{ left: `${pct}%` }} />
    </div>
  );
}

export function Seekbar({ pos, duration, onSeek }: { pos: number; duration: number; onSeek: (s: number) => void }) {
  const [preview, setPreview] = useState<number | null>(null);
  return (
    <div className="seek">
      <span className="time">{fmtTime(preview ?? pos)}</span>
      <Slider value={duration ? pos : 0} max={duration || 1} onChange={setPreview} onCommit={(v) => { setPreview(null); onSeek(v); }} label="Posisi lagu" />
      <span className="time">{fmtTime(duration)}</span>
    </div>
  );
}

export function PlayPause({ big, grad }: { big?: boolean; grad?: boolean }) {
  const playing = usePlayer((s) => s.playing);
  const buffering = usePlayer((s) => s.buffering);
  return (
    <button className={`play-btn ${big ? 'big' : ''} ${grad ? 'grad' : ''}`} data-tv-first={big || undefined} aria-label={playing ? 'Jeda' : 'Putar'} onClick={() => import('../player/player').then((p) => p.toggle())}>
      {buffering && playing ? <div className="spinner" /> : playing ? <Pause size={big ? 30 : 22} fill="currentColor" /> : <Play size={big ? 30 : 22} fill="currentColor" style={{ marginLeft: 3 }} />}
    </button>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button className={`switch ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />;
}

/** Baris pengaturan: judul, keterangan, dan tombolnya di kanan. */
export function Row({ title, sub, children, onClick }: { title: string; sub?: string; children?: React.ReactNode; onClick?: () => void }) {
  return (
    <div className="set-row" onClick={onClick} style={{ cursor: onClick ? 'pointer' : undefined }}>
      <div className="txt"><div className="title" style={{ fontWeight: 600 }}>{title}</div>{sub && <div className="sub">{sub}</div>}</div>
      {children}
    </div>
  );
}

export function Empty({ icon, title, sub, action }: { icon: ReactNode; title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      {icon}
      <div className="title">{title}</div>
      {sub && <div style={{ maxWidth: 420 }}>{sub}</div>}
      {action}
    </div>
  );
}

export function Sheet({ onClose, children, wide }: { onClose: () => void; children: ReactNode; wide?: boolean }) {
  const scrim = useRef<HTMLDivElement>(null);
  useBack(true, onClose);
  useEffect(() => {
    // Hanya lembar teratas yang menutup; preventDefault menahan layar pemutar di bawahnya ikut tertutup.
    const h = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || [...document.querySelectorAll('.scrim')].pop() !== scrim.current) return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="scrim" ref={scrim} onClick={onClose}>
      <div className={`sheet ${wide ? 'wide' : ''}`} onClick={(e) => e.stopPropagation()} role="dialog">
        <div className="grip" />
        {children}
      </div>
    </div>
  );
}

export function Card({ to, onClick, image, title, sub, round, onPlay, onRemove }: { to?: string; onClick?: () => void; image?: string | null; title: ReactNode; sub?: string; round?: boolean; onPlay?: () => void; onRemove?: () => void }) {
  const name = typeof title === 'string' ? title : 'playlist ini';
  const body = (
    <>
      <div className="cover">
        <Artwork src={image} round={round} />
        {onRemove && (
          <button className="card-remove" aria-label={`Hapus ${name} dari riwayat`} title="Hapus dari riwayat" onClick={(e) => { e.preventDefault(); e.stopPropagation(); onRemove(); }}>
            <X size={14} />
          </button>
        )}
        {onPlay && (
          <button className="play-btn grad hover-play" aria-label={`Putar ${name}`} onClick={(e) => { e.preventDefault(); e.stopPropagation(); onPlay(); }}>
            <Play size={20} fill="currentColor" style={{ marginLeft: 2 }} />
          </button>
        )}
      </div>
      <div className="title ellipsis">{title}</div>
      {sub && <div className="sub ellipsis">{sub}</div>}
    </>
  );
  return to ? <Link to={to} className={`card ${round ? 'round' : ''}`}>{body}</Link> : <div className={`card ${round ? 'round' : ''}`} onClick={onClick} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && onClick?.()}>{body}</div>;
}

export function Loading() {
  return <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><div className="spinner" /></div>;
}

export function ErrorBox({ error, retry }: { error: string; retry?: () => void }) {
  return <Empty icon={null} title="Gagal memuat" sub={error} action={retry && <button className="btn" onClick={retry}>Coba lagi</button>} />;
}

export function SongListSkeleton({ n = 6 }: { n?: number }) {
  return (
    <div>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} style={{ display: 'flex', gap: 12, padding: '6px 8px', alignItems: 'center' }}>
          <div className="skeleton" style={{ width: 48, height: 48 }} />
          <div style={{ flex: 1 }}>
            <div className="skeleton" style={{ height: 14, width: '60%', marginBottom: 8 }} />
            <div className="skeleton" style={{ height: 12, width: '35%' }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export const nowPlaying = currentSong;

/** Kartu video ala YouTube: gambar 16:9 + durasi, judul 2 baris, kanal, jumlah tonton & tanggal. */
export function VideoCard({ song, onPlay }: { song: Song; onPlay: () => void }) {
  const cur = usePlayer((s) => s.queue[s.index]?.id === song.id);
  const openMenu = useUi((s) => s.openMenu);
  const meta = [song.views, song.published].filter(Boolean).join(' • ');
  return (
    <div className={`video-card ${cur ? 'playing' : ''}`} onClick={onPlay} onContextMenu={(e) => { e.preventDefault(); openMenu(song); }} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && onPlay()}>
      <div className="vthumb">
        <img src={`https://i.ytimg.com/vi/${song.id}/mqdefault.jpg`} alt="" loading="lazy" referrerPolicy="no-referrer" />
        {song.live ? <span className="vbadge live">LANGSUNG</span> : song.duration > 0 && <span className="vbadge">{fmtTime(song.duration)}</span>}
      </div>
      <div className="vinfo">
        <div className="vtitle">{song.title}</div>
        <div className="sub ellipsis">{song.artist}</div>
        {meta && <div className="sub ellipsis">{meta}</div>}
      </div>
      <button className="icon-btn sm menu-btn" aria-label="Menu" onClick={(e) => { e.stopPropagation(); openMenu(song); }}><MoreVertical size={18} /></button>
    </div>
  );
}

/**
 * Pengganti <select>: tombol yang membuka lembar berisi pilihan. Daftar tarik-turun bawaan browser tidak bisa
 * dibuka di banyak browser TV (dengan kursor maupun tombol arah remote).
 */
export function Picker<T extends string | number>({ value, onChange, items, title, width = 170, className = '' }: { value: T; onChange: (v: T) => void; items: [T, string][]; title: string; width?: number | string; className?: string }) {
  const [open, setOpen] = useState(false);
  const label = items.find(([v]) => v === value)?.[1] ?? String(value);
  return (
    <>
      <button type="button" className={`field picker ${className}`} style={{ width }} aria-haspopup="dialog" onClick={(e) => { e.stopPropagation(); setOpen(true); }}>
        <span className="ellipsis">{label}</span><ChevronDown size={16} />
      </button>
      {open && (
        <Sheet onClose={() => setOpen(false)}>
          <div className="dialog" style={{ paddingBottom: 0 }}><h3>{title}</h3></div>
          <div className="picker-list">
            {items.map(([v, l]) => (
              <button key={String(v)} className={`picker-item ${v === value ? 'on' : ''}`} autoFocus={v === value} onClick={() => { onChange(v); setOpen(false); }}>
                <span>{l}</span>{v === value && <Check size={18} />}
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}

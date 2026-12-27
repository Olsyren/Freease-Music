import { useRef, useState, type FormEvent } from 'react';
import { Check, Clapperboard, ListEnd, ListStart, Music2, Plus, Search } from 'lucide-react';
import { api, art, fmtTime } from '../lib/api';
import * as db from '../lib/db';
import { useDebounced, useFetch, useInfinite, useLibrary } from '../lib/hooks';
import { dpadOn } from '../lib/remote';
import { isLocalFile, type Song } from '../lib/types';
import { MoreFooter } from '../pages/Search';
import { enqueue, removeAt, usePlayer } from '../player/player';
import { Artwork, ErrorBox, Sheet, SongListSkeleton } from './ui';
import { useUi } from './uiState';

/** Tombol "Tambahkan", ada di mana pun antrean tampil. */
export function AddQueueButton() {
  return <button className="btn sm primary add-queue" onClick={() => useUi.getState().set({ queueAdd: true })}><Plus size={16} />Tambahkan</button>;
}

/** Cari lagu atau video dan taruh di antrean tanpa meninggalkan antreannya. */
export function AddQueueSheet() {
  const open = useUi((s) => s.queueAdd);
  const close = () => useUi.getState().set({ queueAdd: false });
  return open ? <Sheet onClose={close} wide><Picker close={close} /></Sheet> : null;
}

function Picker({ close }: { close: () => void }) {
  const queue = usePlayer((s) => s.queue);
  const index = usePlayer((s) => s.index);
  const [kind, setKind] = useState<'songs' | 'videos'>(queue[index]?.yt ? 'videos' : 'songs');
  const [spot, setSpot] = useState<'next' | 'last'>('next');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [added, setAdded] = useState<string[]>([]);
  const after = useRef<string>(); // yang terakhir ditaruh di "Berikutnya": pilihan sesudahnya menyusul di belakangnya
  const box = useRef<HTMLInputElement>(null);
  const typed = text.trim();
  const slow = useDebounced(typed, 250);
  const hints = useFetch((s) => (slow.length > 1 && slow !== q ? api.suggest(slow, s, kind === 'videos' ? 'youtube' : 'music') : Promise.resolve([])), [slow, q, kind]);

  const at = (id: string) => (added.includes(id) ? queue.findIndex((x, i) => i > index && x.id === id) : -1);
  const n = added.filter((id) => at(id) >= 0).length;
  const search = (v: string) => { setText(v); setQ(v.trim()); box.current?.blur(); };
  const tap = (s: Song) => {
    const i = at(s.id);
    if (i >= 0) { removeAt(i); setAdded((a) => a.filter((x) => x !== s.id)); return; }
    enqueue(kind === 'videos' ? { ...s, yt: true } : s, spot, after.current);
    if (spot === 'next') after.current = s.id;
    setAdded((a) => [...a.filter((x) => x !== s.id), s.id]);
  };
  const rows = (list: Song[]) => list.map((s) => <Row key={s.id} song={s} video={kind === 'videos'} on={at(s.id) >= 0} onTap={() => tap(s)} />);

  return (
    <div className="dialog qa">
      <div className="qa-head">
        <div className="qa-top"><h3>Tambahkan ke antrean</h3><button className="btn sm" onClick={close}>Selesai</button></div>
        <form className="search-box" onSubmit={(e: FormEvent) => { e.preventDefault(); if (typed) search(typed); else box.current?.focus(); }}>
          <Search size={20} />
          <input
            className="field" ref={box} data-tv-first value={text} onChange={(e) => setText(e.target.value)} enterKeyHint="search"
            autoFocus={!dpadOn() && matchMedia('(hover: hover)').matches}
            aria-label="Cari untuk antrean" placeholder={kind === 'videos' ? 'Cari video di YouTube' : 'Cari lagu atau artis'}
          />
          <button type="submit" className="search-go" aria-label="Cari"><Search size={18} /></button>
        </form>
        <div className="qa-pick">
          <div className="seg" role="group" aria-label="Yang dicari">
            <button className={kind === 'songs' ? 'on' : ''} aria-pressed={kind === 'songs'} onClick={() => setKind('songs')}><Music2 size={15} />Lagu</button>
            <button className={kind === 'videos' ? 'on' : ''} aria-pressed={kind === 'videos'} onClick={() => setKind('videos')}><Clapperboard size={15} />Video</button>
          </div>
          <div className="seg" role="group" aria-label="Ditaruh di">
            <button className={spot === 'next' ? 'on' : ''} aria-pressed={spot === 'next'} onClick={() => setSpot('next')}><ListStart size={15} />Berikutnya</button>
            <button className={spot === 'last' ? 'on' : ''} aria-pressed={spot === 'last'} onClick={() => setSpot('last')}><ListEnd size={15} />Paling akhir</button>
          </div>
        </div>
        <div className="sub" aria-live="polite">{n ? `${n} sudah masuk. Ketuk lagi untuk membatalkan.` : spot === 'next' ? 'Ketuk untuk memutarnya sesudah yang sekarang.' : 'Ketuk untuk menaruhnya di ujung antrean.'}</div>
      </div>
      {typed && typed !== q && hints.data?.length ? hints.data.slice(0, 7).map((h) => (
        <button key={h} className="sheet-item qa-hint" onClick={() => search(h)}><Search size={16} /><span className="ellipsis">{h}</span></button>
      )) : q ? <Found q={q} kind={kind} rows={rows} /> : <Recent video={kind === 'videos'} now={queue[index]?.id} rows={rows} />}
    </div>
  );
}

function Found({ q, kind, rows }: { q: string; kind: 'songs' | 'videos'; rows: (l: Song[]) => JSX.Element[] }) {
  const r = useInfinite<Song>((s) => api.searchPage<Song>(q, kind, s), [q, kind]);
  if (r.loading) return <SongListSkeleton n={6} />;
  if (r.error) return <ErrorBox error={r.error} retry={r.retry} />;
  if (!r.items.length) return <div className="empty">Tidak ada hasil untuk “{q}”.</div>;
  return <>{rows(r.items)}<MoreFooter inf={r} /></>;
}

/** Sebelum mencari: yang baru diputar, dari riwayat di perangkat ini. */
function Recent({ video, now, rows }: { video: boolean; now?: string; rows: (l: Song[]) => JSX.Element[] }) {
  const all = useLibrary(() => db.recentSongs(80), []);
  const list = all.filter((s) => !!s.yt === video && s.id !== now && !isLocalFile(s.id)).slice(0, 25);
  if (!list.length) return <div className="empty">{video ? 'Cari judul video atau nama kanalnya di atas.' : 'Cari judul lagu atau nama artisnya di atas.'}</div>;
  return <><div className="qa-label">Baru diputar</div>{rows(list)}</>;
}

function Row({ song: s, video, on, onTap }: { song: Song; video: boolean; on: boolean; onTap: () => void }) {
  return (
    <div
      className={`song-row qa-row ${on ? 'in' : ''}`} role="button" tabIndex={0} aria-pressed={on} aria-label={`${on ? 'Batalkan' : 'Tambahkan'} ${s.title}`}
      onClick={onTap} onKeyDown={(e) => e.key === 'Enter' && onTap()}
    >
      {video ? (
        <div className="vthumb">
          <img src={`https://i.ytimg.com/vi/${s.id}/mqdefault.jpg`} alt="" loading="lazy" referrerPolicy="no-referrer" />
          {s.duration > 0 && <span className="vbadge">{fmtTime(s.duration)}</span>}
        </div>
      ) : <Artwork src={art(s)} />}
      <div style={{ minWidth: 0 }}>
        <div className={`title ${video ? 'vtitle' : 'ellipsis'}`}>{s.title}</div>
        <div className="sub ellipsis">{[s.artist, video && s.views].filter(Boolean).join(' • ')}</div>
      </div>
      <div className="dur">{!video && s.duration ? fmtTime(s.duration) : ''}</div>
      <span className="qa-mark">{on ? <Check size={18} /> : <Plus size={18} />}</span>
    </div>
  );
}

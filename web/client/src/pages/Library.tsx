import { leave } from '../lib/back';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  BarChart3, ChevronDown, ChevronUp, Download, Folder, FolderInput, HardDrive, Heart, History as HistoryIcon, Pencil, Pin, Plus, Repeat, Sparkles, Trash2, TrendingUp, X, type LucideIcon,
} from 'lucide-react';
import { art, fmtTime } from '../lib/api';
import * as db from '../lib/db';
import { useLibrary } from '../lib/hooks';
import { toast } from '../lib/toast';
import type { LocalPlaylist, Song } from '../lib/types';
import { play } from '../player/player';
import { Collection } from '../components/Collection';
import { Glyph } from '../components/Glyph';
import { Card, Empty, Sheet, SongRow } from '../components/ui';
import { DownloadAll } from './Browse';

export const SMART = {
  top: { title: 'Sering kamu putar', sub: 'Lagu paling sering 30 hari terakhir', icon: TrendingUp },
  repeat: { title: 'Diulang terus', sub: 'Diputar ≥ 3× minggu ini', icon: Repeat },
  forgotten: { title: 'Lama tak didengar', sub: 'Lagu disukai yang sebulan tidak diputar', icon: HistoryIcon },
  newlikes: { title: 'Baru disukai', sub: 'Lagu yang terakhir kamu sukai', icon: Heart },
} as const;
type SmartKind = keyof typeof SMART;

async function loadSmart(kind: SmartKind): Promise<Song[]> {
  const now = Date.now();
  if (kind === 'top') return (await db.topStats(now - 30 * 86400_000)).songs.slice(0, 50).map((x) => x.song);
  if (kind === 'repeat') return (await db.topStats(now - 7 * 86400_000)).songs.filter((x) => x.plays >= 3).map((x) => x.song);
  if (kind === 'newlikes') return (await db.likedSongs()).slice(0, 50);
  const liked = await db.likedSongs();
  const out: Song[] = [];
  for (const s of liked) {
    const m = (await db.songMeta(s.id)) as (Song & { lastPlayedAt?: number }) | undefined;
    if (!m?.lastPlayedAt || m.lastPlayedAt < now - 30 * 86400_000) out.push(s);
  }
  return out.sort(() => Math.random() - 0.5).slice(0, 100);
}

function Tile({ to, icon: Icon, title, sub }: { to: string; icon: LucideIcon; title: string; sub: string }) {
  return <Link to={to} className="tile"><Icon size={23} strokeWidth={1.8} /><div style={{ minWidth: 0 }}><div className="title">{title}</div><div className="sub">{sub}</div></div></Link>;
}

function PlaylistCard({ p }: { p: LocalPlaylist }) {
  return <Card to={`/playlist/${p.id}`} image={p.songs[0] ? art(p.songs[0], true) : null} title={<>{p.pinned && <Pin size={13} className="pin-mark" />}{p.name}</>} sub={`${p.songs.length} lagu`} onPlay={p.songs.length ? () => play(p.songs, 0, p.name) : undefined} />;
}

export default function Library() {
  const lists = useLibrary(db.playlists, []);
  const liked = useLibrary(db.likedSongs, []);
  const dls = useLibrary(db.downloads, []);
  const artists = useLibrary(db.followedArtists, []);
  const [filter, setFilter] = useState(0);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [creating, setCreating] = useState(false);
  const nav = useNavigate();
  const folders = new Map<string, LocalPlaylist[]>();
  lists.filter((p) => p.folder).forEach((p) => folders.set(p.folder, [...(folders.get(p.folder) || []), p]));
  const loose = lists.filter((p) => !p.folder);
  const all = filter === 0;

  return (
    <div className="page">
      <div className="home-top" style={{ marginBottom: 6 }}>
        <div className="h1" style={{ order: 0, flex: '1 1 auto', margin: 0 }}>Koleksi</div>
        <button className="btn" onClick={() => setCreating(true)}><Plus size={18} />Playlist</button>
      </div>
      <div className="chips">
        {['Semua', 'Playlist', 'Artis', 'Unduhan'].map((t, i) => <button key={t} className={`chip ${filter === i ? 'on' : ''}`} onClick={() => setFilter(i)}>{t}</button>)}
      </div>

      {(all || filter === 1) && (
        <div className="tiles">
          <Link to="/liked" className="tile first"><Glyph icon={Heart} of="Heart" /><div style={{ minWidth: 0 }}><div className="title">Lagu yang Disukai</div><div className="sub">{liked.length} lagu</div></div></Link>
          {all && (
            <>
              <Tile to="/downloads" icon={Download} title="Unduhan" sub={`${dls.length} lagu tanpa internet`} />
              <Tile to="/history" icon={HistoryIcon} title="Riwayat putar" sub="Semua yang pernah didengar" />
              <Tile to="/stats" icon={BarChart3} title="Rekap" sub="Menit dengar & artis teratas" />
              <Tile to="/local" icon={HardDrive} title="Dari perangkat" sub="Putar berkas musik & video" />
            </>
          )}
        </div>
      )}

      {(all || filter === 1) && (
        <>
          <div className="h2">Playlist <button className="more" onClick={() => setCreating(true)}>Buat baru</button></div>
          {loose.length > 0 ? <div className="grid-cards">{loose.map((p) => <PlaylistCard key={p.id} p={p} />)}</div>
            : folders.size === 0 && <div className="sub">Belum ada playlist. Buat satu, lalu tambahkan lagu dari menu ⋮ di lagu mana pun.</div>}
          {[...folders.entries()].sort().map(([name, ps]) => (
            <div key={name}>
              <button className="folder" aria-expanded={open.has(name)} onClick={() => setOpen((o) => { const n = new Set(o); if (n.has(name)) n.delete(name); else n.add(name); return n; })}>
                <Folder size={20} /><div><div className="title ellipsis">{name}</div><div className="sub">{ps.length} playlist</div></div>
                {open.has(name) ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
              </button>
              {open.has(name) && <div className="grid-cards" style={{ marginTop: 16 }}>{ps.map((p) => <PlaylistCard key={p.id} p={p} />)}</div>}
            </div>
          ))}

          <div className="h2">Tersusun sendiri</div>
          <div className="tiles">{(Object.keys(SMART) as SmartKind[]).map((k) => <Tile key={k} to={`/smart/${k}`} icon={SMART[k].icon} title={SMART[k].title} sub={SMART[k].sub} />)}</div>
        </>
      )}
      {(all || filter === 2) && artists.length > 0 && (
        <>
          <div className="h2">Artis yang diikuti</div>
          <div className="grid-cards">{artists.map((a) => <Card key={a.id} to={`/artist/${a.id}`} image={a.thumbnail} title={a.name} sub="Artis" round />)}</div>
        </>
      )}
      {filter === 2 && !artists.length && <Empty icon={null} title="Belum mengikuti artis" sub="Buka halaman artis lalu ketuk Ikuti." />}
      {filter === 3 && (dls.length ? dls.map((d, i) => <SongRow key={d.id} song={d.song} onPlay={() => play(dls.map((x) => x.song), i, 'Unduhan')} />)
        : <Empty icon={<Download size={40} />} title="Belum ada unduhan" sub="Pilih ⋮ → Unduh pada lagu supaya bisa didengar tanpa kuota." />)}
      {creating && <NameDialog title="Playlist baru" initial="" onClose={() => setCreating(false)} onSave={async (n) => { const p = await db.createPlaylist(n); setCreating(false); nav(`/playlist/${p.id}`); }} />}
    </div>
  );
}

export function NameDialog({ title, initial, onClose, onSave, placeholder = 'Nama' }: { title: string; initial: string; onClose: () => void; onSave: (v: string) => void; placeholder?: string }) {
  const [v, setV] = useState(initial);
  return (
    <Sheet onClose={onClose}>
      <form className="dialog" onSubmit={(e) => { e.preventDefault(); if (v.trim()) onSave(v.trim()); }}>
        <h3>{title}</h3>
        <input className="field" autoFocus value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} />
        <div className="row"><button type="button" className="btn" onClick={onClose}>Batal</button><button type="submit" className="btn primary">Simpan</button></div>
      </form>
    </Sheet>
  );
}

export function Liked() {
  const songs = useLibrary(db.likedSongs, null);
  return (
    <Collection
      title="Lagu yang Disukai" kind="Playlist" songs={songs ?? []} from="Lagu yang Disukai" loading={!songs}
      coverNode={<Glyph icon={Heart} of="Heart" />}
      actions={songs && songs.length > 0 && <DownloadAll songs={songs} />}
      empty={<Empty icon={<Heart size={40} />} title="Lagu yang kamu sukai ada di sini" sub="Ketuk ikon hati pada lagu untuk menyimpannya." />}
    />
  );
}

export function Downloads() {
  const dls = useLibrary(db.downloads, null);
  const size = (dls ?? []).reduce((a, d) => a + d.blob.size, 0);
  return (
    <Collection
      title="Unduhan" kind="Offline" songs={(dls ?? []).map((d) => d.song)} from="Unduhan" loading={!dls}
      subtitle={`${(size / 1048576).toFixed(0)} MB • bisa diputar tanpa internet`}
      coverNode={<Glyph icon={Download} of="Download" />}
      rowExtra={(s) => <button className="icon-btn sm" aria-label="Hapus unduhan" onClick={(e) => { e.stopPropagation(); db.deleteDownload(s.id).then(() => toast('Unduhan dihapus')); }}><Trash2 size={16} /></button>}
      empty={<Empty icon={<Download size={40} />} title="Belum ada unduhan" sub="Pilih ⋮ → Unduh pada lagu supaya bisa didengar tanpa kuota. Unduhan tersimpan di browser ini." />}
    />
  );
}

export function LocalPlaylistPage() {
  const { id = '' } = useParams();
  const p = useLibrary(() => db.getPlaylist(id), undefined as LocalPlaylist | undefined, [id]);
  const all = useLibrary(db.playlists, []);
  const [dialog, setDialog] = useState<'rename' | 'folder' | 'newfolder' | 'delete' | null>(null);
  const nav = useNavigate();
  if (!p) return <div className="page"><Empty icon={null} title="Playlist tidak ditemukan" /></div>;
  const folders = [...new Set(all.map((x) => x.folder).filter(Boolean))];
  const save = (patch: Partial<LocalPlaylist>) => db.savePlaylist({ ...p, ...patch });
  return (
    <>
      <Collection
        title={p.name} kind="Playlist" subtitle={p.description || undefined} songs={p.songs} from={p.name}
        cover={p.songs[0] ? art(p.songs[0], true) : null}
        actions={
          <>
            <button className="btn outline sm" onClick={() => setDialog('rename')}><Pencil size={16} />Ubah</button>
            <button className="btn outline sm" onClick={() => save({ pinned: !p.pinned }).then(() => toast(p.pinned ? 'Sematan dilepas' : 'Disematkan di atas'))}><Pin size={16} />{p.pinned ? 'Lepas sematan' : 'Sematkan'}</button>
            <button className="btn outline sm" onClick={() => setDialog('folder')}><FolderInput size={16} />{p.folder ? `Folder: ${p.folder}` : 'Masukkan ke folder'}</button>
            {p.songs.length > 0 && <DownloadAll songs={p.songs} />}
            <button className="btn outline sm" onClick={() => setDialog('delete')}><Trash2 size={16} />Hapus</button>
          </>
        }
        rowExtra={(_, i) => <button className="icon-btn sm" aria-label="Hapus dari playlist" onClick={(e) => { e.stopPropagation(); save({ songs: p.songs.filter((__, k) => k !== i) }); }}><X size={16} /></button>}
        empty={<Empty icon={null} title="Playlist ini masih kosong" sub="Cari lagu lalu pilih ⋮ → Tambahkan ke playlist." action={<Link className="btn" to="/search">Cari lagu</Link>} />}
      />
      {dialog === 'rename' && <NameDialog title="Ubah nama playlist" initial={p.name} onClose={() => setDialog(null)} onSave={(n) => save({ name: n }).then(() => setDialog(null))} />}
      {dialog === 'newfolder' && <NameDialog title="Nama folder baru" initial="" onClose={() => setDialog(null)} onSave={(n) => save({ folder: n }).then(() => setDialog(null))} />}
      {dialog === 'folder' && (
        <Sheet onClose={() => setDialog(null)}>
          <div className="dialog"><h3>Folder untuk “{p.name}”</h3></div>
          {folders.map((f) => <button key={f} className="sheet-item" onClick={() => save({ folder: f }).then(() => setDialog(null))}><Folder size={20} color={f === p.folder ? 'var(--a)' : undefined} />{f}</button>)}
          <button className="sheet-item" onClick={() => setDialog('newfolder')}><Plus size={20} />Folder baru…</button>
          {p.folder && <button className="sheet-item" onClick={() => save({ folder: '' }).then(() => setDialog(null))}><X size={20} />Keluarkan dari folder</button>}
        </Sheet>
      )}
      {dialog === 'delete' && (
        <Sheet onClose={() => setDialog(null)}>
          <div className="dialog">
            <h3>Hapus playlist?</h3>
            <p className="sub">“{p.name}” akan dihapus permanen dari browser ini.</p>
            <div className="row"><button className="btn" onClick={() => setDialog(null)}>Batal</button><button className="btn primary" onClick={async () => { await db.deletePlaylist(p.id); setDialog(null); leave(() => nav('/library', { replace: true })); }}>Hapus</button></div>
          </div>
        </Sheet>
      )}
    </>
  );
}

export function SmartPage() {
  const { kind = 'top' } = useParams();
  const k = (kind in SMART ? kind : 'top') as SmartKind;
  const m = SMART[k];
  const songs = useLibrary(() => loadSmart(k), null, [k]);
  return (
    <Collection
      title={m.title} kind="Playlist pintar" subtitle={m.sub} songs={songs ?? []} from={m.title} loading={!songs}
      coverNode={<Glyph icon={m.icon} of={m.title} />}
      empty={<Empty icon={<Sparkles size={40} />} title="Belum ada lagu di sini" sub="Playlist ini terisi sendiri seiring kamu mendengarkan musik." />}
    />
  );
}

export function HistoryPage() {
  const data = useLibrary(async () => {
    const ev = (await db.historySince(Date.now() - 90 * 86400_000)).sort((a, b) => b.timestamp - a.timestamp).slice(0, 300);
    const out: { song: Song; at: number }[] = [];
    for (const e of ev) { const s = await db.songMeta(e.songId); if (s) out.push({ song: s, at: e.timestamp }); }
    return out;
  }, null);
  const fmt = new Intl.DateTimeFormat('id', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const songs = (data ?? []).map((d) => d.song);
  return (
    <Collection
      title="Riwayat putar" songs={songs} from="Riwayat" loading={!data}
      coverNode={<Glyph icon={HistoryIcon} of="HistoryIcon" />}
      rowExtra={(s, i) => (
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span className="sub">{fmt.format(data![i].at)}</span>
          <button className="icon-btn sm" aria-label={`Hapus ${s.title} dari riwayat`} title="Hapus dari riwayat" onClick={(e) => { e.stopPropagation(); db.forgetSong(s.id).then(() => toast('Dihapus dari riwayat')); }}><X size={16} /></button>
        </span>
      )}
      actions={songs.length > 0 && <button className="btn outline sm" onClick={() => { if (confirm('Hapus semua riwayat putar?')) db.clearHistory().then(() => toast('Riwayat dihapus')); }}><Trash2 size={16} />Hapus riwayat</button>}
      empty={<Empty icon={<HistoryIcon size={40} />} title="Belum ada riwayat" sub="Lagu yang kamu dengar (≥ 15 detik) akan muncul di sini." />}
    />
  );
}

export function fmtMinutes(ms: number) {
  return Math.round(ms / 60000).toLocaleString('id');
}
export { fmtTime, play };

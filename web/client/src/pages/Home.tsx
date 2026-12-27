import { Link, useNavigate } from 'react-router-dom';
import { ArrowDownToLine, BarChart3, Heart, History, MoreHorizontal, Pause, Play, Radio, Settings as Gear, X } from 'lucide-react';
import { api, art, fmtTime } from '../lib/api';
import * as db from '../lib/db';
import { useFetch, useLibrary } from '../lib/hooks';
import { greeting } from '../lib/moods';
import { play, toggle, usePlayer } from '../player/player';
import { forgetResume, resumeList, useResume } from '../player/resume';
import { setVideoMode } from '../player/video';
import { Artwork, Card, SongRow } from '../components/ui';
import { Wind } from '../components/Glyph';
import { startRadio } from '../components/Menus';
import { MoodGrid } from '../components/Moods';
import { ThemeButton } from '../components/ThemePicker';
import { useUi } from '../components/uiState';
import { toast } from '../lib/toast';
import type { Song } from '../lib/types';
import { Switcher } from '../stream/Switcher';

const SHORTCUTS = [
  { to: '/liked', label: 'Disukai', icon: Heart },
  { to: '/downloads', label: 'Unduhan', icon: ArrowDownToLine },
  { to: '/history', label: 'Riwayat', icon: History },
  { to: '/stats', label: 'Rekap', icon: BarChart3 },
];

export default function Home() {
  const recent = useLibrary(() => db.recentSongs(20), null as Song[] | null);
  const top = useLibrary(() => db.topStats(Date.now() - 30 * 86400_000), null);
  const trending = useFetch((s) => api.searchSongs('lagu indonesia terpopuler minggu ini', false, s), []);
  const { ok: okSong } = useLibrary(async () => ({ ok: await db.skipFilter() }), { ok: (_: string) => true });
  const topArtists = (top?.artists ?? []).slice(0, 3);
  const nav = useNavigate();
  const chart = (trending.data ?? []).filter((s) => okSong(s.id)).slice(0, 20);
  const heard = recent ?? [];
  // Panggung beranda: lagu terakhir. Pengunjung baru melihat lagu terpopuler, bukan halaman kosong.
  const mine = heard.length > 0;
  const list = mine ? heard : recent ? chart : [];
  const from = mine ? 'Baru diputar' : 'Lagi populer';
  // Riwayat yang masih pendek dilengkapi lagu populer, supaya kolom di sebelah panggung tidak bolong.
  const side = [...list, ...chart.filter((c) => !list.some((s) => s.id === c.id))].slice(1, 5);

  return (
    <div className="page">
      <div className="home-top" data-tv-last>
        <Switcher active="music" top />
        <div className="h1">{greeting()}</div>
        <div className="tools">
          <ThemeButton />
          <button className="icon-btn" aria-label="Pengaturan" onClick={() => nav('/settings')}><Gear size={21} /></button>
          <button className="home-avatar" aria-label="Profil pembuat Freease" title="Olsyren" onClick={() => nav('/profile')}><img src="/pp-96.webp" alt="" /></button>
        </div>
      </div>

      {list.length > 0 ? (
        <div className="lead">
          <Lead song={list[0]} why={mine ? 'Terakhir kamu putar' : 'Paling banyak diputar minggu ini'} onPlay={() => play(list, 0, from)} />
          <div className="lead-list">{side.map((s) => { const at = list.indexOf(s); return <SongRow key={s.id} song={s} onPlay={() => (at >= 0 ? play(list, at, from) : play(chart, chart.indexOf(s), 'Lagi populer'))} />; })}</div>
        </div>
      ) : (recent === null || trending.loading) && <div className="skeleton lead-song" />}

      <nav className="shortcuts" aria-label="Pintasan">
        {SHORTCUTS.map((x) => <Link key={x.to} to={x.to} className="shortcut"><x.icon size={21} /><span className="ellipsis">{x.label}</span></Link>)}
      </nav>

      <ContinueWatching />

      {heard.length > 1 && (
        <>
          <div className="h2">
            Baru diputar
            <span style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
              <button className="more" onClick={async () => { if (confirm('Hapus semua riwayat putar?')) { await db.clearHistory(); toast('Riwayat putar dihapus'); } }}>Hapus semua</button>
              <Link className="more" to="/history">Riwayat</Link>
            </span>
          </div>
          <div className="shelf">
            {heard.map((s, i) => (
              <Card
                key={s.id} image={art(s, true)} title={s.title} sub={s.artist}
                onClick={() => play(heard, i, 'Baru diputar')} onPlay={() => play(heard, i, 'Baru diputar')}
                onRemove={() => db.forgetSong(s.id).then(() => toast('Dihapus dari riwayat'))}
              />
            ))}
          </div>
        </>
      )}

      <div className="h2">Lagi populer</div>
      <div className="chart">
        {trending.loading && !trending.data && Array.from({ length: 8 }, (_, i) => <div key={i} className="skeleton" style={{ height: 52, margin: '8px 0' }} />)}
        {chart.map((s, i) => <ChartRow key={s.id} song={s} n={i + 1} onPlay={() => play(chart, i, 'Lagi populer')} />)}
      </div>

      {topArtists.map((a) => <ArtistMix key={a.artist} artist={a.artist} />)}

      <div className="h2">Pilih suasana</div>
      <MoodGrid />
    </div>
  );
}

/** Panggung beranda: satu lagu besar dengan pola anginnya sendiri. */
function Lead({ song, why, onPlay }: { song: Song; why: string; onPlay: () => void }) {
  const here = usePlayer((s) => s.queue[s.index]?.id === song.id);
  const playing = usePlayer((s) => s.playing);
  const go = () => (here ? toggle() : onPlay());
  return (
    <div className="lead-song" onClick={() => (here ? useUi.getState().set({ nowPlaying: true }) : onPlay())}>
      <Wind of={song.id} lines={13} amp={30} />
      <Artwork src={art(song, true)} />
      <div className="who">
        <div className="sub why">{here && playing ? 'Sedang diputar' : why}</div>
        <div className="t">{song.title}</div>
        <div className="sub ellipsis">{song.artist}</div>
        <div className="go">
          <button className="play-btn grad" aria-label={here && playing ? 'Jeda lagu ini' : `Putar ${song.title}`} onClick={(e) => { e.stopPropagation(); go(); }}>{here && playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" style={{ marginLeft: 2 }} />}</button>
          <button className="btn sm" onClick={(e) => { e.stopPropagation(); void startRadio(song); }}><Radio size={16} />Radio</button>
        </div>
      </div>
    </div>
  );
}

function ChartRow({ song, n, onPlay }: { song: Song; n: number; onPlay: () => void }) {
  const here = usePlayer((s) => s.queue[s.index]?.id === song.id);
  const menu = useUi((s) => s.openMenu);
  return (
    <div className={`chart-row ${here ? 'playing' : ''}`} role="button" tabIndex={0} onClick={onPlay} onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && onPlay()} onContextMenu={(e) => { e.preventDefault(); menu(song); }}>
      <div className="n">{n}</div>
      <Artwork src={art(song)} />
      <div style={{ minWidth: 0 }}><div className="title ellipsis">{song.title}</div><div className="sub ellipsis">{song.artist}</div></div>
      <button className="icon-btn sm" aria-label={`Menu ${song.title}`} onClick={(e) => { e.stopPropagation(); menu(song); }}><MoreHorizontal size={18} /></button>
    </div>
  );
}

/** "Mix <artis>": lagu-lagu mirip artis yang sering kamu dengar. */
function ArtistMix({ artist }: { artist: string }) {
  const r = useFetch((s) => api.searchSongs(`${artist} lagu terbaik`, false, s), [artist]);
  const { ok: okSong } = useLibrary(async () => ({ ok: await db.skipFilter() }), { ok: (_: string) => true });
  const songs = (r.data ?? []).filter((s) => okSong(s.id));
  if (!songs.length) return null;
  return (
    <>
      <div className="h2"><span className="ellipsis">Karena kamu suka {artist}</span></div>
      <div className="shelf">
        {songs.slice(0, 15).map((s, i) => <Card key={s.id} image={art(s, true)} title={s.title} sub={s.artist} onClick={() => play(songs, i, `Mix ${artist}`)} onPlay={() => play(songs, i, `Mix ${artist}`)} />)}
      </div>
    </>
  );
}

/** "Lanjutkan menonton": video/lagu panjang yang belum selesai, dengan bilah progres. */
function ContinueWatching() {
  const map = useResume((r) => r.map);
  const list = resumeList(map).slice(0, 15);
  if (!list.length) return null;
  const start = (i: number) => {
    const items = list.map((x) => x.song);
    if (items[i].yt) setVideoMode(true);
    play(items, i, 'Lanjutkan menonton');
    if (items[i].yt) useUi.getState().set({ nowPlaying: true });
  };
  return (
    <>
      <div className="h2">Lanjutkan menonton</div>
      <div className="shelf wide">
        {list.map((x, i) => (
          <div key={x.song.id} className="resume-card" role="button" tabIndex={0} onClick={() => start(i)} onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && start(i)}>
            <div className="vthumb">
              <img src={`https://i.ytimg.com/vi/${x.song.id}/mqdefault.jpg`} alt="" loading="lazy" referrerPolicy="no-referrer" />
              <span className="vbadge">{fmtTime(x.d - x.t)} lagi</span>
              <div className="resume-bar"><div style={{ width: `${Math.min(100, (x.t / x.d) * 100)}%` }} /></div>
              <button className="card-remove" aria-label={`Hapus ${x.song.title} dari lanjutkan menonton`} onClick={(e) => { e.stopPropagation(); forgetResume(x.song.id); }}><X size={14} /></button>
            </div>
            <div className="vtitle">{x.song.title}</div>
            <div className="sub ellipsis">{x.song.artist}</div>
          </div>
        ))}
      </div>
    </>
  );
}

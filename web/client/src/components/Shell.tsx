import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  ArrowDownToLine, ChevronUp, Heart, Home, Library, ListMusic, Maximize2, MessageSquareQuote, Mic, PictureInPicture2, ScrollText, MicVocal, MoreHorizontal, Repeat, Repeat1, Search, Shuffle,
  SkipBack, SkipForward, ThumbsDown, Timer, Volume1, Volume2, VolumeX, X,
} from 'lucide-react';
import { art } from '../lib/api';
import * as db from '../lib/db';
import { useLibrary, usePosition } from '../lib/hooks';
import { toast } from '../lib/toast';
import { isLocalFile } from '../lib/types';
import {
  cycleRepeat, next, prev, seek, setKaraoke, setSleep, setSpeed, setVolume, toggleShuffle, usePlayer,
} from '../player/player';
import { toggleMiniWindow, useLiveLyrics } from '../player/liveLyrics';
import { targetHeight, useVideo } from '../player/video';
import { useSettings } from '../lib/settings';
import { Switcher } from '../stream/Switcher';
import { SongAbout } from './About';
import { Dock, RailItem, type NavEntry } from './Dock';
import { LyricsView } from './Lyrics';
import { markBored } from './Menus';
import { QueueList } from './Queue';
import { Artwork, PlayPause, Seekbar, Sheet, Slider } from './ui';
import { useUi } from './uiState';

const HOME: NavEntry = { to: '/music', label: 'Beranda', icon: Home, end: true };
const FIND: NavEntry = { to: '/search', label: 'Cari', icon: Search };
const SHELF: NavEntry = { to: '/library', label: 'Koleksi', icon: Library };
const LIKED: NavEntry = { to: '/liked', label: 'Disukai', icon: Heart };

export function Sidebar() {
  const lists = useLibrary(db.playlists, []);
  const set = useUi((s) => s.set);
  const tile = ({ isActive }: { isActive: boolean }) => `side-pl ${isActive ? 'active' : ''}`;
  return (
    <aside className="sidebar">
      <Link to="/" className="brand" title="Halaman depan Freease"><img src="/logo.svg" alt="Freease" /></Link>
      <Switcher active="music" />
      <RailItem n={FIND} go />
      <RailItem n={HOME} />
      <RailItem n={SHELF} />
      <button className="nav-item" title="Freease Smart: asisten suara" onClick={() => set({ assistant: true, assistantWake: false })}><Mic size={22} />Smart</button>
      <div className="rail-line" />
      <div className="side-list">
        <NavLink to="/liked" className={tile} title="Lagu yang Disukai" aria-label="Lagu yang Disukai"><Heart size={19} fill="currentColor" /></NavLink>
        <NavLink to="/downloads" className={tile} title="Unduhan" aria-label="Unduhan"><ArrowDownToLine size={19} /></NavLink>
        {lists.map((p) => <NavLink key={p.id} to={`/playlist/${p.id}`} className={tile} title={p.name} aria-label={p.name}><Artwork src={p.songs[0] ? art(p.songs[0]) : null} /></NavLink>)}
      </div>
      <Link to="/profile" className="side-author" title="Olsyren, pembuat Freease"><img src="/pp-96.webp" alt="Olsyren" width={40} height={40} /></Link>
    </aside>
  );
}

export function BottomNav() {
  return <Dock left={[HOME, SHELF]} right={[LIKED]} search="/search" extra={<SmartItem />} />;
}
function SmartItem() {
  const set = useUi((s) => s.set);
  return <button className="dock-item" onClick={() => set({ assistant: true, assistantWake: false })}><Mic size={22} />Smart</button>;
}

export function useLiked(id?: string) {
  return useLibrary(() => (id ? db.isLiked(id) : Promise.resolve(false)), false, [id]);
}

export function LikeButton({ size = 20 }: { size?: number }) {
  const song = usePlayer((s) => s.queue[s.index]);
  const liked = useLiked(song?.id);
  if (!song || isLocalFile(song.id)) return null;
  return (
    <button className={`icon-btn ${liked ? 'on' : ''}`} aria-label={liked ? 'Hapus dari disukai' : 'Suka'} onClick={() => db.setLiked(song, !liked).then(() => toast(liked ? 'Dihapus dari Lagu yang Disukai' : 'Ditambahkan ke Lagu yang Disukai'))}>
      <Heart size={size} fill={liked ? 'currentColor' : 'none'} />
    </button>
  );
}

/** Jempol-bawah "Bosan": lewati lagu ini dan jangan putar otomatis selama 60 hari. */
export function BoredButton({ size = 20 }: { size?: number }) {
  const song = usePlayer((s) => s.queue[s.index]);
  if (!song || isLocalFile(song.id)) return null;
  return (
    <button className="icon-btn" aria-label="Bosan, lewati" title="Bosan — lewati & jangan putar otomatis 60 hari" onClick={() => markBored(song)}>
      <ThumbsDown size={size} />
    </button>
  );
}

export function MiniPlayer() {
  const song = usePlayer((s) => s.queue[s.index]);
  const duration = usePlayer((s) => s.duration);
  const waiting = usePlayer((s) => !!s.waiting);
  const pos = usePosition(1000);
  const set = useUi((s) => s.set);
  if (!song) return null;
  return (
    <div className="mini" onClick={() => set({ nowPlaying: true })} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && set({ nowPlaying: true })} aria-label="Buka pemutar">
      <Artwork src={art(song)} />
      <div className="meta">
        <div className="title ellipsis">{song.title}</div>
        <div className="sub ellipsis">{waiting ? 'Menunggu sambungan…' : song.artist}</div>
      </div>
      <div onClick={(e) => e.stopPropagation()} style={{ display: 'flex', alignItems: 'center' }}>
        <LikeButton />
        <PlayPause />
      </div>
      <div className="progress"><i style={{ width: `${duration ? (pos / duration) * 100 : 0}%` }} /></div>
    </div>
  );
}

export function RepeatButton() {
  const repeat = usePlayer((s) => s.repeat);
  return (
    <button className={`icon-btn ${repeat !== 'off' ? 'on' : ''}`} aria-label="Ulangi" onClick={cycleRepeat} title={repeat === 'one' ? 'Ulangi satu lagu' : repeat === 'all' ? 'Ulangi semua' : 'Ulangi mati'}>
      {repeat === 'one' ? <Repeat1 size={20} /> : <Repeat size={20} />}
    </button>
  );
}
export function ShuffleButton() {
  const shuffle = usePlayer((s) => s.shuffle);
  return <button className={`icon-btn ${shuffle ? 'on' : ''}`} aria-label="Acak" onClick={toggleShuffle}><Shuffle size={20} /></button>;
}

function VolumeControl() {
  const volume = usePlayer((s) => s.volume);
  const Icon = volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
      <button className="icon-btn sm" aria-label="Bisukan" onClick={() => setVolume(volume ? 0 : 1)}><Icon size={18} /></button>
      <Slider className="volume" value={volume} max={1} onChange={setVolume} onCommit={setVolume} label="Volume" />
    </div>
  );
}

export function KaraokeButton() {
  const karaoke = usePlayer((s) => s.karaoke);
  return <button className={`icon-btn ${karaoke ? 'on' : ''}`} data-l="Karaoke" aria-label="Mode Karaoke" title="Mode Karaoke (vokal dihilangkan)" onClick={() => { setKaraoke(!karaoke); if (!karaoke) toast('Karaoke (beta): vokal dikurangi tanpa AI — hasilnya belum sempurna, musik bisa terdengar aneh'); }}><MicVocal size={20} /></button>;
}

export function PlayerBar() {
  const song = usePlayer((s) => s.queue[s.index]);
  const duration = usePlayer((s) => s.duration);
  const pos = usePosition();
  const ui = useUi();
  const nav = useNavigate();
  return (
    <div className="player-bar">
      <div className="pb-song">
        {song && (
          <>
            <button className="pb-art" aria-label="Buka layar pemutar" title="Buka layar pemutar" onClick={() => ui.set({ nowPlaying: true })}>
              <Artwork src={art(song)} className="thumb" />
              <span className="pb-art-hint"><ChevronUp size={18} /></span>
            </button>
            <div style={{ minWidth: 0 }}>
              <div className="title ellipsis" style={{ cursor: 'pointer' }} onClick={() => ui.set({ nowPlaying: true })}>{song.title}</div>
              <div className="sub ellipsis" style={{ cursor: song.artistId ? 'pointer' : undefined }} onClick={() => song.artistId && nav(`/artist/${song.artistId}`)}>{song.artist}</div>
            </div>
            <LikeButton size={18} />
            <BoredButton size={18} />
          </>
        )}
      </div>
      <div className="pb-center">
        <div className="pb-controls">
          <ShuffleButton />
          <button className="icon-btn" aria-label="Sebelumnya" onClick={prev}><SkipBack size={22} fill="currentColor" /></button>
          <PlayPause />
          <button className="icon-btn" aria-label="Berikutnya" onClick={() => next()}><SkipForward size={22} fill="currentColor" /></button>
          <RepeatButton />
        </div>
        <Seekbar pos={pos} duration={duration} onSeek={seek} />
      </div>
      <div className="pb-right">
        <KaraokeButton />
        <button className={`icon-btn ${ui.panel === 'lyrics' ? 'on' : ''}`} aria-label="Lirik" title="Lirik" onClick={() => ui.set({ panel: ui.panel === 'lyrics' ? null : 'lyrics' })}><ScrollText size={20} /></button>
        <BubbleButton />
        <MiniWindowButton />
        <button className={`icon-btn ${ui.panel === 'queue' ? 'on' : ''}`} aria-label="Antrean" title="Antrean" onClick={() => ui.set({ panel: ui.panel === 'queue' ? null : 'queue' })}><ListMusic size={20} /></button>
        <VolumeControl />
        <button className="icon-btn" aria-label="Buka layar pemutar" title="Layar pemutar (lirik, video, antrean)" disabled={!song} onClick={() => ui.set({ nowPlaying: true })}><Maximize2 size={18} /></button>
      </div>
    </div>
  );
}

const DECK = [['lyrics', 'Lirik'], ['queue', 'Antrean'], ['about', 'Tentang']] as const;
/** Dek kanan laptop: lirik, antrean, atau keterangan lagu di samping halaman mana pun. */
export function SidePanel() {
  const panel = useUi((s) => s.panel);
  const set = useUi((s) => s.set);
  const song = usePlayer((s) => s.queue[s.index]);
  if (!panel) return null;
  return (
    <aside className="side-panel" aria-label="Dek lagu">
      <div className="head tabs" role="tablist">
        {DECK.map(([k, l]) => <button key={k} role="tab" aria-selected={panel === k} className={`tab ${panel === k ? 'on' : ''}`} onClick={() => set({ panel: k })}>{l}</button>)}
        <button className="icon-btn sm" aria-label="Tutup panel" onClick={() => set({ panel: null })}><X size={18} /></button>
      </div>
      <div className={`body ${panel === 'lyrics' ? 'fill' : ''}`}>
        {panel === 'queue' ? <QueueList /> : !song ? null : panel === 'lyrics' ? <LyricsView song={song} compact /> : <SongAbout key={song.id} song={song} close={() => {}} />}
      </div>
    </aside>
  );
}

export function MoreSheet({ onClose }: { onClose: () => void }) {
  const speed = usePlayer((s) => s.speed);
  const keepPitch = usePlayer((s) => s.keepPitch);
  const sleepAt = usePlayer((s) => s.sleepAt);
  const sleepEnd = usePlayer((s) => s.sleepEndOfSong);
  const song = usePlayer((s) => s.queue[s.index]);
  const openMenu = useUi((s) => s.openMenu);
  const clips = useSettings((s) => s.momentBg), setPref = useSettings((s) => s.set);
  return (
    <Sheet onClose={onClose}>
      <div className="dialog">
        <h3>Kecepatan: {speed.toFixed(2)}×</h3>
        <input type="range" min={0.5} max={2} step={0.05} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} style={{ width: '100%' }} aria-label="Kecepatan" />
        <label style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
          <input type="checkbox" checked={keepPitch} onChange={(e) => setSpeed(speed, e.target.checked)} /> Nada tetap (tidak ikut berubah)
        </label>
        <h3 style={{ marginTop: 22 }}><Timer size={18} style={{ verticalAlign: -3 }} /> Timer tidur {sleepAt ? `· sisa ${Math.ceil((sleepAt - Date.now()) / 60000)} mnt` : sleepEnd ? '· akhir lagu' : ''}</h3>
        <div className="chips" style={{ flexWrap: 'wrap' }}>
          {[15, 30, 45, 60, 90].map((m) => <button key={m} className="chip" onClick={() => { setSleep(m); toast(`Musik berhenti dalam ${m} menit`); onClose(); }}>{m} menit</button>)}
          <button className="chip" onClick={() => { setSleep('end'); toast('Berhenti di akhir lagu ini'); onClose(); }}>Akhir lagu</button>
          {(sleepAt || sleepEnd) && <button className="chip on" onClick={() => { setSleep(null); toast('Timer tidur dibatalkan'); }}>Batalkan</button>}
        </div>
        <h3 style={{ marginTop: 22 }}>Tampilan</h3>
        <div className="chips" style={{ flexWrap: 'wrap' }}>
          <button className={`chip ${clips ? 'on' : ''}`} aria-pressed={clips} onClick={() => { setPref({ momentBg: !clips }); toast(clips ? 'Cuplikan video dimatikan, temanya terlihat penuh' : 'Cuplikan video dinyalakan'); }}>Cuplikan video: {clips ? 'nyala' : 'mati'}</button>
          {song && <button className="chip" onClick={() => { onClose(); useUi.getState().set({ themeFor: song }); }}>Tema lagu ini</button>}
        </div>
        <QualityPicker />
        {song && <div className="row"><button className="btn" onClick={() => { onClose(); openMenu(song); }}><MoreHorizontal size={18} /> Menu lagu</button></div>}
      </div>
    </Sheet>
  );
}

/** Gelembung lirik di atas semua halaman Freease (lihat LyricBubble). */
export function BubbleButton() {
  const on = useSettings((s) => s.bubble);
  const set = useSettings((s) => s.set);
  return (
    <button className={`icon-btn ${on ? 'on' : ''}`} data-l="Melayang" aria-label="Lirik melayang" aria-pressed={on} title="Lirik melayang di dalam Freease" onClick={() => { set({ bubble: !on }); toast(on ? 'Lirik melayang ditutup' : 'Lirik melayang tampil di semua halaman Freease; geser sesukamu'); }}>
      <MessageSquareQuote size={20} />
    </button>
  );
}

/** Jendela kecil yang tetap tampil saat browsernya ditinggal. */
export function MiniWindowButton() {
  const on = useLiveLyrics((l) => l.floating);
  return (
    <button className={`icon-btn ${on ? 'on' : ''}`} data-l="Jendela" aria-label="Jendela mini" aria-pressed={on} title="Jendela mini: tetap tampil saat browser kamu tinggal" onClick={() => void toggleMiniWindow()}>
      <PictureInPicture2 size={20} />
    </button>
  );
}

const HEIGHTS = [360, 480, 720, 1080, 1440, 2160];
function QualityPicker() {
  const st = useSettings();
  const video = useVideo();
  const avail = video.heights.length ? HEIGHTS.filter((h) => h <= Math.max(...video.heights)) : HEIGHTS.slice(0, 4);
  return (
    <>
      <h3 style={{ marginTop: 22 }}>Kualitas video {video.active ? `· ${Math.min(targetHeight(), Math.max(...(video.heights.length ? video.heights : [targetHeight()])))}p` : ''}</h3>
      <div className="chips" style={{ flexWrap: 'wrap' }}>
        <button className={`chip ${st.videoQuality === 0 ? 'on' : ''}`} onClick={() => st.set({ videoQuality: 0 })}>Otomatis</button>
        {avail.map((h) => <button key={h} className={`chip ${st.videoQuality === h ? 'on' : ''}`} onClick={() => st.set({ videoQuality: h })}>{h >= 2160 ? '4K' : h >= 1440 ? '2K' : `${h}p`}</button>)}
      </div>
      <h3 style={{ marginTop: 18 }}>Kualitas audio</h3>
      <div className="chips" style={{ flexWrap: 'wrap' }}>
        <button className={`chip ${st.audioQuality === 'high' ? 'on' : ''}`} onClick={() => { st.set({ audioQuality: 'high' }); toast('Berlaku mulai lagu berikutnya'); }}>Tinggi (±160 kbps)</button>
        <button className={`chip ${st.audioQuality === 'low' ? 'on' : ''}`} onClick={() => { st.set({ audioQuality: 'low' }); toast('Berlaku mulai lagu berikutnya'); }}>Hemat data (±50 kbps)</button>
      </div>
    </>
  );
}

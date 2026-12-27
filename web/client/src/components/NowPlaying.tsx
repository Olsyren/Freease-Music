// Layar "Sedang diputar". Di HP digulir: panggung (sampul/klip + tombol) → lirik → tentang lagu → berikutnya.
// Di laptop & TV: sampul di kiri, lirik/antrean/tentang di kanan.
import { useBack } from '../lib/back';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, Clapperboard, ListMusic, Maximize, Maximize2, MicVocal, MoreHorizontal, Music2, ScrollText, SkipBack, SkipForward, Timer } from 'lucide-react';
import { art } from '../lib/api';
import { useMedia, usePosition } from '../lib/hooks';
import { useSettings, type ThemeId } from '../lib/settings';
import { isAudius, isLocalFile, type Song } from '../lib/types';
import { next, playNext, prev, seek, skipTo, usePlayer, videoHost } from '../player/player';
import { enterFullscreen, setVideoMode, useVideo } from '../player/video';
import { SceneArt } from '../theme/Scene';
import { useLook } from '../theme/themes';
import { SongAbout } from './About';
import { LyricsPeek, LyricsView } from './Lyrics';
import { heatPath, MomentClip, useMoment, useMomentClip } from './Moment';
import { QueueList } from './Queue';
import { BoredButton, BubbleButton, KaraokeButton, LikeButton, MiniWindowButton, MoreSheet, RepeatButton, ShuffleButton } from './Shell';
import { Artwork, PlayPause, Seekbar } from './ui';
import { useUi } from './uiState';
import { VideoSlot } from './VideoSlot';
import { WatchView } from './Watch';

/** Sampul besar: piringan hitam, planet, atau gambar biasa, mengikuti tema. */
function Cover({ song, pos, duration, theme }: { song: Song; pos: number; duration: number; theme: ThemeId }) {
  const playing = usePlayer((s) => s.playing);
  const big = art(song, true);
  const small = art(song);
  if (theme === 'piringan') {
    return (
      <>
        <div className={`vinyl ${playing ? '' : 'paused'}`}><Artwork src={big} /></div>
        <svg className={`tonearm ${playing ? 'on' : ''}`} viewBox="0 0 100 180" aria-hidden="true">
          <circle cx="82" cy="22" r="17" fill="#d9c8a8" /><circle cx="82" cy="22" r="8" fill="#8b7657" />
          <path d="M82 22 66 112 34 150" fill="none" stroke="#c7b48f" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="m38 142-15 17 9 9 14-19z" fill="#2c1d14" />
        </svg>
      </>
    );
  }
  if (theme === 'galaksi') {
    const at = duration > 0 ? Math.min(1, pos / duration) : 0, L = 2 * Math.PI * 48.5, a = at * 2 * Math.PI - Math.PI / 2;
    return (
      <div className="planet">
        <Artwork src={big} />
        <div className="shade" />
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="48.5" fill="none" stroke="var(--fill)" strokeWidth=".5" />
          <circle cx="50" cy="50" r="48.5" fill="none" stroke="var(--a)" strokeWidth=".9" strokeDasharray={`${at * L} ${L}`} transform="rotate(-90 50 50)" strokeLinecap="round" />
          <circle cx={50 + 48.5 * Math.cos(a)} cy={50 + 48.5 * Math.sin(a)} r="1.9" fill="var(--a)" />
        </svg>
      </div>
    );
  }
  return <Artwork src={big} style={small ? { background: `var(--card) url("${small}") center / cover` } : undefined} />;
}

const WIDE = '(min-width: 900px) and (min-height: 521px)';

export function NowPlaying() {
  const open = useUi((s) => s.nowPlaying);
  const set = useUi((s) => s.set);
  const song = usePlayer((s) => s.queue[s.index]);
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('.scrim') && set({ nowPlaying: false });
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, set]);
  useEffect(() => { if (!song) set({ nowPlaying: false }); }, [song, set]);
  const wide = useMedia(WIDE);
  const tab = useUi((s) => s.npTab);
  const close = () => set({ nowPlaying: false, npTab: null });
  const shown = open && !!song;
  useBack(shown, close);
  useBack(shown && !song.yt && !wide && !!tab, () => set({ npTab: null }));
  if (!shown) return null;
  // Video dari mode YouTube → layar tonton ala YouTube.
  return song.yt ? <WatchView close={close} /> : <Stage song={song} close={close} />;
}

function Stage({ song, close }: { song: Song; close: () => void }) {
  const ui = useUi();
  const from = usePlayer((s) => s.from);
  const duration = usePlayer((s) => s.duration);
  const mode = usePlayer((s) => s.mode);
  const karaoke = usePlayer((s) => s.karaoke);
  const videoMode = useSettings((s) => s.videoMode);
  const look = useLook();
  const coverBg = useSettings((s) => s.dynamicColor) && !look.own; // foto pengguna tidak ditutupi sampul
  const themeFirst = useSettings((s) => s.themeFirst);
  const peek = useSettings((s) => s.showLyricsCard);
  const video = useVideo();
  const pos = usePosition();
  const wide = useMedia(WIDE);
  const flat = useMedia('(orientation: landscape) and (max-height: 520px)');
  const [more, setMore] = useState(false);
  const [side, setSide] = useState<'lyrics' | 'queue' | 'about'>('lyrics');
  const [clip, setClip] = useState(false);
  const [plain, setPlain] = useState(false); // ketuk: sembunyikan klip, tampilkan sampul besar
  const [deep, setDeep] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const lyricsAt = useRef<HTMLElement>(null);
  const nav = useNavigate();

  const showVideo = video.active && video.ready;
  const canVideo = mode === 'stream' && !isLocalFile(song.id) && !isAudius(song.id);
  const tab = wide ? null : ui.npTab;
  const moment = useMoment(song, true);
  const canClip = useMomentClip(moment, videoMode || showVideo || (themeFirst && (!!look.own || !!look.paired)));
  const clipOn = canClip && clip && !plain;
  useEffect(() => { setPlain(false); setClip(false); scroll.current?.scrollTo({ top: 0 }); setDeep(false); }, [song.id]);
  useEffect(() => { if (tab) scroll.current?.scrollTo({ top: 0, behavior: 'instant' }); }, [tab]);

  // Di HP tegak klipnya mengisi seluruh layar, jadi sampulnya mengecil ke samping judul.
  const small = clipOn && !wide && !flat && !tab;
  const heat = moment ? heatPath(moment.heat) : '';
  // Lagu kiriman label videonya cuma gambar diam; kalau klip aslinya ketemu, tawarkan yang itu.
  const official = mode !== 'official' && moment?.video && moment.video !== song.id
    ? () => { playNext([{ ...song, id: moment.video!, duration: 0 }]); skipTo(usePlayer.getState().index + 1); } : null;
  const toArtist = () => { if (song.artistId) { close(); nav(`/artist/${song.artistId}`); } };
  const big = art(song, true);

  const stage = (
    <section className="np-stage">
      {tab ? (
        <div className="np-lines">{mode === 'official' && <VideoSlot host={videoHost} className="np-official" />}{tab === 'lyrics' ? <LyricsView song={song} /> : <div className="queue"><QueueList /></div>}</div>
      ) : small ? (
        <div className="np-art empty" role="button" tabIndex={0} aria-label="Tampilkan sampul besar" onClick={() => setPlain(true)} onKeyDown={(e) => e.key === 'Enter' && setPlain(true)} />
      ) : (
        <div className="np-art" onClick={canClip && plain ? () => setPlain(false) : undefined}>
          {showVideo ? <VideoSlot host={videoHost} className="np-video" /> : <div className="np-cover"><Cover song={song} pos={pos} duration={duration} theme={look.id} /></div>}
          {video.active && !video.ready && <div className="wait">Memuat video…</div>}
        </div>
      )}
      {showVideo && !tab && official && <button className="btn sm np-clipbtn" onClick={official}><Clapperboard size={15} />Putar klip resminya</button>}
      <div className="np-title">
        {small && <Artwork src={art(song)} className="thumb mini-cover" />}
        <div className="who">
          <div className="t ellipsis">{song.title}</div>
          <div className="a ellipsis" role={song.artistId ? 'link' : undefined} onClick={toArtist}>{song.artist}</div>
        </div>
        <BoredButton size={22} />
        <LikeButton size={24} />
      </div>
      <div className="np-seek">
        {heat && <svg className="np-heat" viewBox="0 0 300 26" preserveAspectRatio="none" aria-hidden="true"><path d={heat} /></svg>}
        <Seekbar pos={pos} duration={duration} onSeek={seek} />
      </div>
      <div className="np-controls">
        <ShuffleButton />
        <button className="icon-btn step" aria-label="Sebelumnya" onClick={prev}><SkipBack size={29} fill="currentColor" /></button>
        <PlayPause big />
        <button className="icon-btn step" aria-label="Berikutnya" onClick={() => next()}><SkipForward size={29} fill="currentColor" /></button>
        <RepeatButton />
      </div>
      <div className="np-extra">
        {mode !== 'official' && <KaraokeButton />}
        {!wide && <button className={`icon-btn ${tab === 'lyrics' ? 'on' : ''}`} data-l="Lirik" aria-label="Lirik" onClick={() => ui.set({ npTab: tab === 'lyrics' ? null : 'lyrics' })}><ScrollText size={20} /></button>}
        <BubbleButton />
        <MiniWindowButton />
        {!wide && <button className={`icon-btn ${tab === 'queue' ? 'on' : ''}`} data-l="Antrean" aria-label="Antrean" onClick={() => ui.set({ npTab: tab === 'queue' ? null : 'queue' })}><ListMusic size={20} /></button>}
        <button className="icon-btn" data-l="Timer" aria-label="Kecepatan & timer" onClick={() => setMore(true)}><Timer size={20} /></button>
      </div>
      {karaoke && <div className="np-kara"><MicVocal size={15} />Mode Karaoke aktif (beta, belum sempurna)</div>}
      {!wide && !tab && peek && <LyricsPeek song={song} onOpen={() => lyricsAt.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })} />}
    </section>
  );

  return (
    <div className={`np ${showVideo && !tab ? 'theater' : ''} ${clipOn ? 'moment on-media' : ''} ${deep || tab ? 'deep' : ''}`} role="dialog" aria-label="Sedang diputar">
      <div className="np-back">
        <div className="scene inset"><SceneArt look={look} live={!!look.own} /></div>
        {coverBg && big && <div className="np-bg" style={{ backgroundImage: `url("${art(song) ?? big}")` }} />}
        {canClip && <MomentClip key={moment!.video} moment={moment!} onShow={setClip} />}
      </div>
      <div className="np-top">
        <button className="icon-btn" aria-label="Tutup" onClick={close}><ChevronDown size={26} /></button>
        <div className="mid">
          {canVideo ? (
            <div className="seg" role="group" aria-label="Tampilan">
              <button className={!videoMode ? 'on' : ''} aria-pressed={!videoMode} onClick={() => setVideoMode(false)}><Music2 size={15} />Lagu</button>
              <button className={videoMode ? 'on' : ''} aria-pressed={videoMode} onClick={() => setVideoMode(true)}><Clapperboard size={15} />Video</button>
            </div>
          ) : <div className="from ellipsis">{from || 'Sedang diputar'}</div>}
          {showVideo && <button className="icon-btn sm" aria-label="Layar penuh" title="Layar penuh (atau ketuk dua kali video)" onClick={() => void enterFullscreen(videoHost)}><Maximize size={18} /></button>}
        </div>
        <button className="icon-btn" aria-label="Lainnya" onClick={() => setMore(true)}><MoreHorizontal size={22} /></button>
      </div>
      {wide ? (
        <div className="np-wide">
          {stage}
          <div className="np-side">
            <div className="tabs" role="tablist">
              {([['lyrics', 'Lirik'], ['queue', 'Antrean'], ['about', 'Tentang']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={side === k} className={`tab ${side === k ? 'on' : ''}`} onClick={() => setSide(k)}>{l}</button>)}
            </div>
            <div className={`fill ${side === 'lyrics' ? '' : 'roll'}`}>
              {side === 'lyrics' ? <LyricsView song={song} /> : side === 'queue' ? <QueueList /> : <SongAbout key={song.id} song={song} close={close} />}
            </div>
          </div>
        </div>
      ) : (
        <div className={`np-scroll ${tab ? 'locked' : ''}`} ref={scroll} onScroll={(e) => setDeep(e.currentTarget.scrollTop > e.currentTarget.clientHeight * 0.35)}>
          {stage}
          {!tab && (
            <>
              <section className="np-sec np-lyrics" ref={lyricsAt}>
                <div className="np-card">
                  <header><h2>Lirik</h2><button className="btn sm" onClick={() => ui.set({ npTab: 'lyrics' })}><Maximize2 size={15} />Perbesar</button></header>
                  <LyricsView song={song} glance />
                </div>
              </section>
              <section className="np-sec np-about"><div className="np-card"><SongAbout key={song.id} song={song} close={close} /></div></section>
              <section className="np-sec np-next"><div className="np-card"><header><h2>Berikutnya</h2></header><div style={{ padding: '0 16px 14px' }}><NextFew /></div></div></section>
            </>
          )}
        </div>
      )}
      {more && <MoreSheet onClose={() => setMore(false)} />}
    </div>
  );
}

/** Lima lagu berikutnya; selebihnya di tab Antrean. */
function NextFew() {
  const queue = usePlayer((s) => s.queue);
  const index = usePlayer((s) => s.index);
  const set = useUi((s) => s.set);
  const list = queue.slice(index + 1, index + 6);
  if (!list.length) return <div className="sub" style={{ padding: '4px 0 8px' }}>Belum ada. Lagu yang mirip akan menyusul sendiri.</div>;
  return (
    <>
      {list.map((s, j) => (
        <div key={`${s.id}-${j}`} className="song-row" role="button" tabIndex={0} style={{ gridTemplateColumns: 'auto 1fr' }} onClick={() => skipTo(index + 1 + j)} onKeyDown={(e) => e.key === 'Enter' && skipTo(index + 1 + j)}>
          <Artwork src={art(s)} />
          <div style={{ minWidth: 0 }}><div className="title ellipsis">{s.title}</div><div className="sub ellipsis">{s.artist}</div></div>
        </div>
      ))}
      <button className="btn sm" style={{ marginTop: 10 }} onClick={() => set({ npTab: 'queue' })}><ListMusic size={16} />Buka antrean</button>
    </>
  );
}

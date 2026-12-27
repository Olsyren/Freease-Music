import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { api } from './lib/api';
import { dpadOn, installRemote } from './lib/remote';
import { toast } from './lib/toast';
import { next, prev, restoreQueue, seek, position, setVolume, toggle, usePlayer } from './player/player';
import { AssistantPanel, setVoiceClips, WakeListener } from './assistant/Assistant';
import { AddQueueSheet } from './components/AddQueue';
import { AddToPlaylistSheet, SongMenu, Toast } from './components/Menus';
import { BottomNav, MiniPlayer, PlayerBar, SidePanel, Sidebar } from './components/Shell';
import { NowPlaying } from './components/NowPlaying';
import { LyricBubble } from './components/LyricBubble';
import { SongThemeSheet } from './components/ThemePicker';
import { Scene } from './theme/Scene';
import { ThemeRoot } from './theme/themes';
import { WaitNotice } from './components/WaitNotice';
import { FullscreenControls } from './components/FullscreenControls';
import { RowArrows } from './components/RowArrows';
import { SubtitleOverlay } from './components/SubtitleOverlay';
import './player/sponsor';
import './player/resume';
import './player/awake';
import { useUi } from './components/uiState';
import Home from './pages/Home';
import Search, { Category } from './pages/Search';
import Library, { Downloads, HistoryPage, Liked, LocalPlaylistPage, SmartPage } from './pages/Library';
import { Artist, RemotePlaylist, SharedSong } from './pages/Browse';
import Stats from './pages/Stats';
import Settings from './pages/Settings';
import Themes from './pages/Themes';
import ThemeMaker from './pages/ThemeMaker';
import Profile from './pages/Profile';
import LocalFiles from './pages/LocalFiles';
import Landing from './Landing';
// Tab lama sesudah pembaruan: potongan aplikasinya sudah tidak ada di server → muat ulang sekali.
const StreamShell = lazy(() => import('./stream/StreamShell').then((m) => { sessionStorage.removeItem('freease-chunk'); return m; }, (e) => {
  if (sessionStorage.getItem('freease-chunk')) throw e;
  sessionStorage.setItem('freease-chunk', '1');
  location.reload();
  return new Promise<never>(() => {});
}));

/** Judul tab mengikuti lagu yang diputar. */
function TitleSync() {
  const song = usePlayer((s) => s.queue[s.index]);
  const playing = usePlayer((s) => s.playing);
  useEffect(() => { document.title = song ? `${song.title} · ${song.artist}${playing ? '' : ' (dijeda)'}` : 'Freease'; }, [song, playing]);
  return null;
}

function ScrollTop() {
  const { pathname, search } = useLocation();
  useEffect(() => { document.querySelector('.main')?.scrollTo({ top: 0 }); }, [pathname, search]);
  return null;
}

/** Tombol media remote TV/keyboard: berlaku di semua mode navigasi. */
const MEDIA: Record<string, () => void> = {
  MediaPlayPause: toggle, MediaPlay: toggle, MediaPause: toggle, MediaTrackNext: () => void next(), MediaTrackPrevious: prev,
  MediaFastForward: () => seek(position() + 10), MediaRewind: () => seek(position() - 10),
};

/**
 * Pintasan keyboard (laptop/PC): Spasi putar/jeda, ←/→ maju-mundur 5 dtk, Shift+←/→ lagu, ↑/↓ volume, / cari.
 * Di mode remote TV tombol arah dipakai memindah sorotan (lib/remote), jadi pintasan panah dimatikan.
 */
function Shortcuts() {
  const navigate = useNavigate();
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const media = MEDIA[e.key] ?? (e.keyCode === 415 || e.keyCode === 19 ? toggle : undefined);
      if (media && usePlayer.getState().index >= 0) { e.preventDefault(); media(); return; }
      const el = e.target as HTMLElement;
      if ((el.closest('input, textarea, select, [contenteditable]') && !el.hasAttribute('data-remote-trap')) || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      if (dpadOn() && /^Arrow/.test(e.key)) return;
      const vol = usePlayer.getState().volume;
      if (e.code === 'Space' || e.key === 'k') {
        // Spasi di atas tombol yang disorot = tekan tombol itu, bukan putar/jeda.
        if (el.closest('button, a, [role=button], [role=switch], [role=tab]')) return;
        e.preventDefault(); toggle();
      }
      else if (e.key === 'ArrowRight') { e.preventDefault(); if (e.shiftKey) next(); else seek(position() + 5); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); if (e.shiftKey) prev(); else seek(position() - 5); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setVolume(vol + 0.1); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); setVolume(vol - 0.1); }
      else if (e.key === '/') {
        e.preventDefault();
        if (location.pathname !== '/search') navigate('/search');
        setTimeout(() => document.querySelector<HTMLInputElement>('input[aria-label="Cari"]')?.focus(), 50);
      }
      else if (e.key === 'm') { useUi.getState().set({ assistant: true, assistantWake: false }); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [navigate]);
  return null;
}

function Shell() {
  const ui = useUi();
  const hasSong = usePlayer((s) => s.index >= 0);
  const onWake = useCallback((rest: string) => {
    useUi.getState().set({ assistant: true, assistantWake: true, assistantInitial: rest });
  }, []);
  return (
    <div className={`app ${ui.panel && hasSong ? 'with-panel' : ''} ${hasSong ? '' : 'idle'}`}>
      <Sidebar />
      <main className="main">
        <Routes>
          <Route path="/music" element={<Home />} />
          <Route path="/search" element={<Search />} />
          <Route path="/category" element={<Category />} />
          <Route path="/library" element={<Library />} />
          <Route path="/liked" element={<Liked />} />
          <Route path="/downloads" element={<Downloads />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/stats" element={<Stats />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/tema" element={<Themes />} />
          <Route path="/tema/buat" element={<ThemeMaker key="baru" />} />
          <Route path="/tema/ubah/:id" element={<ThemeMaker />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/local" element={<LocalFiles />} />
          <Route path="/smart/:kind" element={<SmartPage />} />
          <Route path="/playlist/:id" element={<LocalPlaylistPage />} />
          <Route path="/remote/:id" element={<RemotePlaylist />} />
          <Route path="/artist/:id" element={<Artist />} />
          <Route path="/song/:id" element={<SharedSong />} />
          <Route path="*" element={<Home />} />
        </Routes>
      </main>
      {hasSong && <SidePanel />}
      <div className="bottom">
        <MiniPlayer />
        {hasSong && <PlayerBar />}
        <BottomNav />
      </div>
      <NowPlaying />
      <FullscreenControls />
      <SubtitleOverlay />
      <SongMenu />
      <AddToPlaylistSheet />
      <AddQueueSheet />
      {ui.assistant && <AssistantPanel />}
      <WakeListener onWake={onWake} />
      <Toast />
      <RowArrows />
      <ScrollTop />
      <Shortcuts />
      <TitleSync />
    </div>
  );
}

function Login({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  return (
    <div className="login">
      <form className="box" onSubmit={async (e) => { e.preventDefault(); try { await api.login(pw); onDone(); } catch (x) { setErr((x as Error).message); } }}>
        <img src="/logo.svg" alt="" />
        <div className="h1" style={{ margin: '0 0 6px' }}>Freease</div>
        <div className="sub" style={{ marginBottom: 18 }}>Musik & Stream pribadi — masukkan kata sandi</div>
        <input className="field" type="password" autoFocus placeholder="Kata sandi" value={pw} onChange={(e) => setPw(e.target.value)} />
        {err && <div style={{ color: 'var(--danger)', marginTop: 8, fontSize: 14 }}>{err}</div>}
        <button className="btn primary" style={{ width: '100%', marginTop: 14 }} type="submit">Masuk</button>
      </form>
    </div>
  );
}

installRemote();

export default function App() {
  const [phase, setPhase] = useState<'loading' | 'login' | 'ready'>('loading');
  const load = useCallback(() => {
    api.config()
      .then((c) => {
        setVoiceClips(c.voice || []);
        if (c.needsPassword && !c.authed) setPhase('login');
        else { setPhase('ready'); restoreQueue(); }
      })
      .catch(() => { setPhase('ready'); restoreQueue(); toast('Server tidak terjangkau — hanya unduhan & berkas lokal yang bisa diputar'); });
  }, []);
  useEffect(load, [load]);
  return (
    <BrowserRouter>
      <ThemeRoot />
      <Scene />
      {phase === 'loading' ? <div className="boot"><img src="/logo.svg" alt="Freease" /><div className="spinner" /></div> : phase === 'login' ? <Login onDone={load} /> : (
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/stream/*" element={<Suspense fallback={<div className="landing"><div className="spinner" /></div>}><StreamShell /></Suspense>} />
          <Route path="*" element={<Shell />} />
        </Routes>
      )}
      <WaitNotice />
      {phase === 'ready' && <LyricBubble />}
      <SongThemeSheet />
    </BrowserRouter>
  );
}

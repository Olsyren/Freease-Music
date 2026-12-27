// Kerangka Freease Stream: sidebar (laptop) dan navigasi bawah (HP) bergaya sama dengan Freease Musik.
import { useEffect } from 'react';
import { RowArrows } from '../components/RowArrows';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { BookOpen, CalendarDays, Home, Library, Search, Swords, Tv } from 'lucide-react';
import { Dock, RailItem, type NavEntry } from '../components/Dock';
import { Switcher } from './Switcher';
import { Artwork, PlayPause } from '../components/ui';
import { Toast } from '../components/Menus';
import { art } from '../lib/api';
import { usePlayer } from '../player/player';
import { useStore, recent } from './store';
import { Img } from './ui';
import StreamHome from './pages/Home';
import Donghua from './pages/Donghua';
import AnimeBrowse from './pages/AnimeBrowse';
import AnimeDetail from './pages/AnimeDetail';
import Watch from './pages/Watch';
import Schedule from './pages/Schedule';
import MangaBrowse from './pages/MangaBrowse';
import MangaDetail from './pages/MangaDetail';
import Reader from './pages/Reader';
import StreamLibrary from './pages/Library';
import StreamSearch from './pages/Search';
import './stream.css';

const HOME: NavEntry = { to: '/stream', label: 'Beranda', icon: Home, end: true };
const ANIME: NavEntry = { to: '/stream/anime', label: 'Anime', icon: Tv };
const COMIC: NavEntry = { to: '/stream/komik', label: 'Komik', icon: BookOpen };
const SHELF: NavEntry = { to: '/stream/koleksi', label: 'Koleksi', icon: Library };
const RAIL: NavEntry[] = [HOME, ANIME, { to: '/stream/donghua', label: 'Donghua', icon: Swords }, COMIC, { to: '/stream/jadwal', label: 'Jadwal', icon: CalendarDays }, SHELF];

function Sidebar() {
  const items = useStore(() => recent(undefined, 8), []);
  return (
    <aside className="sidebar">
      <Link to="/" className="brand" title="Halaman depan Freease"><img src="/logo.svg" alt="Freease" /></Link>
      <Switcher active="stream" />
      <RailItem n={{ to: '/stream/cari', label: 'Cari', icon: Search }} go />
      {RAIL.map((n) => <RailItem key={n.to} n={n} />)}
      <div className="rail-line" />
      <div className="side-list">
        {items.map((p) => (
          <Link key={p.key} title={`${p.title}, ${p.itemLabel}`} aria-label={`Lanjutkan ${p.title}, ${p.itemLabel}`} to={p.kind === 'anime' ? `/stream/watch/${encodeURIComponent(p.itemId)}` : `/stream/read/${encodeURIComponent(p.id)}/${encodeURIComponent(p.itemId)}`} className="side-pl">
            <div className="pcover" style={{ width: '100%', height: '100%' }}><Img src={p.cover} kind={p.kind} /></div>
          </Link>
        ))}
      </div>
    </aside>
  );
}

/** Musik yang masih berjalan saat pindah ke Stream: tetap bisa dijeda tanpa kembali. */
function MusicPill() {
  const song = usePlayer((s) => s.queue[s.index]);
  const playing = usePlayer((s) => s.playing);
  const { pathname } = useLocation();
  if (!song || !playing || pathname.startsWith('/stream/watch') || pathname.startsWith('/stream/read')) return null;
  return (
    <div className="music-pill">
      <Link to="/music" style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }} title="Kembali ke Freease Musik">
        <Artwork src={art(song)} />
        <span className="ellipsis">{song.title}</span>
      </Link>
      <PlayPause />
    </div>
  );
}

function ScrollTop() {
  const { pathname, search } = useLocation();
  useEffect(() => { document.querySelector('.main')?.scrollTo({ top: 0 }); }, [pathname, search]);
  return null;
}

export default function StreamShell() {
  const { pathname } = useLocation();
  const immersive = pathname.startsWith('/stream/read/');
  return (
    <div className="app stream idle">
      <Sidebar />
      <main className="main">
        <Routes>
          <Route index element={<StreamHome />} />
          <Route path="anime" element={<AnimeBrowse />} />
          <Route path="donghua" element={<Donghua />} />
          <Route path="anime/:id" element={<AnimeDetail />} />
          <Route path="watch/:id" element={<Watch />} />
          <Route path="jadwal" element={<Schedule />} />
          <Route path="komik" element={<MangaBrowse />} />
          <Route path="manga/:id" element={<MangaDetail />} />
          <Route path="read/:mangaId/:chapterId" element={<Reader />} />
          <Route path="koleksi" element={<StreamLibrary />} />
          <Route path="cari" element={<StreamSearch />} />
          <Route path="*" element={<StreamHome />} />
        </Routes>
      </main>
      {!immersive && <div className="bottom"><Dock left={[HOME, ANIME]} right={[COMIC, SHELF]} search="/stream/cari" /></div>}
      <MusicPill />
      <Toast />
      <RowArrows />
      <ScrollTop />
    </div>
  );
}

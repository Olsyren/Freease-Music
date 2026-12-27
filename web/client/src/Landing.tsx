// Halaman pertama freease.cloud: dua pintu besar, Musik dan Stream, dengan isi yang sedang ramai di dalamnya.
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { ThemeButton } from './components/ThemePicker';
import { api, art } from './lib/api';
import { useFetch } from './lib/hooks';
import { fs } from './stream/api';

function Fan({ pics, ar }: { pics: (string | null | undefined)[]; ar: string }) {
  const list = [...new Set(pics.filter(Boolean) as string[])].slice(0, 5);
  return (
    <div className="ld-fan" aria-hidden="true" style={{ '--ar': ar } as React.CSSProperties}>
      {list.map((src, i) => <img key={src} src={src} alt="" referrerPolicy="no-referrer" style={{ '--i': i, zIndex: 5 - i } as React.CSSProperties} onError={(e) => { e.currentTarget.style.display = 'none'; }} />)}
    </div>
  );
}

export default function Landing() {
  useEffect(() => { document.title = 'Freease'; }, []);
  const songs = useFetch((s) => api.searchSongs('lagu indonesia terpopuler minggu ini', false, s), []);
  const anime = useFetch((s) => fs.animeHome(s).then((h) => [...h.featured, ...h.trending, ...(h.op?.popular ?? []), ...h.latest].map((a) => a.cover)), []);
  return (
    <div className="landing">
      <header className="ld-top"><div className="mark"><img src="/logo.svg" alt="" />Freease</div><ThemeButton /></header>
      <main className="ld-doors">
        <Link to="/music" className="ld-door">
          <Fan ar="1" pics={(songs.data ?? []).map((s) => art(s, true))} />
          <h2>Musik<ArrowRight strokeWidth={2.2} /></h2>
          <p>Lagu dan video tanpa iklan, lengkap dengan lirik dan karaoke.</p>
        </Link>
        <Link to="/stream" className="ld-door">
          <Fan ar="2/3" pics={anime.data ?? []} />
          <h2>Stream<ArrowRight strokeWidth={2.2} /></h2>
          <p>Anime, donghua, dan komik bersubtitle Indonesia.</p>
        </Link>
      </main>
      <footer className="ld-foot"><Link to="/profile"><img src="/pp-96.webp" alt="" />Dibuat oleh Olsyren</Link><span>Gratis, tanpa akun</span></footer>
    </div>
  );
}

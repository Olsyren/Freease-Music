// Beranda Donghua (animasi China, subtitle Indonesia): rilisan terbaru, rekomendasi, populer, sedang tayang, tamat.
import { useNavigate } from 'react-router-dom';
import { CalendarDays, Compass } from 'lucide-react';
import { fs, routes, type Anime } from '../api';
import { Failed, PosterCard, Shelf, ShelfSkeleton, useLoad, useTitle } from '../ui';
import { Spotlight } from './Home';

const sub = (a: Anime) => [a.status, a.year].filter(Boolean).join(' • ') || a.source || '';

export default function Donghua() {
  useTitle('Donghua');
  const nav = useNavigate();
  const { data: h, error, retry } = useLoad((s) => fs.donghuaHome(s), []);
  return (
    <div className="page">
      <div className="home-top">
        <div className="h1" style={{ order: 0, flex: '1 1 auto', margin: 0 }}>Donghua</div>
        <button className="btn sm" aria-label="Jelajah donghua" onClick={() => nav('/stream/anime?src=ac')}><Compass size={16} /><span className="hide-mobile">Jelajah</span></button>
        <button className="btn sm" aria-label="Jadwal donghua" onClick={() => nav('/stream/jadwal?kind=donghua')}><CalendarDays size={16} /><span className="hide-mobile">Jadwal</span></button>
      </div>

      {error && !h ? <Failed error={error} retry={retry} /> : !h ? <div className="skeleton" style={{ height: 'min(calc(58 * var(--vh)), 470px)', borderRadius: 'var(--r-l)' }} />
        : <Spotlight items={h.latest.filter((x) => x.episodeId)} action={(a) => { const e = a as (typeof h.latest)[number]; return { to: routes.watch(e.episodeId!), label: `Tonton episode ${e.episode}` }; }} />}

      {h ? (
        <>
          {h.latest.length > 0 && <Shelf title="Rilisan terbaru" more="/stream/anime?src=ac&order=latest">
            {h.latest.map((a) => <PosterCard key={a.id} to={routes.watch(a.episodeId!)} image={a.cover} title={a.title} sub="Anichin" badge={`Ep ${a.episode}`} />)}
          </Shelf>}
          {h.recommended.length > 0 && <Shelf title="Rekomendasi">{h.recommended.map((a) => <PosterCard key={a.id} to={routes.anime(a.id)} image={a.cover} title={a.title} sub={sub(a)} />)}</Shelf>}
          {h.popular.length > 0 && <Shelf title="Paling populer" more="/stream/anime?src=ac&order=popular">{h.popular.map((a, i) => <PosterCard key={a.id} to={routes.anime(a.id)} image={a.cover} title={a.title} sub={sub(a)} badge={`#${i + 1}`} />)}</Shelf>}
          {h.ongoing.length > 0 && <Shelf title="Sedang tayang" more="/stream/anime?src=ac&status=ongoing">{h.ongoing.map((a) => <PosterCard key={a.id} to={routes.anime(a.id)} image={a.cover} title={a.title} sub={sub(a)} />)}</Shelf>}
          {h.completed.length > 0 && <Shelf title="Sudah tamat" more="/stream/anime?src=ac&status=completed">{h.completed.map((a) => <PosterCard key={a.id} to={routes.anime(a.id)} image={a.cover} title={a.title} sub={sub(a)} />)}</Shelf>}
          {(h.raja?.length ?? 0) > 0 && <Shelf title="Populer di Raja Donghua" more="/stream/anime?src=rd">{h.raja!.map((a) => <PosterCard key={a.id} to={routes.anime(a.id)} image={a.cover} title={a.title} sub={sub(a)} />)}</Shelf>}
          {h.animekompi.length > 0 && <Shelf title="Donghua di Animekompi" more="/stream/anime?genre=donghua&order=latest">{h.animekompi.map((a) => <PosterCard key={a.id} to={routes.anime(a.id)} image={a.cover} title={a.title} sub={[a.status, a.year].filter(Boolean).join(' • ')} badgeR={a.rating ? `Skor ${a.rating}` : null} />)}</Shelf>}
        </>
      ) : !error && <><ShelfSkeleton /><ShelfSkeleton /></>}
      <p className="fine">Animasi China bersubtitle Indonesia dari Anichin, Raja Donghua, dan Animekompi. Freease tidak menyimpan video.</p>
    </div>
  );
}

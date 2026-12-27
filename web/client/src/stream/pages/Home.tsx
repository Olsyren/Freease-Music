// Beranda Freease Stream: sorotan, lanjutkan menonton/membaca, episode terbaru, dan rak anime & komik.
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarDays, Clapperboard, Info, Play, Radio, Settings as Gear, Star, Swords, X } from 'lucide-react';
import { ThemeButton } from '../../components/ThemePicker';
import { fs, routes, ago, type Anime } from '../api';
import { forget, recent, useStore } from '../store';
import { Switcher } from '../Switcher';
import { EpisodeCard, Failed, Img, PosterCard, Shelf, ShelfSkeleton, useLoad, useTitle } from '../ui';

/** Sorotan: poster berderet, yang sedang disorot melebar. Ketuk poster lain untuk menyorotnya. */
export function Spotlight({ items, action }: { items: Anime[]; action?: (a: Anime) => { to: string; label: string } }) {
  const [i, setI] = useState(0);
  const [hold, setHold] = useState(false);
  const nav = useNavigate();
  const list = items.slice(0, 8);
  useEffect(() => {
    if (list.length < 2 || hold || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => setI((x) => (x + 1) % Math.min(list.length, innerWidth < 900 ? 5 : 8)), 7000);
    return () => clearInterval(t);
  }, [list.length, i, hold]);
  const a = list[i];
  if (!a) return null;
  const go = action?.(a) ?? { to: `${routes.anime(a.id)}?play=1`, label: 'Tonton' };
  return (
    <div className="fhero" onPointerEnter={() => setHold(true)} onPointerLeave={() => setHold(false)} onFocus={() => setHold(true)} onBlur={() => setHold(false)}>
      <div className="bg" style={{ backgroundImage: a.cover ? `url("${a.banner || a.cover}")` : undefined }} />
      <div className="fh-strip">
        {list.map((x, j) => (
          <button key={x.id} className={j === i ? 'on' : ''} aria-label={j === i ? `Buka ${x.title}` : `Sorot ${x.title}`} aria-current={j === i || undefined} onClick={() => (j === i ? nav(routes.anime(x.id)) : setI(j))}><Img src={x.cover} /></button>
        ))}
      </div>
      <div className="txt" key={a.id}>
        <h1>{a.title}</h1>
        <div className="meta-row">
          {a.type && <span className="tag">{a.type}</span>}
          {a.status && <span className={`tag ${a.status === 'Ongoing' ? 'hot' : ''}`}>{a.status === 'Ongoing' ? 'Sedang tayang' : a.status}</span>}
          {a.rating && <span className="tag"><Star size={12} fill="currentColor" />{a.rating}</span>}
          {a.year && <span>{a.year}</span>}
        </div>
        {a.synopsis && <p className="syn">{a.synopsis}</p>}
        <div className="actions">
          <button className="btn primary" onClick={() => nav(go.to)}><Play size={18} fill="currentColor" />{go.label}</button>
          <button className="btn" onClick={() => nav(routes.anime(a.id))}><Info size={18} />Detail</button>
        </div>
      </div>
    </div>
  );
}

const SHORTCUTS = [
  { to: '/stream/donghua', label: 'Donghua', icon: Swords },
  { to: '/stream/jadwal', label: 'Jadwal', icon: CalendarDays },
  { to: '/stream/anime?status=ongoing', label: 'Tayang', icon: Radio },
  { to: '/stream/anime?type=movie', label: 'Film', icon: Clapperboard },
];

function Continue() {
  const items = useStore(() => recent(undefined, 16), []);
  if (!items.length) return null;
  return (
    <Shelf title="Lanjutkan" more="/stream/koleksi" wide>
      {items.map((p) => (
        <div key={p.key} style={{ position: 'relative' }}>
          <EpisodeCard
            to={p.kind === 'anime' ? routes.watch(p.itemId) : routes.read(p.id, p.itemId)}
            image={p.cover} title={p.title} ep={p.itemLabel} badge={p.kind === 'anime' ? 'Anime' : 'Komik'}
            progress={p.kind === 'anime' ? (p.dur ? p.pos / p.dur : 0) : p.pages ? ((p.page ?? 0) + 1) / p.pages : 0}
          />
          <button className="card-remove" style={{ position: 'absolute', right: 6, top: 6, zIndex: 3 }} aria-label="Hapus dari Lanjutkan" title="Hapus dari Lanjutkan" onClick={() => void forget(p.kind, p.id)}><X size={14} /></button>
        </div>
      ))}
    </Shelf>
  );
}

const sub = (a: Anime) => [a.type, a.year, a.status].filter(Boolean).join(' • ');

export default function StreamHome() {
  useTitle(null);
  const nav = useNavigate();
  const anime = useLoad((s) => fs.animeHome(s), []);
  const manga = useLoad((s) => fs.mangaHome(s), []);
  const dh = useLoad((s) => fs.donghuaHome(s), []);
  const h = anime.data;
  const m = manga.data;
  return (
    <div className="page">
      <div className="home-top" data-tv-last>
        <Switcher active="stream" top />
        <div className="h1 desk">Stream</div>
        <div className="tools">
          <ThemeButton />
          <button className="icon-btn" aria-label="Pengaturan" onClick={() => nav('/settings')}><Gear size={21} /></button>
        </div>
      </div>

      {anime.error && !h ? <Failed error={anime.error} retry={anime.retry} /> : h ? <Spotlight items={h.featured.length ? h.featured : h.trending.length ? h.trending : h.op?.popular ?? []} /> : <div className="skeleton" style={{ height: 'min(calc(58 * var(--vh)), 470px)', borderRadius: 'var(--r-l)' }} />}

      <nav className="shortcuts" aria-label="Pintasan">
        {SHORTCUTS.map((x) => <Link key={x.to} to={x.to} className="shortcut"><x.icon size={21} /><span className="ellipsis">{x.label}</span></Link>)}
      </nav>

      <Continue />

      {(!h || h.latest.length > 0) && <Shelf title="Episode terbaru" more="/stream/anime?order=latest" wide>
        {h ? h.latest.map((e) => <EpisodeCard key={e.episodeId} to={routes.watch(e.episodeId)} image={e.cover} title={e.title} ep={`Episode ${e.episode}`} badge={ago(e.at)} />) : null}
      </Shelf>}
      {!h && !anime.error && <ShelfSkeleton wide />}
      {(h?.op?.latest.length ?? 0) > 0 && (
        <Shelf title="Baru rilis di Oploverz" more="/stream/anime?src=op&order=latest">
          {h!.op!.latest.map((e) => <PosterCard key={e.episodeId} to={routes.watch(e.episodeId)} image={e.cover} title={e.title} sub={ago(e.at)} badge={`Ep ${e.episode}`} />)}
        </Shelf>
      )}
      {(h?.od?.latest.length ?? 0) > 0 && (
        <Shelf title="Rilis terbaru Otakudesu" more="/stream/anime?src=od">
          {h!.od!.latest.map((a) => <PosterCard key={a.id} to={routes.anime(a.id) + '?ep=' + encodeURIComponent(a.episode)} image={a.cover} title={a.title} sub={[a.day, a.date].filter(Boolean).join(' • ')} badge={`Ep ${a.episode}`} />)}
        </Shelf>
      )}

      {h && (
        <>
          {h.trending.length > 0 && <Shelf title="Lagi rame hari ini" more="/stream/anime">{h.trending.map((a) => <PosterCard key={a.id} to={routes.anime(a.id)} image={a.cover} title={a.title} sub={sub(a)} badge={a.type} />)}</Shelf>}
          {h.weekly.length > 0 && <Shelf title="Populer minggu ini" more="/stream/anime">{h.weekly.map((a, i) => <PosterCard key={a.id} to={routes.anime(a.id)} image={a.cover} title={a.title} sub={sub(a)} badge={`#${i + 1}`} />)}</Shelf>}
          {(h.op?.popular.length ?? 0) > 0 && <Shelf title="Favorit di Oploverz" more="/stream/anime?src=op">{h.op!.popular.map((a) => <PosterCard key={a.id} to={routes.anime(a.id)} image={a.cover} title={a.title} sub={sub(a)} badge={a.type} />)}</Shelf>}
        </>
      )}

      {(dh.data?.latest.length ?? 0) > 0 && (
        <Shelf title="Donghua terbaru" more="/stream/donghua">
          {dh.data!.latest.map((a) => <PosterCard key={a.id} to={routes.watch(a.episodeId!)} image={a.cover} title={a.title} sub="Donghua" badge={`Ep ${a.episode}`} />)}
        </Shelf>
      )}

      {m ? (
        <>
          {m.popular.length > 0 && <Shelf title="Komik populer" more="/stream/komik">{m.popular.map((x) => <PosterCard key={x.id} kind="manga" to={routes.manga(x.id)} image={x.cover} title={x.title} sub={x.source} badge={x.type ?? null} badgeR={x.latest ? `Ch ${x.latest}` : null} />)}</Shelf>}
          {m.latest.length > 0 && <Shelf title="Komik baru update" more="/stream/komik?order=latest">{m.latest.map((x) => <PosterCard key={x.id} kind="manga" to={routes.manga(x.id)} image={x.cover} title={x.title} sub={x.source} badge={x.type ?? null} badgeR={x.latest ? `Ch ${x.latest}` : null} />)}</Shelf>}
          {m.manhwa.length > 0 && <Shelf title="Manhwa pilihan" more="/stream/komik?type=manhwa">{m.manhwa.map((x) => <PosterCard key={x.id} kind="manga" to={routes.manga(x.id)} image={x.cover} title={x.title} sub={x.source} badge="Manhwa" />)}</Shelf>}
          {m.webtoons.length > 0 && <Shelf title="Tren WEBTOON" more="/stream/komik?src=wt">{m.webtoons.map((x) => <PosterCard key={x.id} kind="manga" to={routes.manga(x.id)} image={x.cover} title={x.title} sub="WEBTOON" />)}</Shelf>}
        </>
      ) : manga.error ? null : <ShelfSkeleton />}

      {h && (
        <>
          {h.ongoing.length > 0 && <Shelf title="Sedang tayang" more="/stream/anime?status=ongoing">{h.ongoing.map((a) => <PosterCard key={a.id} to={routes.anime(a.id)} image={a.cover} title={a.title} sub={sub(a)} badge={a.type} />)}</Shelf>}
          {h.movies.length > 0 && <Shelf title="Film anime" more="/stream/anime?type=movie">{h.movies.map((a) => <PosterCard key={a.id} to={routes.anime(a.id)} image={a.cover} title={a.title} sub={sub(a)} badge="Movie" />)}</Shelf>}
          {h.allTime.length > 0 && <Shelf title="Populer sepanjang masa" more="/stream/anime">{h.allTime.map((a) => <PosterCard key={a.id} to={routes.anime(a.id)} image={a.cover} title={a.title} sub={sub(a)} badgeR={a.rating ? `Skor ${a.rating}` : null} />)}</Shelf>}
          {h.completed.length > 0 && <Shelf title="Sudah tamat" more="/stream/anime?status=completed">{h.completed.map((a) => <PosterCard key={a.id} to={routes.anime(a.id)} image={a.cover} title={a.title} sub={sub(a)} />)}</Shelf>}
          {(h.od?.completed.length ?? 0) > 0 && <Shelf title="Baru tamat di Otakudesu" more="/stream/anime?src=od&status=completed">{h.od!.completed.map((a) => <PosterCard key={a.id} to={routes.anime(a.id)} image={a.cover} title={a.title} sub={`${a.episode} episode`} badgeR={a.rating ? `Skor ${a.rating}` : null} />)}</Shelf>}
        </>
      )}
      {m && m.english.length > 0 && <Shelf title="Manga bahasa Inggris" more="/stream/komik?src=kk">{m.english.map((x) => <PosterCard key={x.id} kind="manga" to={routes.manga(x.id)} image={x.cover} title={x.title} sub={x.source} />)}</Shelf>}

      <p className="fine">
        Konten diambil dari sumber publik pihak ketiga. Freease tidak menyimpan video atau gambar. <Link to="/music">Pindah ke Freease Musik</Link>
      </p>
    </div>
  );
}

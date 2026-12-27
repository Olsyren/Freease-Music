// Halaman tonton: pemutar (Player.tsx) + info episode, sumber lain, unduhan, dan daftar episode.
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, Download, SkipBack, SkipForward } from 'lucide-react';
import { fs, routes } from '../api';
import { seenOf, useStore } from '../store';
import { Player } from '../Player';
import { EpisodeList, type SeenMap } from '../EpisodeList';
import { AltSources, FavButton, Failed, Img, useLoad, useTitle } from '../ui';

export default function Watch() {
  const id = decodeURIComponent(useParams().id ?? '');
  const nav = useNavigate();
  const { data: ep, error, loading, retry } = useLoad((s) => fs.episode(id, s), [id]);
  const animeId = ep?.anime?.id ?? '';
  const seen = useStore<SeenMap>(() => (animeId ? seenOf('anime', animeId) : Promise.resolve(new Map())), new Map(), [animeId, id]);
  const [theater, setTheaterState] = useState(() => { try { return localStorage.getItem('fs-theater') === '1'; } catch { return false; } });
  const setTheater = (v: boolean) => { try { localStorage.setItem('fs-theater', v ? '1' : '0'); } catch { /* */ } setTheaterState(v); };
  useTitle(ep ? `${ep.anime?.title ?? ''} Episode ${ep.number}` : null);
  const epList = useMemo(() => {
    const ids = new Set<string>();
    return [...(ep?.episodes ?? [])].filter((e) => !ids.has(e.id) && ids.add(e.id)).sort((a, b) => (Number(a.number) || 0) - (Number(b.number) || 0));
  }, [ep]);
  const go = (to: string) => nav(routes.watch(to), { replace: true });

  if (!ep) {
    return (
      <div className="page watch-page">
        {error && !loading ? (
          <><button className="btn sm" style={{ margin: '12px 0' }} onClick={() => nav(-1)}><ChevronLeft size={16} />Kembali</button><Failed error={error} retry={retry} /></>
        ) : <div className="watch"><div className="sw-main"><div className="vplayer on-media vload"><div className="vwait"><div className="spinner" style={{ width: 44, height: 44 }} /><span>Membuka server video…</span></div></div></div></div>}
      </div>
    );
  }
  const target = epList.find((e) => e.id === id)?.number;
  return (
    <div className="page watch-page">
      <div className={`watch ${theater ? 'theater' : ''}`}>
        <div className="sw-main"><Player ep={ep} pending={loading ? `Membuka episode${target ? ` ${target}` : ''}…` : null} episodes={epList} seen={seen} theater={theater} setTheater={setTheater} /></div>
        <div className="sw-info">
          <div className="winfo">
            {ep.anime && <Link to={routes.anime(ep.anime.id)} className="poster" style={{ width: 56 }}><Img src={ep.anime.cover} /></Link>}
            <div className="info" style={{ minWidth: 0, flex: 1 }}>
              <Link to={ep.anime ? routes.anime(ep.anime.id) : '#'} className="title" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{ep.anime?.title}</Link>
              <div className="sub">Episode {ep.number}{ep.anime?.status ? ` · ${ep.anime.status}` : ''}{ep.anime?.source ? ` · ${ep.anime.source}` : ''}</div>
            </div>
            {ep.anime && <FavButton kind="anime" id={ep.anime.id} title={ep.anime.title} cover={ep.anime.cover} />}
          </div>
          <div className="actions wnav">
            <button className="btn" disabled={!ep.prev} onClick={() => ep.prev && go(ep.prev.id)}><SkipBack size={16} />{ep.prev ? `Ep ${ep.prev.number}` : 'Sebelumnya'}</button>
            <button className="btn primary" disabled={!ep.next} onClick={() => ep.next && go(ep.next.id)}>{ep.next ? `Ep ${ep.next.number}` : 'Terbaru'}<SkipForward size={16} /></button>
          </div>
          {ep.anime && <AltSources anime={ep.anime} epNumber={ep.number} title="Judul ini juga ada di" />}
          {ep.downloads.length > 0 && (
            <details style={{ marginTop: 10 }}>
              <summary className="sub" style={{ cursor: 'pointer', fontWeight: 700 }}><Download size={14} style={{ verticalAlign: -2 }} /> Unduh episode ({ep.downloads.length} tautan)</summary>
              <div className="server-chips" style={{ marginTop: 10 }}>{ep.downloads.map((d, i) => <a key={i} className="chip" style={{ display: 'inline-flex', alignItems: 'center' }} href={d.url} target="_blank" rel="noopener noreferrer">{d.label}{d.resolution ? ` · ${d.resolution}` : ''}</a>)}</div>
              <div className="sub" style={{ marginTop: 8 }}>Tautan unduh membuka situs pihak ketiga (bisa berisi iklan).</div>
            </details>
          )}
        </div>
        <div className="watch-side">
          {epList.length > 0 && <EpisodeList eps={epList} id={id} seen={seen} onPick={go} />}
          <div className="sub keys">Pintasan: Spasi putar/jeda · J/L ±10 dtk · ←/→ ±5 dtk · &lt;/&gt; kecepatan · F layar penuh · T mode bioskop · M bisu · C subtitle · E daftar episode · I gambar-dalam-gambar · Shift+N/P episode</div>
        </div>
      </div>
    </div>
  );
}

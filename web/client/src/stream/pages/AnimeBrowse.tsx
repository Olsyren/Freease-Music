// Jelajah anime: urutan, jenis, status, genre — tersimpan di URL supaya bisa dibagikan & kembali ke posisi sama.
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { fs, routes, type Anime, type ReleaseItem } from '../api';
import { Failed, GridSkeleton, PosterCard, Sel, useLoad, useTitle } from '../ui';

const ORDERS = [['popular', 'Populer'], ['latest', 'Terbaru'], ['rating', 'Rating'], ['title', 'A–Z']] as const;
const TYPES = [['', 'Semua jenis'], ['tv', 'Serial TV'], ['movie', 'Film'], ['ona', 'ONA'], ['ova', 'OVA'], ['special', 'Special']] as const;
const STATUS = [['', 'Semua status'], ['ongoing', 'Sedang tayang'], ['completed', 'Tamat']] as const;
/** Sumber anime: filter yang didukung situsnya masing-masing. */
export const SOURCES: { key: string; name: string; note?: string; order: readonly string[]; status: boolean }[] = [
  { key: '', name: 'Animekompi', order: ['popular', 'latest', 'rating', 'title'], status: true },
  { key: 'op', name: 'Oploverz', order: ['popular', 'latest'], status: false },
  { key: 'od', name: 'Otakudesu', order: [], status: true },
  { key: 'ac', name: 'Anichin', note: 'Donghua', order: ['popular', 'latest', 'rating', 'title'], status: true },
  { key: 'rd', name: 'Raja Donghua', note: 'Donghua', order: ['popular', 'latest', 'rating', 'title'], status: true },
];
const OD_STATUS = [['', 'Sedang tayang'], ['completed', 'Tamat']] as const;

export default function AnimeBrowse() {
  const [sp, setSp] = useSearchParams();
  const order = sp.get('order') || 'popular';
  const type = sp.get('type') || '';
  const status = sp.get('status') || '';
  const genre = sp.get('genre') || '';
  const from = SOURCES.find((x) => x.key === sp.get('src')) ?? SOURCES[0];
  const source = from.key;
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<Anime[]>([]);
  const genres = useLoad((s) => fs.genres(source || undefined, s), [source]);
  const key = `${source}|${order}|${type}|${status}|${genre}`;
  useEffect(() => { setPage(1); setItems([]); }, [key]);
  const res = useLoad((s) => fs.browse(source ? { source, order, status, genre, page } : { order, type, status, genre, page }, s), [key, page]);
  useEffect(() => { if (res.data) setItems((old) => (page === 1 ? res.data!.items : [...old, ...res.data!.items.filter((x) => !old.some((o) => o.id === x.id))])); }, [res.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  // Ganti sumber: filter milik sumber lama tidak berlaku lagi.
  const setSource = (v: string) => { const n = new URLSearchParams(); if (v) n.set('src', v); setSp(n, { replace: true }); };
  const gName = genres.data?.find((g) => g.id === genre)?.name;
  useTitle(gName ? `Anime ${gName}` : 'Jelajah anime');

  return (
    <div className="page">
      <div className="h1">{from.note ?? 'Anime'}{gName ? ` ${gName}` : ''}</div>
      <div className="filters">
        <Sel title="Sumber" value={source} plain onChange={setSource} items={SOURCES.map((x): [string, string] => [x.key, x.note ? `${x.name} (${x.note.toLowerCase()})` : x.name])} />
        {from.order.length > 0 && <Sel title="Urutan" value={order} plain onChange={(v) => set('order', v === 'popular' ? '' : v)} items={ORDERS.filter(([v]) => from.order.includes(v)).map(([v, l]): [string, string] => [v, l])} />}
        {!source && <Sel title="Jenis" value={type} onChange={(v) => set('type', v)} items={TYPES.map(([v, l]): [string, string] => [v, l])} />}
        {from.status && (source === 'od'
          ? <Sel title="Status" value={status} onChange={(v) => { const n = new URLSearchParams(sp); n.delete('genre'); if (v) n.set('status', v); else n.delete('status'); setSp(n, { replace: true }); }} items={OD_STATUS.map(([v, l]): [string, string] => [v, l])} />
          : <Sel title="Status" value={status} onChange={(v) => set('status', v)} items={STATUS.map(([v, l]): [string, string] => [v, l])} />)}
        <Sel title="Genre" value={genre} onChange={(v) => set('genre', v)} items={[['', 'Semua genre'], ...(genres.data ?? []).filter((g) => g.count == null || g.count >= 5 || g.id === genre).map((g): [string, string] => [g.id, g.name])]} />
      </div>
      {res.data?.total != null && page === 1 && <div className="sub" style={{ margin: '2px 0 14px' }}>{res.data.total.toLocaleString('id-ID')} judul</div>}
      {res.error && !items.length ? <Failed error={res.error} retry={res.retry} /> : (
        <>
          <div className="grid-posters">
            {items.map((a) => {
              const r = a as Partial<ReleaseItem>;
              return <PosterCard key={a.id} to={routes.anime(a.id)} image={a.cover} title={a.title} sub={[a.type, a.year, r.day ?? r.date].filter(Boolean).join(' • ') || a.source} badge={r.episode ? `Ep ${r.episode}` : a.status === 'Ongoing' ? 'Tayang' : null} badgeR={a.rating ? `Skor ${a.rating}` : null} />;
            })}
          </div>
          {res.loading && <div style={{ marginTop: items.length ? 16 : 0 }}><GridSkeleton n={items.length ? 6 : 18} /></div>}
          {!res.loading && res.data && page < res.data.totalPages && <div className="load-more"><button className="btn" onClick={() => setPage((p) => p + 1)}>Muat lebih banyak</button></div>}
          {!res.loading && !items.length && !res.error && <div className="empty"><div className="title">Tidak ada judul</div>Coba ubah filter.</div>}
        </>
      )}
    </div>
  );
}

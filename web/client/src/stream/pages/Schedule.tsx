// Jadwal rilis anime per hari (WIB). Hari ini terpilih otomatis.
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fs, routes, type ScheduleDay } from '../api';
import { Failed, Img, Spinner, useLoad, useTitle } from '../ui';

const DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const wib = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return isNaN(+d) ? '' : d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });
};

function Item({ it }: { it: ScheduleDay['items'][number] }) {
  const time = wib(it.time);
  return (
    <Link className="sched-row" to={routes.anime(it.id)}>
      {time && <span className="tm">{time}</span>}
      <div className="sc"><Img src={it.cover} /></div>
      <div style={{ minWidth: 0 }}>
        <div className="title l2">{it.title}</div>
        {(it.episode || it.source) && <div className="sub">{[it.episode && `Episode ${it.episode}`, it.source].filter(Boolean).join(' · ')}</div>}
      </div>
    </Link>
  );
}

export default function Schedule() {
  useTitle('Jadwal rilis');
  const today = DAYS[new Date().getDay()];
  const [day, setDay] = useState(today);
  const [sp, setSp] = useSearchParams();
  const kind = sp.get('kind') === 'donghua' ? 'donghua' : undefined;
  const { data, error, loading, retry } = useLoad((s) => fs.schedule(kind, s), [kind]);
  // Mulai dari hari ini: di HP pil hari ini tidak boleh tersembunyi di ujung baris.
  const week = data ?? DAYS.slice(1).concat('Minggu').map((d) => ({ day: d, items: [] as ScheduleDay['items'] }));
  const first = Math.max(0, week.findIndex((d) => d.day === today));
  const days = [...week.slice(first), ...week.slice(0, first)];
  const cur = data?.find((d) => d.day === day);
  const items = cur?.items ?? [];
  const timed = items.filter((x) => wib(x.time)).sort((a, b) => wib(a.time).localeCompare(wib(b.time)));
  const rest = items.filter((x) => !wib(x.time));
  return (
    <div className="page">
      <div className="h1">Jadwal rilis</div>
      <div className="seg" role="group" aria-label="Jenis jadwal" style={{ marginBottom: 12 }}>
        <button className={!kind ? 'on' : ''} onClick={() => setSp(new URLSearchParams(), { replace: true })}>Anime</button>
        <button className={kind ? 'on' : ''} onClick={() => setSp(new URLSearchParams({ kind: 'donghua' }), { replace: true })}>Donghua</button>
      </div>
      <div className="day-tabs">
        {days.map((d) => (
          <button key={d.day} className={`chip ${d.day === day ? 'on' : ''}`} onClick={() => setDay(d.day)}>{d.day === today ? 'Hari ini' : d.day}{d.items.length ? ` · ${d.items.length}` : ''}</button>
        ))}
      </div>
      {loading && !data ? <Spinner /> : error ? <Failed error={error} retry={retry} /> : items.length === 0 ? (
        <div className="empty"><div className="title">Tidak ada jadwal</div>Belum ada anime yang tercatat rilis hari {day}.</div>
      ) : (
        <>
          {timed.length > 0 && <div className="sched">{timed.map((it) => <Item key={it.id} it={it} />)}</div>}
          {rest.length > 0 && timed.length > 0 && <div className="section-title" style={{ marginTop: 18 }}><span>Jam belum pasti</span></div>}
          {rest.length > 0 && <div className="sched">{rest.map((it) => <Item key={it.id} it={it} />)}</div>}
        </>
      )}
      <div className="sub" style={{ marginTop: 20 }}>Waktu dalam WIB. Jadwal dari sumber dan bisa bergeser.</div>
    </div>
  );
}

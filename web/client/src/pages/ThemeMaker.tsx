// Membuat atau mengubah tema dari foto/video sendiri. Berkasnya tidak meninggalkan perangkat ini.
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ImagePlus, Trash2 } from 'lucide-react';
import { dropOwn } from '../components/ThemePicker';
import { Artwork, Row } from '../components/ui';
import { art } from '../lib/api';
import { dropMedia, forgetMedia, prepare, saveMedia, showMedia, type Prepared } from '../lib/ownMedia';
import { ACCENTS, useSettings, type OwnFont, type OwnTheme } from '../lib/settings';
import { toast } from '../lib/toast';
import { usePlayer } from '../player/player';
import { SceneArt } from '../theme/Scene';
import { fitAccent } from '../theme/color';
import { OWN_FONTS } from '../theme/fonts';
import { OWN_DEFAULTS, ownTokens, readable, safeFade } from '../theme/own';
import { themeAttrs } from '../theme/themes';

const SAMPLE = [['Lagu pertama', 'Nama artis'], ['Lagu kedua', 'Nama artis'], ['Lagu ketiga', 'Nama artis']];

/** HP kecil bertema `t`; digeser untuk memilih bagian gambar yang terlihat. */
function Phone({ t, move }: { t: OwnTheme; move: (dx: number, dy: number) => void }) {
  const queue = usePlayer((s) => s.queue), index = usePlayer((s) => s.index), at = useRef<[number, number] | null>(null);
  const rows = queue.length >= 3 ? queue.slice(Math.min(index, queue.length - 3)).slice(0, 3).map((s) => [s.title, s.artist, art(s)]) : SAMPLE;
  return (
    <div className="mk-phone" {...themeAttrs({ id: 'own', mood: 'malam', own: t })} style={ownTokens(t) as React.CSSProperties} aria-label="Pratinjau, geser untuk mengatur posisi gambarnya"
      onPointerDown={(e) => { at.current = [e.clientX, e.clientY]; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => { if (!at.current) return; const r = e.currentTarget.getBoundingClientRect(); move(((at.current[0] - e.clientX) / r.width) * 100, ((at.current[1] - e.clientY) / r.height) * 100); at.current = [e.clientX, e.clientY]; }}
      onPointerUp={() => { at.current = null; }} onPointerCancel={() => { at.current = null; }}>
      <div className="scene inset"><SceneArt look={{ id: 'own', mood: 'malam', own: t }} /></div>
      <div className="mk-in">
        <div className="mk-h">Selamat datang</div>
        <div className="mk-chips"><i className="on">Musik</i><i>Santai</i><i>Fokus</i></div>
        <div className="mk-card">{rows.map(([a, b, src], i) => <div key={i} className="mk-row">{src ? <Artwork src={src} /> : <i className="mk-art" />}<span><b className="ellipsis">{a}</b><small className="ellipsis">{b}</small></span></div>)}</div>
        <p>Tulisan biasa di atas latar, dan <u>tulisan aksen</u>.</p>
      </div>
      <div className="mk-foot"><div className="mk-mini"><i className="mk-art" /><b className="ellipsis">{rows[0][0]}</b><u /></div><div className="mk-dock"><i /><i /><u /><i /><i /></div></div>
    </div>
  );
}

function Range({ title, sub, value, max = 100, unit = '%', onChange, children }: { title: string; sub?: string; value: number; max?: number; unit?: string; onChange: (v: number) => void; children?: React.ReactNode }) {
  return (
    <div className="mk-range">
      <label><b>{title}</b><output>{value}{unit}</output><input type="range" min={0} max={max} value={value} aria-label={title} onChange={(e) => onChange(Number(e.target.value))} /></label>
      {sub && <span className="sub">{sub}</span>}
      {children}
    </div>
  );
}
function Pick<T extends string>({ title, value, items, onChange }: { title: string; value: T; items: [T, string, string?][]; onChange: (v: T) => void }) {
  return (
    <div className="tp-opt">
      <div className="title">{title}</div>
      <div className="chips" role="radiogroup" aria-label={title}>{items.map(([v, l, font]) => <button key={v} role="radio" aria-checked={v === value} className={`chip ${v === value ? 'on' : ''}`} style={font ? { fontFamily: font, fontSize: 16 } : undefined} onClick={() => onChange(v)}>{l}</button>)}</div>
    </div>
  );
}

export default function ThemeMaker() {
  const { id } = useParams(), nav = useNavigate();
  const owns = useSettings((s) => s.owns), set = useSettings((s) => s.set);
  const old = owns.find((o) => o.id === id);
  const [t, setT] = useState<OwnTheme | null>(old ?? null);
  const [file, setFile] = useState<Prepared | null>(null);
  const [busy, setBusy] = useState('');
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null), kept = useRef(false), live = useRef<string>();
  live.current = file ? t?.id : undefined;
  useEffect(() => () => { if (!kept.current && live.current) forgetMedia(live.current); }, []); // batal: kembali ke berkas yang tersimpan
  const put = (p: Partial<OwnTheme>) => setT((o) => o && { ...o, ...p });

  const take = async (f?: File | null) => {
    if (!f) return;
    setBusy('Menyiapkan gambarnya…');
    try {
      const m = await prepare(f), { tint, hi, lo, light, kind } = m, color = { tint, hi, lo, light };
      const next: OwnTheme = { ...(t ?? { ...OWN_DEFAULTS, id: `own-${Date.now().toString(36)}` as const, name: `${kind === 'video' ? 'Video' : 'Foto'} ${owns.length + 1}` }), ...color, kind, fade: Math.max(t?.fade ?? OWN_DEFAULTS.fade, safeFade(color)) };
      showMedia(next.id, m.shown);
      setFile(m); setT(next);
    } catch (e) { toast((e as Error).message); }
    setBusy('');
  };
  /** Kembali ke halaman asal, supaya tombol kembali sesudahnya tidak membuka pembuat tema ini lagi. */
  const done = () => (history.state?.idx > 0 ? nav(-1) : nav('/tema', { replace: true }));
  const save = async () => {
    if (!t) return;
    setBusy('Menyimpan…');
    try {
      if (file) await saveMedia(t.id, file);
      const mine = { ...t, name: t.name.trim() || 'Temaku' };
      kept.current = true;
      set({ owns: old ? owns.map((o) => (o.id === t.id ? mine : o)) : [...owns, mine], theme: t.id });
      const p = usePlayer.getState(), now = p.queue[p.index], pair = now && useSettings.getState().songThemes[now.id];
      toast(pair && pair.ref !== t.id ? `Tema "${mine.name}" jadi tema utama. Lagu yang sedang diputar masih memakai temanya sendiri` : `Tema "${mine.name}" dipakai`);
      done();
    } catch { toast('Gagal menyimpan: ruang browser ini mungkin penuh. Coba foto atau video yang lebih kecil'); setBusy(''); }
  };
  const remove = async () => {
    if (!t || !confirm(`Hapus tema "${t.name}"? Lagu yang memakainya kembali ke tema utama.`)) return;
    kept.current = true;
    dropOwn(t.id);
    done();
    await dropMedia(t.id).catch(() => {});
  };
  const chooser = <input ref={input} type="file" accept="image/*,video/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void take(f); }} />;

  if (!t) {
    return (
      <div className="page themes">
        <div className="h1">Buat tema</div>
        <button className={`drop-zone mk-drop ${over ? 'over' : ''}`} disabled={!!busy} onClick={() => input.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files[0]); }}>
          <ImagePlus size={36} /><b>{busy || 'Pilih foto atau video'}</b>
          <span>Foto JPG, PNG, WebP, atau GIF. Video paling besar 80 MB, diputar berulang tanpa suara. Berkasnya disimpan di browser ini saja, tidak dikirim ke server.</span>
        </button>
        {chooser}
      </div>
    );
  }
  const clearText = readable(t, t.fade), auto = fitAccent(t.tint, t.light).a;
  return (
    <div className="page themes maker">
      <div className="h1">{old ? 'Ubah tema' : 'Buat tema'}</div>
      <div className="mk">
        <div className="mk-side">
          <Phone t={t} move={(dx, dy) => setT((o) => o && { ...o, x: Math.round(Math.max(0, Math.min(100, o.x + dx))), y: Math.round(Math.max(0, Math.min(100, o.y + dy))) })} />
          <div className="mk-head">
            <input className="field" value={t.name} maxLength={30} aria-label="Nama tema" onChange={(e) => put({ name: e.target.value })} />
            <button className="btn" disabled={!!busy} onClick={() => input.current?.click()}><ImagePlus size={17} />{busy || 'Ganti gambar'}</button>
            <span className="sub">Geser gambarnya untuk memilih bagian yang terlihat.</span>
          </div>
        </div>
        <div className="mk-form">
          <Range title="Transparansi latar" sub="0% gambarnya penuh, 100% tinggal warnanya" value={t.fade} onChange={(fade) => put({ fade })}>
            {!clearText && <div className="mk-warn">Tulisan di bagian yang {t.light ? 'gelap' : 'terang'} akan susah dibaca.<button className="btn sm" onClick={() => put({ fade: safeFade(t) })}>Rapikan</button></div>}
          </Range>
          <Range title="Transparansi kotak & menu" sub="Kotak, menu bawah, dan bilah pemutar: 0% padat, 100% bening" value={t.clear} onChange={(clear) => put({ clear })} />
          <Range title="Buram latar" value={t.blur} max={30} unit=" px" onChange={(blur) => put({ blur })} />
          <Range title="Posisi mendatar" value={t.x} onChange={(x) => put({ x })} />
          <Range title="Posisi tegak" value={t.y} onChange={(y) => put({ y })} />
          <Pick title="Tulisan" value={t.light ? 'gelap' : 'terang'} items={[['terang', 'Terang di latar gelap'], ['gelap', 'Gelap di latar terang']]} onChange={(v) => put({ light: v === 'gelap' })} />
          <div className="tp-opt">
            <div className="title">Warna aksen</div>
            <div className="chips" role="radiogroup" aria-label="Warna aksen tema">
              <button role="radio" aria-checked={!t.accent} className={`chip ${t.accent ? '' : 'on'}`} onClick={() => put({ accent: null })}><i className="mk-dot" style={{ background: auto }} />Dari gambarnya</button>
              {ACCENTS.map((a) => <button key={a.name} role="radio" aria-checked={t.accent === a.a} title={a.name} aria-label={a.name} className={`swatch ${t.accent === a.a ? 'on' : ''}`} style={{ '--sw': fitAccent(a.a, t.light).a } as React.CSSProperties} onClick={() => put({ accent: a.a })} />)}
              <label className="chip mk-color">Warna lain<input type="color" aria-label="Warna lain" value={t.accent ?? auto} onChange={(e) => put({ accent: e.target.value })} /></label>
            </div>
          </div>
          <Pick title="Huruf judul" value={t.font} items={(Object.entries(OWN_FONTS) as [OwnFont, (typeof OWN_FONTS)[OwnFont]][]).map(([k, f]) => [k, f[0], f[1]])} onChange={(font) => put({ font })} />
          <Pick title="Bentuk sudut" value={t.corner} items={[['siku', 'Siku'], ['sedang', 'Sedang'], ['bulat', 'Bulat']]} onChange={(corner) => put({ corner })} />
          <Row title="Tersimpan di perangkat ini saja" sub="Foto dan videonya tidak dikirim ke server, tidak ikut berkas cadangan, dan hilang kalau data browsernya dihapus." />
          <div className="mk-end">
            <button className="btn primary" disabled={!!busy} onClick={() => void save()}>{busy || 'Simpan dan pakai'}</button>
            <button className="btn outline" onClick={done}>Batal</button>
            {old && <button className="btn outline" onClick={() => void remove()}><Trash2 size={16} />Hapus tema</button>}
          </div>
        </div>
      </div>
      {chooser}
    </div>
  );
}

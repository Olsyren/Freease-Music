// Kartu tema dengan pratinjau hidup: tiap kartu memakai token & latar temanya sendiri, bukan gambar.
import { Check, Palette, Pencil } from 'lucide-react';
import { Link } from 'react-router-dom';
import { art } from '../lib/api';
import { ACCENT_COVER, ACCENT_THEME, ACCENTS, useSettings, type Mood, type OwnTheme, type ThemeRef } from '../lib/settings';
import { toast } from '../lib/toast';
import type { Song } from '../lib/types';
import { SceneArt } from '../theme/Scene';
import { fitAccent } from '../theme/color';
import { ownTokens } from '../theme/own';
import { isLight, lookOf, MOOD_NAMES, themeAttrs, themeName, THEMES, useLook, useMood, type Look } from '../theme/themes';
import { Artwork, Row, Sheet, Switch } from './ui';
import { useUi } from './uiState';

function Preview({ look }: { look: Look }) {
  return (
    <div className="tp-view" {...themeAttrs(look)} style={look.own && (ownTokens(look.own) as React.CSSProperties)} aria-hidden="true">
      <div className="scene inset"><SceneArt look={look} live={false} /></div>
      <div className={`tp-art ${look.id}`}><i /></div>
      <b>Aa</b>
      <div className="tp-bar"><i /></div>
      <div className="tp-dock"><i /><i /><u /><i /><i /></div>
    </div>
  );
}

const base = (ref: ThemeRef) => (ref.startsWith('langit-') ? 'langit' : ref);

/** Satu kartu; `value` boleh "langit-sore", kartunya tetap Langit. */
export function ThemeCard({ look, name, line, value, onPick, children }: { look: Look; name: string; line: string; value?: ThemeRef; onPick: (r: ThemeRef) => void; children?: React.ReactNode }) {
  const id = (look.own?.id ?? look.id) as ThemeRef, on = !!value && base(value) === id;
  return (
    <div className={`tp ${on ? 'on' : ''}`}>
      <button role="radio" aria-checked={on} aria-label={name} onClick={() => onPick(id)}>
        <Preview look={look} />
        <span className="tp-name"><b className="ellipsis">{name}</b>{on && <Check size={16} strokeWidth={3} />}</span>
        <span className="sub">{line}</span>
      </button>
      {children}
    </div>
  );
}
export function BuiltinCards({ value, onPick }: { value?: ThemeRef; onPick: (r: ThemeRef) => void }) {
  const now = useMood(), sky = value && lookOf(value, [], now);
  return <>{THEMES.map((t) => <ThemeCard key={t.id} look={{ id: t.id, mood: sky ? sky.mood : now }} name={t.name} line={t.line} value={value} onPick={onPick} />)}</>;
}
export function OwnCards({ value, onPick, edit }: { value?: ThemeRef; onPick: (r: ThemeRef) => void; edit?: boolean }) {
  const owns = useSettings((s) => s.owns), mood = useMood();
  return (
    <>
      {owns.map((o) => (
        <ThemeCard key={o.id} look={{ id: 'own', mood, own: o }} name={o.name} line={o.kind === 'video' ? 'Dari videomu' : 'Dari fotomu'} value={value} onPick={onPick}>
          {edit && <Link className="tp-edit" to={`/tema/ubah/${o.id}`} aria-label={`Ubah tema ${o.name}`} title="Ubah"><Pencil size={16} /></Link>}
        </ThemeCard>
      ))}
    </>
  );
}

const MOODS: Mood[] = ['pagi', 'siang', 'sore', 'malam'];
export function MoodChips({ value, onPick }: { value: Mood | 'auto'; onPick: (m: Mood | 'auto') => void }) {
  return (
    <div className="tp-opt">
      <div className="title">Waktu langit</div>
      <div className="chips" role="radiogroup" aria-label="Waktu langit">{(['auto', ...MOODS] as const).map((k) => <button key={k} role="radio" aria-checked={value === k} className={`chip ${value === k ? 'on' : ''}`} onClick={() => onPick(k)}>{k === 'auto' ? 'Ikut jam' : MOOD_NAMES[k]}</button>)}</div>
    </div>
  );
}

export function AccentOptions() {
  const accent = useSettings((s) => s.accent), set = useSettings((s) => s.set);
  const light = isLight(useLook());
  return (
    <div className="tp-opt">
      <div className="title">Warna aksen</div>
      <div className="chips" role="radiogroup" aria-label="Warna aksen">
        <button role="radio" aria-checked={accent === ACCENT_THEME} className={`chip ${accent === ACCENT_THEME ? 'on' : ''}`} onClick={() => set({ accent: ACCENT_THEME })}>Bawaan tema</button>
        <button role="radio" aria-checked={accent === ACCENT_COVER} className={`chip ${accent === ACCENT_COVER ? 'on' : ''}`} onClick={() => set({ accent: ACCENT_COVER })}>Ikut sampul lagu</button>
        {ACCENTS.map((a, i) => <button key={a.name} role="radio" aria-checked={accent === i} title={a.name} aria-label={a.name} className={`swatch ${accent === i ? 'on' : ''}`} style={{ '--sw': fitAccent(a.a, light).a } as React.CSSProperties} onClick={() => set({ accent: i })} />)}
      </div>
    </div>
  );
}

/** Saklar cuplikan video lagu; tampil di Pengaturan dan di halaman Tema. */
export function ClipRows() {
  const on = useSettings((s) => s.momentBg), first = useSettings((s) => s.themeFirst), set = useSettings((s) => s.set);
  return (
    <>
      <Row title="Cuplikan video di layar pemutar" sub="Potongan video lagunya bergerak memenuhi layar pemutar, menutupi latar tema. Matikan kalau kamu mau temanya saja yang terlihat."><Switch label="Cuplikan video" on={on} onChange={(v) => set({ momentBg: v })} /></Row>
      {on && <Row title="Dahulukan tema pilihanku" sub="Di tema buatanmu sendiri dan di lagu yang kamu pasangi tema, latarnya tetap temamu, bukan cuplikan videonya"><Switch label="Dahulukan tema" on={first} onChange={(v) => set({ themeFirst: v })} /></Row>}
    </>
  );
}

export function setSongTheme(song: Song, ref: ThemeRef | null) {
  const s = useSettings.getState(), { [song.id]: _, ...rest } = s.songThemes;
  s.set({ songThemes: ref ? { ...rest, [song.id]: { ref, title: song.title, artist: song.artist, thumbnail: art(song) } } : rest });
}
export function dropOwn(id: OwnTheme['id']) {
  const s = useSettings.getState();
  s.set({ owns: s.owns.filter((o) => o.id !== id), theme: s.theme === id ? 'kaca' : s.theme, songThemes: Object.fromEntries(Object.entries(s.songThemes).filter(([, p]) => p.ref !== id)) });
}

/** Memasangkan tema ke sebuah lagu. Perubahannya langsung terlihat kalau lagunya sedang diputar. */
export function SongThemeSheet() {
  const song = useUi((s) => s.themeFor), set = useUi((s) => s.set);
  const pair = useSettings((s) => (song ? s.songThemes[song.id]?.ref : undefined));
  const main = useSettings((s) => s.theme), owns = useSettings((s) => s.owns);
  if (!song) return null;
  const close = () => set({ themeFor: null });
  const pick = (r: ThemeRef | null) => setSongTheme(song, r);
  return (
    <Sheet onClose={close} wide>
      <div className="dialog st">
        <div className="st-top">
          <Artwork src={art(song)} />
          <div className="who"><b className="ellipsis">{song.title}</b><span className="sub ellipsis">{pair ? `Bertema ${themeName(pair, owns)}` : `Ikut tema utama, ${themeName(main, owns)}`}</span></div>
          <button className="btn sm" onClick={() => { close(); if (pair) toast(`"${song.title}" sekarang bertema ${themeName(pair, owns)}`); }}>Selesai</button>
        </div>
        <button className={`chip ${pair ? '' : 'on'}`} role="radio" aria-checked={!pair} onClick={() => pick(null)}>Ikut tema utama</button>
        {pair && base(pair) === 'langit' && <MoodChips value={pair === 'langit' ? 'auto' : (pair.slice(7) as Mood)} onPick={(m) => pick(m === 'auto' ? 'langit' : `langit-${m}`)} />}
        <div className="tp-grid" role="radiogroup" aria-label="Tema lagu ini"><OwnCards value={pair} onPick={pick} /><BuiltinCards value={pair} onPick={pick} /></div>
      </div>
    </Sheet>
  );
}

export function ThemeButton() {
  return <Link to="/tema" className="icon-btn" aria-label="Ganti tema" title="Ganti tema"><Palette size={21} /></Link>;
}

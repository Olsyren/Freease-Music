// Pemilih tema dengan pratinjau hidup: tiap kartu memakai token & latar temanya sendiri, bukan gambar.
import { Check, Palette } from 'lucide-react';
import { ACCENT_COVER, ACCENT_THEME, ACCENTS, useSettings, type ThemeId } from '../lib/settings';
import { SceneArt } from '../theme/Scene';
import { fitAccent } from '../theme/color';
import { isLight, themeAttrs, THEMES, useMood, type Mood } from '../theme/themes';
import { Sheet } from './ui';
import { useUi } from './uiState';

function Preview({ id, mood }: { id: ThemeId; mood: Mood }) {
  return (
    <div className="tp-view" {...themeAttrs(id, mood)} aria-hidden="true">
      <div className="scene inset"><SceneArt theme={id} live={false} /></div>
      <div className={`tp-art ${id}`}><i /></div>
      <b>Aa</b>
      <div className="tp-bar"><i /></div>
      <div className="tp-dock"><i /><i /><u /><i /><i /></div>
    </div>
  );
}

export function ThemeCards() {
  const s = useSettings();
  const mood = useMood();
  return (
    <div className="tp-grid" role="radiogroup" aria-label="Tema">
      {THEMES.map((t) => (
        <button key={t.id} role="radio" aria-checked={s.theme === t.id} className={`tp ${s.theme === t.id ? 'on' : ''}`} onClick={() => s.set({ theme: t.id })}>
          <Preview id={t.id} mood={mood} />
          <span className="tp-name"><b>{t.name}</b>{s.theme === t.id && <Check size={16} strokeWidth={3} />}</span>
          <span className="sub">{t.line}</span>
        </button>
      ))}
    </div>
  );
}

const MOOD_NAMES: [Mood | 'auto', string][] = [['auto', 'Ikut jam'], ['pagi', 'Pagi'], ['siang', 'Siang'], ['sore', 'Senja'], ['malam', 'Malam']];

/** Waktu langit (khusus tema Langit) dan warna aksen. */
export function ThemeOptions() {
  const s = useSettings();
  const light = isLight(s.theme, useMood());
  return (
    <>
      {s.theme === 'langit' && (
        <div className="tp-opt">
          <div className="title">Waktu langit</div>
          <div className="chips" role="radiogroup" aria-label="Waktu langit">{MOOD_NAMES.map(([k, l]) => <button key={k} role="radio" aria-checked={s.skyMood === k} className={`chip ${s.skyMood === k ? 'on' : ''}`} onClick={() => s.set({ skyMood: k })}>{l}</button>)}</div>
        </div>
      )}
      <div className="tp-opt">
        <div className="title">Warna aksen</div>
        <div className="chips" role="radiogroup" aria-label="Warna aksen">
          <button role="radio" aria-checked={s.accent === ACCENT_THEME} className={`chip ${s.accent === ACCENT_THEME ? 'on' : ''}`} onClick={() => s.set({ accent: ACCENT_THEME })}>Bawaan tema</button>
          <button role="radio" aria-checked={s.accent === ACCENT_COVER} className={`chip ${s.accent === ACCENT_COVER ? 'on' : ''}`} onClick={() => s.set({ accent: ACCENT_COVER })}>Ikut sampul lagu</button>
          {ACCENTS.map((a, i) => <button key={a.name} role="radio" aria-checked={s.accent === i} title={a.name} aria-label={a.name} className={`swatch ${s.accent === i ? 'on' : ''}`} style={{ '--sw': fitAccent(a.a, light).a } as React.CSSProperties} onClick={() => s.set({ accent: i })} />)}
        </div>
      </div>
    </>
  );
}

export function ThemeSheet() {
  const open = useUi((s) => s.themes);
  const set = useUi((s) => s.set);
  if (!open) return null;
  return (
    <Sheet onClose={() => set({ themes: false })} wide>
      <div className="dialog">
        <h3>Tema</h3>
        <ThemeCards />
        <ThemeOptions />
      </div>
    </Sheet>
  );
}

export function ThemeButton() {
  const set = useUi((s) => s.set);
  return <button className="icon-btn" aria-label="Ganti tema" title="Ganti tema" onClick={() => set({ themes: true })}><Palette size={21} /></button>;
}

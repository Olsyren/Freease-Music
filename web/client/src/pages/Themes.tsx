// Halaman Tema: tema buatan sendiri, tema bawaan, aksen, dan tema per lagu.
import { Link, useNavigate } from 'react-router-dom';
import { ImagePlus, X } from 'lucide-react';
import { AccentOptions, BuiltinCards, ClipRows, MoodChips, OwnCards, setSongTheme } from '../components/ThemePicker';
import { Artwork } from '../components/ui';
import { useUi } from '../components/uiState';
import { art } from '../lib/api';
import { useSettings, type ThemeRef } from '../lib/settings';
import { toast } from '../lib/toast';
import type { Song } from '../lib/types';
import { usePlayer } from '../player/player';
import { themeName } from '../theme/themes';

export default function Themes() {
  const s = useSettings(), nav = useNavigate(), openFor = useUi((u) => u.set);
  const song = usePlayer((p) => p.queue[p.index]);
  const pairs = Object.entries(s.songThemes), pair = song && s.songThemes[song.id];
  const pick = (theme: ThemeRef) => {
    s.set({ theme });
    if (pair) toast(`Tema utama jadi ${themeName(theme, s.owns)}. Lagu yang sedang diputar tetap bertema ${themeName(pair.ref, s.owns)}`);
  };
  return (
    <div className="page themes">
      <div className="h1">Tema</div>
      <p className="lead">Tema cuma mengubah tampilan di perangkat ini. Orang lain tetap memakai tema pilihannya sendiri.</p>

      {song && (
        <div className="card-box st-now">
          <Artwork src={art(song)} />
          <div className="who"><b className="ellipsis">{song.title}</b><span className="sub">{pair ? `Bertema ${themeName(pair.ref, s.owns)}, khusus lagu ini` : 'Ikut tema utama'}</span></div>
          <button className="btn sm" onClick={() => openFor({ themeFor: song })}>{pair ? 'Ganti' : 'Pasangkan'}</button>
        </div>
      )}

      <div className="set-group">Buatan sendiri</div>
      {s.owns.length === 0 ? (
        <Link to="/tema/buat" className="tp-make wide"><ImagePlus size={30} /><span><b>Buat tema dari foto atau videomu</b><span className="sub">Atur transparansi, warna, huruf, dan bentuk sudutnya. Fotonya tetap di perangkat ini.</span></span></Link>
      ) : (
        <div className="tp-grid" role="radiogroup" aria-label="Tema buatan sendiri">
          <OwnCards value={s.theme} onPick={pick} edit />
          <div className="tp"><Link to="/tema/buat" className="tp-make"><ImagePlus size={28} /><b>Buat lagi</b></Link></div>
        </div>
      )}

      <div className="set-group">Tema bawaan</div>
      <div className="tp-grid" role="radiogroup" aria-label="Tema bawaan"><BuiltinCards value={s.theme === 'langit' && s.skyMood !== 'auto' ? `langit-${s.skyMood}` : s.theme} onPick={pick} /></div>
      {s.theme === 'langit' && <MoodChips value={s.skyMood} onPick={(skyMood) => s.set({ skyMood })} />}
      {s.theme.startsWith('own-') ? null : <AccentOptions />}

      <div className="set-group">Tema per lagu</div>
      {pairs.length === 0 ? <p className="lead">Belum ada. Buka menu titik tiga di lagu mana pun, lalu pilih “Tema untuk lagu ini”. Selama lagu itu diputar, seluruh Freease memakai temanya.</p> : (
        <div className="st-list">
          {pairs.map(([id, p]) => {
            const it: Song = { id, title: p.title, artist: p.artist, thumbnail: p.thumbnail, duration: 0 };
            return (
              <div key={id} className="st-row">
                <button onClick={() => openFor({ themeFor: it })}><Artwork src={p.thumbnail} /><span className="who"><b className="ellipsis">{p.title}</b><span className="sub ellipsis">{p.artist}</span></span><span className="chip">{themeName(p.ref, s.owns)}</span></button>
                <button className="icon-btn" aria-label={`Lepas tema ${p.title}`} title="Lepas temanya" onClick={() => setSongTheme(it, null)}><X size={18} /></button>
              </div>
            );
          })}
        </div>
      )}

      <div className="set-group">Cuplikan video</div>
      <ClipRows />
      <button className="btn outline" style={{ marginTop: 22 }} onClick={() => nav('/settings')}>Pengaturan lainnya</button>
    </div>
  );
}

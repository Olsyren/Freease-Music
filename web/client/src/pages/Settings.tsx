import { useEffect, useRef, useState } from 'react';
import { ThumbsDown } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { clearHistory, clearLyrics, setSkipped, skippedSongs, SKIP_DAYS, wipeEverything } from '../lib/db';
import { useLibrary } from '../lib/hooks';
import { looksLikeTv } from '../lib/remote';
import { Artwork } from '../components/ui';
import { exportBackup, importBackup } from '../lib/backup';
import { ACCENTS, EQ_FREQS, EQ_PRESETS, useSettings } from '../lib/settings';
import { toast } from '../lib/toast';
import { setKaraoke, setSleep, setSpeed, usePlayer } from '../player/player';
import { floatingSupported, toggleFloatingLyrics, useLiveLyrics } from '../player/liveLyrics';
import { Picker, Switch } from '../components/ui';
import { hasDevVoice } from '../assistant/Assistant';

const navSub = (m: 'auto' | 'pointer' | 'dpad') => m === 'dpad' ? 'Tombol arah remote memindah sorotan, OK memilih, Kembali menutup' : m === 'pointer' ? 'Sentuh, mouse, atau kursor remote; di keyboard panah = maju-mundur & volume' : `Otomatis — ${looksLikeTv() ? 'TV terdeteksi: memakai tombol arah remote' : 'HP/laptop: sentuh, mouse & pintasan keyboard'}`;

function Row({ title, sub, children, onClick }: { title: string; sub?: string; children?: React.ReactNode; onClick?: () => void }) {
  return (
    <div className="set-row" onClick={onClick} style={{ cursor: onClick ? 'pointer' : undefined }}>
      <div className="txt"><div className="title" style={{ fontWeight: 600 }}>{title}</div>{sub && <div className="sub">{sub}</div>}</div>
      {children}
    </div>
  );
}

const hasNetInfo = !!(navigator as Navigator & { connection?: { type?: string } }).connection?.type;
const mb = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`);

/** Ruang yang dipakai Freease di browser ini (unduhan, sampul, lirik). */
function useStorage() {
  const [text, setText] = useState('Unduhan, sampul, dan lirik yang tersimpan di browser ini');
  useEffect(() => {
    void navigator.storage?.estimate?.().then((e) => {
      if (e.usage != null) setText(`${mb(e.usage)} dipakai${e.quota ? ` dari ${mb(e.quota)} yang boleh dipakai` : ''} — ketuk untuk melihat unduhan`);
    }).catch(() => {});
  }, []);
  return text;
}

export default function Settings() {
  const s = useSettings();
  const nav = useNavigate();
  const karaoke = usePlayer((p) => p.karaoke);
  const floating = useLiveLyrics((l) => l.floating);
  const voice = s.replyVoice === 'dev' && !hasDevVoice() ? 'tts' : s.replyVoice;
  const speed = usePlayer((p) => p.speed);
  const keepPitch = usePlayer((p) => p.keepPitch);
  const sleepAt = usePlayer((p) => p.sleepAt);
  const sleepEnd = usePlayer((p) => p.sleepEndOfSong);
  const storage = useStorage();
  const installed = matchMedia('(display-mode: standalone)').matches;
  const file = useRef<HTMLInputElement>(null);
  const preset = Object.entries(EQ_PRESETS).find(([, v]) => v.every((x, i) => x === s.eqBands[i]))?.[0];

  return (
    <div className="page" style={{ maxWidth: 860 }}>
      <div className="h1">Pengaturan</div>

      <div className="set-group">Tampilan</div>
      <Row title="Warna aksen">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          {ACCENTS.map((a, i) => <button key={a.name} title={a.name} aria-label={a.name} className={`swatch ${s.accent === i ? 'on' : ''}`} style={{ background: `linear-gradient(135deg,${a.a},${a.b})` }} onClick={() => s.set({ accent: i })} />)}
        </div>
      </Row>
      <Row title="Mode AMOLED (hitam pekat)" sub="Lebih hemat baterai di layar OLED"><Switch label="AMOLED" on={s.amoled} onChange={(v) => s.set({ amoled: v })} /></Row>
      <Row title="Warna mengikuti sampul" sub="Latar layar pemutar memakai warna sampul lagu yang diputar"><Switch label="Warna mengikuti sampul" on={s.dynamicColor} onChange={(v) => s.set({ dynamicColor: v })} /></Row>
      <Row title="Kartu lirik di layar pemutar" sub="Beberapa baris lirik yang sedang dinyanyikan tampil di bawah tombol pemutar; ketuk untuk membuka lirik penuh"><Switch label="Kartu lirik" on={s.showLyricsCard} onChange={(v) => s.set({ showLyricsCard: v })} /></Row>
      <Row title="Navigasi (TV & remote)" sub={navSub(s.navMode)}>
        <Choice value={s.navMode} onChange={(v) => s.set({ navMode: v })} items={[['auto', 'Otomatis'], ['pointer', 'Kursor'], ['dpad', 'Remote TV']]} />
      </Row>

      <div className="set-group">Pemutaran</div>
      <Row title="Putar otomatis" sub="Lanjutkan dengan lagu serupa saat antrean habis"><Switch label="Putar otomatis" on={s.autoplay} onChange={(v) => s.set({ autoplay: v })} /></Row>
      <Row title="Lanjutkan antrean terakhir" sub="Lagu dan antrean terakhir ditampilkan lagi saat Freease dibuka, tinggal tekan putar"><Switch label="Lanjutkan antrean terakhir" on={s.resumeQueue} onChange={(v) => s.set({ resumeQueue: v })} /></Row>
      <Row title="Suara halus saat putar & jeda" sub="Volume naik dan turun pelan, tidak mendadak"><Switch label="Suara halus" on={s.fadePlayPause} onChange={(v) => s.set({ fadePlayPause: v })} /></Row>
      <Row title={`Kecepatan putar: ${speed.toFixed(2)}×`} sub="Berlaku untuk semua lagu sampai dikembalikan ke 1×">
        <div className="set-range"><input type="range" min={0.5} max={2} step={0.05} value={speed} aria-label="Kecepatan putar" onChange={(e) => setSpeed(Number(e.target.value))} />{speed !== 1 && <button className="chip" onClick={() => setSpeed(1)}>1×</button>}</div>
      </Row>
      <Row title="Nada tetap" sub="Nada lagu tidak ikut berubah saat dipercepat atau diperlambat"><Switch label="Nada tetap" on={keepPitch} onChange={(v) => setSpeed(speed, v)} /></Row>
      <Row title="Timer tidur" sub={sleepEnd ? 'Musik berhenti di akhir lagu ini' : sleepAt ? `Musik berhenti sekitar ${new Date(sleepAt).toLocaleTimeString('id', { hour: '2-digit', minute: '2-digit' })}` : 'Musik berhenti sendiri sesudah waktu yang dipilih'}>
        <Picker title="Timer tidur" value={sleepEnd ? 'end' : sleepAt ? 'on' : ''} onChange={(v) => { if (v !== 'on') setSleep(v === '' ? null : v === 'end' ? 'end' : Number(v)); }} items={[['', 'Mati'], ...(sleepAt ? [['on', 'Berjalan'] as [string, string]] : []), ...[15, 30, 45, 60, 90].map((m): [string, string] => [String(m), `${m} menit`]), ['end', 'Akhir lagu ini']]} />
      </Row>
      <Row title="100% tanpa iklan" sub="Lagu & video diambil langsung sebagai file mentah lewat server Freease — tidak memakai player YouTube, jadi iklan YouTube tidak pernah tayang. Sponsor yang direkam di dalam video dilewati otomatis (SponsorBlock)." />
      <Row title="Putar sebagai" sub={s.videoMode ? 'Video (MP4): video klip tanpa iklan bersama audionya — lebih boros kuota' : 'Hanya audio (MP3): hemat kuota; foto/klip tetap tampil di layar pemutar'}>
        <Choice value={s.videoMode ? 'video' : 'audio'} onChange={(v) => s.set({ videoMode: v === 'video' })} items={[['audio', 'Audio (MP3)'], ['video', 'Video (MP4)']]} />
      </Row>
      <Row title="Kualitas video" sub={s.videoQuality ? `Maksimal ${s.videoQuality}p` : 'Otomatis: 720p di HP, 1080p di layar besar, 360p bila mode hemat data aktif'}>
        <Picker title="Kualitas video" value={s.videoQuality} onChange={(v) => s.set({ videoQuality: v })} items={[[0, 'Otomatis'], ...[360, 480, 720, 1080, 1440, 2160].map((h): [number, string] => [h, h >= 2160 ? '4K (2160p)' : h >= 1440 ? '2K (1440p)' : `${h}p`])]} />
      </Row>
      <Row title="Kualitas audio" sub={s.audioQuality === 'high' ? 'Tinggi: kualitas terbaik dari YouTube (opus ±130–160 kbps)' : 'Hemat data: ±50 kbps (±1,5 MB per lagu)'}>
        <Choice value={s.audioQuality} onChange={(v) => s.set({ audioQuality: v })} items={[['high', 'Tinggi'], ['low', 'Hemat data']]} />
      </Row>

      <Row title="Hemat data di jaringan seluler" sub={hasNetInfo ? 'Selama memakai kuota seluler, lagu diputar dengan mutu hemat; di Wi-Fi kembali ke pilihan di atas' : 'Browser ini tidak memberi tahu jenis jaringannya, jadi pilihan ini tidak berpengaruh di sini (jalan di Chrome Android)'}><Switch label="Hemat data di jaringan seluler" on={s.saverOnCellular} onChange={(v) => s.set({ saverOnCellular: v })} /></Row>
      <Row title="Sumber pencarian" sub={s.searchSource === 'music' ? 'YouTube Music: lagu, artis, dan album' : 'YouTube: semua video dan kanal'}>
        <Choice value={s.searchSource} onChange={(v) => s.set({ searchSource: v })} items={[['music', 'Musik'], ['youtube', 'YouTube']]} />
      </Row>

      <BoredList />

      <div className="set-group">Putar di latar belakang</div>
      <Row title="Musik tetap jalan saat layar mati" sub="Freease terus berbunyi saat pindah aplikasi atau layar dikunci, dan bisa dikendalikan dari notifikasi. Kalau di HP kamu tetap berhenti, penghemat baterainya yang mematikan browser: buka Setelan HP → Aplikasi → Chrome → Baterai, pilih “Tidak dibatasi”. Di Xiaomi, Oppo, Vivo, dan Realme nyalakan juga “Mulai otomatis”." />
      <Row title="Pasang sebagai aplikasi" sub={installed ? 'Sudah terpasang' : 'Tampil penuh tanpa bilah alamat. Di Chrome: menu ⋮ → Tambahkan ke layar utama. Di iPhone: tombol Bagikan → Tambah ke Layar Utama.'} />

      <div className="set-group">Unduhan & penyimpanan</div>
      <Row title="Unduh hanya lewat Wi-Fi" sub={hasNetInfo ? 'Unduhan ditahan selama memakai kuota seluler' : 'Browser ini tidak memberi tahu jenis jaringannya, jadi pilihan ini tidak berpengaruh di sini (jalan di Chrome Android)'}><Switch label="Unduh hanya lewat Wi-Fi" on={s.downloadWifiOnly} onChange={(v) => s.set({ downloadWifiOnly: v })} /></Row>
      <Row title="Penyimpanan terpakai" sub={storage} onClick={() => nav('/downloads')} />

      <div className="set-group">Equalizer & karaoke</div>
      <Row title="Equalizer" sub={s.eqEnabled ? `Preset: ${preset ?? 'Kustom'}` : 'Mati'}><Switch label="Equalizer" on={s.eqEnabled} onChange={(v) => s.set({ eqEnabled: v })} /></Row>
      {s.eqEnabled && (
        <div className="card-box" style={{ marginTop: 10 }}>
          <div className="chips" style={{ flexWrap: 'wrap' }}>
            {Object.keys(EQ_PRESETS).map((k) => <button key={k} className={`chip ${preset === k ? 'on' : ''}`} onClick={() => s.set({ eqBands: EQ_PRESETS[k] })}>{k}</button>)}
          </div>
          <div className="eq">
            {EQ_FREQS.map((f, i) => (
              <div className="band" key={f}>
                <span>{s.eqBands[i] > 0 ? '+' : ''}{s.eqBands[i]}</span>
                <input type="range" min={-12} max={12} step={1} value={s.eqBands[i]} aria-label={`${f} Hz`} onChange={(e) => { const b = [...s.eqBands]; b[i] = Number(e.target.value); s.set({ eqBands: b }); }} />
                <span>{f >= 1000 ? `${f / 1000}k` : f}</span>
              </div>
            ))}
          </div>
          <Row title={`Bass boost: +${s.bass} dB`} sub="Volume keseluruhan diturunkan otomatis supaya tidak pecah">
            <input type="range" min={0} max={12} value={s.bass} onChange={(e) => s.set({ bass: Number(e.target.value) })} aria-label="Bass boost" />
          </Row>
        </div>
      )}
      <Row title="Mode Karaoke (beta)" sub="Masih jauh dari sempurna: vokal hanya dikurangi dengan trik audio di browser (tanpa AI), jadi musik bisa terdengar aneh/tipis dan vokal kadang masih terdengar. Karaoke AI yang bersih ada di app Android."><Switch label="Mode Karaoke" on={karaoke} onChange={setKaraoke} /></Row>
      <Row title={`Vokal asli tersisa: ${s.karaokeVocal}%`} sub="Naikkan untuk nyanyi bareng vokal aslinya yang dipelankan">
        <input type="range" min={0} max={100} value={s.karaokeVocal} onChange={(e) => s.set({ karaokeVocal: Number(e.target.value) })} aria-label="Vokal asli" />
      </Row>

      <div className="set-group">Video YouTube</div>
      <Row title="Subtitle" sub={s.subtitleLang === 'id' ? 'Indonesia — diterjemahkan otomatis bila videonya berbahasa lain' : s.subtitleLang === 'orig' ? 'Bahasa asli video' : 'Mati (bisa dinyalakan dari tombol Subtitle di layar tonton)'}>
        <Choice value={s.subtitleLang} onChange={(v) => s.set({ subtitleLang: v })} items={[['', 'Mati'], ['id', 'Indonesia'], ['orig', 'Asli']]} />
      </Row>
      <Row title={`Ukuran subtitle: ${s.subtitleSize}%`}>
        <input type="range" min={80} max={160} step={10} value={s.subtitleSize} aria-label="Ukuran subtitle" onChange={(e) => s.set({ subtitleSize: Number(e.target.value) })} />
      </Row>
      <Row title="Lanjutkan menonton" sub="Video & lagu panjang (≥ 10 menit) diputar lagi dari posisi terakhir; daftarnya ada di Beranda"><Switch label="Lanjutkan menonton" on={s.resumeLong} onChange={(v) => s.set({ resumeLong: v })} /></Row>

      <div className="set-group">Lirik</div>
      <Row title="Terjemahan lirik (Indonesia)" sub="Terjemahan tampil di bawah tiap baris lirik; disimpan di browser supaya tidak diterjemahkan ulang"><Switch label="Terjemahan lirik" on={s.lyricsTranslate} onChange={(v) => s.set({ lyricsTranslate: v })} /></Row>
      <Row title="Cara baca latin" sub="Lirik Korea dan Jepang diberi cara baca huruf latin di bawahnya (baris berhuruf kanji dilewati)"><Switch label="Cara baca latin" on={s.romanizeLyrics} onChange={(v) => s.set({ romanizeLyrics: v })} /></Row>
      <Row title="Lirik di notifikasi & layar kunci" sub="Baris yang sedang dinyanyikan tampil di notifikasi musik HP dan layar kunci, menggantikan nama artis"><Switch label="Lirik di notifikasi" on={s.lyricsInNotification} onChange={(v) => s.set({ lyricsInNotification: v })} /></Row>
      <Row
        title={floating ? 'Tutup lirik melayang' : 'Buka lirik melayang'}
        sub={floatingSupported() ? 'Jendela kecil berisi lirik yang tetap tampil di atas aplikasi lain dan layar beranda. Tidak butuh izin khusus.' : 'Browser ini belum mendukung jendela melayang (pakai Chrome atau Edge terbaru)'}
        onClick={() => void toggleFloatingLyrics()}
      />

      <div className="set-group">Freease Smart</div>
      <Row title="Suara jawaban" sub={voice === 'dev' ? 'Suara Dev (Olsyren)' : voice === 'tts' ? 'Suara browser' : 'Tanpa suara'}>
        <Picker title="Suara jawaban" width={190} value={voice} onChange={(v) => s.set({ replyVoice: v })} items={[...(hasDevVoice() ? [['dev', 'Suara Dev (Olsyren)'] as ['dev', string]] : []), ['tts', 'Suara browser'], ['off', 'Tanpa suara']]} />
      </Row>
      <Row title="“Oke Freease” tanpa tombol" sub="Dengarkan panggilan selama tab terbuka (Chrome/Edge). Mikrofon aktif terus — matikan kalau tidak dipakai.">
        <Switch label="Oke Freease" on={s.wakeWord} onChange={(v) => s.set({ wakeWord: v })} />
      </Row>

      <div className="set-group">Privasi</div>
      <Row title="Data kamu tersimpan di perangkat ini" sub="Riwayat, statistik, lagu disukai, playlist, unduhan, lirik offline, dan pengaturan disimpan di browser ini saja — tidak dikirim atau disimpan di server. Server hanya meneruskan lagu & lirik dan tidak mencatat apa yang kamu cari atau putar." />
      <Row title="Hapus riwayat putar & tontonan" sub="Daftar “baru diputar”, statistik & rekap ikut kosong; lagu disukai dan playlist tetap ada" onClick={async () => {
        if (!confirm('Hapus semua riwayat putar di browser ini?')) return;
        await clearHistory();
        toast('Riwayat putar dihapus');
      }} />
      <Row title="Hapus riwayat pencarian" sub="Kata kunci yang pernah dicari (bisa juga dihapus satu per satu di halaman Cari)" onClick={() => {
        localStorage.removeItem('freease-searches');
        toast('Riwayat pencarian dihapus');
      }} />
      <Row title="Hapus lirik tersimpan" sub="Lirik yang disimpan untuk dibaca offline & pengaturan geser waktu lirik" onClick={async () => {
        await clearLyrics();
        localStorage.removeItem('freease-lyrics-offset');
        toast('Lirik tersimpan dihapus');
      }} />
      <Row title="Hapus semua data di browser ini" sub="Koleksi, playlist, unduhan, riwayat, dan pengaturan dihapus total. Cadangkan dulu kalau masih perlu." onClick={async () => {
        if (!confirm('Hapus SEMUA data Freease di browser ini? Ini tidak bisa dibatalkan.')) return;
        await wipeEverything();
        location.reload();
      }} />

      <div className="set-group">Cadangan</div>
      <Row title="Cadangkan koleksi" sub="Playlist, lagu disukai, artis, dan riwayat — formatnya sama dengan app Freease Android" onClick={async () => {
        const blob = new Blob([await exportBackup()], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `freease-cadangan-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }} />
      <Row title="Pulihkan dari cadangan" sub="Pilih berkas cadangan dari app Android atau web" onClick={() => file.current?.click()} />
      <input ref={file} type="file" accept="application/json,.json" hidden onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        try {
          const r = await importBackup(await f.text());
          toast(`Dipulihkan: ${r.liked} lagu disukai, ${r.playlists} playlist, ${r.artists} artis, ${r.plays} riwayat`);
        } catch (err) { toast((err as Error).message); }
      }} />

      <Row title="Pembuat: Olsyren" sub="Profil, proyek lain (JRG & Freease OSINT Tool), dan cara mendukung" onClick={() => nav('/profile')} />
      <Row title="Tentang" sub={`Freease Web ${__APP_VERSION__} • pemutar musik pribadi tanpa iklan • by Olsyren`} />
    </div>
  );
}

/** Lagu yang ditandai "Bosan" (jempol bawah): tidak diputar otomatis & tidak disarankan sampai waktunya habis. */
function BoredList() {
  const list = useLibrary(skippedSongs, []);
  return (
    <>
      <Row title={`Lagu yang kamu bosankan (${list.length})`} sub={`Tekan jempol bawah saat lagu diputar: lagu itu dilewati dan tidak diputar otomatis selama ${SKIP_DAYS} hari. Radio juga tidak mengambil lagu yang baru kamu dengar dalam 8 jam terakhir.`} />
      {list.length > 0 && (
        <div className="card-box" style={{ marginTop: 6 }}>
          {list.map((e) => (
            <div key={e.id} className="bored-row">
              <Artwork src={e.thumbnail} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="title ellipsis" style={{ fontSize: 14 }}>{e.title}</div>
                <div className="sub ellipsis">{e.artist} • sampai {new Date(e.until).toLocaleDateString('id', { day: 'numeric', month: 'short' })}</div>
              </div>
              <button className="btn sm" onClick={() => void setSkipped({ id: e.id, title: e.title, artist: e.artist, duration: 0 }, false).then(() => toast(`"${e.title}" boleh diputar lagi`))}><ThumbsDown size={15} style={{ transform: 'scaleY(-1)' }} />Pulihkan</button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/** Pilihan berupa tombol (bukan <select>): daftar tarik-turun bawaan tidak bisa dibuka di sebagian browser TV. */
function Choice<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: [T, string][] }) {
  return (
    <div className="chips opt-group" role="radiogroup">
      {items.map(([v, label]) => <button key={v} role="radio" aria-checked={value === v} className={`chip ${value === v ? 'on' : ''}`} onClick={() => onChange(v)}>{label}</button>)}
    </div>
  );
}

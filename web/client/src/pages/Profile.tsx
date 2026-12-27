import {
  BookOpen, Bug, Code2, ExternalLink, Github, Globe, MapPin, Music4, Radar, Share2, Smartphone, Star, Terminal,
} from 'lucide-react';
import { toast } from '../lib/toast';

const GITHUB = 'https://github.com/Olsyren';

interface Project {
  name: string;
  tag: string;
  desc: string;
  icon: React.ReactNode;
  stack: string[];
  links: { label: string; href: string; icon: React.ReactNode;  }[];
}

const PROJECTS: Project[] = [
  {
    name: 'Freease',
    tag: 'Android & Web',
    desc: 'Pemutar musik & video tanpa iklan: lirik berjalan, karaoke, asisten suara berbahasa Indonesia, subtitle terjemahan, dan semua data tersimpan di perangkatmu sendiri.',
    icon: <Music4 size={30} strokeWidth={1.6} />,
    stack: ['Kotlin', 'Jetpack Compose', 'React', 'Node.js'],
    links: [
      { label: 'Kode sumber', href: `${GITHUB}/Freease-Music`, icon: <Github size={16} /> },
    ],
  },
  {
    name: 'JawaRustGo++',
    tag: 'Bahasa pemrograman',
    desc: 'Bahasa pemrograman dengan pesan galat berbahasa Indonesia, ditulis dengan Rust. Cocok untuk belajar logika pemrograman tanpa terhalang bahasa.',
    icon: <Code2 size={30} strokeWidth={1.6} />,
    stack: ['Rust', 'Compiler', 'Dokumentasi'],
    links: [
      { label: 'Dokumentasi JRG', href: 'https://jrg-lang.org', icon: <BookOpen size={16} /> },
      { label: 'GitHub', href: `${GITHUB}/jrg`, icon: <Github size={16} /> },
    ],
  },
  {
    name: 'Freease OSINT Tool',
    tag: 'Keamanan & recon',
    desc: 'Tool recon & audit attack surface berbasis terminal: recon domain, port scan, deteksi WAF, WHOIS, cek keamanan email, cek kebocoran, metadata, pemeriksa tautan phishing, dan lainnya dalam satu perintah.',
    icon: <Radar size={30} strokeWidth={1.6} />,
    stack: ['Python', 'CLI', 'OSINT'],
    links: [
      { label: 'Kode sumber', href: `${GITHUB}/freease`, icon: <Terminal size={16} /> },
    ],
  },
];

const INTERESTS = [
  { t: 'Bahasa pemrograman & sistem', d: 'Membongkar cara kerja compiler, runtime, dan aplikasi.' },
  { t: 'Bisnis & teknologi digital', d: 'Bagaimana produk teknologi dibangun dan bertahan.' },
  { t: 'Analisis data', d: 'Menemukan pola dan cerita di balik angka.' },
  { t: 'Keamanan siber', d: 'Recon dan audit untuk membuat sistem lebih aman.' },
];

/** Halaman profil pembuat Freease (Olsyren) + ajakan mendukung proyek lainnya. */
export default function Profile() {
  const share = async () => {
    const url = location.origin;
    try {
      if (navigator.share) await navigator.share({ title: 'Freease', text: 'Musik & video tanpa iklan — coba Freease', url });
      else { await navigator.clipboard.writeText(url); toast('Link Freease disalin'); }
    } catch { /* dibatalkan */ }
  };
  return (
    <div className="page profile" style={{ maxWidth: 980 }}>
      <section className="pf-hero">
        <div className="pf-avatar"><img src="/pp.webp" alt="Foto profil Olsyren" width={168} height={168} /></div>
        <div className="pf-id">
          <h1>Olsyren</h1>
          <div className="pf-meta"><span><Github size={15} />@Olsyren</span><span><MapPin size={15} />Bogor, Jawa Barat</span></div>
          <p className="pf-tagline">Pembuat Freease. Suka membongkar cara kerja sesuatu, dari software sampai bisnis modern, lalu membangun versinya sendiri. Sebagian besar waktu luangnya habis untuk ngoding.</p>
          <div className="pf-actions">
            <a className="btn primary" href={GITHUB} target="_blank" rel="noreferrer noopener"><Github size={18} />GitHub</a>
            <a className="btn" href="https://jrg-lang.org" target="_blank" rel="noreferrer noopener"><Globe size={18} />Web JRG</a>
            <button className="btn" onClick={() => void share()}><Share2 size={18} />Bagikan Freease</button>
          </div>
        </div>
      </section>

      <div className="h2">Proyek</div>
      <div className="pf-projects">
        {PROJECTS.map((p) => (
          <article key={p.name} className="pf-card">
            {p.icon}
            <div><h3>{p.name}</h3><span className="sub">{p.tag}, dibuat dengan {p.stack.join(', ')}</span></div>
            <p>{p.desc}</p>
            <div className="pf-links">
              {p.links.map((l) => (
                <a key={l.href + l.label} className="btn sm" href={l.href} target="_blank" rel="noreferrer noopener">{l.icon}{l.label}<ExternalLink size={13} style={{ opacity: .7 }} /></a>
              ))}
            </div>
          </article>
        ))}
      </div>

      <div className="h2">Mau ikut mendukung?</div>
      <div className="sub">Semua proyek ini gratis dan terbuka. Yang paling membantu:</div>
      <div className="pf-support-grid">
        <a href={GITHUB} target="_blank" rel="noreferrer noopener"><Star size={20} /><b>Beri bintang di GitHub</b><span className="sub">Freease, JRG, dan Freease OSINT Tool</span></a>
        <a href="https://jrg-lang.org" target="_blank" rel="noreferrer noopener"><BookOpen size={20} /><b>Coba JRG</b><span className="sub">Belajar ngoding dengan pesan galat berbahasa Indonesia</span></a>
        <a href={`${GITHUB}/Freease-Music/issues`} target="_blank" rel="noreferrer noopener"><Bug size={20} /><b>Laporkan bug & ide</b><span className="sub">Lewat GitHub Issues</span></a>
        <button onClick={() => void share()}><Smartphone size={20} /><b>Bagikan Freease</b><span className="sub">Ajak teman dengar musik tanpa iklan</span></button>
      </div>

      <div className="h2">Minat</div>
      <div className="pf-interests">
        {INTERESTS.map((i) => <div key={i.t}><b>{i.t}</b><span className="sub">{i.d}</span></div>)}
      </div>

      <div className="pf-foot sub">Freease Web, dibuat oleh Olsyren di Bogor. <a href="https://github.com/Olsyren" target="_blank" rel="noreferrer noopener">github.com/Olsyren</a></div>
    </div>
  );
}

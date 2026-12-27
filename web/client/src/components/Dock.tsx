import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { Search, type LucideIcon } from 'lucide-react';

export interface NavEntry { to: string; label: string; icon: LucideIcon; end?: boolean }
const cls = (base: string) => ({ isActive }: { isActive: boolean }) => `${base} ${isActive ? 'active' : ''}`;

/** Dok bawah HP: dua menu di kiri, dua di kanan, dan tombol Cari yang terangkat di tengah. */
export function Dock({ left, right, search, extra }: { left: NavEntry[]; right: NavEntry[]; search: string; extra?: ReactNode }) {
  const item = (n: NavEntry) => <NavLink key={n.to} to={n.to} end={n.end} className={cls('dock-item')}><n.icon size={22} />{n.label}</NavLink>;
  return (
    <nav className="dock" aria-label="Menu utama">
      <div className="dock-bg" /><div className="dock-edge" />
      {left.map(item)}
      <NavLink to={search} className={cls('dock-go')}><span><Search size={24} strokeWidth={2.4} /></span>Cari</NavLink>
      {extra}
      {right.map(item)}
    </nav>
  );
}

/** Menu di rel samping laptop; `go` = tombol utama (Cari). */
export function RailItem({ n, go }: { n: NavEntry; go?: boolean }) {
  return <NavLink to={n.to} end={n.end} className={cls(`nav-item ${go ? 'go' : ''}`)}>{go ? <span><n.icon size={20} strokeWidth={2.4} /></span> : <n.icon size={22} />}{n.label}</NavLink>;
}

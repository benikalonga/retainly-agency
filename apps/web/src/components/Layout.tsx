import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { useSyncState } from '../hooks/useSyncState';
import { syncManager } from '../sync/manager';

export interface NavItem {
  to: string;
  label: string;
  icon: string;
  primary?: boolean;
}

interface Props {
  title: string;
  scope: string;
  nav: NavItem[];
  children: ReactNode;
}

function SyncBadge() {
  const { state, pending, issues } = useSyncState();
  const label = state === 'offline' ? 'Offline' : state === 'syncing' ? 'Syncing' : state === 'error' ? 'Retry' : 'Synced';
  return (
    <button type="button" className={`sync sync-${state}`} onClick={() => syncManager.kick()} aria-label="Sync now">
      {label}
      {pending > 0 && <i>{pending} queued</i>}
      {issues > 0 && <i className="bad">{issues} failed</i>}
    </button>
  );
}

/** Masthead with the product name and sync badge, then an underlined tab strip that scrolls on phones. */
export function Layout({ title, scope, nav, children }: Props) {
  return (
    <div className="shell">
      <header className="mast chrome">
        <div className="mast-in">
          <div className="brand"><img src="/icon.svg" alt="" width={28} height={28} /><strong>{title}</strong><span className="scope">{scope}</span></div>
          <SyncBadge />
        </div>
        <nav className="tabs">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === '/'}>
              <span aria-hidden>{n.icon}</span> {n.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="content">{children}</main>
    </div>
  );
}

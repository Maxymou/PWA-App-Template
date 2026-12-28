import { CloudOff, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Settings } from 'lucide-react';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { useSession, useUser } from '../features/auth/session.tsx';
import { useOnline } from '../lib/hooks.ts';
import { storage } from '../lib/storage.ts';
import { Dialog, IconButton, Skeleton, useToast } from '../ui/index.ts';
import { useIdentity } from './identity.tsx';
import { Logo } from './Logo.tsx';
import { type NavItem, type NavSection, navigationFor } from './navigation.ts';

const COLLAPSED_KEY = 'app:sidebar';
const MOBILE_TABS = 3;

const NavItemLink = ({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) => (
  <NavLink to={item.path} end={item.path === '/'} className="nav-link" title={item.label} onClick={onNavigate}>
    <item.icon aria-hidden="true" />
    <span>{item.label}</span>
  </NavLink>
);

const NavSections = ({ sections, onNavigate }: { sections: NavSection[]; onNavigate?: () => void }) =>
  sections.map((section) => (
    <div key={section.label} className="nav-section">
      <p>{section.label}</p>
      {section.items.map((item) => (
        <NavItemLink key={item.path} item={item} onNavigate={onNavigate} />
      ))}
    </div>
  ));

function UserMenu() {
  const user = useUser();
  const { logout } = useSession();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const name = user.displayName || user.username;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="user-menu" ref={container}>
      <button
        ref={trigger}
        type="button"
        className="avatar"
        aria-expanded={open}
        aria-label={`Compte de ${name}`}
        onClick={() => setOpen(!open)}
      >
        {name.slice(0, 1).toUpperCase()}
      </button>
      {open && (
        <div className="menu">
          <p>
            <strong>{name}</strong>
            <span>{user.role === 'admin' ? 'Administrateur' : 'Utilisateur'}</span>
          </p>
          <Link to="/settings" onClick={() => setOpen(false)}>
            <Settings aria-hidden="true" /> Paramètres
          </Link>
          <button type="button" onClick={() => logout().catch(toast.error)}>
            <LogOut aria-hidden="true" /> Se déconnecter
          </button>
        </div>
      )}
    </div>
  );
}

export function AppShell() {
  const user = useUser();
  const { identity } = useIdentity();
  const online = useOnline();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(() => storage.get(COLLAPSED_KEY) === 'collapsed');
  const [moreOpen, setMoreOpen] = useState(false);
  const main = useRef<HTMLElement>(null);
  const previousPath = useRef(location.pathname);

  const sections = navigationFor(user);
  // La barre mobile montre l'accueil et les premiers modules ; « Plus » contient tout le menu.
  const tabs = sections[0]?.items.slice(0, MOBILE_TABS) ?? [];

  useEffect(() => {
    if (previousPath.current === location.pathname) return;
    previousPath.current = location.pathname;
    window.scrollTo(0, 0);
    // Sans cela, un lecteur d'écran n'annonce pas le changement de page.
    main.current?.focus({ preventScroll: true });
  }, [location.pathname]);

  const toggleSidebar = () => {
    storage.set(COLLAPSED_KEY, collapsed ? 'expanded' : 'collapsed');
    setCollapsed(!collapsed);
  };

  return (
    <div className={collapsed ? 'shell shell-collapsed' : 'shell'}>
      <a className="skip-link" href="#contenu">
        Aller au contenu
      </a>
      <aside className="sidebar">
        <Link to="/" className="brand" title={identity.name}>
          <Logo />
          <span>{identity.shortName}</span>
        </Link>
        <nav aria-label="Navigation principale">
          <NavSections sections={sections} />
        </nav>
        <IconButton
          label={collapsed ? 'Déplier le menu' : 'Replier le menu'}
          className="sidebar-toggle"
          aria-expanded={!collapsed}
          onClick={toggleSidebar}
        >
          {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
        </IconButton>
      </aside>

      <header className="topbar">
        <Link to="/" className="brand">
          <Logo />
          <span>{identity.shortName}</span>
        </Link>
        <UserMenu />
      </header>

      <main id="contenu" ref={main} tabIndex={-1}>
        {!online && (
          <div className="offline-banner" role="status">
            <CloudOff aria-hidden="true" /> Hors connexion : les modifications sont impossibles pour le moment.
          </div>
        )}
        <Suspense fallback={<Skeleton />}>
          <Outlet />
        </Suspense>
      </main>

      <nav className="tabbar" aria-label="Navigation mobile">
        {tabs.map((item) => (
          <NavItemLink key={item.path} item={item} />
        ))}
        <button type="button" className="nav-link" aria-haspopup="dialog" onClick={() => setMoreOpen(true)}>
          <Menu aria-hidden="true" />
          <span>Plus</span>
        </button>
      </nav>
      {moreOpen && (
        <Dialog title="Menu" onClose={() => setMoreOpen(false)}>
          <nav className="mobile-menu" aria-label="Menu complet">
            <NavSections sections={sections} onNavigate={() => setMoreOpen(false)} />
          </nav>
        </Dialog>
      )}
    </div>
  );
}

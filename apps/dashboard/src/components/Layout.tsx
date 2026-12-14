import { useEffect, useState, type ComponentType } from 'react';
import { NavLink, Outlet, useLocation, useMatches, useNavigate } from 'react-router';
import { useAuth } from '../auth/AuthProvider';
import { SignOutDialog } from '../auth/SignOutDialog';
import { cx, Dropdown, IconButton } from './ui';
import {
  IconChevronDown,
  IconLogout,
  IconMenu,
  IconOverview,
  IconSliders,
  IconSparkles,
  IconUser,
  IconUsers,
  IconX,
  LogoMark,
  type IconProps,
} from './ui/Icons';

type NavItem = { to: string; label: string; icon: ComponentType<IconProps>; end?: boolean };

const NAV: NavItem[] = [
  { to: '/dashboard', label: 'Overview', icon: IconOverview, end: true },
  { to: '/users', label: 'Users', icon: IconUsers },
  { to: '/configuration', label: 'Configuration', icon: IconSliders },
  { to: '/providers', label: 'AI Providers', icon: IconSparkles },
];

/** Route `handle: { title }` names the page in the header and the browser tab. */
export function usePageTitle(): string {
  const matches = useMatches();
  for (let i = matches.length - 1; i >= 0; i--) {
    const h = matches[i]?.handle;
    if (h && typeof h === 'object' && 'title' in h && typeof h.title === 'string') return h.title;
  }
  return 'Voice Admin';
}

export function Layout() {
  const title = usePageTitle();
  const location = useLocation();
  const [drawer, setDrawer] = useState(false);

  useEffect(() => {
    document.title = title === 'Voice Admin' ? title : `${title} · Voice Admin`;
  }, [title]);

  // Close the mobile drawer on navigation.
  useEffect(() => setDrawer(false), [location.pathname]);

  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDrawer(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawer]);

  return (
    <div className="min-h-screen">
      <a
        href="#main"
        className="sr-only z-[70] rounded-lg bg-surface-3 px-3 py-2 text-sm focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>

      {/* Sidebar: icons only on tablets, full on desktop, hidden on phones. */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-16 flex-col border-r border-line bg-surface md:flex lg:w-60">
        <Sidebar compact />
      </aside>

      {/* Mobile drawer. */}
      {drawer && (
        <div
          className="fixed inset-0 z-50 md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation"
        >
          <div
            className="absolute inset-0 animate-fade-in bg-black/60 backdrop-blur-sm"
            onClick={() => setDrawer(false)}
            aria-hidden="true"
          />
          <aside className="absolute inset-y-0 left-0 flex w-72 animate-slide-in flex-col border-r border-line bg-surface shadow-pop">
            <div className="absolute top-3 right-3">
              <IconButton label="Close navigation" onClick={() => setDrawer(false)} autoFocus>
                <IconX />
              </IconButton>
            </div>
            <Sidebar />
          </aside>
        </div>
      )}

      <header className="fixed top-0 right-0 left-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-canvas/80 px-4 backdrop-blur-md md:left-16 md:px-6 lg:left-60">
        <IconButton label="Open navigation" className="md:hidden" onClick={() => setDrawer(true)}>
          <IconMenu />
        </IconButton>
        <p className="min-w-0 flex-1 truncate text-base font-semibold text-fg">{title}</p>
        <ProfileMenu />
      </header>

      <main id="main" className="px-4 pt-24 pb-16 md:ml-16 md:px-8 lg:ml-60">
        <div className="mx-auto max-w-6xl">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

function Sidebar({ compact = false }: { compact?: boolean }) {
  return (
    <>
      <div
        className={cx(
          'flex h-16 items-center gap-2.5 px-4',
          compact && 'justify-center lg:justify-start lg:px-5',
        )}
      >
        <LogoMark size={30} />
        <span
          className={cx(
            'text-[15px] font-semibold tracking-tight text-fg',
            compact && 'hidden lg:inline',
          )}
        >
          Voice Admin
        </span>
      </div>
      <nav aria-label="Main" className="flex-1 px-3 py-3">
        <ul className="grid gap-1">
          {NAV.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.end ?? false}
                title={compact ? item.label : undefined}
                className={({ isActive }) =>
                  cx(
                    'group relative flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition',
                    compact && 'justify-center lg:justify-start',
                    isActive
                      ? 'bg-accent-soft text-fg'
                      : 'text-fg-muted hover:bg-surface-2 hover:text-fg',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-linear-to-b from-accent-from to-accent-to"
                      />
                    )}
                    <item.icon className={isActive ? 'text-accent' : ''} />
                    <span className={cx(compact && 'sr-only lg:not-sr-only')}>{item.label}</span>
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <p className={cx('px-5 py-4 text-[11px] text-fg-subtle', compact && 'hidden lg:block')}>
        Changes apply to the desktop app within ~30 seconds.
      </p>
    </>
  );
}

export function Avatar({ email, size = 32 }: { email: string | null | undefined; size?: number }) {
  const initial = (email?.trim()[0] ?? '?').toUpperCase();
  return (
    <span
      aria-hidden="true"
      className="grid shrink-0 place-items-center rounded-full bg-linear-to-br from-accent-from to-accent-to font-semibold text-white"
      style={{ width: size, height: size, fontSize: size * 0.42 }}
    >
      {initial}
    </span>
  );
}

function ProfileMenu() {
  const { session } = useAuth();
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState(false);
  const email = session?.user.email ?? null;
  return (
    <>
      <Dropdown
        triggerLabel="Account menu"
        trigger={
          <>
            <Avatar email={email} />
            <IconChevronDown size={14} className="hidden text-fg-subtle sm:block" />
          </>
        }
        items={[
          {
            kind: 'header',
            content: (
              <div className="flex items-center gap-3">
                <Avatar email={email} size={36} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-fg">{email ?? 'Signed in'}</p>
                  <p className="text-xs text-fg-muted">Admin</p>
                </div>
              </div>
            ),
          },
          { kind: 'separator' },
          {
            label: 'Profile',
            icon: <IconUser size={16} />,
            onSelect: () => void navigate('/profile'),
          },
          {
            label: 'Sign out',
            icon: <IconLogout size={16} />,
            onSelect: () => setConfirm(true),
            danger: true,
          },
        ]}
      />
      <SignOutDialog open={confirm} onClose={() => setConfirm(false)} />
    </>
  );
}

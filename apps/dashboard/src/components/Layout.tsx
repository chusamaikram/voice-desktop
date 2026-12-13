import { NavLink, Outlet } from 'react-router';
import { useAuth } from '../auth/AuthProvider';
import { supabase } from '../lib/supabase';

export function Layout() {
  const { session } = useAuth();
  const link = ({ isActive }: { isActive: boolean }) =>
    `rounded-lg px-3 py-1.5 text-sm ${isActive ? 'bg-white/10' : 'text-white/60 hover:text-white'}`;
  return (
    <div className="mx-auto max-w-5xl p-6">
      <header className="mb-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <span className="font-semibold">Voice Admin</span>
          <nav className="flex gap-1">
            <NavLink to="/" end className={link}>
              Overview
            </NavLink>
            <NavLink to="/users" className={link}>
              Users
            </NavLink>
            <NavLink to="/settings" className={link}>
              Settings
            </NavLink>
          </nav>
        </div>
        <div className="flex items-center gap-3 text-sm text-white/60">
          <span className="hidden sm:inline">{session?.user.email}</span>
          <button
            type="button"
            onClick={() => void supabase.auth.signOut()}
            className="rounded-lg bg-white/10 px-3 py-1.5 text-xs text-white hover:bg-white/15"
          >
            Sign out
          </button>
        </div>
      </header>
      <Outlet />
    </div>
  );
}

export function ErrorNote({ text }: { text: string }) {
  return <p className="rounded-xl bg-red-500/10 p-3 text-sm text-red-300">{text}</p>;
}

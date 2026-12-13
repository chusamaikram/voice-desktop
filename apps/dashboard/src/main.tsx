import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { AdminGate } from './auth/AdminGate';
import { AuthProvider, useAuth } from './auth/AuthProvider';
import { SignIn } from './auth/SignIn';
import { Layout } from './components/Layout';
import { Callout, Spinner, ToastProvider } from './components/ui';
import { configError } from './lib/supabase';
import { Configuration } from './pages/Configuration';
import { NotFound } from './pages/NotFound';
import { Overview } from './pages/Overview';
import { Profile } from './pages/Profile';
import { Providers } from './pages/Providers';
import { UserDetail } from './pages/UserDetail';
import { Users } from './pages/Users';
import './styles.css';

/** The dashboard is served under /admin on the same site as the landing page. */
const ADMIN_BASE = '/admin';

const router = createBrowserRouter(
  [
    {
      path: '/',
      element: <Layout />,
      children: [
        { index: true, element: <Navigate to="/dashboard" replace /> },
        { path: 'dashboard', element: <Overview />, handle: { title: 'Overview' } },
        { path: 'users', element: <Users />, handle: { title: 'Users' } },
        { path: 'users/:id', element: <UserDetail />, handle: { title: 'User' } },
        { path: 'configuration', element: <Configuration />, handle: { title: 'Configuration' } },
        { path: 'settings', element: <Navigate to="/configuration" replace /> },
        { path: 'providers', element: <Providers />, handle: { title: 'AI Providers' } },
        { path: 'profile', element: <Profile />, handle: { title: 'Profile' } },
        { path: '*', element: <NotFound />, handle: { title: 'Not found' } },
      ],
    },
  ],
  { basename: ADMIN_BASE },
);

function Root() {
  const { session, loading } = useAuth();
  if (configError) {
    return (
      <div className="grid min-h-screen place-items-center p-6">
        <Callout tone="danger" title="Dashboard isn’t configured" className="max-w-md">
          {configError}
        </Callout>
      </div>
    );
  }
  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center" role="status" aria-live="polite">
        <div className="flex items-center gap-3 text-sm text-fg-muted">
          <Spinner /> Loading…
        </div>
      </div>
    );
  }
  if (!session) return <SignIn />;
  return (
    <AdminGate>
      <RouterProvider router={router} />
    </AdminGate>
  );
}

const el = document.getElementById('root');
if (!el) throw new Error('missing #root');
createRoot(el).render(
  <StrictMode>
    <ToastProvider>
      <AuthProvider>
        <Root />
      </AuthProvider>
    </ToastProvider>
  </StrictMode>,
);

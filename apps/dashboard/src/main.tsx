import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { AuthProvider, useAuth } from './auth/AuthProvider';
import { SignIn } from './auth/SignIn';
import { ErrorNote, Layout } from './components/Layout';
import { configError } from './lib/supabase';
import { Overview } from './pages/Overview';
import { Settings } from './pages/Settings';
import { UserDetail } from './pages/UserDetail';
import { Users } from './pages/Users';
import './styles.css';

const router = createBrowserRouter([
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <Overview /> },
      { path: 'users', element: <Users /> },
      { path: 'users/:id', element: <UserDetail /> },
      { path: 'settings', element: <Settings /> },
      { path: '*', element: <ErrorNote text="Page not found." /> },
    ],
  },
]);

function Root() {
  const { session, loading } = useAuth();
  if (configError) return <ErrorNote text={configError} />;
  if (loading) return <p className="p-6 text-sm text-white/50">Loading…</p>;
  if (!session) return <SignIn />;
  return <RouterProvider router={router} />;
}

const el = document.getElementById('root');
if (!el) throw new Error('missing #root');
createRoot(el).render(
  <StrictMode>
    <AuthProvider>
      <Root />
    </AuthProvider>
  </StrictMode>,
);

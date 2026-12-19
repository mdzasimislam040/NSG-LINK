import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from './lib/api';
import type { PublicSiteBootstrap, PublicUser } from './lib/types';
import { PublicSite, type PublicPageRoute } from './pages/PublicSite';
import { RedirectPage } from './pages/RedirectPage';
import { UserDashboard } from './pages/UserDashboard';
import { AdminPanel } from './pages/AdminPanel';

function parseLocation(pathname: string):
  | { view: 'public'; route: PublicPageRoute }
  | { view: 'redirect'; alias: string }
  | { view: 'dashboard' }
  | { view: 'admin' } {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean.startsWith('/r/')) {
    return { view: 'redirect', alias: clean.slice(3).split('/')[0] || '' };
  }
  if (clean === '/admin' || clean.startsWith('/admin/')) {
    return { view: 'admin' };
  }
  if (clean === '/dashboard' || clean.startsWith('/dashboard/') || clean.startsWith('/user/')) {
    return { view: 'dashboard' };
  }
  const map: Record<string, PublicPageRoute> = {
    '/': 'home',
    '/about': 'about',
    '/contact': 'contact',
    '/faq': 'faq',
    '/api-docs': 'api-docs',
    '/api': 'api-docs',
    '/privacy': 'privacy',
    '/terms': 'terms',
    '/login': 'login',
    '/register': 'register',
  };
  return { view: 'public', route: map[clean] || 'home' };
}

export default function App() {
  const [pathname, setPathname] = useState(() => window.location.pathname);
  const [refCode] = useState(() => new URLSearchParams(window.location.search).get('ref') || '');
  const [bootstrap, setBootstrap] = useState<PublicSiteBootstrap | null>(null);
  const [loadError, setLoadError] = useState('');
  const [user, setUser] = useState<PublicUser | null>(null);

  const loadBootstrap = useCallback(async () => {
    try {
      const data = await apiFetch<PublicSiteBootstrap>('/api/bootstrap');
      setBootstrap(data);
      document.title = `${data.settings.siteName} — ${data.settings.tagline}`;
      setLoadError('');
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to reach NSG LINK server.');
    }
  }, []);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    const onPop = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((nextPath: string) => {
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setPathname(nextPath);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  if (loadError) {
    return (
      <div className="min-h-screen bg-[#030508] text-slate-100 flex items-center justify-center p-6">
        <div className="nsg-glass rounded-2xl p-8 max-w-md text-center space-y-4">
          <h1 className="text-xl font-bold text-white">Connection Error</h1>
          <p className="text-sm text-rose-300">{loadError}</p>
          <button type="button" onClick={loadBootstrap} className="nsg-btn-primary px-5 py-2.5 rounded-xl text-sm cursor-pointer">
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!bootstrap) {
    return (
      <div className="min-h-screen bg-[#030508] text-slate-400 flex items-center justify-center">
        <span className="text-sm font-medium tracking-wide">Loading NSG LINK...</span>
      </div>
    );
  }

  const loc = parseLocation(pathname);

  if (loc.view === 'redirect') {
    return <RedirectPage alias={loc.alias} siteName={bootstrap.settings.siteName} onNavigate={navigate} />;
  }

  if (loc.view === 'admin') {
    return (
      <AdminPanel
        siteName={bootstrap.settings.siteName}
        onNavigate={navigate}
        onRefreshBootstrap={loadBootstrap}
      />
    );
  }

  if (loc.view === 'dashboard') {
    if (!user) {
      return (
        <PublicSite
          bootstrap={bootstrap}
          route="login"
          user={null}
          onNavigate={navigate}
          onUserAuth={setUser}
          onRefreshBootstrap={loadBootstrap}
          initialReferralCode={refCode}
        />
      );
    }
    return (
      <UserDashboard
        user={user}
        siteName={bootstrap.settings.siteName}
        onUserUpdated={setUser}
        onLogout={() => setUser(null)}
        onNavigate={navigate}
      />
    );
  }

  return (
    <PublicSite
      bootstrap={bootstrap}
      route={loc.route}
      user={user}
      onNavigate={navigate}
      onUserAuth={setUser}
      onRefreshBootstrap={loadBootstrap}
      initialReferralCode={refCode}
    />
  );
}

import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  BarChart3,
  ChevronDown,
  Code2,
  ExternalLink,
  Layers,
  Link2,
  Menu,
  QrCode,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch, setUserToken } from '../lib/api';
import { formatCompact, formatMoney } from '../lib/domain';
import type { PublicSiteBootstrap, PublicUser, ShortLink } from '../lib/types';
import {
  BrandLogo,
  BTN_SECONDARY_CLS,
  CopyButton,
  EmeraldGlobe,
  INPUT_CLS,
  NoticeBanner,
  QrModal,
  StatCard,
} from '../components/ui';

export type PublicPageRoute =
  | 'home'
  | 'about'
  | 'contact'
  | 'faq'
  | 'api-docs'
  | 'privacy'
  | 'terms'
  | 'login'
  | 'register';

interface PublicSiteProps {
  bootstrap: PublicSiteBootstrap;
  route: PublicPageRoute;
  user: PublicUser | null;
  onNavigate: (path: string) => void;
  onUserAuth: (user: PublicUser) => void;
  onRefreshBootstrap: () => void;
  initialReferralCode?: string;
}

const FAQ_ITEMS = [
  {
    q: 'How does NSG LINK monetize shortened URLs?',
    a: 'When visitors open your short link, they pass through a policy-safe verification page with configurable countdown steps. Eligible unique visits credit your wallet based on country CPM rates set by the administrator.',
  },
  {
    q: 'Which withdrawal methods are supported?',
    a: 'You can request manual payouts via bKash, Nagad, Rocket, or Bank Transfer in BDT or USD once you reach the configured minimum withdrawal amount.',
  },
  {
    q: 'Are clicks and earnings verified on the server?',
    a: 'Yes. Redirect tokens are cryptographically signed with expiry windows, duplicate click protection filters repeated refreshes, and daily earning caps are enforced server-side.',
  },
  {
    q: 'Does NSG LINK support InfinityFree shared hosting?',
    a: 'Yes. Administrators can download the integrated PHP 8 + MySQL package with a guided installer wizard directly from the Admin Panel. Free hosting limits PHP mail() and outbound API automation, which is clearly documented inside the package.',
  },
  {
    q: 'How does the Referral Program work?',
    a: 'Share your unique referral link. When someone registers and generates eligible earnings, you earn the admin-configured commission percentage automatically.',
  },
];

export function PublicSite({
  bootstrap,
  route,
  user,
  onNavigate,
  onUserAuth,
  onRefreshBootstrap,
  initialReferralCode = '',
}: PublicSiteProps) {
  const { settings, stats, earningRates } = bootstrap;
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Hero shortener state
  const [longUrl, setLongUrl] = useState('');
  const [customAlias, setCustomAlias] = useState('');
  const [shortening, setShortening] = useState(false);
  const [shortenErr, setShortenErr] = useState('');
  const [createdLink, setCreatedLink] = useState<ShortLink | null>(null);
  const [qrAlias, setQrAlias] = useState<string | null>(null);

  // FAQ state
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  // Contact form state
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactMsg, setContactMsg] = useState('');
  const [contactBusy, setContactBusy] = useState(false);
  const [contactStatus, setContactStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Auth form state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regFullName, setRegFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regRefCode, setRegRefCode] = useState(initialReferralCode);
  const [authBusy, setAuthBusy] = useState(false);
  const [authErr, setAuthErr] = useState('');

  async function handleShorten(e: FormEvent) {
    e.preventDefault();
    setShortenErr('');
    setCreatedLink(null);
    setShortening(true);
    try {
      const res = await apiFetch<{ link: ShortLink }>('/api/public/shorten', {
        method: 'POST',
        body: JSON.stringify({ url: longUrl, alias: customAlias || undefined }),
      });
      setCreatedLink(res.link);
      setLongUrl('');
      setCustomAlias('');
      onRefreshBootstrap();
    } catch (err) {
      setShortenErr(err instanceof Error ? err.message : 'Could not shorten URL.');
    } finally {
      setShortening(false);
    }
  }

  async function handleContact(e: FormEvent) {
    e.preventDefault();
    setContactBusy(true);
    setContactStatus(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/public/contact', {
        method: 'POST',
        body: JSON.stringify({ name: contactName, email: contactEmail, message: contactMsg }),
      });
      setContactStatus({ type: 'success', text: res.message });
      setContactName('');
      setContactEmail('');
      setContactMsg('');
    } catch (err) {
      setContactStatus({ type: 'error', text: err instanceof Error ? err.message : 'Submission failed.' });
    } finally {
      setContactBusy(false);
    }
  }

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setAuthErr('');
    setAuthBusy(true);
    try {
      const res = await apiFetch<{ token: string; user: PublicUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      setUserToken(res.token);
      onUserAuth(res.user);
      onNavigate('/dashboard');
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setAuthErr('');
    setAuthBusy(true);
    try {
      const res = await apiFetch<{ token: string; user: PublicUser }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          username: regUsername,
          fullName: regFullName,
          email: regEmail,
          password: regPassword,
          referralCode: regRefCode || undefined,
        }),
      });
      setUserToken(res.token);
      onUserAuth(res.user);
      onRefreshBootstrap();
      onNavigate('/dashboard');
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setAuthBusy(false);
    }
  }

  const navItems: Array<{ label: string; route: PublicPageRoute; path: string }> = [
    { label: 'Home', route: 'home', path: '/' },
    { label: 'About', route: 'about', path: '/about' },
    { label: 'FAQ', route: 'faq', path: '/faq' },
    { label: 'API', route: 'api-docs', path: '/api-docs' },
    { label: 'Contact', route: 'contact', path: '/contact' },
  ];

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <div className="min-h-screen flex flex-col bg-[#030508] text-slate-100 nsg-grid-bg">
      {settings.announcementBanner ? (
        <div className="bg-[#00FF55]/10 border-b border-[#00FF55]/25 px-4 py-2 text-center text-xs font-medium text-[#d9ffe5]">
          {settings.announcementBanner}
        </div>
      ) : null}

      {/* Top Bar Contract: Brand — 5 concise links — 1 primary CTA */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#030508]/88 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00FF55]/60 rounded-lg"
            aria-label={`${settings.siteName} home`}
          >
            <BrandLogo siteName={settings.siteName} />
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300" aria-label="Primary navigation">
            {navItems.map((item) => (
              <button
                key={item.path}
                type="button"
                onClick={() => onNavigate(item.path)}
                className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-[#00FF55] ${
                  route === item.route ? 'text-[#00FF55]' : 'text-slate-300'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="hidden md:flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate(user ? '/dashboard' : '/login')}
              className="px-4 py-2 rounded-xl text-xs font-bold nsg-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
            >
              {user ? 'Open Dashboard' : 'Login / Register'}
            </button>
          </div>

          <button
            type="button"
            className="md:hidden w-10 h-10 rounded-lg border border-white/15 flex items-center justify-center text-slate-200 cursor-pointer"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {mobileMenuOpen ? (
          <div className="md:hidden border-t border-white/10 bg-[#050a07] px-4 py-4 space-y-2">
            {navItems.map((item) => (
              <button
                key={item.path}
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onNavigate(item.path);
                }}
                className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-slate-200 hover:bg-white/5 hover:text-[#00FF55]"
              >
                {item.label}
              </button>
            ))}
            <div className="pt-2 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onNavigate(user ? '/dashboard' : '/login');
                }}
                className="w-full py-2.5 rounded-xl text-sm nsg-btn-primary"
              >
                {user ? 'Open Dashboard' : 'Login'}
              </button>
              {!user ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onNavigate('/register');
                  }}
                  className={`${BTN_SECONDARY_CLS} w-full py-2.5`}
                >
                  Create Account
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </header>

      <main className="flex-1">
        {route === 'home' ? (
          <>
            {/* Hero Section */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-12 pb-10 lg:pt-16 lg:pb-14">
              {settings.maintenanceMode ? (
                <div className="mb-6">
                  <NoticeBanner type="info" message="Maintenance mode is active. Public link shortening is temporarily paused." />
                </div>
              ) : null}
              <div className="grid lg:grid-cols-12 gap-10 items-center">
                <div className="lg:col-span-7 space-y-6">
                  <p className="text-xs font-semibold tracking-wider text-[#00FF55]">
                    {settings.tagline} · Built for creators and web publishers
                  </p>
                  <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-white leading-[1.08] [text-wrap:balance]">
                    Shorten Your Links,{' '}
                    <span className="text-[#00FF55] nsg-glow-text">Earn Money</span>
                  </h1>
                  <p className="text-base sm:text-lg text-slate-300 max-w-2xl leading-relaxed">
                    {settings.description} Track verified clicks in real time, convert links in bulk, and withdraw earnings in BDT or USD.
                  </p>

                  {/* Shortener Box */}
                  <form onSubmit={handleShorten} className="nsg-glass rounded-2xl p-4 sm:p-5 space-y-3 max-w-2xl">
                    <div className="flex flex-col sm:flex-row gap-3">
                      <div className="relative flex-1">
                        <label htmlFor="hero-long-url" className="sr-only">Paste your long URL</label>
                        <Link2 className="w-4 h-4 text-[#00FF55] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="hero-long-url"
                          type="text"
                          value={longUrl}
                          onChange={(e) => setLongUrl(e.target.value)}
                          placeholder="Paste your long URL here..."
                          className={`${INPUT_CLS} pl-10`}
                          required
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={shortening}
                        className="nsg-btn-primary px-6 py-2.5 rounded-xl text-sm inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {shortening ? 'Shortening...' : 'Shorten URL'}
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-400">
                      <div className="flex items-center gap-2 flex-1 max-w-xs">
                        <label htmlFor="hero-alias" className="whitespace-nowrap">Alias:</label>
                        <input
                          id="hero-alias"
                          type="text"
                          value={customAlias}
                          onChange={(e) => setCustomAlias(e.target.value)}
                          placeholder="optional custom alias"
                          className="w-full bg-transparent border-b border-white/15 py-1 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-[#00FF55]"
                        />
                      </div>
                      <span>Safe http/https validation · Instant QR codes</span>
                    </div>

                    {shortenErr ? <NoticeBanner type="error" message={shortenErr} /> : null}

                    {createdLink ? (
                      <div className="pt-3 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs text-slate-400">Short link created</p>
                          <p className="font-mono text-sm text-[#00FF55] truncate">{`${origin}/r/${createdLink.alias}`}</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <CopyButton text={`${origin}/r/${createdLink.alias}`} label="Copy" />
                          <button
                            type="button"
                            onClick={() => setQrAlias(createdLink.alias)}
                            className={BTN_SECONDARY_CLS}
                            aria-label={`Show QR code for ${createdLink.alias}`}
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            QR
                          </button>
                          <button
                            type="button"
                            onClick={() => onNavigate(`/r/${createdLink.alias}`)}
                            className={BTN_SECONDARY_CLS}
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Open
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </form>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => onNavigate(user ? '/dashboard' : '/register')}
                      className="nsg-btn-primary px-5 py-2.5 rounded-xl text-sm cursor-pointer whitespace-nowrap"
                    >
                      {user ? 'Go to Dashboard' : 'Create Free Account'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('/login')}
                      className={`${BTN_SECONDARY_CLS} px-5 py-2.5 text-sm`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('/admin')}
                      className="hidden sm:inline-block text-xs font-medium text-slate-400 hover:text-[#00FF55] underline underline-offset-4 cursor-pointer ml-1"
                    >
                      Admin Panel
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-5 flex justify-center">
                  <EmeraldGlobe />
                </div>
              </div>

              {/* Full-width 4-column live KPI strip */}
              <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard label="Registered Users" value={formatCompact(stats.totalUsers)} sublabel="Shared database count" icon={<Users className="w-5 h-5" />} />
                <StatCard label="Short Links" value={formatCompact(stats.totalLinks)} sublabel="Active & tracked" icon={<Link2 className="w-5 h-5" />} />
                <StatCard label="Total Clicks" value={formatCompact(stats.totalClicks)} sublabel="Verified analytics" icon={<BarChart3 className="w-5 h-5" />} />
                <StatCard label="Earnings Recorded" value={formatMoney(stats.totalEarningsUsd, 'USD')} sublabel={`≈ ${formatMoney(stats.totalEarningsBdt, 'BDT')}`} icon={<Wallet className="w-5 h-5" />} />
              </div>
            </section>

            {/* Powerful Features */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
              <div className="mb-8">
                <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">Everything you need to monetize links</h2>
                <p className="mt-2 text-sm text-slate-400 max-w-2xl">
                  Built inside one integrated platform connecting the user dashboard, redirect monetization engine, and full administrator control center.
                </p>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {[
                  { icon: <Link2 className="w-5 h-5" />, title: '01. Smart URL Shortener', desc: 'Custom aliases, expiration dates, instant QR codes, ownership protection, and safe URL validation.' },
                  { icon: <Layers className="w-5 h-5" />, title: '02. Mass URL Shrinker', desc: `Convert up to ${settings.massShrinkerMaxUrls} URLs per request with duplicate detection and batch copy.` },
                  { icon: <Code2 className="w-5 h-5" />, title: '03. Developer API', desc: 'Scoped Bearer API tokens, daily limits, live logs, and copy-ready PHP & JavaScript examples.' },
                  { icon: <Users className="w-5 h-5" />, title: '04. Referral Program', desc: `Invite publishers and earn ${settings.referralCommissionPercent}% configurable commission on eligible earnings.` },
                  { icon: <BarChart3 className="w-5 h-5" />, title: '05. Click Analytics', desc: 'Track daily trends, country distribution, devices, browsers, operating systems, and suspicious hits.' },
                  { icon: <ShieldCheck className="w-5 h-5" />, title: '06. Wallet & Withdrawals', desc: 'Dual USD & BDT wallet ledger with bKash, Nagad, Rocket, and Bank Transfer payout requests.' },
                ].map((f) => (
                  <div key={f.title} className="nsg-glass rounded-xl p-6 space-y-3 hover:border-[#00FF55]/35 transition-colors">
                    <div className="w-10 h-10 rounded-lg bg-[#00FF55]/10 border border-[#00FF55]/25 text-[#00FF55] flex items-center justify-center">
                      {f.icon}
                    </div>
                    <h3 className="text-base font-bold text-white">{f.title}</h3>
                    <p className="text-sm text-slate-400 leading-relaxed">{f.desc}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* How It Works & Live CPM Rates */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12 grid lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-6 nsg-glass rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6">
                <div>
                  <h2 className="text-2xl font-bold text-white">How It Works</h2>
                  <p className="mt-1.5 text-sm text-slate-400">Three straightforward steps from long URL to verified payout.</p>
                </div>
                <ol className="space-y-5">
                  {[
                    ['Create Your Account & Shorten', 'Register in seconds, shorten single or bulk URLs, and customize aliases or expiration dates.'],
                    ['Share Across Channels', 'Post links on YouTube, Telegram, blogs, or social media. Visitors pass through policy-safe verification steps.'],
                    ['Track & Withdraw Earnings', 'Monitor valid vs. invalid clicks in real time and withdraw via bKash, Nagad, Rocket, or Bank Transfer.'],
                  ].map(([title, desc], idx) => (
                    <li key={title} className="flex items-start gap-4">
                      <span className="w-8 h-8 rounded-lg bg-[#00FF55]/15 border border-[#00FF55]/30 text-[#00FF55] font-mono text-sm font-bold flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <div>
                        <p className="text-sm font-bold text-white">{title}</p>
                        <p className="mt-0.5 text-sm text-slate-400">{desc}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="lg:col-span-6 nsg-glass rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6">
                <div>
                  <h2 className="text-2xl font-bold text-white">Live Publisher CPM Rates</h2>
                  <p className="mt-1.5 text-sm text-slate-400">
                    Rates per 1,000 eligible unique visits. Editable directly in Admin → CPM &amp; Earnings.
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-white/10 text-left text-xs text-slate-400">
                        <th className="py-2.5 pr-4 font-medium">Region</th>
                        <th className="py-2.5 px-4 font-medium text-right">USD / 1K</th>
                        <th className="py-2.5 pl-4 font-medium text-right">BDT / 1K</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5 tabular-nums">
                      {[
                        ['United States', earningRates.usCpmUsd],
                        ['India', earningRates.inCpmUsd],
                        ['Bangladesh', earningRates.bdCpmUsd],
                        ['Other Countries', earningRates.otherCpmUsd],
                      ].map(([country, usd]) => (
                        <tr key={String(country)} className="hover:bg-white/[0.02]">
                          <td className="py-3 pr-4 font-medium text-white">{country}</td>
                          <td className="py-3 px-4 text-right font-mono text-[#00FF55]">{formatMoney(Number(usd), 'USD')}</td>
                          <td className="py-3 pl-4 text-right font-mono text-slate-300">{formatMoney(Number(usd) * earningRates.bdtPerUsd, 'BDT')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-xs text-slate-500">
                  Only verified, non-duplicate clicks generate earnings. Daily earning caps apply to protect platform integrity.
                </p>
              </div>
            </section>

            {/* FAQ Preview */}
            <section className="max-w-4xl mx-auto px-4 sm:px-6 py-12">
              <h2 className="text-2xl font-bold text-white text-center mb-6">Frequently Asked Questions</h2>
              <div className="space-y-3">
                {FAQ_ITEMS.map((item, idx) => {
                  const open = openFaq === idx;
                  return (
                    <div key={item.q} className="nsg-glass rounded-xl overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setOpenFaq(open ? null : idx)}
                        className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left cursor-pointer"
                        aria-expanded={open}
                      >
                        <span className="text-sm font-semibold text-white">{item.q}</span>
                        <ChevronDown className={`w-4 h-4 text-[#00FF55] shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
                      </button>
                      {open ? <p className="px-5 pb-4 text-sm text-slate-400 leading-relaxed">{item.a}</p> : null}
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        ) : null}

        {route === 'login' ? (
          <section className="max-w-md mx-auto px-4 py-16">
            <div className="nsg-glass rounded-2xl p-6 sm:p-8 space-y-5">
              <div>
                <h1 className="text-2xl font-bold text-white">Welcome back</h1>
                <p className="mt-1 text-sm text-slate-400">Sign in to your {settings.siteName} user account.</p>
              </div>
              {authErr ? <NoticeBanner type="error" message={authErr} /> : null}
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label htmlFor="login-id" className="block text-xs font-medium text-slate-300 mb-1.5">Username or Email</label>
                  <input id="login-id" className={INPUT_CLS} value={identifier} onChange={(e) => setIdentifier(e.target.value)} required autoComplete="username" />
                </div>
                <div>
                  <label htmlFor="login-pw" className="block text-xs font-medium text-slate-300 mb-1.5">Password</label>
                  <input id="login-pw" type="password" className={INPUT_CLS} value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
                </div>
                <button type="submit" disabled={authBusy} className="w-full py-2.5 rounded-xl text-sm nsg-btn-primary cursor-pointer">
                  {authBusy ? 'Signing in...' : 'Sign In'}
                </button>
              </form>
              <div className="text-xs text-slate-400 flex items-center justify-between pt-2 border-t border-white/10">
                <button type="button" onClick={() => onNavigate('/register')} className="hover:text-[#00FF55] cursor-pointer">
                  Need an account? Register
                </button>
                <button type="button" onClick={() => onNavigate('/admin')} className="hover:text-[#00FF55] cursor-pointer">
                  Admin Login
                </button>
              </div>
            </div>
          </section>
        ) : null}

        {route === 'register' ? (
          <section className="max-w-md mx-auto px-4 py-14">
            <div className="nsg-glass rounded-2xl p-6 sm:p-8 space-y-5">
              <div>
                <h1 className="text-2xl font-bold text-white">Create account</h1>
                <p className="mt-1 text-sm text-slate-400">Start shortening links and earning in USD &amp; BDT.</p>
              </div>
              {!settings.registrationEnabled ? (
                <NoticeBanner type="info" message="New user registrations are currently disabled by the administrator." />
              ) : null}
              {authErr ? <NoticeBanner type="error" message={authErr} /> : null}
              <form onSubmit={handleRegister} className="space-y-3.5">
                <div>
                  <label htmlFor="reg-name" className="block text-xs font-medium text-slate-300 mb-1">Full Name</label>
                  <input id="reg-name" className={INPUT_CLS} value={regFullName} onChange={(e) => setRegFullName(e.target.value)} required />
                </div>
                <div>
                  <label htmlFor="reg-user" className="block text-xs font-medium text-slate-300 mb-1">Username</label>
                  <input id="reg-user" className={INPUT_CLS} value={regUsername} onChange={(e) => setRegUsername(e.target.value)} placeholder="lowercase letters, numbers, _" required />
                </div>
                <div>
                  <label htmlFor="reg-email" className="block text-xs font-medium text-slate-300 mb-1">Email</label>
                  <input id="reg-email" type="email" className={INPUT_CLS} value={regEmail} onChange={(e) => setRegEmail(e.target.value)} required />
                </div>
                <div>
                  <label htmlFor="reg-pw" className="block text-xs font-medium text-slate-300 mb-1">Password (min 8 characters)</label>
                  <input id="reg-pw" type="password" minLength={8} className={INPUT_CLS} value={regPassword} onChange={(e) => setRegPassword(e.target.value)} required />
                </div>
                <div>
                  <label htmlFor="reg-ref" className="block text-xs font-medium text-slate-300 mb-1">Referral Code (optional)</label>
                  <input id="reg-ref" className={INPUT_CLS} value={regRefCode} onChange={(e) => setRegRefCode(e.target.value.toUpperCase())} placeholder="e.g. NSGRAHIM" />
                </div>
                <button type="submit" disabled={authBusy || !settings.registrationEnabled} className="w-full py-2.5 rounded-xl text-sm nsg-btn-primary cursor-pointer">
                  {authBusy ? 'Creating account...' : 'Register Account'}
                </button>
              </form>
              <p className="text-xs text-slate-400 text-center pt-2 border-t border-white/10">
                Already have an account?{' '}
                <button type="button" onClick={() => onNavigate('/login')} className="text-[#00FF55] hover:underline cursor-pointer">
                  Sign in
                </button>
              </p>
            </div>
          </section>
        ) : null}

        {route === 'about' ? (
          <section className="max-w-4xl mx-auto px-4 sm:px-6 py-14 space-y-6">
            <h1 className="text-3xl font-bold text-white">About {settings.siteName}</h1>
            <div className="nsg-glass rounded-2xl p-6 sm:p-8 space-y-4 text-sm text-slate-300 leading-relaxed">
              <p>{settings.description}</p>
              <p>
                Unlike fragmented shortener scripts, {settings.siteName} unifies the public landing site, creator dashboard, multi-step redirect engine, wallet ledger, Developer API, support ticketing, and role-based Admin Control Center inside one coherent system sharing a single database.
              </p>
              <p>
                Developed by <span className="text-[#00FF55] font-semibold">{settings.developerCredit}</span> with portability in mind — run the full live web platform or export the InfinityFree-compatible PHP 8 + MySQL installation package straight from the Admin Panel.
              </p>
            </div>
          </section>
        ) : null}

        {route === 'faq' ? (
          <section className="max-w-4xl mx-auto px-4 sm:px-6 py-14 space-y-6">
            <h1 className="text-3xl font-bold text-white">Frequently Asked Questions</h1>
            <div className="space-y-3">
              {FAQ_ITEMS.map((item, idx) => {
                const open = openFaq === idx;
                return (
                  <div key={item.q} className="nsg-glass rounded-xl">
                    <button
                      type="button"
                      onClick={() => setOpenFaq(open ? null : idx)}
                      className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left cursor-pointer"
                      aria-expanded={open}
                    >
                      <span className="text-sm font-semibold text-white">{item.q}</span>
                      <ChevronDown className={`w-4 h-4 text-[#00FF55] shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
                    </button>
                    {open ? <p className="px-5 pb-4 text-sm text-slate-400">{item.a}</p> : null}
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        {route === 'api-docs' ? (
          <section className="max-w-4xl mx-auto px-4 sm:px-6 py-14 space-y-6">
            <h1 className="text-3xl font-bold text-white">Developer API Documentation</h1>
            <div className="nsg-glass rounded-2xl p-6 space-y-4 text-sm text-slate-300">
              <p>Endpoint: <code className="font-mono text-[#00FF55]">POST /api/v1/shorten</code></p>
              <p>Authenticate requests with <code className="font-mono text-slate-100">Authorization: Bearer YOUR_API_TOKEN</code> generated inside User Dashboard → Developer API.</p>
              <pre className="p-4 rounded-xl bg-[#030508] border border-white/10 font-mono text-xs text-[#d9ffe5] overflow-x-auto">{`curl -X POST ${origin}/api/v1/shorten \\
  -H "Authorization: Bearer nsg_your_token_here" \\
  -H "Content-Type: application/json" \\
  -d '{"url":"https://example.com/article","alias":"my-deal"}'`}</pre>
              <pre className="p-4 rounded-xl bg-[#030508] border border-white/10 font-mono text-xs text-slate-200 overflow-x-auto">{`// JSON Response (201 Created)
{
  "status": "ok",
  "alias": "my-deal",
  "short_url": "${origin}/r/my-deal",
  "original_url": "https://example.com/article"
}`}</pre>
              <p className="text-xs text-amber-300">
                InfinityFree Notice: Free shared hosting may restrict external automated API requests with browser challenges. The API architecture is portable to standard VPS or premium PHP hosting.
              </p>
            </div>
          </section>
        ) : null}

        {route === 'contact' ? (
          <section className="max-w-2xl mx-auto px-4 sm:px-6 py-14 space-y-6">
            <div>
              <h1 className="text-3xl font-bold text-white">Contact Us</h1>
              <p className="mt-1 text-sm text-slate-400">Questions about payouts, API limits, or hosting? Send a note to {settings.contactEmail}.</p>
            </div>
            {contactStatus ? <NoticeBanner type={contactStatus.type} message={contactStatus.text} /> : null}
            <form onSubmit={handleContact} className="nsg-glass rounded-2xl p-6 space-y-4">
              <div>
                <label htmlFor="c-name" className="block text-xs font-medium text-slate-300 mb-1">Your Name</label>
                <input id="c-name" className={INPUT_CLS} value={contactName} onChange={(e) => setContactName(e.target.value)} required />
              </div>
              <div>
                <label htmlFor="c-email" className="block text-xs font-medium text-slate-300 mb-1">Email Address</label>
                <input id="c-email" type="email" className={INPUT_CLS} value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} required />
              </div>
              <div>
                <label htmlFor="c-msg" className="block text-xs font-medium text-slate-300 mb-1">Message</label>
                <textarea id="c-msg" rows={4} className={INPUT_CLS} value={contactMsg} onChange={(e) => setContactMsg(e.target.value)} required />
              </div>
              <button type="submit" disabled={contactBusy} className="nsg-btn-primary px-6 py-2.5 rounded-xl text-sm cursor-pointer">
                {contactBusy ? 'Sending...' : 'Send Message'}
              </button>
            </form>
          </section>
        ) : null}

        {route === 'privacy' || route === 'terms' ? (
          <section className="max-w-4xl mx-auto px-4 sm:px-6 py-14 space-y-6">
            <h1 className="text-3xl font-bold text-white">{route === 'privacy' ? 'Privacy Policy' : 'Terms and Conditions'}</h1>
            <div className="nsg-glass rounded-2xl p-6 sm:p-8 space-y-4 text-sm text-slate-300 leading-relaxed">
              {route === 'privacy' ? (
                <>
                  <p>{settings.siteName} collects only the information required to operate short links, approximate click analytics (country category, device, browser, OS, referrer), and manual payout requests.</p>
                  <p>IP addresses are hashed before analytics storage to reduce exposure of personal identifiers. Passwords and API tokens are stored strictly as cryptographic hashes.</p>
                  <p>Contact {settings.contactEmail} for data retention or account removal inquiries.</p>
                </>
              ) : (
                <>
                  <p>Users may only shorten safe, lawful http:// or https:// destinations. Phishing, malware, misleading redirects, forced ad clicks, and automated refresh abuse result in account suspension, blocking, or permanent ban.</p>
                  <p>Earnings apply exclusively to eligible, verified unique visits under the configured CPM rules and daily caps. Withdrawals are reviewed and processed manually by administrators.</p>
                </>
              )}
            </div>
          </section>
        ) : null}
      </main>

      {/* Footer */}
      <footer className="border-t border-white/10 bg-[#030508]/95 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <BrandLogo siteName={settings.siteName} size="sm" />
            <p className="text-xs text-slate-400">
              {settings.tagline} · Developed by <span className="text-[#00FF55] font-semibold">{settings.developerCredit}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-400">
            <button type="button" onClick={() => onNavigate('/about')} className="hover:text-[#00FF55] cursor-pointer">About</button>
            <button type="button" onClick={() => onNavigate('/faq')} className="hover:text-[#00FF55] cursor-pointer">FAQ</button>
            <button type="button" onClick={() => onNavigate('/api-docs')} className="hover:text-[#00FF55] cursor-pointer">API Docs</button>
            <button type="button" onClick={() => onNavigate('/privacy')} className="hover:text-[#00FF55] cursor-pointer">Privacy</button>
            <button type="button" onClick={() => onNavigate('/terms')} className="hover:text-[#00FF55] cursor-pointer">Terms</button>
            <button type="button" onClick={() => onNavigate('/contact')} className="hover:text-[#00FF55] cursor-pointer">Contact</button>
            <button type="button" onClick={() => onNavigate('/admin')} className="hover:text-[#00FF55] cursor-pointer">Admin Panel</button>
          </div>
        </div>
      </footer>

      <QrModal alias={qrAlias} onClose={() => setQrAlias(null)} />
    </div>
  );
}

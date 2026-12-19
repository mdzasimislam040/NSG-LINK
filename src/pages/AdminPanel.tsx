import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BarChart3,
  Bell,
  Code2,
  Download,
  ExternalLink,
  FileText,
  Headphones,
  LayoutDashboard,
  Link2,
  LogOut,
  Megaphone,
  Menu,
  Settings,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Users,
  Wallet as WalletIcon,
  X,
} from 'lucide-react';
import { apiFetch, downloadAdminPhpZip, setAdminToken } from '../lib/api';
import { formatMoney } from '../lib/domain';
import type {
  ActivityLog,
  AdminRole,
  AdminUser,
  AdSettings,
  ApiLogRecord,
  ApiTokenRecord,
  ClickRecord,
  Currency,
  EarningRates,
  LoginLog,
  NotificationItem,
  PublicUser,
  ReferralRecord,
  ShortLink,
  SiteSettings,
  SupportTicket,
  TransactionRecord,
  UserStatus,
  Wallet,
  WithdrawalMethod,
  WithdrawalRecord,
} from '../lib/types';
import {
  BrandLogo,
  BTN_DANGER_CLS,
  BTN_SECONDARY_CLS,
  EmptyState,
  INPUT_CLS,
  Modal,
  NoticeBanner,
  StatCard,
  StatusText,
} from '../components/ui';

type AdminTab =
  | 'dashboard'
  | 'users'
  | 'links'
  | 'clicks'
  | 'finance'
  | 'withdrawals'
  | 'cpm'
  | 'ads'
  | 'api'
  | 'referrals'
  | 'tickets'
  | 'notifications'
  | 'settings'
  | 'admins'
  | 'logs';

const PIE_COLORS = ['#00FF55', '#00CC66', '#22D3EE', '#FBBF24', '#64748B'];

interface AdminUserRow extends PublicUser {
  linksCount: number;
  clicksCount: number;
  availableUsd: number;
  availableBdt: number;
  totalEarnedUsd: number;
}

export function AdminPanel({
  siteName,
  onNavigate,
  onRefreshBootstrap,
}: {
  siteName: string;
  onNavigate: (path: string) => void;
  onRefreshBootstrap: () => void;
}) {
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [setupRequired, setSetupRequired] = useState<boolean | null>(null);
  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  // Auth forms
  const [authUser, setAuthUser] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPass, setAuthPass] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authErr, setAuthErr] = useState('');

  // Dashboard
  const [dash, setDash] = useState<{
    stats: {
      users: { total: number; active: number; banned: number; blocked: number; suspended: number };
      totalLinks: number;
      activeLinks: number;
      totalClicks: number;
      validClicks: number;
      invalidClicks: number;
      totalEarningsUsd: number;
      pendingEarningsUsd: number;
      totalWithdrawalsUsd: number;
      pendingWithdrawals: number;
      estimatedRevenueUsd: number;
    };
    clicksSeries: Array<{ label: string; clicks: number; valid: number; invalid: number }>;
    countries: Array<{ name: string; count: number; percentage: number }>;
    recentUsers: PublicUser[];
    recentWithdrawals: WithdrawalRecord[];
    recentActivities: ActivityLog[];
    suspiciousLinks: ShortLink[];
  } | null>(null);

  // Users
  const [usersData, setUsersData] = useState<{
    counts: { total: number; active: number; banned: number; blocked: number; suspended: number };
    users: AdminUserRow[];
  } | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState('all');
  const [balModal, setBalModal] = useState<AdminUserRow | null>(null);
  const [balMode, setBalMode] = useState<'add' | 'deduct'>('add');
  const [balCurr, setBalCurr] = useState<Currency>('USD');
  const [balAmt, setBalAmt] = useState('');
  const [balNote, setBalNote] = useState('');
  const [statusModal, setStatusModal] = useState<{ user: AdminUserRow; status: UserStatus } | null>(null);
  const [statusReason, setStatusReason] = useState('');

  // Links & Clicks
  const [linksList, setLinksList] = useState<ShortLink[]>([]);
  const [linkQuery, setLinkQuery] = useState('');
  const [linkFilter, setLinkFilter] = useState('all');
  const [clicksData, setClicksData] = useState<{
    totals: { total: number; valid: number; invalid: number };
    countries: Array<{ name: string; count: number; percentage: number }>;
    devices: Array<{ name: string; count: number; percentage: number }>;
    browsers: Array<{ name: string; count: number; percentage: number }>;
    clicks: ClickRecord[];
  } | null>(null);
  const [clickFilter, setClickFilter] = useState('all');

  // Finance & Withdrawals
  const [financeData, setFinanceData] = useState<{
    wallets: Array<Wallet & { username: string; status: string }>;
    transactions: TransactionRecord[];
  } | null>(null);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRecord[]>([]);
  const [wdFilter, setWdFilter] = useState('all');
  const [wdActionModal, setWdActionModal] = useState<{ wd: WithdrawalRecord; next: 'approved' | 'rejected' | 'paid' } | null>(null);
  const [wdRef, setWdRef] = useState('');
  const [wdNote, setWdNote] = useState('');

  // CPM, Ads, API, Referrals
  const [rates, setRates] = useState<EarningRates | null>(null);
  const [adCfg, setAdCfg] = useState<AdSettings | null>(null);
  const [apiOverview, setApiOverview] = useState<{ apiEnabled: boolean; apiDailyLimit: number; tokens: ApiTokenRecord[]; logs: ApiLogRecord[] } | null>(null);
  const [refOverview, setRefOverview] = useState<{ enabled: boolean; commissionPercent: number; referrals: ReferralRecord[] } | null>(null);

  // Tickets & Notifications
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [ticketReplies, setTicketReplies] = useState<Record<number, string>>({});
  const [notifData, setNotifData] = useState<{ notifications: NotificationItem[]; users: Array<{ id: number; username: string }> } | null>(null);
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMsg, setNotifMsg] = useState('');
  const [notifTarget, setNotifTarget] = useState('');

  // Settings, Admins, Logs
  const [siteCfg, setSiteCfg] = useState<SiteSettings | null>(null);
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState('587');
  const [smtpEnc, setSmtpEnc] = useState<'none' | 'tls' | 'ssl'>('tls');
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpSenderName, setSmtpSenderName] = useState('NSG LINK');
  const [smtpSenderEmail, setSmtpSenderEmail] = useState('');
  const [adminsList, setAdminsList] = useState<AdminUser[]>([]);
  const [newAdmUser, setNewAdmUser] = useState('');
  const [newAdmEmail, setNewAdmEmail] = useState('');
  const [newAdmPass, setNewAdmPass] = useState('');
  const [newAdmRole, setNewAdmRole] = useState<AdminRole>('support_admin');
  const [logsData, setLogsData] = useState<{ activityLogs: ActivityLog[]; loginLogs: LoginLog[] } | null>(null);

  const flash = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    setNotice({ type, message });
  }, []);

  useEffect(() => {
    apiFetch<{ setupRequired: boolean }>('/api/admin/setup-status')
      .then((res) => setSetupRequired(res.setupRequired))
      .catch(() => setSetupRequired(false));
  }, []);

  const loadTab = useCallback(async (target: AdminTab) => {
    if (!admin) return;
    try {
      if (target === 'dashboard') {
        const res = await apiFetch<NonNullable<typeof dash>>('/api/admin/dashboard', { auth: 'admin' });
        setDash(res);
      } else if (target === 'users') {
        const res = await apiFetch<NonNullable<typeof usersData>>(
          `/api/admin/users?q=${encodeURIComponent(userSearch)}&status=${encodeURIComponent(userFilter)}`,
          { auth: 'admin' }
        );
        setUsersData(res);
      } else if (target === 'links') {
        const res = await apiFetch<{ links: ShortLink[] }>(
          `/api/admin/links?q=${encodeURIComponent(linkQuery)}&filter=${encodeURIComponent(linkFilter)}`,
          { auth: 'admin' }
        );
        setLinksList(res.links);
      } else if (target === 'clicks') {
        const res = await apiFetch<NonNullable<typeof clicksData>>(
          `/api/admin/clicks?filter=${encodeURIComponent(clickFilter)}`,
          { auth: 'admin' }
        );
        setClicksData(res);
      } else if (target === 'finance') {
        const res = await apiFetch<NonNullable<typeof financeData>>('/api/admin/finance', { auth: 'admin' });
        setFinanceData(res);
      } else if (target === 'withdrawals') {
        const res = await apiFetch<{ withdrawals: WithdrawalRecord[] }>(
          `/api/admin/withdrawals?status=${encodeURIComponent(wdFilter)}`,
          { auth: 'admin' }
        );
        setWithdrawals(res.withdrawals);
      } else if (target === 'cpm') {
        const res = await apiFetch<{ earningRates: EarningRates }>('/api/admin/earning-rates', { auth: 'admin' });
        setRates(res.earningRates);
      } else if (target === 'ads') {
        const res = await apiFetch<{ adSettings: AdSettings }>('/api/admin/ads', { auth: 'admin' });
        setAdCfg(res.adSettings);
      } else if (target === 'api') {
        const res = await apiFetch<NonNullable<typeof apiOverview>>('/api/admin/api-overview', { auth: 'admin' });
        setApiOverview(res);
      } else if (target === 'referrals') {
        const res = await apiFetch<NonNullable<typeof refOverview>>('/api/admin/referrals', { auth: 'admin' });
        setRefOverview(res);
      } else if (target === 'tickets') {
        const res = await apiFetch<{ tickets: SupportTicket[] }>('/api/admin/tickets', { auth: 'admin' });
        setTickets(res.tickets);
      } else if (target === 'notifications') {
        const res = await apiFetch<NonNullable<typeof notifData>>('/api/admin/notifications', { auth: 'admin' });
        setNotifData(res);
      } else if (target === 'settings') {
        const res = await apiFetch<{ settings: SiteSettings }>('/api/admin/settings', { auth: 'admin' });
        setSiteCfg(res.settings);
        setSmtpHost(res.settings.smtp.host);
        setSmtpPort(String(res.settings.smtp.port));
        setSmtpEnc(res.settings.smtp.encryption);
        setSmtpUser(res.settings.smtp.username);
        setSmtpSenderName(res.settings.smtp.senderName);
        setSmtpSenderEmail(res.settings.smtp.senderEmail);
      } else if (target === 'admins') {
        const res = await apiFetch<{ admins: AdminUser[] }>('/api/admin/admins', { auth: 'admin' });
        setAdminsList(res.admins);
      } else if (target === 'logs') {
        const res = await apiFetch<NonNullable<typeof logsData>>('/api/admin/logs', { auth: 'admin' });
        setLogsData(res);
      }
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Unable to load admin section.');
    }
  }, [admin, userSearch, userFilter, linkQuery, linkFilter, clickFilter, wdFilter, flash]);

  useEffect(() => {
    loadTab(tab);
  }, [tab, loadTab]);

  async function handleClaimSetup(e: FormEvent) {
    e.preventDefault();
    setAuthErr('');
    setAuthBusy(true);
    try {
      const res = await apiFetch<{ token: string; admin: AdminUser }>('/api/admin/claim-setup', {
        method: 'POST',
        body: JSON.stringify({ username: authUser, email: authEmail, password: authPass }),
      });
      setAdminToken(res.token);
      setAdmin(res.admin);
      setSetupRequired(false);
      onRefreshBootstrap();
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : 'Setup failed.');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleAdminLogin(e: FormEvent) {
    e.preventDefault();
    setAuthErr('');
    setAuthBusy(true);
    try {
      const res = await apiFetch<{ token: string; admin: AdminUser }>('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: authUser, password: authPass }),
      });
      setAdminToken(res.token);
      setAdmin(res.admin);
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleDownloadPhp() {
    try {
      await downloadAdminPhpZip();
      flash('success', 'Downloaded InfinityFree PHP 8 + MySQL package (nsg-link-infinityfree-php.zip).');
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'ZIP download failed.');
    }
  }

  if (!admin) {
    return (
      <div className="min-h-screen bg-[#030508] text-slate-100 nsg-grid-bg flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md nsg-glass rounded-2xl p-6 sm:p-8 space-y-5">
          <div className="flex items-center justify-between">
            <BrandLogo siteName={siteName} size="sm" />
            <button type="button" onClick={() => onNavigate('/')} className="text-xs text-slate-400 hover:text-[#00FF55] cursor-pointer">
              Back to Site
            </button>
          </div>
          {setupRequired ? (
            <>
              <div>
                <h1 className="text-2xl font-bold text-white">First-Run Super Admin Setup</h1>
                <p className="mt-1 text-sm text-slate-400">
                  No Super Admin account has been configured yet. Create your credentials to lock this setup permanently.
                </p>
              </div>
              {authErr ? <NoticeBanner type="error" message={authErr} /> : null}
              <form onSubmit={handleClaimSetup} className="space-y-4">
                <div>
                  <label htmlFor="adm-s-user" className="block text-xs text-slate-300 mb-1">Super Admin Username</label>
                  <input id="adm-s-user" className={INPUT_CLS} value={authUser} onChange={(e) => setAuthUser(e.target.value)} placeholder="e.g. superadmin" required />
                </div>
                <div>
                  <label htmlFor="adm-s-email" className="block text-xs text-slate-300 mb-1">Email Address</label>
                  <input id="adm-s-email" type="email" className={INPUT_CLS} value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} placeholder="admin@nsglink.example" required />
                </div>
                <div>
                  <label htmlFor="adm-s-pass" className="block text-xs text-slate-300 mb-1">Password (min 8 chars)</label>
                  <input id="adm-s-pass" type="password" minLength={8} className={INPUT_CLS} value={authPass} onChange={(e) => setAuthPass(e.target.value)} required />
                </div>
                <button type="submit" disabled={authBusy} className="w-full py-2.5 rounded-xl text-sm nsg-btn-primary cursor-pointer">
                  {authBusy ? 'Claiming Super Admin...' : 'Claim & Enter Admin Panel'}
                </button>
              </form>
            </>
          ) : (
            <>
              <div>
                <h1 className="text-2xl font-bold text-white">Admin Panel Sign In</h1>
                <p className="mt-1 text-sm text-slate-400">Restricted control center for authorized administrators.</p>
              </div>
              {authErr ? <NoticeBanner type="error" message={authErr} /> : null}
              <form onSubmit={handleAdminLogin} className="space-y-4">
                <div>
                  <label htmlFor="adm-user" className="block text-xs text-slate-300 mb-1">Username or Email</label>
                  <input id="adm-user" className={INPUT_CLS} value={authUser} onChange={(e) => setAuthUser(e.target.value)} required />
                </div>
                <div>
                  <label htmlFor="adm-pass" className="block text-xs text-slate-300 mb-1">Password / Passcode</label>
                  <input id="adm-pass" type="password" className={INPUT_CLS} value={authPass} onChange={(e) => setAuthPass(e.target.value)} required />
                </div>
                <button type="submit" disabled={authBusy} className="w-full py-2.5 rounded-xl text-sm nsg-btn-primary cursor-pointer">
                  {authBusy ? 'Authenticating...' : 'Sign In to Admin'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'users', label: 'User Management', icon: Users },
    { id: 'links', label: 'Link Management', icon: Link2 },
    { id: 'clicks', label: 'Click Analytics', icon: BarChart3 },
    { id: 'finance', label: 'Wallet & Earnings', icon: WalletIcon },
    { id: 'withdrawals', label: 'Withdrawals', icon: ExternalLink },
    { id: 'cpm', label: 'CPM & Rates', icon: SlidersHorizontal },
    { id: 'ads', label: 'Advertisement', icon: Megaphone },
    { id: 'api', label: 'API Management', icon: Code2 },
    { id: 'referrals', label: 'Referrals', icon: Users },
    { id: 'tickets', label: 'Support Tickets', icon: Headphones },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'settings', label: 'Website Settings', icon: Settings },
    { id: 'admins', label: 'Admin Roles', icon: Shield },
    { id: 'logs', label: 'Activity Logs', icon: FileText },
  ];

  return (
    <div className="min-h-screen flex bg-[#030508] text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-white/10 bg-[#050b08] sticky top-0 h-screen">
        <div className="h-16 px-5 flex items-center border-b border-white/10">
          <button type="button" onClick={() => onNavigate('/')} className="cursor-pointer">
            <BrandLogo siteName={siteName} size="sm" />
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Admin sidebar navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setNotice(null);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#00FF55]/15 text-[#00FF55] border border-[#00FF55]/30'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </nav>
        <div className="p-4 border-t border-white/10 space-y-2.5">
          <button type="button" onClick={handleDownloadPhp} className="w-full py-2 px-3 rounded-xl text-xs font-bold nsg-btn-primary inline-flex items-center justify-center gap-2 cursor-pointer">
            <Download className="w-3.5 h-3.5" />
            InfinityFree PHP ZIP
          </button>
          <button
            type="button"
            onClick={() => {
              setAdminToken('');
              setAdmin(null);
            }}
            className={`${BTN_SECONDARY_CLS} w-full`}
          >
            <LogOut className="w-3.5 h-3.5" />
            Logout ({admin.username})
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="fixed inset-0 bg-black/75" onClick={() => setDrawerOpen(false)} />
          <div className="relative z-10 w-72 max-w-[82vw] bg-[#050b08] border-r border-white/10 flex flex-col h-full">
            <div className="h-16 px-4 flex items-center justify-between border-b border-white/10">
              <BrandLogo siteName={siteName} size="sm" />
              <button type="button" onClick={() => setDrawerOpen(false)} aria-label="Close menu" className="p-2 text-slate-300">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id);
                      setDrawerOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium ${tab === item.id ? 'bg-[#00FF55]/15 text-[#00FF55]' : 'text-slate-300'}`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      ) : null}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col pb-20 lg:pb-0">
        <header className="sticky top-0 z-20 h-16 px-4 sm:px-6 border-b border-white/10 bg-[#030508]/90 backdrop-blur-md flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button type="button" onClick={() => setDrawerOpen(true)} aria-label="Open admin menu" className="lg:hidden w-9 h-9 rounded-lg border border-white/15 flex items-center justify-center text-slate-200">
              <Menu className="w-4 h-4" />
            </button>
            <p className="text-sm font-semibold text-white truncate">
              <span className="text-slate-400 font-normal">Admin Panel / </span>
              {navItems.find((n) => n.id === tab)?.label}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button type="button" onClick={() => onNavigate('/')} className={BTN_SECONDARY_CLS}>
              View Site
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-6">
          {notice ? <NoticeBanner type={notice.type} message={notice.message} onDismiss={() => setNotice(null)} /> : null}

          {tab === 'dashboard' && dash ? (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard
                  label="Total Users"
                  value={dash.stats.users.total.toLocaleString()}
                  sublabel={`${dash.stats.users.active} active · ${dash.stats.users.banned} banned · ${dash.stats.users.blocked} blocked · ${dash.stats.users.suspended} suspended`}
                  icon={<Users className="w-5 h-5" />}
                />
                <StatCard label="Total Links" value={dash.stats.totalLinks.toLocaleString()} sublabel={`${dash.stats.activeLinks.toLocaleString()} active`} icon={<Link2 className="w-5 h-5" />} />
                <StatCard label="Total Clicks" value={dash.stats.totalClicks.toLocaleString()} sublabel={`${dash.stats.validClicks.toLocaleString()} valid · ${dash.stats.invalidClicks.toLocaleString()} invalid`} icon={<BarChart3 className="w-5 h-5" />} />
                <StatCard label="Total Earnings" value={formatMoney(dash.stats.totalEarningsUsd, 'USD')} sublabel={`Pending withdrawals: ${dash.stats.pendingWithdrawals}`} icon={<WalletIcon className="w-5 h-5" />} />
              </div>

              <div className="grid lg:grid-cols-12 gap-6">
                <div className="lg:col-span-8 nsg-glass rounded-2xl p-5 sm:p-6">
                  <h2 className="text-base font-bold text-white mb-4">Clicks Overview (7 Days)</h2>
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={dash.clicksSeries}>
                        <defs>
                          <linearGradient id="admClicksGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#00FF55" stopOpacity={0.38} />
                            <stop offset="95%" stopColor="#00FF55" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                        <XAxis dataKey="label" stroke="#94a3b8" fontSize={12} />
                        <YAxis stroke="#94a3b8" fontSize={12} />
                        <Tooltip contentStyle={{ backgroundColor: '#070d0a', border: '1px solid rgba(0,255,85,0.3)', borderRadius: 12, color: '#fff' }} />
                        <Area type="monotone" dataKey="clicks" stroke="#00FF55" strokeWidth={2.4} fill="url(#admClicksGrad)" isAnimationActive={false} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="lg:col-span-4 nsg-glass rounded-2xl p-5 sm:p-6 flex flex-col">
                  <h2 className="text-base font-bold text-white mb-3">Top Countries</h2>
                  <div className="h-44 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={dash.countries} dataKey="count" nameKey="name" innerRadius={48} outerRadius={72} stroke="none" isAnimationActive={false}>
                          {dash.countries.map((c, idx) => (
                            <Cell key={c.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip contentStyle={{ backgroundColor: '#070d0a', border: '1px solid rgba(0,255,85,0.3)', borderRadius: 10, color: '#fff' }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="space-y-1.5 mt-2 text-xs">
                    {dash.countries.map((c, idx) => (
                      <div key={c.name} className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-2 text-slate-300">
                          <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }} />
                          {c.name}
                        </span>
                        <span className="font-mono text-white tabular-nums">{c.percentage}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid lg:grid-cols-2 gap-6">
                <div className="nsg-glass rounded-2xl p-5 space-y-3">
                  <h2 className="text-base font-bold text-white">Recent Activities</h2>
                  <div className="divide-y divide-white/5 text-xs">
                    {dash.recentActivities.map((a) => (
                      <div key={a.id} className="py-2.5 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-slate-200 font-medium">{a.action} · <span className="text-[#00FF55]">{a.target}</span></p>
                          <p className="text-slate-400 truncate">{a.details}</p>
                        </div>
                        <span className="text-slate-500 whitespace-nowrap">{new Date(a.createdAt).toLocaleDateString()}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="nsg-glass rounded-2xl p-5 space-y-4">
                  <h2 className="text-base font-bold text-white">Quick Actions &amp; Alerts</h2>
                  <div className="grid grid-cols-2 gap-3">
                    <button type="button" onClick={() => setTab('users')} className={`${BTN_SECONDARY_CLS} py-3`}>Manage Users</button>
                    <button type="button" onClick={() => setTab('links')} className={`${BTN_SECONDARY_CLS} py-3`}>Manage Links</button>
                    <button type="button" onClick={() => setTab('withdrawals')} className={`${BTN_SECONDARY_CLS} py-3`}>Withdrawals ({dash.stats.pendingWithdrawals})</button>
                    <button type="button" onClick={() => setTab('settings')} className={`${BTN_SECONDARY_CLS} py-3`}>Website Settings</button>
                  </div>
                  {dash.suspiciousLinks.length > 0 ? (
                    <div className="pt-3 border-t border-white/10 text-xs text-amber-300 flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{dash.suspiciousLinks.length} suspicious link(s) flagged for review in Link Management.</span>
                    </div>
                  ) : null}
                </div>
              </div>
            </>
          ) : null}

          {tab === 'users' && usersData ? (
            <div className="space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {[
                  ['Total', usersData.counts.total, 'all'],
                  ['Active', usersData.counts.active, 'active'],
                  ['Banned', usersData.counts.banned, 'banned'],
                  ['Blocked', usersData.counts.blocked, 'blocked'],
                  ['Suspended', usersData.counts.suspended, 'suspended'],
                ].map(([label, count, f]) => (
                  <button
                    key={String(label)}
                    type="button"
                    onClick={() => setUserFilter(String(f))}
                    className={`nsg-glass rounded-xl p-4 text-left cursor-pointer transition-colors ${userFilter === f ? 'border-[#00FF55]/50' : ''}`}
                  >
                    <p className="text-xs text-slate-400">{label}</p>
                    <p className="text-2xl font-bold text-white tabular-nums">{count}</p>
                  </button>
                ))}
              </div>

              <div className="nsg-glass rounded-2xl p-5 space-y-4">
                <input className={`${INPUT_CLS} max-w-sm`} placeholder="Search username, email, or name..." value={userSearch} onChange={(e) => setUserSearch(e.target.value)} aria-label="Search users" />
                <div className="overflow-x-auto">
                  <table className="w-full text-sm tabular-nums">
                    <thead>
                      <tr className="border-b border-white/10 text-left text-xs text-slate-400">
                        <th className="py-2.5 pr-3">User</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3 text-right">Links</th>
                        <th className="py-2.5 px-3 text-right">Clicks</th>
                        <th className="py-2.5 px-3 text-right">Balance</th>
                        <th className="py-2.5 pl-3 text-right">Controls</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {usersData.users.map((u) => (
                        <tr key={u.id}>
                          <td className="py-3 pr-3">
                            <p className="font-semibold text-white">@{u.username}</p>
                            <p className="text-xs text-slate-400">{u.email}</p>
                          </td>
                          <td className="py-3 px-3"><StatusText status={u.status} /></td>
                          <td className="py-3 px-3 text-right text-slate-300">{u.linksCount}</td>
                          <td className="py-3 px-3 text-right text-slate-300">{u.clicksCount}</td>
                          <td className="py-3 px-3 text-right font-mono text-[#00FF55]">{formatMoney(u.availableUsd, 'USD')}</td>
                          <td className="py-3 pl-3 text-right">
                            <div className="inline-flex flex-wrap justify-end gap-1.5">
                              <button type="button" onClick={() => setBalModal(u)} className={BTN_SECONDARY_CLS}>Balance</button>
                              {u.status !== 'active' ? (
                                <button type="button" onClick={() => setStatusModal({ user: u, status: 'active' })} className={BTN_SECONDARY_CLS}>Activate</button>
                              ) : (
                                <>
                                  <button type="button" onClick={() => setStatusModal({ user: u, status: 'suspended' })} className={BTN_SECONDARY_CLS}>Suspend</button>
                                  <button type="button" onClick={() => setStatusModal({ user: u, status: 'blocked' })} className={BTN_SECONDARY_CLS}>Block</button>
                                  <button type="button" onClick={() => setStatusModal({ user: u, status: 'banned' })} className={BTN_DANGER_CLS}>Ban</button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : null}

          {tab === 'links' ? (
            <div className="nsg-glass rounded-2xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row gap-3 justify-between">
                <input className={`${INPUT_CLS} max-w-sm`} placeholder="Search alias, owner, or destination..." value={linkQuery} onChange={(e) => setLinkQuery(e.target.value)} aria-label="Search all links" />
                <div className="flex items-center gap-1 p-1 rounded-lg bg-white/5 overflow-x-auto">
                  {['all', 'active', 'inactive', 'suspicious', 'expired'].map((f) => (
                    <button key={f} type="button" onClick={() => setLinkFilter(f)} className={`px-3 py-1.5 rounded-md text-xs font-semibold capitalize whitespace-nowrap cursor-pointer ${linkFilter === f ? 'bg-[#00FF55] text-[#030508]' : 'text-slate-400'}`}>
                      {f}
                    </button>
                  ))}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm tabular-nums">
                  <thead>
                    <tr className="border-b border-white/10 text-left text-xs text-slate-400">
                      <th className="py-2 pr-3">Alias</th>
                      <th className="py-2 px-3">Owner</th>
                      <th className="py-2 px-3 text-right">Clicks</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 pl-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {linksList.map((l) => (
                      <tr key={l.id}>
                        <td className="py-2.5 pr-3">
                          <p className="font-mono text-[#00FF55]">/r/{l.alias}</p>
                          <p className="text-xs text-slate-400 truncate max-w-[260px]">{l.originalUrl}</p>
                        </td>
                        <td className="py-2.5 px-3 text-xs text-slate-300">{l.ownerUsername || 'guest'}</td>
                        <td className="py-2.5 px-3 text-right text-slate-200">{l.clicksTotal}</td>
                        <td className="py-2.5 px-3">
                          <StatusText status={l.flaggedSuspicious ? 'suspicious' : l.active ? 'active' : 'inactive'} />
                        </td>
                        <td className="py-2.5 pl-3 text-right">
                          <div className="inline-flex gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/admin/links/${l.id}`, { method: 'PATCH', auth: 'admin', body: JSON.stringify({ active: !l.active }) });
                                loadTab('links');
                              }}
                              className={BTN_SECONDARY_CLS}
                            >
                              {l.active ? 'Disable' : 'Enable'}
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/admin/links/${l.id}`, { method: 'PATCH', auth: 'admin', body: JSON.stringify({ flaggedSuspicious: !l.flaggedSuspicious }) });
                                loadTab('links');
                              }}
                              className={BTN_SECONDARY_CLS}
                            >
                              {l.flaggedSuspicious ? 'Clear Flag' : 'Flag'}
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/admin/links/${l.id}`, { method: 'DELETE', auth: 'admin' });
                                loadTab('links');
                              }}
                              className={BTN_DANGER_CLS}
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {tab === 'clicks' && clicksData ? (
            <div className="space-y-5">
              <div className="grid grid-cols-3 gap-4">
                <StatCard label="Total Click Logs" value={clicksData.totals.total} icon={<BarChart3 className="w-5 h-5" />} />
                <StatCard label="Valid Clicks" value={clicksData.totals.valid} icon={<Link2 className="w-5 h-5" />} />
                <StatCard label="Invalid / Filtered" value={clicksData.totals.invalid} icon={<ShieldAlert className="w-5 h-5" />} />
              </div>
              <div className="nsg-glass rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-white">Recent Click Records</h2>
                  <div className="flex gap-1 p-1 rounded-lg bg-white/5">
                    {['all', 'valid', 'invalid'].map((f) => (
                      <button key={f} type="button" onClick={() => setClickFilter(f)} className={`px-3 py-1 rounded text-xs font-semibold capitalize cursor-pointer ${clickFilter === f ? 'bg-[#00FF55] text-[#030508]' : 'text-slate-400'}`}>
                        {f}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs tabular-nums">
                    <thead>
                      <tr className="border-b border-white/10 text-left text-slate-400">
                        <th className="py-2 pr-3">Alias</th>
                        <th className="py-2 px-3">Country</th>
                        <th className="py-2 px-3">Device / Browser</th>
                        <th className="py-2 px-3">Status</th>
                        <th className="py-2 pl-3 text-right">Earned</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {clicksData.clicks.map((c) => (
                        <tr key={c.id}>
                          <td className="py-2 pr-3 font-mono text-[#00FF55]">/r/{c.alias}</td>
                          <td className="py-2 px-3 text-slate-200">{c.country}</td>
                          <td className="py-2 px-3 text-slate-400">{c.device} · {c.browser} · {c.os}</td>
                          <td className="py-2 px-3"><StatusText status={c.valid ? 'valid' : 'invalid'} /></td>
                          <td className="py-2 pl-3 text-right font-mono text-[#00FF55]">{formatMoney(c.earnedUsd, 'USD')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : null}

          {tab === 'finance' && financeData ? (
            <div className="space-y-6">
              <div className="nsg-glass rounded-2xl p-5">
                <h2 className="text-base font-bold text-white mb-3">User Wallets (USD &amp; BDT)</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm tabular-nums">
                    <thead>
                      <tr className="border-b border-white/10 text-left text-xs text-slate-400">
                        <th className="py-2 pr-3">User</th>
                        <th className="py-2 px-3 text-right">Available USD</th>
                        <th className="py-2 px-3 text-right">Available BDT</th>
                        <th className="py-2 px-3 text-right">Pending USD</th>
                        <th className="py-2 pl-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {financeData.wallets.map((w) => (
                        <tr key={w.userId}>
                          <td className="py-2.5 pr-3 text-white font-medium">@{w.username}</td>
                          <td className="py-2.5 px-3 text-right font-mono text-[#00FF55]">{formatMoney(w.availableUsd, 'USD')}</td>
                          <td className="py-2.5 px-3 text-right font-mono text-slate-200">{formatMoney(w.availableBdt, 'BDT')}</td>
                          <td className="py-2.5 px-3 text-right font-mono text-amber-400">{formatMoney(w.pendingUsd, 'USD')}</td>
                          <td className="py-2.5 pl-3 text-right">
                            {w.pendingUsd > 0 ? (
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiFetch(`/api/admin/finance/approve-pending/${w.userId}`, { method: 'POST', auth: 'admin' });
                                  flash('success', `Approved pending earnings for @${w.username}.`);
                                  loadTab('finance');
                                }}
                                className={BTN_SECONDARY_CLS}
                              >
                                Approve Pending
                              </button>
                            ) : <span className="text-xs text-slate-500">—</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="nsg-glass rounded-2xl p-5">
                <h2 className="text-base font-bold text-white mb-3">Immutable Transaction Audit</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs tabular-nums">
                    <thead>
                      <tr className="border-b border-white/10 text-left text-slate-400">
                        <th className="py-2 pr-3">Ref</th>
                        <th className="py-2 px-3">User</th>
                        <th className="py-2 px-3">Description</th>
                        <th className="py-2 pl-3 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {financeData.transactions.map((tx) => (
                        <tr key={tx.id}>
                          <td className="py-2 pr-3 font-mono text-slate-400">{tx.reference}</td>
                          <td className="py-2 px-3 text-slate-200">@{tx.username || tx.userId}</td>
                          <td className="py-2 px-3 text-slate-300">{tx.description}</td>
                          <td className={`py-2 pl-3 text-right font-mono ${tx.amount >= 0 ? 'text-[#00FF55]' : 'text-amber-400'}`}>
                            {tx.amount >= 0 ? '+' : ''}{formatMoney(tx.amount, tx.currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : null}

          {tab === 'withdrawals' ? (
            <div className="nsg-glass rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-bold text-white">Withdrawal Requests</h2>
                <div className="flex gap-1 p-1 rounded-lg bg-white/5 overflow-x-auto">
                  {['all', 'pending', 'approved', 'paid', 'rejected'].map((s) => (
                    <button key={s} type="button" onClick={() => setWdFilter(s)} className={`px-3 py-1 rounded text-xs font-semibold capitalize cursor-pointer ${wdFilter === s ? 'bg-[#00FF55] text-[#030508]' : 'text-slate-400'}`}>
                      {s}
                    </button>
                  ))}
                </div>
              </div>
              {withdrawals.length === 0 ? (
                <EmptyState title="No withdrawal requests" description="Requests matching the selected status will appear here." />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm tabular-nums">
                    <thead>
                      <tr className="border-b border-white/10 text-left text-xs text-slate-400">
                        <th className="py-2 pr-3">ID / User</th>
                        <th className="py-2 px-3">Method &amp; Account</th>
                        <th className="py-2 px-3 text-right">Amount</th>
                        <th className="py-2 px-3">Status</th>
                        <th className="py-2 pl-3 text-right">Process</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {withdrawals.map((w) => (
                        <tr key={w.id}>
                          <td className="py-2.5 pr-3">
                            <p className="font-semibold text-white">#{w.id} · @{w.username}</p>
                            <p className="text-xs text-slate-500">{w.transactionRef || ''}</p>
                          </td>
                          <td className="py-2.5 px-3 text-xs text-slate-300"><span className="uppercase font-semibold">{w.method}</span> · {w.accountDetails}</td>
                          <td className="py-2.5 px-3 text-right font-mono text-[#00FF55]">{formatMoney(w.amount, w.currency)}</td>
                          <td className="py-2.5 px-3"><StatusText status={w.status} /></td>
                          <td className="py-2.5 pl-3 text-right">
                            <div className="inline-flex gap-1.5">
                              {w.status === 'pending' ? (
                                <button type="button" onClick={() => { setWdActionModal({ wd: w, next: 'approved' }); setWdRef(''); setWdNote(''); }} className={BTN_SECONDARY_CLS}>Approve</button>
                              ) : null}
                              {w.status === 'pending' || w.status === 'approved' ? (
                                <>
                                  <button type="button" onClick={() => { setWdActionModal({ wd: w, next: 'paid' }); setWdRef(''); setWdNote(''); }} className="nsg-btn-primary px-3 py-1.5 rounded-lg text-xs cursor-pointer">Mark Paid</button>
                                  <button type="button" onClick={() => { setWdActionModal({ wd: w, next: 'rejected' }); setWdRef(''); setWdNote(''); }} className={BTN_DANGER_CLS}>Reject</button>
                                </>
                              ) : <span className="text-xs text-slate-500">Closed</span>}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : null}

          {tab === 'cpm' && rates ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const res = await apiFetch<{ earningRates: EarningRates }>('/api/admin/earning-rates', { method: 'PUT', auth: 'admin', body: JSON.stringify(rates) });
                  setRates(res.earningRates);
                  onRefreshBootstrap();
                  flash('success', 'CPM & earning rules saved.');
                } catch (err) {
                  flash('error', err instanceof Error ? err.message : 'Save failed.');
                }
              }}
              className="nsg-glass rounded-2xl p-6 space-y-5 max-w-3xl"
            >
              <h2 className="text-lg font-bold text-white">CPM &amp; Earning Rules</h2>
              <label className="flex items-center gap-2 text-sm text-white">
                <input type="checkbox" checked={rates.enabled} onChange={(e) => setRates({ ...rates, enabled: e.target.checked })} />
                Enable Click Earnings Globally
              </label>
              <div className="grid sm:grid-cols-2 gap-4">
                <div><label className="block text-xs text-slate-400 mb-1">Bangladesh CPM (USD)</label><input type="number" step="0.1" className={INPUT_CLS} value={rates.bdCpmUsd} onChange={(e) => setRates({ ...rates, bdCpmUsd: Number(e.target.value) })} /></div>
                <div><label className="block text-xs text-slate-400 mb-1">India CPM (USD)</label><input type="number" step="0.1" className={INPUT_CLS} value={rates.inCpmUsd} onChange={(e) => setRates({ ...rates, inCpmUsd: Number(e.target.value) })} /></div>
                <div><label className="block text-xs text-slate-400 mb-1">USA CPM (USD)</label><input type="number" step="0.1" className={INPUT_CLS} value={rates.usCpmUsd} onChange={(e) => setRates({ ...rates, usCpmUsd: Number(e.target.value) })} /></div>
                <div><label className="block text-xs text-slate-400 mb-1">Other Countries CPM (USD)</label><input type="number" step="0.1" className={INPUT_CLS} value={rates.otherCpmUsd} onChange={(e) => setRates({ ...rates, otherCpmUsd: Number(e.target.value) })} /></div>
                <div><label className="block text-xs text-slate-400 mb-1">BDT per 1 USD</label><input type="number" step="1" className={INPUT_CLS} value={rates.bdtPerUsd} onChange={(e) => setRates({ ...rates, bdtPerUsd: Number(e.target.value) })} /></div>
                <div><label className="block text-xs text-slate-400 mb-1">Daily Earning Cap / User (USD)</label><input type="number" step="0.5" className={INPUT_CLS} value={rates.dailyCapUsd} onChange={(e) => setRates({ ...rates, dailyCapUsd: Number(e.target.value) })} /></div>
                <div><label className="block text-xs text-slate-400 mb-1">Duplicate Window (minutes)</label><input type="number" step="1" className={INPUT_CLS} value={rates.duplicateWindowMinutes} onChange={(e) => setRates({ ...rates, duplicateWindowMinutes: Number(e.target.value) })} /></div>
              </div>
              <button type="submit" className="nsg-btn-primary px-6 py-2.5 rounded-xl text-sm cursor-pointer">Save Earning Rules</button>
            </form>
          ) : null}

          {tab === 'ads' && adCfg ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const res = await apiFetch<{ adSettings: AdSettings }>('/api/admin/ads', { method: 'PUT', auth: 'admin', body: JSON.stringify(adCfg) });
                  setAdCfg(res.adSettings);
                  onRefreshBootstrap();
                  flash('success', 'Advertisement redirect configuration saved.');
                } catch (err) {
                  flash('error', err instanceof Error ? err.message : 'Save failed.');
                }
              }}
              className="nsg-glass rounded-2xl p-6 space-y-4 max-w-3xl"
            >
              <h2 className="text-lg font-bold text-white">Advertisement Redirect Manager (4 Ad Pages + Final Page)</h2>
              <label className="flex items-center gap-2 text-sm text-white">
                <input type="checkbox" checked={adCfg.enabled} onChange={(e) => setAdCfg({ ...adCfg, enabled: e.target.checked })} />
                Enable 4-Ad Blur Progress + Final Security Verification Flow
              </label>
              <div className="grid sm:grid-cols-3 gap-4">
                <div><label className="block text-xs text-slate-400 mb-1">Network Name</label><input className={INPUT_CLS} value={adCfg.networkName} onChange={(e) => setAdCfg({ ...adCfg, networkName: e.target.value })} /></div>
                <div><label className="block text-xs text-slate-400 mb-1">Ad 1 Progress Timer (sec)</label><input type="number" min={1} max={120} className={INPUT_CLS} value={adCfg.step1Seconds} onChange={(e) => setAdCfg({ ...adCfg, step1Seconds: Number(e.target.value) })} /></div>
                <div><label className="block text-xs text-slate-400 mb-1">Ad 2 Progress Timer (sec)</label><input type="number" min={1} max={120} className={INPUT_CLS} value={adCfg.step2Seconds} onChange={(e) => setAdCfg({ ...adCfg, step2Seconds: Number(e.target.value) })} /></div>
                <div><label className="block text-xs text-slate-400 mb-1">Ad 3 Blur Timer (sec)</label><input type="number" min={1} max={120} className={INPUT_CLS} value={adCfg.step3BlurSeconds} onChange={(e) => setAdCfg({ ...adCfg, step3BlurSeconds: Number(e.target.value) })} /></div>
                <div><label className="block text-xs text-slate-400 mb-1">Ad 3 Please Wait (sec)</label><input type="number" min={1} max={120} className={INPUT_CLS} value={adCfg.step3WaitSeconds} onChange={(e) => setAdCfg({ ...adCfg, step3WaitSeconds: Number(e.target.value) })} /></div>
                <div><label className="block text-xs text-slate-400 mb-1">Ad 4 Progress Timer (sec)</label><input type="number" min={1} max={120} className={INPUT_CLS} value={adCfg.step4Seconds} onChange={(e) => setAdCfg({ ...adCfg, step4Seconds: Number(e.target.value) })} /></div>
                <div><label className="block text-xs text-slate-400 mb-1">Final Page Timer (sec)</label><input type="number" min={1} max={120} className={INPUT_CLS} value={adCfg.finalWaitSeconds} onChange={(e) => setAdCfg({ ...adCfg, finalWaitSeconds: Number(e.target.value) })} /></div>
                <div><label className="block text-xs text-slate-400 mb-1">Continue Button Text</label><input className={INPUT_CLS} value={adCfg.continueText} onChange={(e) => setAdCfg({ ...adCfg, continueText: e.target.value })} /></div>
                <div><label className="block text-xs text-slate-400 mb-1">Tap Dual Button Text</label><input className={INPUT_CLS} value={adCfg.tapDualText} onChange={(e) => setAdCfg({ ...adCfg, tapDualText: e.target.value })} /></div>
                <div><label className="block text-xs text-slate-400 mb-1">Please Wait Text</label><input className={INPUT_CLS} value={adCfg.pleaseWaitText} onChange={(e) => setAdCfg({ ...adCfg, pleaseWaitText: e.target.value })} /></div>
                <div><label className="block text-xs text-slate-400 mb-1">Next Continue Text</label><input className={INPUT_CLS} value={adCfg.nextContinueText} onChange={(e) => setAdCfg({ ...adCfg, nextContinueText: e.target.value })} /></div>
                <div><label className="block text-xs text-slate-400 mb-1">Get Link Button Text</label><input className={INPUT_CLS} value={adCfg.getLinkText} onChange={(e) => setAdCfg({ ...adCfg, getLinkText: e.target.value })} /></div>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div><label className="block text-xs text-slate-400 mb-1">Page Title</label><input className={INPUT_CLS} value={adCfg.pageTitle} onChange={(e) => setAdCfg({ ...adCfg, pageTitle: e.target.value })} /></div>
                <div><label className="block text-xs text-slate-400 mb-1">Security Verification Heading</label><input className={INPUT_CLS} value={adCfg.securityCheckText} onChange={(e) => setAdCfg({ ...adCfg, securityCheckText: e.target.value })} /></div>
              </div>
              <div><label className="block text-xs text-slate-400 mb-1">Scroll Prompt Text</label><input className={INPUT_CLS} value={adCfg.scrollPromptText} onChange={(e) => setAdCfg({ ...adCfg, scrollPromptText: e.target.value })} /></div>
              <div><label className="block text-xs text-slate-400 mb-1">Top Slot Text (Safe, No Arbitrary Script Execution)</label><input className={INPUT_CLS} value={adCfg.slotTopText} onChange={(e) => setAdCfg({ ...adCfg, slotTopText: e.target.value })} /></div>
              <div><label className="block text-xs text-slate-400 mb-1">Middle Slot Text</label><input className={INPUT_CLS} value={adCfg.slotMidText} onChange={(e) => setAdCfg({ ...adCfg, slotMidText: e.target.value })} /></div>
              <div><label className="block text-xs text-slate-400 mb-1">Bottom Slot Text</label><input className={INPUT_CLS} value={adCfg.slotBottomText} onChange={(e) => setAdCfg({ ...adCfg, slotBottomText: e.target.value })} /></div>
              <button type="submit" className="nsg-btn-primary px-6 py-2.5 rounded-xl text-sm cursor-pointer">Save Ad Settings</button>
            </form>
          ) : null}

          {tab === 'api' && apiOverview ? (
            <div className="space-y-5">
              <NoticeBanner type="info" message="InfinityFree Compatibility: External automated API traffic may be challenged on free hosting. Use a VPS or premium PHP host for unrestricted automation." />
              <div className="nsg-glass rounded-2xl p-5 flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2 text-sm text-white">
                  <input type="checkbox" checked={apiOverview.apiEnabled} onChange={(e) => setApiOverview({ ...apiOverview, apiEnabled: e.target.checked })} />
                  Developer API Enabled
                </label>
                <div className="flex items-center gap-2">
                  <label className="text-xs text-slate-400">Daily Limit:</label>
                  <input type="number" className={`${INPUT_CLS} w-28`} value={apiOverview.apiDailyLimit} onChange={(e) => setApiOverview({ ...apiOverview, apiDailyLimit: Number(e.target.value) })} />
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch('/api/admin/api-settings', { method: 'PATCH', auth: 'admin', body: JSON.stringify({ apiEnabled: apiOverview.apiEnabled, apiDailyLimit: apiOverview.apiDailyLimit }) });
                    flash('success', 'API settings updated.');
                  }}
                  className="nsg-btn-primary px-4 py-2 rounded-xl text-xs cursor-pointer"
                >
                  Save
                </button>
              </div>
              <div className="nsg-glass rounded-2xl p-5">
                <h2 className="text-base font-bold text-white mb-3">Issued API Tokens</h2>
                <div className="divide-y divide-white/5">
                  {apiOverview.tokens.map((t) => (
                    <div key={t.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                      <div>
                        <p className="text-white font-medium">{t.label} <span className="text-xs font-mono text-slate-400">{t.prefix}</span></p>
                        <p className="text-xs text-slate-400">Owner: @{t.username} · Today: {t.requestsToday} · Total: {t.requestsTotal}</p>
                      </div>
                      {t.active ? (
                        <button type="button" onClick={async () => { await apiFetch(`/api/admin/api-tokens/${t.id}/revoke`, { method: 'POST', auth: 'admin' }); loadTab('api'); }} className={BTN_DANGER_CLS}>Revoke</button>
                      ) : <StatusText status="inactive" />}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : null}

          {tab === 'referrals' && refOverview ? (
            <div className="space-y-5">
              <div className="nsg-glass rounded-2xl p-5 flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2 text-sm text-white">
                  <input type="checkbox" checked={refOverview.enabled} onChange={(e) => setRefOverview({ ...refOverview, enabled: e.target.checked })} />
                  Referrals Enabled
                </label>
                <div className="flex items-center gap-2">
                  <label className="text-xs text-slate-400">Commission %:</label>
                  <input type="number" min={0} max={60} className={`${INPUT_CLS} w-24`} value={refOverview.commissionPercent} onChange={(e) => setRefOverview({ ...refOverview, commissionPercent: Number(e.target.value) })} />
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch('/api/admin/referrals/settings', { method: 'PATCH', auth: 'admin', body: JSON.stringify({ enabled: refOverview.enabled, commissionPercent: refOverview.commissionPercent }) });
                    onRefreshBootstrap();
                    flash('success', 'Referral settings saved.');
                  }}
                  className="nsg-btn-primary px-4 py-2 rounded-xl text-xs cursor-pointer"
                >
                  Save
                </button>
              </div>
              <div className="nsg-glass rounded-2xl p-5">
                <h2 className="text-base font-bold text-white mb-3">Referral Records</h2>
                <div className="divide-y divide-white/5 text-sm">
                  {refOverview.referrals.map((r) => (
                    <div key={r.id} className="py-3 flex items-center justify-between">
                      <span>@{r.referrerUsername} invited <span className="text-[#00FF55]">@{r.referredUsername}</span> {r.flagged ? <span className="text-xs text-rose-400">(Flagged)</span> : null}</span>
                      <span className="font-mono text-[#00FF55] tabular-nums">{formatMoney(r.earnedUsd, 'USD')}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : null}

          {tab === 'tickets' ? (
            <div className="space-y-4">
              {tickets.map((t) => (
                <div key={t.id} className="nsg-glass rounded-2xl p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-white text-sm">#{t.id} · {t.subject}</p>
                      <p className="text-xs text-slate-400">@{t.username} · {t.category}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusText status={t.status} />
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/tickets/${t.id}/status`, { method: 'PATCH', auth: 'admin', body: JSON.stringify({ status: t.status === 'closed' ? 'open' : 'closed' }) });
                          loadTab('tickets');
                        }}
                        className={BTN_SECONDARY_CLS}
                      >
                        {t.status === 'closed' ? 'Reopen' : 'Close'}
                      </button>
                    </div>
                  </div>
                  <div className="space-y-2 border-t border-white/10 pt-3">
                    {t.replies.map((r) => (
                      <div key={r.id} className={`p-3 rounded-xl text-xs ${r.senderType === 'admin' ? 'bg-[#00FF55]/10 border border-[#00FF55]/25' : 'bg-white/5'}`}>
                        <p className="font-semibold text-white">{r.senderName}</p>
                        <p className="mt-1 text-slate-200">{r.message}</p>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      className={INPUT_CLS}
                      placeholder="Reply to user..."
                      value={ticketReplies[t.id] || ''}
                      onChange={(e) => setTicketReplies((prev) => ({ ...prev, [t.id]: e.target.value }))}
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const message = (ticketReplies[t.id] || '').trim();
                        if (!message) return;
                        await apiFetch(`/api/admin/tickets/${t.id}/reply`, { method: 'POST', auth: 'admin', body: JSON.stringify({ message }) });
                        setTicketReplies((prev) => ({ ...prev, [t.id]: '' }));
                        loadTab('tickets');
                      }}
                      className="nsg-btn-primary px-4 py-2 rounded-xl text-xs cursor-pointer"
                    >
                      Reply
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {tab === 'notifications' && notifData ? (
            <div className="grid lg:grid-cols-12 gap-6">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiFetch('/api/admin/notifications', {
                    method: 'POST',
                    auth: 'admin',
                    body: JSON.stringify({ title: notifTitle, message: notifMsg, userId: notifTarget ? Number(notifTarget) : null }),
                  });
                  setNotifTitle('');
                  setNotifMsg('');
                  flash('success', 'Announcement / notification sent.');
                  loadTab('notifications');
                }}
                className="lg:col-span-5 nsg-glass rounded-2xl p-5 space-y-3.5 h-fit"
              >
                <h2 className="text-base font-bold text-white">Send Notification</h2>
                <select className={INPUT_CLS} value={notifTarget} onChange={(e) => setNotifTarget(e.target.value)} aria-label="Target user">
                  <option value="">All Users (Broadcast Announcement)</option>
                  {notifData.users.map((u) => <option key={u.id} value={u.id}>@{u.username}</option>)}
                </select>
                <input className={INPUT_CLS} placeholder="Title" value={notifTitle} onChange={(e) => setNotifTitle(e.target.value)} required />
                <textarea rows={3} className={INPUT_CLS} placeholder="Message" value={notifMsg} onChange={(e) => setNotifMsg(e.target.value)} required />
                <button type="submit" className="w-full py-2.5 rounded-xl text-sm nsg-btn-primary cursor-pointer">Send Now</button>
              </form>
              <div className="lg:col-span-7 nsg-glass rounded-2xl p-5 divide-y divide-white/5">
                {notifData.notifications.map((n) => (
                  <div key={n.id} className="py-3">
                    <p className="text-sm font-semibold text-white">{n.title} <span className="text-xs font-normal text-[#00FF55]">{n.userId === null ? '(All)' : `(User #${n.userId})`}</span></p>
                    <p className="text-xs text-slate-400">{n.message}</p>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {tab === 'settings' && siteCfg ? (
            <div className="space-y-6 max-w-4xl">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    const res = await apiFetch<{ settings: SiteSettings }>('/api/admin/settings', { method: 'PUT', auth: 'admin', body: JSON.stringify(siteCfg) });
                    setSiteCfg(res.settings);
                    onRefreshBootstrap();
                    flash('success', 'Website & payment settings saved live.');
                  } catch (err) {
                    flash('error', err instanceof Error ? err.message : 'Save failed.');
                  }
                }}
                className="nsg-glass rounded-2xl p-6 space-y-5"
              >
                <h2 className="text-lg font-bold text-white">Website, Mass Shrinker &amp; Payment Settings</h2>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div><label className="block text-xs text-slate-400 mb-1">Website Name</label><input className={INPUT_CLS} value={siteCfg.siteName} onChange={(e) => setSiteCfg({ ...siteCfg, siteName: e.target.value })} /></div>
                  <div><label className="block text-xs text-slate-400 mb-1">Tagline</label><input className={INPUT_CLS} value={siteCfg.tagline} onChange={(e) => setSiteCfg({ ...siteCfg, tagline: e.target.value })} /></div>
                  <div><label className="block text-xs text-slate-400 mb-1">Developer Credit</label><input className={INPUT_CLS} value={siteCfg.developerCredit} onChange={(e) => setSiteCfg({ ...siteCfg, developerCredit: e.target.value })} /></div>
                  <div><label className="block text-xs text-slate-400 mb-1">Contact Email</label><input className={INPUT_CLS} value={siteCfg.contactEmail} onChange={(e) => setSiteCfg({ ...siteCfg, contactEmail: e.target.value })} /></div>
                  <div className="sm:col-span-2"><label className="block text-xs text-slate-400 mb-1">Announcement Banner (optional)</label><input className={INPUT_CLS} value={siteCfg.announcementBanner} onChange={(e) => setSiteCfg({ ...siteCfg, announcementBanner: e.target.value })} placeholder="Leave empty to hide banner" /></div>
                  <div><label className="block text-xs text-slate-400 mb-1">Mass Shrinker Max URLs</label><input type="number" min={1} max={100} className={INPUT_CLS} value={siteCfg.massShrinkerMaxUrls} onChange={(e) => setSiteCfg({ ...siteCfg, massShrinkerMaxUrls: Number(e.target.value) })} /></div>
                  <div><label className="block text-xs text-slate-400 mb-1">Default Currency</label><select className={INPUT_CLS} value={siteCfg.defaultCurrency} onChange={(e) => setSiteCfg({ ...siteCfg, defaultCurrency: e.target.value as Currency })}><option value="USD">USD</option><option value="BDT">BDT</option></select></div>
                </div>
                <div className="flex flex-wrap gap-6 text-sm text-slate-200">
                  <label className="flex items-center gap-2"><input type="checkbox" checked={siteCfg.registrationEnabled} onChange={(e) => setSiteCfg({ ...siteCfg, registrationEnabled: e.target.checked })} /> Registration Open</label>
                  <label className="flex items-center gap-2"><input type="checkbox" checked={siteCfg.maintenanceMode} onChange={(e) => setSiteCfg({ ...siteCfg, maintenanceMode: e.target.checked })} /> Maintenance Mode</label>
                  <label className="flex items-center gap-2"><input type="checkbox" checked={siteCfg.massShrinkerEnabled} onChange={(e) => setSiteCfg({ ...siteCfg, massShrinkerEnabled: e.target.checked })} /> Mass Shrinker Enabled</label>
                </div>

                <div className="pt-4 border-t border-white/10 space-y-3">
                  <h3 className="text-sm font-bold text-white">Payment Methods (Manual Processing)</h3>
                  {(['bkash', 'nagad', 'rocket', 'bank'] as WithdrawalMethod[]).map((m) => (
                    <div key={m} className="grid sm:grid-cols-4 gap-3 items-center text-xs">
                      <label className="flex items-center gap-2 text-white font-semibold">
                        <input
                          type="checkbox"
                          checked={siteCfg.payments[m].enabled}
                          onChange={(e) => setSiteCfg({ ...siteCfg, payments: { ...siteCfg.payments, [m]: { ...siteCfg.payments[m], enabled: e.target.checked } } })}
                        />
                        {siteCfg.payments[m].label}
                      </label>
                      <input type="number" step="0.1" className={INPUT_CLS} value={siteCfg.payments[m].minUsd} onChange={(e) => setSiteCfg({ ...siteCfg, payments: { ...siteCfg.payments, [m]: { ...siteCfg.payments[m], minUsd: Number(e.target.value) } } })} aria-label={`${m} min USD`} />
                      <input type="number" step="10" className={INPUT_CLS} value={siteCfg.payments[m].minBdt} onChange={(e) => setSiteCfg({ ...siteCfg, payments: { ...siteCfg.payments, [m]: { ...siteCfg.payments[m], minBdt: Number(e.target.value) } } })} aria-label={`${m} min BDT`} />
                      <span className="text-slate-500">Min USD / Min BDT</span>
                    </div>
                  ))}
                </div>
                <button type="submit" className="nsg-btn-primary px-6 py-2.5 rounded-xl text-sm cursor-pointer">Save Settings</button>
              </form>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiFetch('/api/admin/smtp', { method: 'PUT', auth: 'admin', body: JSON.stringify({ host: smtpHost, port: Number(smtpPort), encryption: smtpEnc, username: smtpUser, senderName: smtpSenderName, senderEmail: smtpSenderEmail }) });
                  flash('success', 'SMTP configuration saved. Note: InfinityFree disables PHP mail() and may block outbound SMTP.');
                }}
                className="nsg-glass rounded-2xl p-6 space-y-4"
              >
                <h2 className="text-base font-bold text-white">SMTP &amp; Email Settings</h2>
                <NoticeBanner type="info" message="InfinityFree Limitation: PHP mail() is disabled on free hosting and outbound SMTP sockets may be restricted. Move to a compatible host before enabling transactional email." />
                <div className="grid sm:grid-cols-3 gap-4">
                  <input className={INPUT_CLS} placeholder="SMTP Host" value={smtpHost} onChange={(e) => setSmtpHost(e.target.value)} />
                  <input className={INPUT_CLS} placeholder="Port" value={smtpPort} onChange={(e) => setSmtpPort(e.target.value)} />
                  <select className={INPUT_CLS} value={smtpEnc} onChange={(e) => setSmtpEnc(e.target.value as 'none' | 'tls' | 'ssl')}><option value="tls">TLS</option><option value="ssl">SSL</option><option value="none">None</option></select>
                  <input className={INPUT_CLS} placeholder="SMTP Username" value={smtpUser} onChange={(e) => setSmtpUser(e.target.value)} />
                  <input className={INPUT_CLS} placeholder="Sender Name" value={smtpSenderName} onChange={(e) => setSmtpSenderName(e.target.value)} />
                  <input className={INPUT_CLS} placeholder="Sender Email" value={smtpSenderEmail} onChange={(e) => setSmtpSenderEmail(e.target.value)} />
                </div>
                <button type="submit" className={BTN_SECONDARY_CLS}>Save SMTP Settings</button>
              </form>
            </div>
          ) : null}

          {tab === 'admins' ? (
            <div className="grid lg:grid-cols-12 gap-6">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await apiFetch('/api/admin/admins', { method: 'POST', auth: 'admin', body: JSON.stringify({ username: newAdmUser, email: newAdmEmail, password: newAdmPass, role: newAdmRole }) });
                    setNewAdmUser(''); setNewAdmEmail(''); setNewAdmPass('');
                    flash('success', 'Admin account created.');
                    loadTab('admins');
                  } catch (err) {
                    flash('error', err instanceof Error ? err.message : 'Could not create admin.');
                  }
                }}
                className="lg:col-span-5 nsg-glass rounded-2xl p-5 space-y-3.5 h-fit"
              >
                <h2 className="text-base font-bold text-white">Create Admin Account</h2>
                <input className={INPUT_CLS} placeholder="Username" value={newAdmUser} onChange={(e) => setNewAdmUser(e.target.value)} required />
                <input type="email" className={INPUT_CLS} placeholder="Email" value={newAdmEmail} onChange={(e) => setNewAdmEmail(e.target.value)} required />
                <input type="password" minLength={8} className={INPUT_CLS} placeholder="Password (min 8 chars)" value={newAdmPass} onChange={(e) => setNewAdmPass(e.target.value)} required />
                <select className={INPUT_CLS} value={newAdmRole} onChange={(e) => setNewAdmRole(e.target.value as AdminRole)}>
                  <option value="support_admin">Support Admin</option>
                  <option value="finance_admin">Finance Admin</option>
                  <option value="admin">Admin</option>
                  <option value="super_admin">Super Admin</option>
                </select>
                <button type="submit" className="w-full py-2.5 rounded-xl text-sm nsg-btn-primary cursor-pointer">Add Administrator</button>
              </form>
              <div className="lg:col-span-7 nsg-glass rounded-2xl p-5 divide-y divide-white/5">
                {adminsList.map((a) => (
                  <div key={a.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                    <div>
                      <p className="font-semibold text-white">@{a.username} <span className="text-xs font-normal text-[#00FF55]">({a.role.replace(/_/g, ' ')})</span></p>
                      <p className="text-xs text-slate-400">{a.email}</p>
                    </div>
                    <StatusText status={a.active ? 'active' : 'inactive'} />
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {tab === 'logs' && logsData ? (
            <div className="space-y-6">
              <div className="nsg-glass rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-base font-bold text-white">Admin Activity Audit Log</h2>
                  <button type="button" onClick={handleDownloadPhp} className="nsg-btn-primary px-4 py-2 rounded-xl text-xs inline-flex items-center gap-1.5 cursor-pointer">
                    <Download className="w-3.5 h-3.5" /> Download PHP + MySQL ZIP
                  </button>
                </div>
                <div className="divide-y divide-white/5 text-xs">
                  {logsData.activityLogs.map((l) => (
                    <div key={l.id} className="py-2.5 flex justify-between gap-3">
                      <span className="text-slate-300"><strong className="text-white">{l.actor}</strong> · {l.action} · <span className="text-[#00FF55]">{l.target}</span> — {l.details}</span>
                      <span className="text-slate-500 whitespace-nowrap">{new Date(l.createdAt).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="nsg-glass rounded-2xl p-5 space-y-3">
                <h2 className="text-base font-bold text-white">Login Audit Log</h2>
                <div className="divide-y divide-white/5 text-xs">
                  {logsData.loginLogs.map((l) => (
                    <div key={l.id} className="py-2 flex justify-between gap-3">
                      <span className="text-slate-300">[{l.scope}] <strong className="text-white">{l.identifier}</strong> — {l.reason}</span>
                      <StatusText status={l.success ? 'valid' : 'invalid'} />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : null}
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-[#050b08]/95 border-t border-white/10 grid grid-cols-4" aria-label="Mobile admin navigation">
        {([
          ['dashboard', 'Dashboard', LayoutDashboard],
          ['users', 'Users', Users],
          ['links', 'Links', Link2],
          ['settings', 'Settings', Settings],
        ] as const).map(([id, label, Icon]) => (
          <button key={id} type="button" onClick={() => setTab(id)} className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${tab === id ? 'text-[#00FF55]' : 'text-slate-400'}`}>
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </nav>

      {/* Balance Adjustment Modal */}
      <Modal open={Boolean(balModal)} title={`Adjust Balance — @${balModal?.username || ''}`} onClose={() => setBalModal(null)}>
        {balModal ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await apiFetch(`/api/admin/users/${balModal.id}/balance`, {
                  method: 'POST',
                  auth: 'admin',
                  body: JSON.stringify({ mode: balMode, currency: balCurr, amount: Number(balAmt), note: balNote || 'Manual adjustment' }),
                });
                setBalModal(null); setBalAmt(''); setBalNote('');
                flash('success', `Balance updated and logged for @${balModal.username}.`);
                loadTab('users');
              } catch (err) {
                flash('error', err instanceof Error ? err.message : 'Balance adjustment failed.');
              }
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-2 gap-3">
              <select className={INPUT_CLS} value={balMode} onChange={(e) => setBalMode(e.target.value as 'add' | 'deduct')}><option value="add">Add Balance</option><option value="deduct">Deduct Balance</option></select>
              <select className={INPUT_CLS} value={balCurr} onChange={(e) => setBalCurr(e.target.value as Currency)}><option value="USD">USD ($)</option><option value="BDT">BDT (৳)</option></select>
            </div>
            <input type="number" step="0.01" min="0.01" className={INPUT_CLS} placeholder="Amount" value={balAmt} onChange={(e) => setBalAmt(e.target.value)} required />
            <input className={INPUT_CLS} placeholder="Audit note (required)" value={balNote} onChange={(e) => setBalNote(e.target.value)} required />
            <button type="submit" className="w-full py-2.5 rounded-xl text-sm nsg-btn-primary cursor-pointer">Confirm Adjustment</button>
          </form>
        ) : null}
      </Modal>

      {/* User Status Modal */}
      <Modal open={Boolean(statusModal)} title={`Set Status: ${statusModal?.status?.toUpperCase() || ''}`} onClose={() => setStatusModal(null)}>
        {statusModal ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch(`/api/admin/users/${statusModal.user.id}/status`, {
                method: 'PATCH',
                auth: 'admin',
                body: JSON.stringify({ status: statusModal.status, reason: statusReason }),
              });
              setStatusModal(null); setStatusReason('');
              flash('success', `Updated @${statusModal.user.username} to ${statusModal.status}.`);
              loadTab('users');
            }}
            className="space-y-4"
          >
            <p className="text-sm text-slate-300">Confirm changing <strong>@{statusModal.user.username}</strong> to <strong>{statusModal.status}</strong>.</p>
            <input className={INPUT_CLS} placeholder="Reason shown to user (optional)" value={statusReason} onChange={(e) => setStatusReason(e.target.value)} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setStatusModal(null)} className={BTN_SECONDARY_CLS}>Cancel</button>
              <button type="submit" className="nsg-btn-primary px-5 py-2 rounded-xl text-xs cursor-pointer">Confirm</button>
            </div>
          </form>
        ) : null}
      </Modal>

      {/* Withdrawal Action Modal */}
      <Modal open={Boolean(wdActionModal)} title={`Withdrawal #${wdActionModal?.wd.id || ''} → ${wdActionModal?.next || ''}`} onClose={() => setWdActionModal(null)}>
        {wdActionModal ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await apiFetch(`/api/admin/withdrawals/${wdActionModal.wd.id}`, {
                  method: 'PATCH',
                  auth: 'admin',
                  body: JSON.stringify({ status: wdActionModal.next, transactionRef: wdRef, adminNote: wdNote }),
                });
                setWdActionModal(null);
                flash('success', `Withdrawal #${wdActionModal.wd.id} updated to ${wdActionModal.next}.`);
                loadTab('withdrawals');
              } catch (err) {
                flash('error', err instanceof Error ? err.message : 'Update failed.');
              }
            }}
            className="space-y-4"
          >
            {wdActionModal.next === 'paid' ? (
              <input className={INPUT_CLS} placeholder="Transaction Reference (e.g. bKash TrxID)" value={wdRef} onChange={(e) => setWdRef(e.target.value)} required />
            ) : null}
            <input className={INPUT_CLS} placeholder="Admin note" value={wdNote} onChange={(e) => setWdNote(e.target.value)} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setWdActionModal(null)} className={BTN_SECONDARY_CLS}>Cancel</button>
              <button type="submit" className="nsg-btn-primary px-5 py-2 rounded-xl text-xs cursor-pointer">Confirm {wdActionModal.next}</button>
            </div>
          </form>
        ) : null}
      </Modal>
    </div>
  );
}

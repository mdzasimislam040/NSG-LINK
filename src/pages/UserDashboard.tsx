import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BarChart3,
  Bell,
  Code2,
  ExternalLink,
  Headphones,
  Layers,
  LayoutDashboard,
  Link2,
  LogOut,
  Menu,
  Plus,
  QrCode,
  RefreshCw,
  Trash2,
  User as UserIcon,
  Users,
  Wallet as WalletIcon,
  X,
} from 'lucide-react';
import { apiFetch, setUserToken } from '../lib/api';
import { formatMoney } from '../lib/domain';
import type {
  ApiLogRecord,
  ApiTokenRecord,
  ClickRecord,
  Currency,
  EarningRates,
  NotificationItem,
  PaymentMethodSetting,
  PublicUser,
  ReferralRecord,
  ShortLink,
  SupportTicket,
  TransactionRecord,
  Wallet,
  WithdrawalMethod,
  WithdrawalRecord,
} from '../lib/types';
import {
  BrandLogo,
  BTN_DANGER_CLS,
  BTN_SECONDARY_CLS,
  CopyButton,
  EmptyState,
  INPUT_CLS,
  Modal,
  NoticeBanner,
  QrModal,
  StatCard,
  StatusText,
} from '../components/ui';

type UserTab =
  | 'overview'
  | 'links'
  | 'mass'
  | 'analytics'
  | 'wallet'
  | 'withdrawals'
  | 'referrals'
  | 'api'
  | 'support'
  | 'notifications'
  | 'profile';

export function UserDashboard({
  user,
  siteName,
  onUserUpdated,
  onLogout,
  onNavigate,
}: {
  user: PublicUser;
  siteName: string;
  onUserUpdated: (u: PublicUser) => void;
  onLogout: () => void;
  onNavigate: (path: string) => void;
}) {
  const [tab, setTab] = useState<UserTab>('overview');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);
  const [qrAlias, setQrAlias] = useState<string | null>(null);

  // Overview state
  const [dash, setDash] = useState<{
    stats: Record<string, number>;
    dailySeries: Array<{ label: string; clicks: number; valid: number; invalid: number; earningsUsd: number }>;
    monthlySeries: Array<{ label: string; clicks: number; valid: number; invalid: number; earningsUsd: number }>;
    recentLinks: ShortLink[];
    recentTransactions: TransactionRecord[];
    notifications: Array<NotificationItem & { read: boolean }>;
  } | null>(null);
  const [chartRange, setChartRange] = useState<'7d' | '14d'>('7d');

  // Links state
  const [links, setLinks] = useState<ShortLink[]>([]);
  const [linkSearch, setLinkSearch] = useState('');
  const [linkFilter, setLinkFilter] = useState('all');
  const [newUrl, setNewUrl] = useState('');
  const [newAlias, setNewAlias] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newExpires, setNewExpires] = useState('');
  const [editingLink, setEditingLink] = useState<ShortLink | null>(null);

  // Mass shrinker state
  const [massText, setMassText] = useState('');
  const [massResults, setMassResults] = useState<Array<{ input: string; status: string; alias?: string; error?: string }>>([]);
  const [massBusy, setMassBusy] = useState(false);

  // Analytics state
  const [analytics, setAnalytics] = useState<{
    daily: Array<{ label: string; clicks: number; valid: number; invalid: number }>;
    countries: Array<{ name: string; count: number; percentage: number }>;
    devices: Array<{ name: string; count: number; percentage: number }>;
    browsers: Array<{ name: string; count: number; percentage: number }>;
    referrers: Array<{ name: string; count: number; percentage: number }>;
    recentClicks: ClickRecord[];
    totals: { total: number; valid: number; invalid: number };
  } | null>(null);

  // Wallet & Withdrawals state
  const [walletData, setWalletData] = useState<{ wallet: Wallet; transactions: TransactionRecord[]; rates: EarningRates } | null>(null);
  const [wdData, setWdData] = useState<{ wallet: Wallet; payments: Record<WithdrawalMethod, PaymentMethodSetting>; withdrawals: WithdrawalRecord[] } | null>(null);
  const [wdMethod, setWdMethod] = useState<WithdrawalMethod>('bkash');
  const [wdCurrency, setWdCurrency] = useState<Currency>('BDT');
  const [wdAmount, setWdAmount] = useState('');
  const [wdAccount, setWdAccount] = useState(user.paymentAccount || '');

  // Referrals state
  const [refData, setRefData] = useState<{ referralCode: string; commissionPercent: number; enabled: boolean; referrals: ReferralRecord[]; totalEarnedUsd: number; totalEarnedBdt: number } | null>(null);

  // API state
  const [apiData, setApiData] = useState<{ apiEnabled: boolean; dailyLimit: number; tokens: ApiTokenRecord[]; logs: ApiLogRecord[] } | null>(null);
  const [tokenLabel, setTokenLabel] = useState('');
  const [secretOnce, setSecretOnce] = useState('');

  // Support state
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [tCategory, setTCategory] = useState('General');
  const [tSubject, setTSubject] = useState('');
  const [tMessage, setTMessage] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});

  // Notifications state
  const [notifications, setNotifications] = useState<Array<NotificationItem & { read: boolean }>>([]);

  // Profile state
  const [pName, setPName] = useState(user.fullName);
  const [pMethod, setPMethod] = useState<WithdrawalMethod>(user.paymentMethod || 'bkash');
  const [pAccount, setPAccount] = useState(user.paymentAccount || '');
  const [pNotifyEmail, setPNotifyEmail] = useState(user.notifyEmail);
  const [pNotifyWd, setPNotifyWd] = useState(user.notifyWithdrawals);
  const [pNotifyRef, setPNotifyRef] = useState(user.notifyReferrals);
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');

  const flash = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    setNotice({ type, message });
  }, []);

  const loadTab = useCallback(async (target: UserTab) => {
    try {
      if (target === 'overview') {
        const res = await apiFetch<NonNullable<typeof dash>>('/api/user/dashboard', { auth: 'user' });
        setDash(res);
      } else if (target === 'links') {
        const res = await apiFetch<{ links: ShortLink[] }>(
          `/api/user/links?q=${encodeURIComponent(linkSearch)}&status=${encodeURIComponent(linkFilter)}`,
          { auth: 'user' }
        );
        setLinks(res.links);
      } else if (target === 'analytics') {
        const res = await apiFetch<NonNullable<typeof analytics>>('/api/user/analytics', { auth: 'user' });
        setAnalytics(res);
      } else if (target === 'wallet') {
        const res = await apiFetch<NonNullable<typeof walletData>>('/api/user/wallet', { auth: 'user' });
        setWalletData(res);
      } else if (target === 'withdrawals') {
        const res = await apiFetch<NonNullable<typeof wdData>>('/api/user/withdrawals', { auth: 'user' });
        setWdData(res);
      } else if (target === 'referrals') {
        const res = await apiFetch<NonNullable<typeof refData>>('/api/user/referrals', { auth: 'user' });
        setRefData(res);
      } else if (target === 'api') {
        const res = await apiFetch<NonNullable<typeof apiData>>('/api/user/api-tokens', { auth: 'user' });
        setApiData(res);
      } else if (target === 'support') {
        const res = await apiFetch<{ tickets: SupportTicket[] }>('/api/user/tickets', { auth: 'user' });
        setTickets(res.tickets);
      } else if (target === 'notifications') {
        const res = await apiFetch<{ notifications: Array<NotificationItem & { read: boolean }> }>('/api/user/notifications', { auth: 'user' });
        setNotifications(res.notifications);
      }
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Unable to load section data.');
    }
  }, [linkSearch, linkFilter, flash]);

  useEffect(() => {
    loadTab(tab);
  }, [tab, loadTab]);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const navGroups: Array<{ id: UserTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'links', label: 'My Links', icon: Link2 },
    { id: 'mass', label: 'Mass Shrinker', icon: Layers },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'wallet', label: 'Wallet', icon: WalletIcon },
    { id: 'withdrawals', label: 'Withdrawals', icon: ExternalLink },
    { id: 'referrals', label: 'Referrals', icon: Users },
    { id: 'api', label: 'Developer API', icon: Code2 },
    { id: 'support', label: 'Support Tickets', icon: Headphones },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'profile', label: 'Profile & Security', icon: UserIcon },
  ];

  async function handleCreateLink(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<{ link: ShortLink }>('/api/user/links', {
        method: 'POST',
        auth: 'user',
        body: JSON.stringify({ url: newUrl, alias: newAlias || undefined, title: newTitle || undefined, expiresAt: newExpires || undefined }),
      });
      setNewUrl('');
      setNewAlias('');
      setNewTitle('');
      setNewExpires('');
      flash('success', `Short link /r/${res.link.alias} created.`);
      loadTab('links');
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to create link.');
    }
  }

  async function handleSaveEditLink(e: FormEvent) {
    e.preventDefault();
    if (!editingLink) return;
    try {
      await apiFetch(`/api/user/links/${editingLink.id}`, {
        method: 'PATCH',
        auth: 'user',
        body: JSON.stringify({
          title: editingLink.title,
          url: editingLink.originalUrl,
          active: editingLink.active,
        }),
      });
      setEditingLink(null);
      flash('success', 'Link updated.');
      loadTab('links');
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Could not update link.');
    }
  }

  async function handleDeleteLink(id: number) {
    try {
      await apiFetch(`/api/user/links/${id}`, { method: 'DELETE', auth: 'user' });
      flash('success', 'Link deleted.');
      loadTab('links');
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Could not delete link.');
    }
  }

  async function handleMassShrink(e: FormEvent) {
    e.preventDefault();
    setMassBusy(true);
    try {
      const res = await apiFetch<{ results: typeof massResults; maxUrls: number; exceeded: boolean }>('/api/user/mass-shrink', {
        method: 'POST',
        auth: 'user',
        body: JSON.stringify({ urls: massText }),
      });
      setMassResults(res.results);
      if (res.exceeded) {
        flash('info', `Processed the first ${res.maxUrls} URLs per server limit.`);
      } else {
        flash('success', `Processed ${res.results.length} URL(s).`);
      }
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Mass shrink failed.');
    } finally {
      setMassBusy(false);
    }
  }

  async function handleWithdraw(e: FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/user/withdrawals', {
        method: 'POST',
        auth: 'user',
        body: JSON.stringify({
          method: wdMethod,
          currency: wdCurrency,
          amount: Number(wdAmount),
          accountDetails: wdAccount,
        }),
      });
      setWdAmount('');
      flash('success', 'Withdrawal request submitted for admin review.');
      loadTab('withdrawals');
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Could not submit withdrawal.');
    }
  }

  async function handleCreateToken(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<{ token: ApiTokenRecord; secretOnce: string }>('/api/user/api-tokens', {
        method: 'POST',
        auth: 'user',
        body: JSON.stringify({ label: tokenLabel || 'Integration Token' }),
      });
      setTokenLabel('');
      setSecretOnce(res.secretOnce);
      flash('success', 'API token generated. Copy it now — it will not be shown again.');
      loadTab('api');
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Could not generate token.');
    }
  }

  async function handleRegenToken(id: number) {
    try {
      const res = await apiFetch<{ secretOnce: string }>(`/api/user/api-tokens/${id}/regenerate`, { method: 'POST', auth: 'user' });
      setSecretOnce(res.secretOnce);
      flash('success', 'Token regenerated. Copy the new token now.');
      loadTab('api');
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to regenerate token.');
    }
  }

  async function handleRevokeToken(id: number) {
    try {
      await apiFetch(`/api/user/api-tokens/${id}`, { method: 'DELETE', auth: 'user' });
      flash('success', 'API token revoked.');
      loadTab('api');
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to revoke token.');
    }
  }

  async function handleCreateTicket(e: FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/user/tickets', {
        method: 'POST',
        auth: 'user',
        body: JSON.stringify({ category: tCategory, subject: tSubject, message: tMessage }),
      });
      setTSubject('');
      setTMessage('');
      flash('success', 'Support ticket created.');
      loadTab('support');
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to create ticket.');
    }
  }

  async function handleReplyTicket(id: number) {
    const msg = (replyDrafts[id] || '').trim();
    if (!msg) return;
    try {
      await apiFetch(`/api/user/tickets/${id}/reply`, {
        method: 'POST',
        auth: 'user',
        body: JSON.stringify({ message: msg }),
      });
      setReplyDrafts((prev) => ({ ...prev, [id]: '' }));
      loadTab('support');
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Reply failed.');
    }
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<{ user: PublicUser }>('/api/user/profile', {
        method: 'PATCH',
        auth: 'user',
        body: JSON.stringify({
          fullName: pName,
          paymentMethod: pMethod,
          paymentAccount: pAccount,
          notifyEmail: pNotifyEmail,
          notifyWithdrawals: pNotifyWd,
          notifyReferrals: pNotifyRef,
        }),
      });
      onUserUpdated(res.user);
      flash('success', 'Profile preferences saved.');
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to update profile.');
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/user/change-password', {
        method: 'POST',
        auth: 'user',
        body: JSON.stringify({ currentPassword: curPw, newPassword: newPw }),
      });
      setCurPw('');
      setNewPw('');
      flash('success', 'Password updated securely.');
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Could not change password.');
    }
  }

  function signOut() {
    setUserToken('');
    onLogout();
    onNavigate('/');
  }

  const allShortCreated = massResults
    .filter((r) => r.status === 'created' && r.alias)
    .map((r) => `${origin}/r/${r.alias}`)
    .join('\n');

  return (
    <div className="min-h-screen flex bg-[#030508] text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-white/10 bg-[#050b08] sticky top-0 h-screen">
        <div className="h-16 px-5 flex items-center border-b border-white/10">
          <button type="button" onClick={() => onNavigate('/')} className="cursor-pointer">
            <BrandLogo siteName={siteName} size="sm" />
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="User dashboard navigation">
          {navGroups.map((item) => {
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
        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="text-xs">
            <p className="font-semibold text-white truncate">{user.fullName}</p>
            <p className="text-slate-400 truncate">@{user.username}</p>
          </div>
          <button type="button" onClick={signOut} className={`${BTN_SECONDARY_CLS} w-full`}>
            <LogOut className="w-3.5 h-3.5" />
            Logout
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
              <button type="button" onClick={() => setDrawerOpen(false)} aria-label="Close drawer" className="p-2 text-slate-300">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {navGroups.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id);
                      setDrawerOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium ${
                      tab === item.id ? 'bg-[#00FF55]/15 text-[#00FF55]' : 'text-slate-300'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-white/10">
              <button type="button" onClick={signOut} className={`${BTN_SECONDARY_CLS} w-full`}>
                <LogOut className="w-3.5 h-3.5" /> Logout
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col pb-20 lg:pb-0">
        <header className="sticky top-0 z-20 h-16 px-4 sm:px-6 border-b border-white/10 bg-[#030508]/90 backdrop-blur-md flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu"
              className="lg:hidden w-9 h-9 rounded-lg border border-white/15 flex items-center justify-center text-slate-200"
            >
              <Menu className="w-4 h-4" />
            </button>
            <p className="text-sm font-semibold text-white truncate">
              <span className="text-slate-400 font-normal">User Portal / </span>
              {navGroups.find((n) => n.id === tab)?.label}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button type="button" onClick={() => setTab('links')} className="nsg-btn-primary px-3.5 py-2 rounded-xl text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
              <Plus className="w-3.5 h-3.5" />
              New Link
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto space-y-6">
          {notice ? <NoticeBanner type={notice.type} message={notice.message} onDismiss={() => setNotice(null)} /> : null}

          {tab === 'overview' && dash ? (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
                <StatCard label="Total Links" value={dash.stats.totalLinks} icon={<Link2 className="w-5 h-5" />} />
                <StatCard label="Total Clicks" value={dash.stats.totalClicks} sublabel={`${dash.stats.validClicks} valid · ${dash.stats.invalidClicks} invalid`} icon={<BarChart3 className="w-5 h-5" />} />
                <StatCard label="Available Balance" value={formatMoney(dash.stats.availableUsd, 'USD')} sublabel={formatMoney(dash.stats.availableBdt, 'BDT')} icon={<WalletIcon className="w-5 h-5" />} />
                <StatCard label="Total Earnings" value={formatMoney(dash.stats.totalEarningsUsd, 'USD')} sublabel={formatMoney(dash.stats.totalEarningsBdt, 'BDT')} icon={<WalletIcon className="w-5 h-5" />} />
                <StatCard label="Pending / Withdrawn" value={formatMoney(dash.stats.pendingUsd, 'USD')} sublabel={`Withdrawn ${formatMoney(dash.stats.withdrawnUsd, 'USD')}`} icon={<ExternalLink className="w-5 h-5" />} />
                <StatCard label="Referral Earnings" value={formatMoney(dash.stats.referralUsd, 'USD')} icon={<Users className="w-5 h-5" />} />
              </div>

              <div className="nsg-glass rounded-2xl p-5 sm:p-6">
                <div className="flex items-center justify-between gap-4 mb-4">
                  <h2 className="text-base font-bold text-white">Clicks Overview</h2>
                  <div className="flex items-center gap-1 p-1 rounded-lg bg-white/5">
                    {(['7d', '14d'] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setChartRange(r)}
                        className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                          chartRange === r ? 'bg-[#00FF55] text-[#030508]' : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {r === '7d' ? '7 Days' : '14 Days'}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartRange === '7d' ? dash.dailySeries : dash.monthlySeries}>
                      <defs>
                        <linearGradient id="userClicksGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#00FF55" stopOpacity={0.35} />
                          <stop offset="95%" stopColor="#00FF55" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                      <XAxis dataKey="label" stroke="#94a3b8" fontSize={12} />
                      <YAxis stroke="#94a3b8" fontSize={12} />
                      <Tooltip contentStyle={{ backgroundColor: '#070d0a', border: '1px solid rgba(0,255,85,0.28)', borderRadius: 12, color: '#fff' }} />
                      <Area type="monotone" dataKey="clicks" stroke="#00FF55" strokeWidth={2.2} fill="url(#userClicksGrad)" isAnimationActive={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="grid lg:grid-cols-2 gap-6">
                <div className="nsg-glass rounded-2xl p-5">
                  <h2 className="text-base font-bold text-white mb-3">Recent Links</h2>
                  {dash.recentLinks.length === 0 ? (
                    <EmptyState
                      title="No short links yet"
                      description="Create your first short link to start tracking clicks and earning."
                      action={<button type="button" onClick={() => setTab('links')} className="nsg-btn-primary px-4 py-2 rounded-xl text-xs">Create First Link</button>}
                    />
                  ) : (
                    <div className="divide-y divide-white/5">
                      {dash.recentLinks.map((l) => (
                        <div key={l.id} className="py-3 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-mono text-sm text-[#00FF55] truncate">/r/{l.alias}</p>
                            <p className="text-xs text-slate-400 truncate">{l.originalUrl}</p>
                          </div>
                          <span className="text-xs font-mono text-slate-300 tabular-nums shrink-0">{l.clicksTotal} clicks</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="nsg-glass rounded-2xl p-5">
                  <h2 className="text-base font-bold text-white mb-3">Recent Transactions</h2>
                  {dash.recentTransactions.length === 0 ? (
                    <EmptyState title="No transactions yet" description="Earnings, commissions, and withdrawal updates will appear here." />
                  ) : (
                    <div className="divide-y divide-white/5">
                      {dash.recentTransactions.map((tx) => (
                        <div key={tx.id} className="py-3 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm text-white truncate">{tx.description}</p>
                            <p className="text-xs text-slate-500">{new Date(tx.createdAt).toLocaleDateString()}</p>
                          </div>
                          <span className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${tx.amount >= 0 ? 'text-[#00FF55]' : 'text-amber-400'}`}>
                            {tx.amount >= 0 ? '+' : ''}{formatMoney(tx.amount, tx.currency)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : null}

          {tab === 'links' ? (
            <div className="space-y-6">
              <form onSubmit={handleCreateLink} className="nsg-glass rounded-2xl p-5 space-y-4">
                <h2 className="text-base font-bold text-white">Create Short Link</h2>
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label htmlFor="u-new-url" className="block text-xs text-slate-400 mb-1">Destination URL</label>
                    <input id="u-new-url" className={INPUT_CLS} value={newUrl} onChange={(e) => setNewUrl(e.target.value)} placeholder="https://example.com/resource" required />
                  </div>
                  <div>
                    <label htmlFor="u-new-alias" className="block text-xs text-slate-400 mb-1">Custom Alias</label>
                    <input id="u-new-alias" className={INPUT_CLS} value={newAlias} onChange={(e) => setNewAlias(e.target.value)} placeholder="optional" />
                  </div>
                  <div>
                    <label htmlFor="u-new-exp" className="block text-xs text-slate-400 mb-1">Expiry Date</label>
                    <input id="u-new-exp" type="date" className={INPUT_CLS} value={newExpires} onChange={(e) => setNewExpires(e.target.value)} />
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-3">
                  <input className={INPUT_CLS} value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Optional link title for your dashboard" aria-label="Link title" />
                  <button type="submit" className="nsg-btn-primary px-6 py-2.5 rounded-xl text-sm whitespace-nowrap shrink-0 cursor-pointer">
                    Shorten Link
                  </button>
                </div>
              </form>

              <div className="nsg-glass rounded-2xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                  <input
                    className={`${INPUT_CLS} max-w-sm`}
                    placeholder="Search alias, title, or URL..."
                    value={linkSearch}
                    onChange={(e) => setLinkSearch(e.target.value)}
                    aria-label="Search links"
                  />
                  <div className="flex items-center gap-1 p-1 rounded-lg bg-white/5 overflow-x-auto">
                    {['all', 'active', 'inactive', 'expired'].map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setLinkFilter(f)}
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold capitalize whitespace-nowrap cursor-pointer ${
                          linkFilter === f ? 'bg-[#00FF55] text-[#030508]' : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>

                {links.length === 0 ? (
                  <EmptyState title="No matching links" description="Create a new short link above or adjust your search filter." />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-white/10 text-left text-xs text-slate-400">
                          <th className="py-2.5 pr-4">Short URL</th>
                          <th className="py-2.5 px-3">Destination</th>
                          <th className="py-2.5 px-3 text-right">Clicks</th>
                          <th className="py-2.5 px-3 text-right">Earnings</th>
                          <th className="py-2.5 px-3">Status</th>
                          <th className="py-2.5 pl-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5 tabular-nums">
                        {links.map((l) => (
                          <tr key={l.id} className="hover:bg-white/[0.02]">
                            <td className="py-3 pr-4 font-mono text-[#00FF55] whitespace-nowrap">/r/{l.alias}</td>
                            <td className="py-3 px-3 text-slate-300 max-w-[220px] truncate">{l.originalUrl}</td>
                            <td className="py-3 px-3 text-right text-slate-200">{l.clicksTotal}</td>
                            <td className="py-3 px-3 text-right font-mono text-[#00FF55]">{formatMoney(l.earningsUsd, 'USD')}</td>
                            <td className="py-3 px-3"><StatusText status={l.active ? 'active' : 'inactive'} /></td>
                            <td className="py-3 pl-3 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <CopyButton text={`${origin}/r/${l.alias}`} label="Copy" />
                                <button type="button" onClick={() => setQrAlias(l.alias)} className={BTN_SECONDARY_CLS} aria-label={`QR for ${l.alias}`}><QrCode className="w-3.5 h-3.5" /></button>
                                <button type="button" onClick={() => setEditingLink(l)} className={BTN_SECONDARY_CLS}>Edit</button>
                                <button type="button" onClick={() => handleDeleteLink(l.id)} className={BTN_DANGER_CLS} aria-label={`Delete ${l.alias}`}><Trash2 className="w-3.5 h-3.5" /></button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {tab === 'mass' ? (
            <div className="nsg-glass rounded-2xl p-6 space-y-5">
              <div>
                <h2 className="text-lg font-bold text-white">Mass URL Shrinker</h2>
                <p className="text-sm text-slate-400">Paste one URL per line. Server enforces the configured batch limit (default 20 URLs).</p>
              </div>
              <form onSubmit={handleMassShrink} className="space-y-3">
                <label htmlFor="mass-input" className="sr-only">URLs to shorten</label>
                <textarea
                  id="mass-input"
                  rows={7}
                  className={`${INPUT_CLS} font-mono text-xs`}
                  value={massText}
                  onChange={(e) => setMassText(e.target.value)}
                  placeholder={'https://example.com/page-1\nhttps://example.com/page-2\nhttps://example.com/page-3'}
                  required
                />
                <div className="flex flex-wrap items-center gap-3">
                  <button type="submit" disabled={massBusy} className="nsg-btn-primary px-6 py-2.5 rounded-xl text-sm cursor-pointer">
                    {massBusy ? 'Shrinking...' : 'Shrink All URLs'}
                  </button>
                  {allShortCreated ? <CopyButton text={allShortCreated} label="Copy All Created" /> : null}
                </div>
              </form>
              {massResults.length > 0 ? (
                <div className="overflow-x-auto border-t border-white/10 pt-4">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-white/10 text-left text-xs text-slate-400">
                        <th className="py-2 pr-3">Input URL</th>
                        <th className="py-2 px-3">Status</th>
                        <th className="py-2 pl-3">Short URL / Note</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {massResults.map((r, i) => (
                        <tr key={`${r.input}-${i}`}>
                          <td className="py-2.5 pr-3 text-slate-300 truncate max-w-[260px]">{r.input}</td>
                          <td className="py-2.5 px-3"><StatusText status={r.status} /></td>
                          <td className="py-2.5 pl-3 font-mono text-xs">
                            {r.alias ? (
                              <span className="inline-flex items-center gap-2 text-[#00FF55]">
                                {`${origin}/r/${r.alias}`}
                                <CopyButton text={`${origin}/r/${r.alias}`} label="Copy" />
                              </span>
                            ) : (
                              <span className="text-rose-300">{r.error}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
          ) : null}

          {tab === 'analytics' && analytics ? (
            <div className="space-y-6">
              <div className="grid grid-cols-3 gap-4">
                <StatCard label="Tracked Clicks" value={analytics.totals.total} icon={<BarChart3 className="w-5 h-5" />} />
                <StatCard label="Valid Clicks" value={analytics.totals.valid} icon={<Link2 className="w-5 h-5" />} />
                <StatCard label="Filtered / Invalid" value={analytics.totals.invalid} icon={<Trash2 className="w-5 h-5" />} />
              </div>
              <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  ['Countries (Approx.)', analytics.countries],
                  ['Devices', analytics.devices],
                  ['Browsers', analytics.browsers],
                  ['Top Referrers', analytics.referrers],
                ].map(([heading, rows]) => (
                  <div key={String(heading)} className="nsg-glass rounded-xl p-5 space-y-3">
                    <h3 className="text-sm font-bold text-white">{heading as string}</h3>
                    {(rows as Array<{ name: string; count: number; percentage: number }>).length === 0 ? (
                      <p className="text-xs text-slate-500">No clicks recorded yet.</p>
                    ) : (
                      <div className="space-y-2 text-xs">
                        {(rows as Array<{ name: string; count: number; percentage: number }>).map((r) => (
                          <div key={r.name} className="space-y-1">
                            <div className="flex justify-between gap-2">
                              <span className="text-slate-300 truncate">{r.name}</span>
                              <span className="font-mono text-[#00FF55] tabular-nums">{r.percentage}%</span>
                            </div>
                            <div className="h-1.5 rounded-full bg-white/5 overflow-hidden">
                              <div className="h-full bg-[#00FF55]" style={{ width: `${r.percentage}%` }} />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {tab === 'wallet' && walletData ? (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard label="Available USD" value={formatMoney(walletData.wallet.availableUsd, 'USD')} sublabel={formatMoney(walletData.wallet.availableBdt, 'BDT')} icon={<WalletIcon className="w-5 h-5" />} />
                <StatCard label="Pending USD" value={formatMoney(walletData.wallet.pendingUsd, 'USD')} sublabel={formatMoney(walletData.wallet.pendingBdt, 'BDT')} icon={<RefreshCw className="w-5 h-5" />} />
                <StatCard label="Total Earned" value={formatMoney(walletData.wallet.totalEarnedUsd, 'USD')} sublabel={formatMoney(walletData.wallet.totalEarnedBdt, 'BDT')} icon={<BarChart3 className="w-5 h-5" />} />
                <StatCard label="Withdrawn" value={formatMoney(walletData.wallet.withdrawnUsd, 'USD')} sublabel={formatMoney(walletData.wallet.withdrawnBdt, 'BDT')} icon={<ExternalLink className="w-5 h-5" />} />
              </div>
              <div className="nsg-glass rounded-2xl p-5">
                <h2 className="text-base font-bold text-white mb-4">Transaction Ledger</h2>
                {walletData.transactions.length === 0 ? (
                  <EmptyState title="No ledger entries yet" description="Every earning and payout change is recorded permanently here." />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm tabular-nums">
                      <thead>
                        <tr className="border-b border-white/10 text-left text-xs text-slate-400">
                          <th className="py-2 pr-3">Reference</th>
                          <th className="py-2 px-3">Description</th>
                          <th className="py-2 px-3 text-right">Amount</th>
                          <th className="py-2 pl-3 text-right">Balance After</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {walletData.transactions.map((tx) => (
                          <tr key={tx.id}>
                            <td className="py-2.5 pr-3 font-mono text-xs text-slate-400">{tx.reference}</td>
                            <td className="py-2.5 px-3 text-slate-200">{tx.description}</td>
                            <td className={`py-2.5 px-3 text-right font-mono ${tx.amount >= 0 ? 'text-[#00FF55]' : 'text-amber-400'}`}>
                              {tx.amount >= 0 ? '+' : ''}{formatMoney(tx.amount, tx.currency)}
                            </td>
                            <td className="py-2.5 pl-3 text-right font-mono text-slate-300">{formatMoney(tx.balanceAfter, tx.currency)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {tab === 'withdrawals' && wdData ? (
            <div className="grid lg:grid-cols-12 gap-6">
              <form onSubmit={handleWithdraw} className="lg:col-span-5 nsg-glass rounded-2xl p-5 space-y-4 h-fit">
                <h2 className="text-base font-bold text-white">Request Withdrawal</h2>
                <p className="text-xs text-slate-400">
                  Available: <span className="text-[#00FF55] font-mono">{formatMoney(wdData.wallet.availableUsd, 'USD')}</span> ·{' '}
                  <span className="text-[#00FF55] font-mono">{formatMoney(wdData.wallet.availableBdt, 'BDT')}</span>
                </p>
                <div>
                  <label htmlFor="wd-method" className="block text-xs text-slate-300 mb-1">Payment Method</label>
                  <select id="wd-method" className={INPUT_CLS} value={wdMethod} onChange={(e) => setWdMethod(e.target.value as WithdrawalMethod)}>
                    {(['bkash', 'nagad', 'rocket', 'bank'] as WithdrawalMethod[]).map((m) => (
                      <option key={m} value={m} disabled={!wdData.payments[m]?.enabled}>
                        {wdData.payments[m]?.label} {wdData.payments[m]?.enabled ? '' : '(Disabled)'}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-xs text-slate-500">{wdData.payments[wdMethod]?.instructions}</p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="wd-curr" className="block text-xs text-slate-300 mb-1">Currency</label>
                    <select id="wd-curr" className={INPUT_CLS} value={wdCurrency} onChange={(e) => setWdCurrency(e.target.value as Currency)}>
                      <option value="BDT">BDT (৳)</option>
                      <option value="USD">USD ($)</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="wd-amt" className="block text-xs text-slate-300 mb-1">Amount</label>
                    <input id="wd-amt" type="number" step="0.01" min="0.1" className={INPUT_CLS} value={wdAmount} onChange={(e) => setWdAmount(e.target.value)} required />
                  </div>
                </div>
                <div>
                  <label htmlFor="wd-acc" className="block text-xs text-slate-300 mb-1">Payment Account Details</label>
                  <input id="wd-acc" className={INPUT_CLS} value={wdAccount} onChange={(e) => setWdAccount(e.target.value)} placeholder="Wallet number or bank account details" required />
                </div>
                <button type="submit" className="w-full py-2.5 rounded-xl text-sm nsg-btn-primary cursor-pointer">
                  Submit Payout Request
                </button>
                <p className="text-[11px] text-slate-500">All payouts are verified and processed manually by administrators.</p>
              </form>

              <div className="lg:col-span-7 nsg-glass rounded-2xl p-5">
                <h2 className="text-base font-bold text-white mb-4">Withdrawal History</h2>
                {wdData.withdrawals.length === 0 ? (
                  <EmptyState title="No withdrawal requests" description="Your submitted payout requests and references appear here." />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm tabular-nums">
                      <thead>
                        <tr className="border-b border-white/10 text-left text-xs text-slate-400">
                          <th className="py-2 pr-3">ID</th>
                          <th className="py-2 px-3">Method</th>
                          <th className="py-2 px-3 text-right">Amount</th>
                          <th className="py-2 px-3">Status</th>
                          <th className="py-2 pl-3">Ref / Note</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {wdData.withdrawals.map((w) => (
                          <tr key={w.id}>
                            <td className="py-2.5 pr-3 font-mono text-xs text-slate-400">#{w.id}</td>
                            <td className="py-2.5 px-3 uppercase text-xs text-white">{w.method}</td>
                            <td className="py-2.5 px-3 text-right font-mono text-[#00FF55]">{formatMoney(w.amount, w.currency)}</td>
                            <td className="py-2.5 px-3"><StatusText status={w.status} /></td>
                            <td className="py-2.5 pl-3 text-xs text-slate-400">{w.transactionRef || w.adminNote || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {tab === 'referrals' && refData ? (
            <div className="space-y-6">
              <div className="nsg-glass rounded-2xl p-6 space-y-4">
                <h2 className="text-lg font-bold text-white">Your Referral Program ({refData.commissionPercent}% Commission)</h2>
                <p className="text-sm text-slate-400">Invite friends with your unique link. Anti-self-referral checks apply automatically.</p>
                <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                  <code className="flex-1 px-4 py-2.5 rounded-xl bg-[#030508] border border-[#00FF55]/25 font-mono text-xs text-[#00FF55] truncate">
                    {`${origin}/register?ref=${refData.referralCode}`}
                  </code>
                  <CopyButton text={`${origin}/register?ref=${refData.referralCode}`} label="Copy Referral Link" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <StatCard label="Invited Users" value={refData.referrals.length} icon={<Users className="w-5 h-5" />} />
                <StatCard label="Referral Earnings" value={formatMoney(refData.totalEarnedUsd, 'USD')} sublabel={formatMoney(refData.totalEarnedBdt, 'BDT')} icon={<WalletIcon className="w-5 h-5" />} />
              </div>
              <div className="nsg-glass rounded-2xl p-5">
                <h3 className="text-base font-bold text-white mb-3">Referral History</h3>
                {refData.referrals.length === 0 ? (
                  <EmptyState title="No referrals yet" description="Share your referral link to invite publishers and start earning commission." />
                ) : (
                  <div className="divide-y divide-white/5">
                    {refData.referrals.map((r) => (
                      <div key={r.id} className="py-3 flex items-center justify-between text-sm">
                        <span className="text-white font-medium">@{r.referredUsername}</span>
                        <span className="font-mono text-[#00FF55] tabular-nums">{formatMoney(r.earnedUsd, 'USD')}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {tab === 'api' && apiData ? (
            <div className="space-y-6">
              <NoticeBanner
                type="info"
                message="InfinityFree Compatibility: Free shared hosting may restrict external automated API requests. This endpoint uses portable Bearer auth ready for standard VPS or premium hosting."
              />
              {secretOnce ? (
                <div className="nsg-glass rounded-2xl p-5 space-y-2 border-[#00FF55]/45">
                  <p className="text-xs font-semibold text-[#00FF55]">Copy your new API token (shown once)</p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <code className="flex-1 p-3 rounded-lg bg-[#030508] font-mono text-xs text-white break-all">{secretOnce}</code>
                    <CopyButton text={secretOnce} label="Copy Secret" />
                  </div>
                </div>
              ) : null}
              <form onSubmit={handleCreateToken} className="nsg-glass rounded-2xl p-5 flex flex-col sm:flex-row gap-3">
                <input className={INPUT_CLS} placeholder="Token label (e.g. WordPress Site)" value={tokenLabel} onChange={(e) => setTokenLabel(e.target.value)} aria-label="API token label" />
                <button type="submit" className="nsg-btn-primary px-5 py-2.5 rounded-xl text-sm whitespace-nowrap shrink-0 cursor-pointer">
                  Generate Token
                </button>
              </form>
              <div className="nsg-glass rounded-2xl p-5">
                <h2 className="text-base font-bold text-white mb-3">Your API Tokens (Daily Limit: {apiData.dailyLimit})</h2>
                {apiData.tokens.length === 0 ? (
                  <EmptyState title="No tokens created" description="Generate a token above to shorten URLs via POST /api/v1/shorten." />
                ) : (
                  <div className="divide-y divide-white/5">
                    {apiData.tokens.map((t) => (
                      <div key={t.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-white">{t.label} <span className="text-xs font-mono text-slate-400">({t.prefix})</span></p>
                          <p className="text-xs text-slate-400">Today: {t.requestsToday} · Total: {t.requestsTotal} · <StatusText status={t.active ? 'active' : 'inactive'} /></p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button type="button" onClick={() => handleRegenToken(t.id)} className={BTN_SECONDARY_CLS}>Regenerate</button>
                          {t.active ? <button type="button" onClick={() => handleRevokeToken(t.id)} className={BTN_DANGER_CLS}>Revoke</button> : null}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="nsg-glass rounded-2xl p-5 space-y-3">
                <h3 className="text-sm font-bold text-white">JavaScript Example</h3>
                <pre className="p-4 rounded-xl bg-[#030508] font-mono text-xs text-[#d9ffe5] overflow-x-auto">{`const res = await fetch('${origin}/api/v1/shorten', {
  method: 'POST',
  headers: { 'Authorization': 'Bearer YOUR_TOKEN', 'Content-Type': 'application/json' },
  body: JSON.stringify({ url: 'https://example.com' })
});`}</pre>
              </div>
            </div>
          ) : null}

          {tab === 'support' ? (
            <div className="grid lg:grid-cols-12 gap-6">
              <form onSubmit={handleCreateTicket} className="lg:col-span-5 nsg-glass rounded-2xl p-5 space-y-3.5 h-fit">
                <h2 className="text-base font-bold text-white">Open Support Ticket</h2>
                <select className={INPUT_CLS} value={tCategory} onChange={(e) => setTCategory(e.target.value)} aria-label="Ticket category">
                  <option>General</option>
                  <option>Payments</option>
                  <option>Developer API</option>
                  <option>Account Status</option>
                </select>
                <input className={INPUT_CLS} placeholder="Subject" value={tSubject} onChange={(e) => setTSubject(e.target.value)} required />
                <textarea rows={4} className={INPUT_CLS} placeholder="Describe your issue..." value={tMessage} onChange={(e) => setTMessage(e.target.value)} required />
                <button type="submit" className="w-full py-2.5 rounded-xl text-sm nsg-btn-primary cursor-pointer">Submit Ticket</button>
              </form>
              <div className="lg:col-span-7 space-y-4">
                {tickets.length === 0 ? (
                  <div className="nsg-glass rounded-2xl p-5">
                    <EmptyState title="No support tickets" description="Need help with payouts or links? Create a ticket on the left." />
                  </div>
                ) : (
                  tickets.map((t) => (
                    <div key={t.id} className="nsg-glass rounded-2xl p-5 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-white text-sm">{t.subject}</p>
                          <p className="text-xs text-slate-400">#{t.id} · {t.category}</p>
                        </div>
                        <StatusText status={t.status} />
                      </div>
                      <div className="space-y-2 border-t border-white/10 pt-3">
                        {t.replies.map((r) => (
                          <div key={r.id} className={`p-3 rounded-xl text-xs ${r.senderType === 'admin' ? 'bg-[#00FF55]/10 border border-[#00FF55]/25' : 'bg-white/5'}`}>
                            <p className="font-semibold text-white">{r.senderName} <span className="font-normal text-slate-400">({r.senderType})</span></p>
                            <p className="mt-1 text-slate-200">{r.message}</p>
                          </div>
                        ))}
                      </div>
                      {t.status !== 'closed' ? (
                        <div className="flex gap-2">
                          <input
                            className={INPUT_CLS}
                            placeholder="Write a reply..."
                            value={replyDrafts[t.id] || ''}
                            onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))}
                          />
                          <button type="button" onClick={() => handleReplyTicket(t.id)} className={BTN_SECONDARY_CLS}>Reply</button>
                        </div>
                      ) : null}
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : null}

          {tab === 'notifications' ? (
            <div className="nsg-glass rounded-2xl p-5 space-y-3">
              <h2 className="text-base font-bold text-white">Notifications &amp; Announcements</h2>
              {notifications.length === 0 ? (
                <EmptyState title="All caught up" description="Announcements, payout alerts, and referral notifications appear here." />
              ) : (
                <div className="divide-y divide-white/5">
                  {notifications.map((n) => (
                    <div key={n.id} className="py-3.5 flex items-start justify-between gap-4">
                      <div>
                        <p className={`text-sm font-semibold ${n.read ? 'text-slate-300' : 'text-[#00FF55]'}`}>{n.title}</p>
                        <p className="text-xs text-slate-400 mt-0.5">{n.message}</p>
                      </div>
                      {!n.read ? (
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/user/notifications/${n.id}/read`, { method: 'POST', auth: 'user' });
                            loadTab('notifications');
                          }}
                          className={BTN_SECONDARY_CLS}
                        >
                          Mark Read
                        </button>
                      ) : (
                        <span className="text-xs text-slate-500">Read</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {tab === 'profile' ? (
            <div className="grid lg:grid-cols-2 gap-6">
              <form onSubmit={handleSaveProfile} className="nsg-glass rounded-2xl p-6 space-y-4">
                <h2 className="text-base font-bold text-white">Profile &amp; Payment Info</h2>
                <div>
                  <label htmlFor="p-name" className="block text-xs text-slate-300 mb-1">Full Name</label>
                  <input id="p-name" className={INPUT_CLS} value={pName} onChange={(e) => setPName(e.target.value)} />
                </div>
                <div>
                  <label htmlFor="p-pm" className="block text-xs text-slate-300 mb-1">Default Payment Method</label>
                  <select id="p-pm" className={INPUT_CLS} value={pMethod} onChange={(e) => setPMethod(e.target.value as WithdrawalMethod)}>
                    <option value="bkash">bKash</option>
                    <option value="nagad">Nagad</option>
                    <option value="rocket">Rocket</option>
                    <option value="bank">Bank Transfer</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="p-acc" className="block text-xs text-slate-300 mb-1">Payment Account Details</label>
                  <input id="p-acc" className={INPUT_CLS} value={pAccount} onChange={(e) => setPAccount(e.target.value)} />
                </div>
                <div className="space-y-2 text-xs text-slate-300">
                  <label className="flex items-center gap-2"><input type="checkbox" checked={pNotifyEmail} onChange={(e) => setPNotifyEmail(e.target.checked)} /> Account notices</label>
                  <label className="flex items-center gap-2"><input type="checkbox" checked={pNotifyWd} onChange={(e) => setPNotifyWd(e.target.checked)} /> Withdrawal status alerts</label>
                  <label className="flex items-center gap-2"><input type="checkbox" checked={pNotifyRef} onChange={(e) => setPNotifyRef(e.target.checked)} /> Referral alerts</label>
                </div>
                <button type="submit" className="nsg-btn-primary px-6 py-2.5 rounded-xl text-sm cursor-pointer">Save Profile</button>
              </form>

              <form onSubmit={handleChangePassword} className="nsg-glass rounded-2xl p-6 space-y-4 h-fit">
                <h2 className="text-base font-bold text-white">Change Password</h2>
                <div>
                  <label htmlFor="cp-cur" className="block text-xs text-slate-300 mb-1">Current Password</label>
                  <input id="cp-cur" type="password" className={INPUT_CLS} value={curPw} onChange={(e) => setCurPw(e.target.value)} required />
                </div>
                <div>
                  <label htmlFor="cp-new" className="block text-xs text-slate-300 mb-1">New Password (min 8 chars)</label>
                  <input id="cp-new" type="password" minLength={8} className={INPUT_CLS} value={newPw} onChange={(e) => setNewPw(e.target.value)} required />
                </div>
                <button type="submit" className={BTN_SECONDARY_CLS}>Update Password</button>
              </form>
            </div>
          ) : null}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-[#050b08]/95 border-t border-white/10 grid grid-cols-4" aria-label="Mobile user navigation">
        {([
          ['overview', 'Home', LayoutDashboard],
          ['analytics', 'Analytics', BarChart3],
          ['wallet', 'Wallet', WalletIcon],
          ['profile', 'Profile', UserIcon],
        ] as const).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${tab === id ? 'text-[#00FF55]' : 'text-slate-400'}`}
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </nav>

      <Modal open={Boolean(editingLink)} title="Edit Short Link" onClose={() => setEditingLink(null)}>
        {editingLink ? (
          <form onSubmit={handleSaveEditLink} className="space-y-4">
            <div>
              <label className="block text-xs text-slate-300 mb-1">Title</label>
              <input className={INPUT_CLS} value={editingLink.title} onChange={(e) => setEditingLink({ ...editingLink, title: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Destination URL</label>
              <input className={INPUT_CLS} value={editingLink.originalUrl} onChange={(e) => setEditingLink({ ...editingLink, originalUrl: e.target.value })} />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input type="checkbox" checked={editingLink.active} onChange={(e) => setEditingLink({ ...editingLink, active: e.target.checked })} />
              Link Active
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingLink(null)} className={BTN_SECONDARY_CLS}>Cancel</button>
              <button type="submit" className="nsg-btn-primary px-5 py-2 rounded-xl text-xs cursor-pointer">Save Changes</button>
            </div>
          </form>
        ) : null}
      </Modal>

      <QrModal alias={qrAlias} onClose={() => setQrAlias(null)} />
    </div>
  );
}

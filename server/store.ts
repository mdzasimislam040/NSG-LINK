import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  ActivityLog,
  AdminPermission,
  AdminRole,
  AdSettings,
  ApiLogRecord,
  ApiTokenRecord,
  ClickRecord,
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
} from '../src/lib/types.ts';
import { ROLE_DEFAULT_PERMISSIONS } from '../src/lib/domain.ts';

export interface StoredUser extends PublicUser {
  passwordHash: string;
}

export interface StoredAdmin {
  id: number;
  username: string;
  email: string;
  passwordHash: string;
  role: AdminRole;
  permissions: AdminPermission[];
  active: boolean;
  createdAt: string;
  lastLoginAt?: string | null;
}

export interface StoredApiToken extends ApiTokenRecord {
  tokenHash: string;
}

export interface DatabaseState {
  version: number;
  nextIds: Record<string, number>;
  users: StoredUser[];
  admins: StoredAdmin[];
  wallets: Wallet[];
  links: ShortLink[];
  clicks: ClickRecord[];
  transactions: TransactionRecord[];
  withdrawals: WithdrawalRecord[];
  referrals: ReferralRecord[];
  apiTokens: StoredApiToken[];
  apiLogs: ApiLogRecord[];
  tickets: SupportTicket[];
  notifications: NotificationItem[];
  activityLogs: ActivityLog[];
  loginLogs: LoginLog[];
  earningRates: EarningRates;
  adSettings: AdSettings;
  settings: SiteSettings;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'nsg-link-store.json');

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(plain: string, stored: string): boolean {
  if (!stored || !stored.includes(':')) return false;
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(plain, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function hashOpaqueToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function isoDaysAgo(days: number, hourOffset = 10): string {
  const d = new Date(Date.now() - days * 86_400_000);
  d.setUTCHours(hourOffset, (days * 17) % 60, 0, 0);
  return d.toISOString();
}

function createDefaultSettings(): SiteSettings {
  return {
    siteName: 'NSG LINK',
    tagline: 'Shorten • Share • Earn',
    developerCredit: 'Zasim YT',
    description: 'Complete URL Shortener, Link Monetization & Admin Control Platform built for creators, marketers, and web publishers.',
    seoTitle: 'NSG LINK — Shorten • Share • Earn',
    seoDescription: 'Shorten URLs, track real-time analytics, and earn in BDT and USD with NSG LINK.',
    contactEmail: 'support@nsglink.example',
    footerText: 'NSG LINK — Complete URL Shortener & Earning Platform. Developed by Zasim YT.',
    registrationEnabled: true,
    maintenanceMode: false,
    defaultCurrency: 'USD',
    timezone: 'Asia/Dhaka',
    announcementBanner: '',
    referralCommissionPercent: 20,
    referralsEnabled: true,
    massShrinkerEnabled: true,
    massShrinkerMaxUrls: 20,
    apiEnabled: true,
    apiDailyLimit: 500,
    socialLinks: {
      youtube: 'https://youtube.com',
      telegram: 'https://t.me',
      facebook: 'https://facebook.com',
    },
    payments: {
      bkash: {
        enabled: true,
        label: 'bKash',
        minUsd: 1.0,
        minBdt: 100,
        instructions: 'Provide your personal bKash wallet number (01XXXXXXXXX). Payouts are processed manually by admin.',
      },
      nagad: {
        enabled: true,
        label: 'Nagad',
        minUsd: 1.0,
        minBdt: 100,
        instructions: 'Provide your personal Nagad wallet number (01XXXXXXXXX). Payouts are processed manually by admin.',
      },
      rocket: {
        enabled: true,
        label: 'Rocket',
        minUsd: 1.5,
        minBdt: 150,
        instructions: 'Provide your Rocket 12-digit account number. Payouts are processed manually by admin.',
      },
      bank: {
        enabled: true,
        label: 'Bank Transfer',
        minUsd: 10.0,
        minBdt: 1000,
        instructions: 'Provide Bank Name, Branch, Account Holder Name, and Account Number / Routing Number.',
      },
    },
    smtp: {
      host: '',
      port: 587,
      encryption: 'tls',
      username: '',
      senderName: 'NSG LINK',
      senderEmail: 'noreply@nsglink.example',
      configured: false,
    },
  };
}

function createInitialState(): DatabaseState {
  const users: StoredUser[] = [
    {
      id: 1,
      username: 'rahim_bd',
      email: 'rahim@example.com',
      fullName: 'Abdur Rahim',
      status: 'active',
      referralCode: 'NSGRAHIM',
      referredBy: null,
      paymentMethod: 'bkash',
      paymentAccount: '01711-000101',
      notifyEmail: true,
      notifyWithdrawals: true,
      notifyReferrals: true,
      createdAt: isoDaysAgo(42),
      lastActiveAt: isoDaysAgo(0, 8),
      passwordHash: 'seeded_locked',
    },
    {
      id: 2,
      username: 'tanvir_dev',
      email: 'tanvir@example.com',
      fullName: 'Tanvir Ahmed',
      status: 'active',
      referralCode: 'NSGTANV',
      referredBy: 1,
      paymentMethod: 'nagad',
      paymentAccount: '01812-000202',
      notifyEmail: true,
      notifyWithdrawals: true,
      notifyReferrals: true,
      createdAt: isoDaysAgo(31),
      lastActiveAt: isoDaysAgo(1, 14),
      passwordHash: 'seeded_locked',
    },
    {
      id: 3,
      username: 'anika_media',
      email: 'anika@example.com',
      fullName: 'Anika Rahman',
      status: 'active',
      referralCode: 'NSGANIK',
      referredBy: 1,
      paymentMethod: 'rocket',
      paymentAccount: '01913-0003034',
      notifyEmail: false,
      notifyWithdrawals: true,
      notifyReferrals: true,
      createdAt: isoDaysAgo(24),
      lastActiveAt: isoDaysAgo(0, 6),
      passwordHash: 'seeded_locked',
    },
    {
      id: 4,
      username: 'rohan_in',
      email: 'rohan@example.com',
      fullName: 'Rohan Sharma',
      status: 'suspended',
      statusReason: 'Automated traffic pattern under manual review',
      referralCode: 'NSGROHN',
      referredBy: 2,
      paymentMethod: 'bank',
      paymentAccount: 'HDFC ****4491',
      notifyEmail: true,
      notifyWithdrawals: true,
      notifyReferrals: false,
      createdAt: isoDaysAgo(19),
      lastActiveAt: isoDaysAgo(3, 19),
      passwordHash: 'seeded_locked',
    },
    {
      id: 5,
      username: 'bot_spam99',
      email: 'spam99@example.com',
      fullName: 'Spam Test Account',
      status: 'banned',
      statusReason: 'Confirmed invalid refresh abuse',
      referralCode: 'NSGSPAM',
      referredBy: null,
      notifyEmail: false,
      notifyWithdrawals: false,
      notifyReferrals: false,
      createdAt: isoDaysAgo(14),
      lastActiveAt: isoDaysAgo(9, 11),
      passwordHash: 'seeded_locked',
    },
    {
      id: 6,
      username: 'maya_blocked',
      email: 'maya@example.com',
      fullName: 'Maya Akter',
      status: 'blocked',
      statusReason: 'Pending payment account verification',
      referralCode: 'NSGMAYA',
      referredBy: 3,
      paymentMethod: 'bkash',
      paymentAccount: '01614-000606',
      notifyEmail: true,
      notifyWithdrawals: true,
      notifyReferrals: true,
      createdAt: isoDaysAgo(10),
      lastActiveAt: isoDaysAgo(2, 16),
      passwordHash: 'seeded_locked',
    },
  ];

  const wallets: Wallet[] = [
    { userId: 1, availableUsd: 18.45, pendingUsd: 2.15, approvedUsd: 24.8, totalEarnedUsd: 45.4, withdrawnUsd: 24.8, referralUsd: 6.4, availableBdt: 2214.0, pendingBdt: 258.0, totalEarnedBdt: 5448.0, withdrawnBdt: 2976.0, referralBdt: 768.0 },
    { userId: 2, availableUsd: 11.2, pendingUsd: 1.4, approvedUsd: 15.0, totalEarnedUsd: 27.6, withdrawnUsd: 15.0, referralUsd: 1.85, availableBdt: 1344.0, pendingBdt: 168.0, totalEarnedBdt: 3312.0, withdrawnBdt: 1800.0, referralBdt: 222.0 },
    { userId: 3, availableUsd: 8.95, pendingUsd: 0.75, approvedUsd: 5.5, totalEarnedUsd: 15.2, withdrawnUsd: 5.5, referralUsd: 0.9, availableBdt: 1074.0, pendingBdt: 90.0, totalEarnedBdt: 1824.0, withdrawnBdt: 660.0, referralBdt: 108.0 },
    { userId: 4, availableUsd: 3.1, pendingUsd: 4.5, approvedUsd: 0, totalEarnedUsd: 7.6, withdrawnUsd: 0, referralUsd: 0, availableBdt: 372.0, pendingBdt: 540.0, totalEarnedBdt: 912.0, withdrawnBdt: 0, referralBdt: 0 },
    { userId: 5, availableUsd: 0, pendingUsd: 0, approvedUsd: 0, totalEarnedUsd: 0, withdrawnUsd: 0, referralUsd: 0, availableBdt: 0, pendingBdt: 0, totalEarnedBdt: 0, withdrawnBdt: 0, referralBdt: 0 },
    { userId: 6, availableUsd: 4.25, pendingUsd: 0.6, approvedUsd: 0, totalEarnedUsd: 4.85, withdrawnUsd: 0, referralUsd: 0, availableBdt: 510.0, pendingBdt: 72.0, totalEarnedBdt: 582.0, withdrawnBdt: 0, referralBdt: 0 },
  ];

  const links: ShortLink[] = [
    { id: 1, userId: 1, ownerUsername: 'rahim_bd', alias: 'android-pack', originalUrl: 'https://developer.android.com/studio', title: 'Android Studio Guide', active: true, expiresAt: null, clicksTotal: 1420, clicksValid: 1295, clicksInvalid: 125, earningsUsd: 14.32, earningsBdt: 1718.4, flaggedSuspicious: false, createdAt: isoDaysAgo(26) },
    { id: 2, userId: 1, ownerUsername: 'rahim_bd', alias: 'web-tips', originalUrl: 'https://developer.mozilla.org/en-US/docs/Learn', title: 'MDN Web Docs Hub', active: true, expiresAt: null, clicksTotal: 980, clicksValid: 910, clicksInvalid: 70, earningsUsd: 9.85, earningsBdt: 1182.0, flaggedSuspicious: false, createdAt: isoDaysAgo(20) },
    { id: 3, userId: 2, ownerUsername: 'tanvir_dev', alias: 'php-docs', originalUrl: 'https://www.php.net/docs.php', title: 'PHP 8 Official Docs', active: true, expiresAt: null, clicksTotal: 745, clicksValid: 690, clicksInvalid: 55, earningsUsd: 7.42, earningsBdt: 890.4, flaggedSuspicious: false, createdAt: isoDaysAgo(16) },
    { id: 4, userId: 3, ownerUsername: 'anika_media', alias: 'design-kit', originalUrl: 'https://tailwindcss.com/docs', title: 'Tailwind UI Resources', active: true, expiresAt: null, clicksTotal: 520, clicksValid: 488, clicksInvalid: 32, earningsUsd: 5.18, earningsBdt: 621.6, flaggedSuspicious: false, createdAt: isoDaysAgo(12) },
    { id: 5, userId: 4, ownerUsername: 'rohan_in', alias: 'promo-drop', originalUrl: 'https://example.com/promo-offer', title: 'Promo Campaign Link', active: false, expiresAt: isoDaysAgo(2), clicksTotal: 390, clicksValid: 140, clicksInvalid: 250, earningsUsd: 1.15, earningsBdt: 138.0, flaggedSuspicious: true, createdAt: isoDaysAgo(9) },
    { id: 6, userId: 2, ownerUsername: 'tanvir_dev', alias: 'mysql-guide', originalUrl: 'https://dev.mysql.com/doc/', title: 'MySQL Reference', active: true, expiresAt: null, clicksTotal: 312, clicksValid: 294, clicksInvalid: 18, earningsUsd: 3.12, earningsBdt: 374.4, flaggedSuspicious: false, createdAt: isoDaysAgo(6) },
  ];

  const countries = ['Bangladesh', 'Bangladesh', 'Bangladesh', 'India', 'India', 'USA', 'UK', 'Others'];
  const devices = ['Mobile', 'Mobile', 'Desktop', 'Mobile', 'Tablet', 'Desktop'];
  const browsers = ['Chrome', 'Chrome', 'Safari', 'Firefox', 'Edge', 'Opera'];
  const osList = ['Android', 'Android', 'Windows', 'iOS', 'macOS', 'Linux'];
  const referrers = ['https://youtube.com', 'https://facebook.com', 'https://t.me', 'Direct', 'https://google.com'];

  const clicks: ClickRecord[] = [];
  let clickId = 1;
  for (let day = 13; day >= 0; day--) {
    const count = 8 + ((day * 5) % 9);
    for (let i = 0; i < count; i++) {
      const link = links[(day + i) % links.length];
      const country = countries[(day + i * 3) % countries.length];
      const valid = !((i === 4 && day % 2 === 0) || link.flaggedSuspicious);
      const earnedUsd = valid ? (country === 'USA' ? 0.01 : country === 'India' ? 0.004 : country === 'Bangladesh' ? 0.0035 : 0.0025) : 0;
      clicks.push({
        id: clickId++,
        linkId: link.id,
        alias: link.alias,
        userId: link.userId,
        ipHash: hashOpaqueToken(`192.0.2.${(day * 13 + i) % 240}`).slice(0, 14),
        country,
        device: devices[(day + i) % devices.length],
        browser: browsers[(day + i * 2) % browsers.length],
        os: osList[(day + i) % osList.length],
        referrer: referrers[(day + i) % referrers.length],
        valid,
        suspiciousReason: valid ? undefined : link.flaggedSuspicious ? 'Flagged link traffic pattern' : 'Duplicate window hit',
        earnedUsd,
        earnedBdt: Number((earnedUsd * 120).toFixed(4)),
        createdAt: isoDaysAgo(day, 6 + (i % 15)),
      });
    }
  }

  const withdrawals: WithdrawalRecord[] = [
    { id: 1, userId: 1, username: 'rahim_bd', method: 'bkash', currency: 'BDT', amount: 1500, accountDetails: '01711-000101 (Personal)', status: 'paid', transactionRef: 'BK98A71X22', adminNote: 'Paid manually via merchant wallet', createdAt: isoDaysAgo(11), updatedAt: isoDaysAgo(10) },
    { id: 2, userId: 2, username: 'tanvir_dev', method: 'nagad', currency: 'USD', amount: 5.5, accountDetails: '01812-000202 (Personal)', status: 'pending', adminNote: '', createdAt: isoDaysAgo(1), updatedAt: isoDaysAgo(1) },
    { id: 3, userId: 3, username: 'anika_media', method: 'rocket', currency: 'BDT', amount: 450, accountDetails: '01913-0003034', status: 'approved', adminNote: 'Scheduled for next payout batch', createdAt: isoDaysAgo(2), updatedAt: isoDaysAgo(1) },
    { id: 4, userId: 1, username: 'rahim_bd', method: 'bank', currency: 'USD', amount: 10.0, accountDetails: 'Dutch-Bangla Bank, Dhaka, A/C 110.105.004421', status: 'pending', adminNote: '', createdAt: isoDaysAgo(0, 4), updatedAt: isoDaysAgo(0, 4) },
    { id: 5, userId: 4, username: 'rohan_in', method: 'bank', currency: 'USD', amount: 12.0, accountDetails: 'HDFC ****4491', status: 'rejected', adminNote: 'Held due to invalid traffic audit', createdAt: isoDaysAgo(5), updatedAt: isoDaysAgo(4) },
  ];

  const transactions: TransactionRecord[] = [
    { id: 1, userId: 1, username: 'rahim_bd', type: 'click_earning', currency: 'USD', amount: 14.32, balanceAfter: 29.32, description: 'Eligible click earnings for /r/android-pack', reference: 'CLK-101', actor: 'system', createdAt: isoDaysAgo(4) },
    { id: 2, userId: 1, username: 'rahim_bd', type: 'referral_commission', currency: 'USD', amount: 3.25, balanceAfter: 32.57, description: '20% referral commission from tanvir_dev', reference: 'REF-201', actor: 'system', createdAt: isoDaysAgo(3) },
    { id: 3, userId: 1, username: 'rahim_bd', type: 'withdrawal_paid', currency: 'BDT', amount: -1500, balanceAfter: 2214.0, description: 'bKash withdrawal marked paid (BK98A71X22)', reference: 'WD-1', actor: 'admin', createdAt: isoDaysAgo(10) },
    { id: 4, userId: 2, username: 'tanvir_dev', type: 'withdrawal_hold', currency: 'USD', amount: -5.5, balanceAfter: 11.2, description: 'Hold placed for pending Nagad withdrawal #2', reference: 'WD-2', actor: 'tanvir_dev', createdAt: isoDaysAgo(1) },
    { id: 5, userId: 3, username: 'anika_media', type: 'click_earning', currency: 'USD', amount: 5.18, balanceAfter: 8.95, description: 'Eligible click earnings for /r/design-kit', reference: 'CLK-304', actor: 'system', createdAt: isoDaysAgo(2) },
  ];

  const referrals: ReferralRecord[] = [
    { id: 1, referrerId: 1, referrerUsername: 'rahim_bd', referredUserId: 2, referredUsername: 'tanvir_dev', commissionRate: 20, earnedUsd: 4.55, earnedBdt: 546, flagged: false, createdAt: isoDaysAgo(31) },
    { id: 2, referrerId: 1, referrerUsername: 'rahim_bd', referredUserId: 3, referredUsername: 'anika_media', commissionRate: 20, earnedUsd: 1.85, earnedBdt: 222, flagged: false, createdAt: isoDaysAgo(24) },
    { id: 3, referrerId: 2, referrerUsername: 'tanvir_dev', referredUserId: 4, referredUsername: 'rohan_in', commissionRate: 20, earnedUsd: 0.9, earnedBdt: 108, flagged: true, createdAt: isoDaysAgo(19) },
    { id: 4, referrerId: 3, referrerUsername: 'anika_media', referredUserId: 6, referredUsername: 'maya_blocked', commissionRate: 20, earnedUsd: 0.45, earnedBdt: 54, flagged: false, createdAt: isoDaysAgo(10) },
  ];

  const tickets: SupportTicket[] = [
    {
      id: 1,
      userId: 1,
      username: 'rahim_bd',
      category: 'Payments',
      subject: 'bKash payout confirmation timing',
      status: 'answered',
      createdAt: isoDaysAgo(4),
      updatedAt: isoDaysAgo(3),
      replies: [
        { id: 1, ticketId: 1, senderType: 'user', senderName: 'rahim_bd', message: 'Hello team, how long does a manual bKash withdrawal usually take after approval?', createdAt: isoDaysAgo(4) },
        { id: 2, ticketId: 1, senderType: 'admin', senderName: 'Support Team', message: 'Manual bKash payouts are typically processed within 24 hours after verification.', createdAt: isoDaysAgo(3) },
      ],
    },
    {
      id: 2,
      userId: 2,
      username: 'tanvir_dev',
      category: 'Developer API',
      subject: 'Requesting higher daily API rate limit',
      status: 'open',
      createdAt: isoDaysAgo(1),
      updatedAt: isoDaysAgo(1),
      replies: [
        { id: 3, ticketId: 2, senderType: 'user', senderName: 'tanvir_dev', message: 'I am integrating the NSG LINK API with my blog publisher. Can we raise the daily cap?', createdAt: isoDaysAgo(1) },
      ],
    },
  ];

  const notifications: NotificationItem[] = [
    { id: 1, userId: null, title: 'Welcome to NSG LINK', message: 'Shorten links, share responsibly, and earn in BDT and USD with transparent analytics.', kind: 'announcement', readBy: [], createdAt: isoDaysAgo(14) },
    { id: 2, userId: null, title: 'Referral Commission Active (20%)', message: 'Share your referral link and earn a configurable commission on eligible user earnings.', kind: 'referral', readBy: [], createdAt: isoDaysAgo(7) },
    { id: 3, userId: 1, title: 'Withdrawal #1 Paid', message: 'Your bKash payout of ৳1,500.00 has been marked paid. Reference: BK98A71X22.', kind: 'withdrawal', readBy: [], createdAt: isoDaysAgo(10) },
  ];

  const activityLogs: ActivityLog[] = [
    { id: 1, actor: 'system', actorRole: 'system', action: 'platform.seed', target: 'database', details: 'Initialized NSG LINK shared database schema and initial records.', createdAt: isoDaysAgo(14) },
    { id: 2, actor: 'system', actorRole: 'admin', action: 'user.ban', target: 'bot_spam99', details: 'Banned account for confirmed refresh abuse.', createdAt: isoDaysAgo(9) },
    { id: 3, actor: 'system', actorRole: 'finance_admin', action: 'withdrawal.paid', target: 'WD-1', details: 'Marked bKash payout BK98A71X22 as paid.', createdAt: isoDaysAgo(10) },
  ];

  const apiTokens: StoredApiToken[] = [
    { id: 1, userId: 1, username: 'rahim_bd', label: 'WordPress Blog Integration', prefix: 'nsg_8f4a...29c1', tokenHash: 'seeded_unusable', active: true, requestsToday: 42, requestsTotal: 1284, lastUsedAt: isoDaysAgo(0, 5), createdAt: isoDaysAgo(22) },
    { id: 2, userId: 2, username: 'tanvir_dev', label: 'Telegram Bot Linker', prefix: 'nsg_3d1b...7a0e', tokenHash: 'seeded_unusable', active: true, requestsToday: 18, requestsTotal: 492, lastUsedAt: isoDaysAgo(1, 12), createdAt: isoDaysAgo(15) },
  ];

  const apiLogs: ApiLogRecord[] = [
    { id: 1, userId: 1, tokenPrefix: 'nsg_8f4a...29c1', endpoint: '/api/v1/shorten', statusCode: 201, message: 'Created short link /r/android-pack', createdAt: isoDaysAgo(0, 5) },
    { id: 2, userId: 2, tokenPrefix: 'nsg_3d1b...7a0e', endpoint: '/api/v1/shorten', statusCode: 201, message: 'Created short link /r/mysql-guide', createdAt: isoDaysAgo(1, 12) },
    { id: 3, userId: 2, tokenPrefix: 'nsg_3d1b...7a0e', endpoint: '/api/v1/shorten', statusCode: 400, message: 'Blocked unsafe URL scheme', createdAt: isoDaysAgo(2, 9) },
  ];

  const loginLogs: LoginLog[] = [
    { id: 1, identifier: 'rahim_bd', scope: 'user', success: true, reason: 'Authenticated', ip: '103.112.x.x', createdAt: isoDaysAgo(0, 8) },
    { id: 2, identifier: 'bot_spam99', scope: 'user', success: false, reason: 'Account banned', ip: '198.51.x.x', createdAt: isoDaysAgo(4, 15) },
  ];

  return {
    version: 1,
    nextIds: {
      user: 7,
      admin: 1,
      link: 7,
      click: clickId,
      transaction: 6,
      withdrawal: 6,
      referral: 5,
      apiToken: 3,
      apiLog: 4,
      ticket: 3,
      reply: 4,
      notification: 4,
      activityLog: 4,
      loginLog: 3,
    },
    users,
    admins: [],
    wallets,
    links,
    clicks,
    transactions,
    withdrawals,
    referrals,
    apiTokens,
    apiLogs,
    tickets,
    notifications,
    activityLogs,
    loginLogs,
    earningRates: {
      enabled: true,
      bdCpmUsd: 3.5,
      inCpmUsd: 4.0,
      usCpmUsd: 10.0,
      otherCpmUsd: 2.5,
      bdtPerUsd: 120,
      dailyCapUsd: 25,
      minValidClickSeconds: 3,
      duplicateWindowMinutes: 30,
    },
    adSettings: {
      enabled: true,
      networkName: 'NSG Safe Sponsor Slots',
      steps: 4,
      countdownSeconds: 30,
      step1Seconds: 30,
      step2Seconds: 30,
      step3BlurSeconds: 15,
      step3WaitSeconds: 5,
      step4Seconds: 30,
      finalWaitSeconds: 5,
      pageTitle: 'Please Wait While Your Link Loads',
      pageSubtitle: 'Complete the verification progress below, then scroll down to continue safely.',
      scrollPromptText: 'Verification complete! Scroll down to the bottom and click Continue.',
      tapDualText: 'Tap Dual',
      pleaseWaitText: 'Please Wait',
      nextContinueText: 'Next Continue',
      getLinkText: 'Get Link',
      continueText: 'Continue',
      securityCheckText: 'Automatic Security Verification',
      slotTopText: 'Sponsor Banner Slot (728 × 90) — Configure safe network placement in Admin → Advertisements.',
      slotMidText: 'Native Sponsor Card (336 × 280) — Users are never forced to click ads.',
      slotBottomText: 'Footer Sponsor Slot (728 × 90) — Policy-compliant ad unit placeholder.',
      safeModeNote: 'Ads never force clicks. All redirects are verified server-side using signed expiring tokens.',
    },
    settings: createDefaultSettings(),
  };
}

let cachedState: DatabaseState | null = null;

export function getStore(): DatabaseState {
  if (cachedState) return cachedState;
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf8');
      const loaded = JSON.parse(raw) as DatabaseState;
      const defaults = createInitialState().adSettings;
      loaded.adSettings = { ...defaults, ...(loaded.adSettings || {}) };
      if (loaded.adSettings.continueText === 'Continue to Destination') {
        loaded.adSettings.continueText = defaults.continueText;
      }
      if (loaded.adSettings.steps < 4) {
        loaded.adSettings.steps = 4;
      }
      cachedState = loaded;
      return cachedState;
    }
  } catch {
    // Recover cleanly with fresh initial store if unreadable
  }
  cachedState = createInitialState();
  saveStore();
  return cachedState;
}

export function saveStore(): void {
  if (!cachedState) return;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DATA_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(cachedState, null, 2), 'utf8');
  fs.renameSync(tmpFile, DATA_FILE);
}

export function nextId(bucket: string): number {
  const db = getStore();
  const val = db.nextIds[bucket] || 1;
  db.nextIds[bucket] = val + 1;
  return val;
}

export function stripUser(u: StoredUser): PublicUser {
  const { passwordHash: _passwordHash, ...rest } = u;
  return rest;
}

export function stripAdmin(a: StoredAdmin) {
  const { passwordHash: _passwordHash, ...rest } = a;
  return rest;
}

export function getOrCreateWallet(userId: number): Wallet {
  const db = getStore();
  let wallet = db.wallets.find((w) => w.userId === userId);
  if (!wallet) {
    wallet = {
      userId,
      availableUsd: 0,
      pendingUsd: 0,
      approvedUsd: 0,
      totalEarnedUsd: 0,
      withdrawnUsd: 0,
      referralUsd: 0,
      availableBdt: 0,
      pendingBdt: 0,
      totalEarnedBdt: 0,
      withdrawnBdt: 0,
      referralBdt: 0,
    };
    db.wallets.push(wallet);
  }
  return wallet;
}

export function recordActivity(actor: string, actorRole: string, action: string, target: string, details: string): void {
  const db = getStore();
  db.activityLogs.unshift({
    id: nextId('activityLog'),
    actor,
    actorRole,
    action,
    target,
    details,
    createdAt: new Date().toISOString(),
  });
  if (db.activityLogs.length > 300) {
    db.activityLogs.length = 300;
  }
}

export function recordLogin(identifier: string, scope: 'user' | 'admin', success: boolean, reason: string, ip: string): void {
  const db = getStore();
  db.loginLogs.unshift({
    id: nextId('loginLog'),
    identifier,
    scope,
    success,
    reason,
    ip,
    createdAt: new Date().toISOString(),
  });
  if (db.loginLogs.length > 300) {
    db.loginLogs.length = 300;
  }
}

export function addTransaction(params: {
  userId: number;
  username?: string;
  type: TransactionRecord['type'];
  currency: 'USD' | 'BDT';
  amount: number;
  balanceAfter: number;
  description: string;
  reference: string;
  actor: string;
}): TransactionRecord {
  const db = getStore();
  const tx: TransactionRecord = {
    id: nextId('transaction'),
    ...params,
    amount: Number(params.amount.toFixed(4)),
    balanceAfter: Number(params.balanceAfter.toFixed(4)),
    createdAt: new Date().toISOString(),
  };
  db.transactions.unshift(tx);
  return tx;
}

export function pushNotification(params: {
  userId: number | null;
  title: string;
  message: string;
  kind: NotificationItem['kind'];
}): NotificationItem {
  const db = getStore();
  const note: NotificationItem = {
    id: nextId('notification'),
    ...params,
    readBy: [],
    createdAt: new Date().toISOString(),
  };
  db.notifications.unshift(note);
  return note;
}

export function isAdminSetupRequired(): boolean {
  const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
  if (envPasscode.length > 0) return false;
  const db = getStore();
  return !db.admins.some((a) => a.role === 'super_admin' && a.active && a.passwordHash);
}

export function ensureDefaultAlias(db: DatabaseState): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  for (let attempt = 0; attempt < 25; attempt++) {
    let alias = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) {
      alias += chars[bytes[i] % chars.length];
    }
    if (!db.links.some((l) => l.alias === alias)) {
      return alias;
    }
  }
  return `n${crypto.randomBytes(4).toString('hex')}`;
}

export function createAdminRecord(params: {
  username: string;
  email: string;
  password: string;
  role: AdminRole;
  permissions?: AdminPermission[];
}): StoredAdmin {
  const db = getStore();
  const admin: StoredAdmin = {
    id: nextId('admin'),
    username: params.username.trim().toLowerCase(),
    email: params.email.trim().toLowerCase(),
    passwordHash: hashPassword(params.password),
    role: params.role,
    permissions: params.permissions && params.permissions.length > 0
      ? params.permissions
      : [...ROLE_DEFAULT_PERMISSIONS[params.role]],
    active: true,
    createdAt: new Date().toISOString(),
    lastLoginAt: null,
  };
  db.admins.push(admin);
  return admin;
}

export function updateUserStatus(user: StoredUser, status: UserStatus, reason: string): void {
  user.status = status;
  user.statusReason = status === 'active' ? undefined : reason.trim() || undefined;
}

export function getPaymentMethodMin(method: WithdrawalMethod, currency: 'USD' | 'BDT'): number {
  const pm = getStore().settings.payments[method];
  if (!pm) return currency === 'BDT' ? 100 : 1;
  return currency === 'BDT' ? pm.minBdt : pm.minUsd;
}

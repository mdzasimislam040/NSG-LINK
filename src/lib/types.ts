export type UserStatus = 'active' | 'banned' | 'blocked' | 'suspended';
export type AdminRole = 'super_admin' | 'admin' | 'support_admin' | 'finance_admin';
export type WithdrawalMethod = 'bkash' | 'nagad' | 'rocket' | 'bank';
export type WithdrawalStatus = 'pending' | 'approved' | 'rejected' | 'paid';
export type TicketStatus = 'open' | 'pending' | 'answered' | 'closed';
export type Currency = 'USD' | 'BDT';

export type AdminPermission =
  | 'users'
  | 'links'
  | 'clicks'
  | 'finance'
  | 'withdrawals'
  | 'earnings'
  | 'ads'
  | 'api'
  | 'referrals'
  | 'tickets'
  | 'notifications'
  | 'settings'
  | 'admins'
  | 'logs';

export interface PublicUser {
  id: number;
  username: string;
  email: string;
  fullName: string;
  status: UserStatus;
  statusReason?: string;
  referralCode: string;
  referredBy?: number | null;
  paymentMethod?: WithdrawalMethod;
  paymentAccount?: string;
  notifyEmail: boolean;
  notifyWithdrawals: boolean;
  notifyReferrals: boolean;
  createdAt: string;
  lastActiveAt: string;
}

export interface Wallet {
  userId: number;
  availableUsd: number;
  pendingUsd: number;
  approvedUsd: number;
  totalEarnedUsd: number;
  withdrawnUsd: number;
  referralUsd: number;
  availableBdt: number;
  pendingBdt: number;
  totalEarnedBdt: number;
  withdrawnBdt: number;
  referralBdt: number;
}

export interface ShortLink {
  id: number;
  userId: number;
  ownerUsername?: string;
  alias: string;
  originalUrl: string;
  title: string;
  active: boolean;
  expiresAt?: string | null;
  clicksTotal: number;
  clicksValid: number;
  clicksInvalid: number;
  earningsUsd: number;
  earningsBdt: number;
  flaggedSuspicious: boolean;
  createdAt: string;
}

export interface ClickRecord {
  id: number;
  linkId: number;
  alias: string;
  userId: number;
  ipHash: string;
  country: string;
  device: string;
  browser: string;
  os: string;
  referrer: string;
  valid: boolean;
  suspiciousReason?: string;
  earnedUsd: number;
  earnedBdt: number;
  createdAt: string;
}

export interface TransactionRecord {
  id: number;
  userId: number;
  username?: string;
  type: 'click_earning' | 'referral_commission' | 'admin_credit' | 'admin_debit' | 'withdrawal_hold' | 'withdrawal_refund' | 'withdrawal_paid' | 'pending_approved';
  currency: Currency;
  amount: number;
  balanceAfter: number;
  description: string;
  reference: string;
  actor: string;
  createdAt: string;
}

export interface WithdrawalRecord {
  id: number;
  userId: number;
  username?: string;
  method: WithdrawalMethod;
  currency: Currency;
  amount: number;
  accountDetails: string;
  status: WithdrawalStatus;
  transactionRef?: string;
  adminNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReferralRecord {
  id: number;
  referrerId: number;
  referrerUsername: string;
  referredUserId: number;
  referredUsername: string;
  commissionRate: number;
  earnedUsd: number;
  earnedBdt: number;
  flagged: boolean;
  createdAt: string;
}

export interface ApiTokenRecord {
  id: number;
  userId: number;
  username?: string;
  label: string;
  prefix: string;
  active: boolean;
  requestsToday: number;
  requestsTotal: number;
  lastUsedAt?: string | null;
  createdAt: string;
}

export interface ApiLogRecord {
  id: number;
  userId: number;
  tokenPrefix: string;
  endpoint: string;
  statusCode: number;
  message: string;
  createdAt: string;
}

export interface SupportReply {
  id: number;
  ticketId: number;
  senderType: 'user' | 'admin';
  senderName: string;
  message: string;
  createdAt: string;
}

export interface SupportTicket {
  id: number;
  userId: number;
  username: string;
  category: string;
  subject: string;
  status: TicketStatus;
  createdAt: string;
  updatedAt: string;
  replies: SupportReply[];
}

export interface NotificationItem {
  id: number;
  userId: number | null; // null = broadcast announcement
  title: string;
  message: string;
  kind: 'info' | 'earning' | 'withdrawal' | 'referral' | 'support' | 'announcement';
  readBy: number[];
  createdAt: string;
}

export interface AdminUser {
  id: number;
  username: string;
  email: string;
  role: AdminRole;
  permissions: AdminPermission[];
  active: boolean;
  createdAt: string;
  lastLoginAt?: string | null;
}

export interface ActivityLog {
  id: number;
  actor: string;
  actorRole: string;
  action: string;
  target: string;
  details: string;
  createdAt: string;
}

export interface LoginLog {
  id: number;
  identifier: string;
  scope: 'user' | 'admin';
  success: boolean;
  reason: string;
  ip: string;
  createdAt: string;
}

export interface EarningRates {
  enabled: boolean;
  bdCpmUsd: number;
  inCpmUsd: number;
  usCpmUsd: number;
  otherCpmUsd: number;
  bdtPerUsd: number;
  dailyCapUsd: number;
  minValidClickSeconds: number;
  duplicateWindowMinutes: number;
}

export interface AdSettings {
  enabled: boolean;
  networkName: string;
  steps: number;
  countdownSeconds: number;
  step1Seconds: number;
  step2Seconds: number;
  step3BlurSeconds: number;
  step3WaitSeconds: number;
  step4Seconds: number;
  finalWaitSeconds: number;
  pageTitle: string;
  pageSubtitle: string;
  scrollPromptText: string;
  tapDualText: string;
  pleaseWaitText: string;
  nextContinueText: string;
  getLinkText: string;
  continueText: string;
  securityCheckText: string;
  slotTopText: string;
  slotMidText: string;
  slotBottomText: string;
  safeModeNote: string;
}

export interface PaymentMethodSetting {
  enabled: boolean;
  label: string;
  minUsd: number;
  minBdt: number;
  instructions: string;
}

export interface SiteSettings {
  siteName: string;
  tagline: string;
  developerCredit: string;
  description: string;
  seoTitle: string;
  seoDescription: string;
  contactEmail: string;
  footerText: string;
  registrationEnabled: boolean;
  maintenanceMode: boolean;
  defaultCurrency: Currency;
  timezone: string;
  announcementBanner: string;
  referralCommissionPercent: number;
  referralsEnabled: boolean;
  massShrinkerEnabled: boolean;
  massShrinkerMaxUrls: number;
  apiEnabled: boolean;
  apiDailyLimit: number;
  socialLinks: {
    youtube: string;
    telegram: string;
    facebook: string;
  };
  payments: Record<WithdrawalMethod, PaymentMethodSetting>;
  smtp: {
    host: string;
    port: number;
    encryption: 'none' | 'tls' | 'ssl';
    username: string;
    senderName: string;
    senderEmail: string;
    configured: boolean;
  };
}

export interface PublicSiteBootstrap {
  settings: {
    siteName: string;
    tagline: string;
    developerCredit: string;
    description: string;
    contactEmail: string;
    footerText: string;
    registrationEnabled: boolean;
    maintenanceMode: boolean;
    defaultCurrency: Currency;
    announcementBanner: string;
    referralCommissionPercent: number;
    massShrinkerMaxUrls: number;
    apiEnabled: boolean;
    socialLinks: SiteSettings['socialLinks'];
    payments: SiteSettings['payments'];
  };
  earningRates: Pick<EarningRates, 'bdCpmUsd' | 'inCpmUsd' | 'usCpmUsd' | 'otherCpmUsd' | 'bdtPerUsd' | 'enabled'>;
  adSettings: Pick<AdSettings, 'enabled' | 'steps' | 'countdownSeconds'>;
  stats: {
    totalUsers: number;
    totalLinks: number;
    totalClicks: number;
    totalEarningsUsd: number;
    totalEarningsBdt: number;
  };
  adminSetupRequired: boolean;
}

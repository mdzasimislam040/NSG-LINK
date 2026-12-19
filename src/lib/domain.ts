import type { AdminPermission, AdminRole, EarningRates, UserStatus, WithdrawalStatus } from './types.ts';

const RESERVED_ALIASES = new Set([
  'admin',
  'api',
  'auth',
  'dashboard',
  'login',
  'register',
  'logout',
  'about',
  'contact',
  'faq',
  'privacy',
  'terms',
  'docs',
  'install',
  'assets',
  'r',
  'user',
  'settings',
  'support',
  'wallet',
]);

export function validateSafeHttpUrl(raw: string): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Please enter a URL to shorten.' };
  }
  if (trimmed.length > 2048) {
    return { ok: false, error: 'URL exceeds the 2,048 character limit.' };
  }
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('file:')
  ) {
    return { ok: false, error: 'Only safe http:// or https:// web URLs are allowed.' };
  }
  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: 'Only http:// and https:// URLs are permitted.' };
    }
    const hostname = parsed.hostname.toLowerCase();
    if (!hostname || hostname.indexOf('.') === -1) {
      return { ok: false, error: 'Please provide a valid domain name.' };
    }
    if (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '0.0.0.0' ||
      hostname === '::1' ||
      hostname.endsWith('.local') ||
      /^10\./.test(hostname) ||
      /^192\.168\./.test(hostname) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(hostname) ||
      /^169\.254\./.test(hostname)
    ) {
      return { ok: false, error: 'Internal or loopback addresses cannot be shortened.' };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, error: 'The URL format is invalid.' };
  }
}

export function validateAlias(alias: string): { ok: true; alias: string } | { ok: false; error: string } {
  const cleaned = alias.trim().toLowerCase();
  if (!cleaned) {
    return { ok: false, error: 'Alias cannot be empty.' };
  }
  if (cleaned.length < 3 || cleaned.length > 32) {
    return { ok: false, error: 'Alias must be between 3 and 32 characters.' };
  }
  if (!/^[a-z0-9][a-z0-9-_]*$/.test(cleaned)) {
    return { ok: false, error: 'Use only lowercase letters, numbers, hyphens, or underscores.' };
  }
  if (RESERVED_ALIASES.has(cleaned)) {
    return { ok: false, error: `"${cleaned}" is a reserved system path.` };
  }
  return { ok: true, alias: cleaned };
}

export function parseMassUrls(rawText: string, maxUrls: number): {
  lines: string[];
  exceeded: boolean;
  totalSubmitted: number;
} {
  const rawLines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const safeMax = Math.max(1, Math.min(100, Math.floor(maxUrls)));
  return {
    lines: rawLines.slice(0, safeMax),
    exceeded: rawLines.length > safeMax,
    totalSubmitted: rawLines.length,
  };
}

export function getCpmForCountry(country: string, rates: EarningRates): number {
  const norm = (country || '').trim().toLowerCase();
  if (norm === 'bangladesh' || norm === 'bd') return rates.bdCpmUsd;
  if (norm === 'india' || norm === 'in') return rates.inCpmUsd;
  if (norm === 'usa' || norm === 'united states' || norm === 'us') return rates.usCpmUsd;
  return rates.otherCpmUsd;
}

export function calculateClickEarning(
  country: string,
  rates: EarningRates,
  valid: boolean,
  todayUserEarnedUsd: number
): { earnedUsd: number; earnedBdt: number; capped: boolean } {
  if (!rates.enabled || !valid) {
    return { earnedUsd: 0, earnedBdt: 0, capped: false };
  }
  const cpm = getCpmForCountry(country, rates);
  const perClick = Number((cpm / 1000).toFixed(6));
  if (todayUserEarnedUsd >= rates.dailyCapUsd) {
    return { earnedUsd: 0, earnedBdt: 0, capped: true };
  }
  const allowedUsd = Math.min(perClick, Math.max(0, Number((rates.dailyCapUsd - todayUserEarnedUsd).toFixed(6))));
  const earnedBdt = Number((allowedUsd * rates.bdtPerUsd).toFixed(4));
  return {
    earnedUsd: allowedUsd,
    earnedBdt,
    capped: allowedUsd < perClick,
  };
}

export function calculateReferralCommission(amount: number, commissionPercent: number, enabled: boolean): number {
  if (!enabled || amount <= 0 || commissionPercent <= 0) return 0;
  const clamped = Math.min(80, Math.max(0, commissionPercent));
  return Number(((amount * clamped) / 100).toFixed(6));
}

export function parseUserAgentSummary(ua: string): { device: string; browser: string; os: string } {
  const s = (ua || '').toLowerCase();
  let device = 'Desktop';
  if (/tablet|ipad/.test(s)) device = 'Tablet';
  else if (/mobile|android|iphone|ipod/.test(s)) device = 'Mobile';

  let browser = 'Other';
  if (/edg\//.test(s)) browser = 'Edge';
  else if (/opr\/|opera/.test(s)) browser = 'Opera';
  else if (/chrome\//.test(s) && !/edg\//.test(s)) browser = 'Chrome';
  else if (/firefox\//.test(s)) browser = 'Firefox';
  else if (/safari\//.test(s) && !/chrome\//.test(s)) browser = 'Safari';

  let os = 'Other';
  if (/android/.test(s)) os = 'Android';
  else if (/iphone|ipad|ipod/.test(s)) os = 'iOS';
  else if (/windows/.test(s)) os = 'Windows';
  else if (/mac os x|macintosh/.test(s)) os = 'macOS';
  else if (/linux/.test(s)) os = 'Linux';

  return { device, browser, os };
}

export function getUserStatusMessage(status: UserStatus, reason?: string): string | null {
  if (status === 'active') return null;
  const suffix = reason ? ` Reason: ${reason}` : '';
  if (status === 'banned') return `Your account has been permanently banned by administration.${suffix}`;
  if (status === 'blocked') return `Your account is currently blocked from accessing links and payouts.${suffix}`;
  return `Your account is temporarily suspended pending review.${suffix}`;
}

export function canTransitionWithdrawal(current: WithdrawalStatus, next: WithdrawalStatus): boolean {
  const map: Record<WithdrawalStatus, WithdrawalStatus[]> = {
    pending: ['approved', 'rejected', 'paid'],
    approved: ['paid', 'rejected'],
    rejected: [],
    paid: [],
  };
  return map[current].includes(next);
}

export const ROLE_DEFAULT_PERMISSIONS: Record<AdminRole, AdminPermission[]> = {
  super_admin: [
    'users', 'links', 'clicks', 'finance', 'withdrawals', 'earnings',
    'ads', 'api', 'referrals', 'tickets', 'notifications', 'settings', 'admins', 'logs',
  ],
  admin: [
    'users', 'links', 'clicks', 'finance', 'withdrawals', 'earnings',
    'ads', 'api', 'referrals', 'tickets', 'notifications', 'settings', 'logs',
  ],
  support_admin: ['users', 'links', 'tickets', 'notifications'],
  finance_admin: ['finance', 'withdrawals', 'earnings', 'clicks', 'logs'],
};

export function hasAdminPermission(
  role: AdminRole,
  permissions: AdminPermission[],
  required: AdminPermission
): boolean {
  if (role === 'super_admin') return true;
  return permissions.includes(required);
}

export function formatMoney(amount: number, currency: 'USD' | 'BDT' = 'USD'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (currency === 'BDT') {
    return `৳${safe.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `$${safe.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
}

export function formatCompact(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return String(num);
}

export function sanitizeCsvCell(value: string): string {
  const str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function isLinkExpired(expiresAt?: string | null, nowIso: string = new Date().toISOString()): boolean {
  if (!expiresAt) return false;
  return new Date(expiresAt).getTime() <= new Date(nowIso).getTime();
}

export type RedirectStageKind = 'progress_scroll' | 'blur_tap_dual' | 'security_final';

export interface RedirectStageMeta {
  stage: number;
  totalStages: number;
  kind: RedirectStageKind;
  primarySeconds: number;
  secondarySeconds: number;
  title: string;
}

export function getRedirectStageMeta(
  stage: number,
  cfg: {
    step1Seconds: number;
    step2Seconds: number;
    step3BlurSeconds: number;
    step3WaitSeconds: number;
    step4Seconds: number;
    finalWaitSeconds: number;
  }
): RedirectStageMeta {
  const s = Math.max(1, Math.min(5, Math.floor(stage)));
  if (s === 1) {
    return { stage: 1, totalStages: 5, kind: 'progress_scroll', primarySeconds: cfg.step1Seconds, secondarySeconds: 0, title: 'Advertisement Step 1' };
  }
  if (s === 2) {
    return { stage: 2, totalStages: 5, kind: 'progress_scroll', primarySeconds: cfg.step2Seconds, secondarySeconds: 0, title: 'Advertisement Step 2' };
  }
  if (s === 3) {
    return { stage: 3, totalStages: 5, kind: 'blur_tap_dual', primarySeconds: cfg.step3BlurSeconds, secondarySeconds: cfg.step3WaitSeconds, title: 'Advertisement Step 3' };
  }
  if (s === 4) {
    return { stage: 4, totalStages: 5, kind: 'progress_scroll', primarySeconds: cfg.step4Seconds, secondarySeconds: 0, title: 'Advertisement Step 4' };
  }
  return { stage: 5, totalStages: 5, kind: 'security_final', primarySeconds: cfg.finalWaitSeconds, secondarySeconds: 0, title: 'Final Security Verification' };
}

export function calculateProgressPercent(elapsedMs: number, durationSeconds: number): number {
  const totalMs = Math.max(1000, durationSeconds * 1000);
  const clamped = Math.max(0, Math.min(totalMs, elapsedMs));
  return Math.max(1, Math.min(100, Math.round((clamped / totalMs) * 100)));
}


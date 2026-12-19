import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import QRCode from 'qrcode';
import {
  calculateClickEarning,
  calculateReferralCommission,
  canTransitionWithdrawal,
  getRedirectStageMeta,
  getUserStatusMessage,
  hasAdminPermission,
  isLinkExpired,
  parseMassUrls,
  parseUserAgentSummary,
  ROLE_DEFAULT_PERMISSIONS,
  validateAlias,
  validateSafeHttpUrl,
} from './src/lib/domain.ts';
import type {
  AdminPermission,
  AdminRole,
  Currency,
  TicketStatus,
  UserStatus,
  WithdrawalMethod,
  WithdrawalStatus,
} from './src/lib/types.ts';
import { buildInfinityFreePhpZip } from './server/phpExport.ts';
import {
  addTransaction,
  createAdminRecord,
  ensureDefaultAlias,
  getOrCreateWallet,
  getPaymentMethodMin,
  getStore,
  hashOpaqueToken,
  hashPassword,
  isAdminSetupRequired,
  nextId,
  pushNotification,
  recordActivity,
  recordLogin,
  saveStore,
  stripAdmin,
  stripUser,
  updateUserStatus,
  verifyPassword,
  type StoredAdmin,
  type StoredUser,
} from './server/store.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const SIGNING_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

// Login rate limiter (in-memory sliding window)
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(key: string, maxAttempts = 12, windowMs = 60_000): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxAttempts) return false;
  entry.count += 1;
  return true;
}

function signToken(payload: Record<string, unknown>, ttlSeconds = 86_400): string {
  const body = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(body), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SIGNING_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken<T extends Record<string, unknown>>(token: string): T | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expected = crypto.createHmac('sha256', SIGNING_SECRET).update(encoded).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as T & { exp?: number };
    if (typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function extractBearer(req: Request): string {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  return '';
}

function safeIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  const raw = typeof fwd === 'string' ? fwd.split(',')[0].trim() : req.socket.remoteAddress || 'unknown';
  return raw;
}

function inferCountryFromHeaders(req: Request): string {
  const countryHeader = String(req.headers['cf-ipcountry'] || req.headers['x-country-code'] || '').toUpperCase();
  if (countryHeader === 'BD') return 'Bangladesh';
  if (countryHeader === 'IN') return 'India';
  if (countryHeader === 'US') return 'USA';
  if (countryHeader === 'GB') return 'UK';
  const lang = String(req.headers['accept-language'] || '').toLowerCase();
  if (lang.includes('bn')) return 'Bangladesh';
  if (lang.includes('hi') || lang.includes('en-in')) return 'India';
  if (lang.includes('en-us')) return 'USA';
  if (lang.includes('en-gb')) return 'UK';
  return 'Bangladesh';
}

interface AuthedRequest extends Request {
  authUser?: StoredUser;
  authAdmin?: StoredAdmin;
}

function requireUser(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractBearer(req);
  const payload = verifyToken<{ scope: string; uid: number }>(token);
  if (!payload || payload.scope !== 'user') {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const user = getStore().users.find((u) => u.id === payload.uid);
  if (!user) {
    res.status(401).json({ error: 'Account not found.' });
    return;
  }
  const restricted = getUserStatusMessage(user.status, user.statusReason);
  if (restricted) {
    res.status(403).json({ error: restricted, status: user.status });
    return;
  }
  user.lastActiveAt = new Date().toISOString();
  req.authUser = user;
  next();
}

function requireAdmin(requiredPerm?: AdminPermission) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const token = extractBearer(req);
    const payload = verifyToken<{ scope: string; aid: number; envAdmin?: boolean; role?: AdminRole }>(token);
    if (!payload || payload.scope !== 'admin') {
      res.status(401).json({ error: 'Administrator sign-in required.' });
      return;
    }
    let admin: StoredAdmin | undefined;
    if (payload.envAdmin) {
      admin = {
        id: 0,
        username: 'env_super_admin',
        email: getStore().settings.contactEmail,
        passwordHash: '',
        role: 'super_admin',
        permissions: [...ROLE_DEFAULT_PERMISSIONS.super_admin],
        active: true,
        createdAt: new Date().toISOString(),
      };
    } else {
      admin = getStore().admins.find((a) => a.id === payload.aid && a.active);
    }
    if (!admin) {
      res.status(401).json({ error: 'Administrator account is inactive or unavailable.' });
      return;
    }
    if (requiredPerm && !hasAdminPermission(admin.role, admin.permissions, requiredPerm)) {
      res.status(403).json({ error: 'Your role does not have permission for this action.' });
      return;
    }
    req.authAdmin = admin;
    next();
  };
}

function buildDailySeries(clicks: { createdAt: string; valid: boolean; earnedUsd: number }[], days = 7) {
  const buckets = new Map<string, { label: string; date: string; clicks: number; valid: number; invalid: number; earningsUsd: number }>();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86_400_000);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-US', { weekday: days <= 7 ? 'short' : undefined, month: days > 7 ? 'short' : undefined, day: days > 7 ? 'numeric' : undefined });
    buckets.set(key, { label, date: key, clicks: 0, valid: 0, invalid: 0, earningsUsd: 0 });
  }
  for (const c of clicks) {
    const key = c.createdAt.slice(0, 10);
    const b = buckets.get(key);
    if (!b) continue;
    b.clicks += 1;
    if (c.valid) b.valid += 1;
    else b.invalid += 1;
    b.earningsUsd = Number((b.earningsUsd + c.earnedUsd).toFixed(4));
  }
  return Array.from(buckets.values());
}

function buildBreakdown(items: string[]) {
  const map = new Map<string, number>();
  for (const item of items) {
    const k = item || 'Others';
    map.set(k, (map.get(k) || 0) + 1);
  }
  const total = items.length || 1;
  return Array.from(map.entries())
    .map(([name, count]) => ({
      name,
      count,
      percentage: Number(((count / total) * 100).toFixed(1)),
    }))
    .sort((a, b) => b.count - a.count);
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '512kb' }));

  // Basic security headers (no X-Frame-Options to remain iframe-friendly)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // ---- PUBLIC BOOTSTRAP ----
  app.get('/api/bootstrap', (_req, res) => {
    const db = getStore();
    const totalEarningsUsd = Number(db.wallets.reduce((s, w) => s + w.totalEarnedUsd, 0).toFixed(2));
    const totalEarningsBdt = Number(db.wallets.reduce((s, w) => s + w.totalEarnedBdt, 0).toFixed(2));
    const totalClicks = db.links.reduce((s, l) => s + l.clicksTotal, 0);
    res.json({
      settings: {
        siteName: db.settings.siteName,
        tagline: db.settings.tagline,
        developerCredit: db.settings.developerCredit,
        description: db.settings.description,
        contactEmail: db.settings.contactEmail,
        footerText: db.settings.footerText,
        registrationEnabled: db.settings.registrationEnabled,
        maintenanceMode: db.settings.maintenanceMode,
        defaultCurrency: db.settings.defaultCurrency,
        announcementBanner: db.settings.announcementBanner,
        referralCommissionPercent: db.settings.referralCommissionPercent,
        massShrinkerMaxUrls: db.settings.massShrinkerMaxUrls,
        apiEnabled: db.settings.apiEnabled,
        socialLinks: db.settings.socialLinks,
        payments: db.settings.payments,
      },
      earningRates: {
        enabled: db.earningRates.enabled,
        bdCpmUsd: db.earningRates.bdCpmUsd,
        inCpmUsd: db.earningRates.inCpmUsd,
        usCpmUsd: db.earningRates.usCpmUsd,
        otherCpmUsd: db.earningRates.otherCpmUsd,
        bdtPerUsd: db.earningRates.bdtPerUsd,
      },
      adSettings: {
        enabled: db.adSettings.enabled,
        steps: db.adSettings.steps,
        countdownSeconds: db.adSettings.countdownSeconds,
      },
      stats: {
        totalUsers: db.users.length,
        totalLinks: db.links.length,
        totalClicks,
        totalEarningsUsd,
        totalEarningsBdt,
      },
      adminSetupRequired: isAdminSetupRequired(),
    });
  });

  // ---- PUBLIC SHORTENER ----
  app.post('/api/public/shorten', (req, res) => {
    const ip = safeIp(req);
    if (!checkRateLimit(`pub-short:${ip}`, 30, 60_000)) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
      return;
    }
    const db = getStore();
    if (db.settings.maintenanceMode) {
      res.status(503).json({ error: 'Platform is temporarily in maintenance mode.' });
      return;
    }
    const parsedUrl = validateSafeHttpUrl(String(req.body?.url || ''));
    if (!parsedUrl.ok) {
      res.status(400).json({ error: parsedUrl.error });
      return;
    }
    let alias = '';
    const customAlias = String(req.body?.alias || '').trim();
    if (customAlias) {
      const checked = validateAlias(customAlias);
      if (!checked.ok) {
        res.status(400).json({ error: checked.error });
        return;
      }
      if (db.links.some((l) => l.alias === checked.alias)) {
        res.status(409).json({ error: 'That custom alias is already taken.' });
        return;
      }
      alias = checked.alias;
    } else {
      alias = ensureDefaultAlias(db);
    }

    const link = {
      id: nextId('link'),
      userId: 0,
      ownerUsername: 'guest',
      alias,
      originalUrl: parsedUrl.url,
      title: String(req.body?.title || '').trim().slice(0, 120) || new URL(parsedUrl.url).hostname,
      active: true,
      expiresAt: null,
      clicksTotal: 0,
      clicksValid: 0,
      clicksInvalid: 0,
      earningsUsd: 0,
      earningsBdt: 0,
      flaggedSuspicious: false,
      createdAt: new Date().toISOString(),
    };
    db.links.unshift(link);
    saveStore();
    res.status(201).json({ link, shortPath: `/r/${link.alias}` });
  });

  app.post('/api/public/contact', (req, res) => {
    const name = String(req.body?.name || '').trim().slice(0, 100);
    const email = String(req.body?.email || '').trim().slice(0, 140);
    const message = String(req.body?.message || '').trim().slice(0, 1500);
    if (!name || !email.includes('@') || message.length < 10) {
      res.status(400).json({ error: 'Please provide your name, a valid email, and a message (at least 10 characters).' });
      return;
    }
    recordActivity(email, 'visitor', 'contact.message', name, message);
    saveStore();
    res.json({ ok: true, message: 'Message received. Note: Automated email notifications require external SMTP on compatible hosting.' });
  });

  // ---- QR CODE ENDPOINT ----
  app.get('/api/qr/:alias', async (req, res) => {
    const alias = String(req.params.alias || '').replace(/[^a-zA-Z0-9_-]/g, '');
    const db = getStore();
    const link = db.links.find((l) => l.alias === alias);
    if (!link) {
      res.status(404).json({ error: 'Link not found.' });
      return;
    }
    const base = `${req.protocol}://${req.get('host')}`;
    const target = `${base}/r/${link.alias}`;
    const dataUrl = await QRCode.toDataURL(target, {
      margin: 2,
      width: 260,
      color: { dark: '#00FF55', light: '#030508' },
    });
    res.json({ dataUrl, target });
  });

  // ---- REDIRECT INTERSTITIAL FLOW ----
  app.get('/api/redirect/:alias', (req, res) => {
    const db = getStore();
    const alias = String(req.params.alias || '').trim().toLowerCase();
    const link = db.links.find((l) => l.alias === alias);
    if (!link) {
      res.status(404).json({ error: 'Short link not found.' });
      return;
    }
    if (!link.active) {
      res.status(403).json({ error: 'This short link has been deactivated by its owner or administrator.' });
      return;
    }
    if (isLinkExpired(link.expiresAt)) {
      res.status(410).json({ error: 'This short link has expired.' });
      return;
    }

    const totalSteps = db.adSettings.enabled ? 5 : 0;
    if (totalSteps === 0) {
      // Direct click record & safe redirect URL when ad system is OFF
      const destCheck = validateSafeHttpUrl(link.originalUrl);
      if (!destCheck.ok) {
        res.status(400).json({ error: 'Destination URL blocked for safety.' });
        return;
      }
      const country = inferCountryFromHeaders(req);
      const ua = parseUserAgentSummary(String(req.headers['user-agent'] || ''));
      const ipHash = hashOpaqueToken(safeIp(req)).slice(0, 14);
      const cutoff = Date.now() - db.earningRates.duplicateWindowMinutes * 60_000;
      const isDup = db.clicks.some((c) => c.linkId === link.id && c.ipHash === ipHash && new Date(c.createdAt).getTime() > cutoff);
      const valid = !isDup && !link.flaggedSuspicious;
      const todayPrefix = new Date().toISOString().slice(0, 10);
      const todayEarned = db.clicks
        .filter((c) => c.userId === link.userId && c.createdAt.startsWith(todayPrefix))
        .reduce((s, c) => s + c.earnedUsd, 0);
      const earn = link.userId > 0 ? calculateClickEarning(country, db.earningRates, valid, todayEarned) : { earnedUsd: 0, earnedBdt: 0, capped: false };
      link.clicksTotal += 1;
      if (valid) link.clicksValid += 1;
      else link.clicksInvalid += 1;
      link.earningsUsd = Number((link.earningsUsd + earn.earnedUsd).toFixed(6));
      link.earningsBdt = Number((link.earningsBdt + earn.earnedBdt).toFixed(4));
      db.clicks.unshift({
        id: nextId('click'),
        linkId: link.id,
        alias: link.alias,
        userId: link.userId,
        ipHash,
        country,
        device: ua.device,
        browser: ua.browser,
        os: ua.os,
        referrer: String(req.headers.referer || 'Direct').slice(0, 200),
        valid,
        suspiciousReason: isDup ? 'Duplicate click window' : undefined,
        earnedUsd: earn.earnedUsd,
        earnedBdt: earn.earnedBdt,
        createdAt: new Date().toISOString(),
      });
      if (link.userId > 0 && earn.earnedUsd > 0) {
        const w = getOrCreateWallet(link.userId);
        w.availableUsd = Number((w.availableUsd + earn.earnedUsd).toFixed(6));
        w.totalEarnedUsd = Number((w.totalEarnedUsd + earn.earnedUsd).toFixed(6));
        w.availableBdt = Number((w.availableBdt + earn.earnedBdt).toFixed(4));
        w.totalEarnedBdt = Number((w.totalEarnedBdt + earn.earnedBdt).toFixed(4));
      }
      saveStore();
      res.json({ direct: true, destinationUrl: destCheck.url, alias: link.alias, title: link.title });
      return;
    }

    const stageMeta = getRedirectStageMeta(1, db.adSettings);
    const token = signToken({ scope: 'redirect', lid: link.id, step: 1, issuedAt: Date.now() }, 900);
    res.json({
      direct: false,
      alias: link.alias,
      title: link.title,
      step: stageMeta.stage,
      totalSteps: stageMeta.totalStages,
      stageKind: stageMeta.kind,
      primarySeconds: stageMeta.primarySeconds,
      secondarySeconds: stageMeta.secondarySeconds,
      stageTitle: stageMeta.title,
      token,
      ad: {
        networkName: db.adSettings.networkName,
        pageTitle: db.adSettings.pageTitle,
        pageSubtitle: db.adSettings.pageSubtitle,
        scrollPromptText: db.adSettings.scrollPromptText,
        tapDualText: db.adSettings.tapDualText,
        pleaseWaitText: db.adSettings.pleaseWaitText,
        nextContinueText: db.adSettings.nextContinueText,
        getLinkText: db.adSettings.getLinkText,
        continueText: db.adSettings.continueText,
        securityCheckText: db.adSettings.securityCheckText,
        slotTopText: db.adSettings.slotTopText,
        slotMidText: db.adSettings.slotMidText,
        slotBottomText: db.adSettings.slotBottomText,
        safeModeNote: db.adSettings.safeModeNote,
      },
    });
  });

  app.post('/api/redirect/:alias/advance', (req, res) => {
    const db = getStore();
    const alias = String(req.params.alias || '').trim().toLowerCase();
    const link = db.links.find((l) => l.alias === alias && l.active);
    if (!link || isLinkExpired(link.expiresAt)) {
      res.status(404).json({ error: 'Link is unavailable or expired.' });
      return;
    }
    const payload = verifyToken<{ scope: string; lid: number; step: number; issuedAt: number }>(String(req.body?.token || ''));
    if (!payload || payload.scope !== 'redirect' || payload.lid !== link.id) {
      res.status(400).json({ error: 'Invalid or expired redirect verification token. Please reload.' });
      return;
    }
    const currentMeta = getRedirectStageMeta(payload.step, db.adSettings);
    const requiredSec = currentMeta.primarySeconds + currentMeta.secondarySeconds;
    const elapsedSec = (Date.now() - payload.issuedAt) / 1000;
    if (elapsedSec < Math.max(0.8, requiredSec - 1.5)) {
      res.status(425).json({ error: `Please complete the ${requiredSec}-second verification timer before continuing.` });
      return;
    }

    if (payload.step < 5) {
      const nextStep = payload.step + 1;
      const nextMeta = getRedirectStageMeta(nextStep, db.adSettings);
      const nextToken = signToken({ scope: 'redirect', lid: link.id, step: nextStep, issuedAt: Date.now() }, 900);
      res.json({
        done: false,
        step: nextMeta.stage,
        totalSteps: nextMeta.totalStages,
        stageKind: nextMeta.kind,
        primarySeconds: nextMeta.primarySeconds,
        secondarySeconds: nextMeta.secondarySeconds,
        stageTitle: nextMeta.title,
        token: nextToken,
      });
      return;
    }

    const destCheck = validateSafeHttpUrl(link.originalUrl);
    if (!destCheck.ok) {
      res.status(400).json({ error: 'Destination URL failed safety check.' });
      return;
    }

    // Record real click + calculate earnings & referral commission atomically
    const country = inferCountryFromHeaders(req);
    const ua = parseUserAgentSummary(String(req.headers['user-agent'] || ''));
    const ipHash = hashOpaqueToken(safeIp(req)).slice(0, 14);
    const cutoff = Date.now() - db.earningRates.duplicateWindowMinutes * 60_000;
    const isDup = db.clicks.some((c) => c.linkId === link.id && c.ipHash === ipHash && new Date(c.createdAt).getTime() > cutoff);
    const owner = db.users.find((u) => u.id === link.userId);
    const ownerActive = !owner || owner.status === 'active';
    const valid = !isDup && !link.flaggedSuspicious && ownerActive;

    const todayPrefix = new Date().toISOString().slice(0, 10);
    const todayEarned = db.clicks
      .filter((c) => c.userId === link.userId && c.createdAt.startsWith(todayPrefix))
      .reduce((s, c) => s + c.earnedUsd, 0);
    const earn = link.userId > 0 ? calculateClickEarning(country, db.earningRates, valid, todayEarned) : { earnedUsd: 0, earnedBdt: 0, capped: false };

    link.clicksTotal += 1;
    if (valid) link.clicksValid += 1;
    else link.clicksInvalid += 1;
    link.earningsUsd = Number((link.earningsUsd + earn.earnedUsd).toFixed(6));
    link.earningsBdt = Number((link.earningsBdt + earn.earnedBdt).toFixed(4));

    const clickRecord = {
      id: nextId('click'),
      linkId: link.id,
      alias: link.alias,
      userId: link.userId,
      ipHash,
      country,
      device: ua.device,
      browser: ua.browser,
      os: ua.os,
      referrer: String(req.headers.referer || 'Direct').slice(0, 200),
      valid,
      suspiciousReason: !ownerActive ? 'Owner account restricted' : link.flaggedSuspicious ? 'Flagged link' : isDup ? 'Duplicate click window' : undefined,
      earnedUsd: earn.earnedUsd,
      earnedBdt: earn.earnedBdt,
      createdAt: new Date().toISOString(),
    };
    db.clicks.unshift(clickRecord);

    if (owner && earn.earnedUsd > 0) {
      const w = getOrCreateWallet(owner.id);
      w.availableUsd = Number((w.availableUsd + earn.earnedUsd).toFixed(6));
      w.totalEarnedUsd = Number((w.totalEarnedUsd + earn.earnedUsd).toFixed(6));
      w.availableBdt = Number((w.availableBdt + earn.earnedBdt).toFixed(4));
      w.totalEarnedBdt = Number((w.totalEarnedBdt + earn.earnedBdt).toFixed(4));

      addTransaction({
        userId: owner.id,
        username: owner.username,
        type: 'click_earning',
        currency: 'USD',
        amount: earn.earnedUsd,
        balanceAfter: w.availableUsd,
        description: `Verified click earning on /r/${link.alias} (${country})`,
        reference: `CLK-${clickRecord.id}`,
        actor: 'system',
      });

      if (owner.referredBy && owner.referredBy !== owner.id && db.settings.referralsEnabled) {
        const referrer = db.users.find((u) => u.id === owner.referredBy && u.status === 'active');
        if (referrer) {
          const commUsd = calculateReferralCommission(earn.earnedUsd, db.settings.referralCommissionPercent, true);
          const commBdt = Number((commUsd * db.earningRates.bdtPerUsd).toFixed(4));
          if (commUsd > 0) {
            const rw = getOrCreateWallet(referrer.id);
            rw.availableUsd = Number((rw.availableUsd + commUsd).toFixed(6));
            rw.referralUsd = Number((rw.referralUsd + commUsd).toFixed(6));
            rw.totalEarnedUsd = Number((rw.totalEarnedUsd + commUsd).toFixed(6));
            rw.availableBdt = Number((rw.availableBdt + commBdt).toFixed(4));
            rw.referralBdt = Number((rw.referralBdt + commBdt).toFixed(4));
            rw.totalEarnedBdt = Number((rw.totalEarnedBdt + commBdt).toFixed(4));
            const refRow = db.referrals.find((r) => r.referrerId === referrer.id && r.referredUserId === owner.id);
            if (refRow) {
              refRow.earnedUsd = Number((refRow.earnedUsd + commUsd).toFixed(6));
              refRow.earnedBdt = Number((refRow.earnedBdt + commBdt).toFixed(4));
            }
          }
        }
      }
    }

    saveStore();
    res.json({
      done: true,
      destinationUrl: destCheck.url,
      clickRecorded: true,
      valid,
      earnedUsd: earn.earnedUsd,
    });
  });

  // ---- USER AUTH ----
  app.post('/api/auth/register', (req, res) => {
    const db = getStore();
    if (!db.settings.registrationEnabled) {
      res.status(403).json({ error: 'New registrations are currently disabled by the administrator.' });
      return;
    }
    const username = String(req.body?.username || '').trim().toLowerCase();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const fullName = String(req.body?.fullName || username).trim().slice(0, 100);
    const password = String(req.body?.password || '');
    const refCode = String(req.body?.referralCode || '').trim().toUpperCase();

    if (!/^[a-z0-9_]{3,24}$/.test(username)) {
      res.status(400).json({ error: 'Username must be 3–24 characters using letters, numbers, or underscores.' });
      return;
    }
    if (!email || !email.includes('@') || !email.includes('.')) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }
    if (db.users.some((u) => u.username === username)) {
      res.status(409).json({ error: 'That username is already registered.' });
      return;
    }
    if (db.users.some((u) => u.email === email)) {
      res.status(409).json({ error: 'That email address is already registered.' });
      return;
    }

    let referredBy: number | null = null;
    if (refCode && db.settings.referralsEnabled) {
      const refOwner = db.users.find((u) => u.referralCode === refCode);
      if (refOwner && refOwner.email !== email) {
        referredBy = refOwner.id;
      }
    }

    const user: StoredUser = {
      id: nextId('user'),
      username,
      email,
      fullName,
      status: 'active',
      referralCode: `NSG${username.slice(0, 4).toUpperCase()}${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      referredBy,
      notifyEmail: true,
      notifyWithdrawals: true,
      notifyReferrals: true,
      createdAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
      passwordHash: hashPassword(password),
    };
    db.users.push(user);
    getOrCreateWallet(user.id);

    if (referredBy) {
      const refOwner = db.users.find((u) => u.id === referredBy);
      if (refOwner) {
        db.referrals.unshift({
          id: nextId('referral'),
          referrerId: refOwner.id,
          referrerUsername: refOwner.username,
          referredUserId: user.id,
          referredUsername: user.username,
          commissionRate: db.settings.referralCommissionPercent,
          earnedUsd: 0,
          earnedBdt: 0,
          flagged: false,
          createdAt: new Date().toISOString(),
        });
        pushNotification({
          userId: refOwner.id,
          title: 'New Referral Joined',
          message: `${user.username} joined using your referral link.`,
          kind: 'referral',
        });
      }
    }

    pushNotification({
      userId: user.id,
      title: 'Welcome to NSG LINK',
      message: 'Your account is active. Start shortening links and track your real-time analytics.',
      kind: 'info',
    });
    recordLogin(username, 'user', true, 'Registered & signed in', safeIp(req));
    saveStore();

    const token = signToken({ scope: 'user', uid: user.id }, 86_400);
    res.status(201).json({ token, user: stripUser(user) });
  });

  app.post('/api/auth/login', (req, res) => {
    const ip = safeIp(req);
    const identifier = String(req.body?.identifier || req.body?.email || req.body?.username || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!checkRateLimit(`user-login:${ip}:${identifier}`, 10, 60_000)) {
      res.status(429).json({ error: 'Too many login attempts. Please wait 1 minute.' });
      return;
    }

    const db = getStore();
    const user = db.users.find((u) => u.username === identifier || u.email === identifier);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      recordLogin(identifier || 'unknown', 'user', false, 'Invalid credentials', ip);
      saveStore();
      res.status(401).json({ error: 'Invalid username/email or password.' });
      return;
    }
    const statusMsg = getUserStatusMessage(user.status, user.statusReason);
    if (statusMsg) {
      recordLogin(user.username, 'user', false, `Blocked (${user.status})`, ip);
      saveStore();
      res.status(403).json({ error: statusMsg, status: user.status });
      return;
    }
    user.lastActiveAt = new Date().toISOString();
    recordLogin(user.username, 'user', true, 'Signed in', ip);
    saveStore();
    const token = signToken({ scope: 'user', uid: user.id }, 86_400);
    res.json({ token, user: stripUser(user) });
  });

  app.get('/api/auth/me', requireUser, (req: AuthedRequest, res) => {
    res.json({ user: stripUser(req.authUser!) });
  });

  // ---- DEVELOPER API v1 ----
  app.post('/api/v1/shorten', (req, res) => {
    const db = getStore();
    if (!db.settings.apiEnabled) {
      res.status(503).json({ error: 'Developer API is currently disabled by administrator.' });
      return;
    }
    const rawKey = extractBearer(req);
    if (!rawKey) {
      res.status(401).json({ error: 'Missing Authorization: Bearer <API_TOKEN> header.' });
      return;
    }
    const tokenHash = hashOpaqueToken(rawKey);
    const tokenRow = db.apiTokens.find((t) => t.tokenHash === tokenHash && t.active);
    if (!tokenRow) {
      res.status(401).json({ error: 'Invalid or revoked API token.' });
      return;
    }
    if (tokenRow.requestsToday >= db.settings.apiDailyLimit) {
      db.apiLogs.unshift({
        id: nextId('apiLog'),
        userId: tokenRow.userId,
        tokenPrefix: tokenRow.prefix,
        endpoint: '/api/v1/shorten',
        statusCode: 429,
        message: 'Daily rate limit reached',
        createdAt: new Date().toISOString(),
      });
      saveStore();
      res.status(429).json({ error: 'Daily API request limit reached.' });
      return;
    }
    const owner = db.users.find((u) => u.id === tokenRow.userId && u.status === 'active');
    if (!owner) {
      res.status(403).json({ error: 'Token owner account is restricted.' });
      return;
    }
    const checked = validateSafeHttpUrl(String(req.body?.url || ''));
    if (!checked.ok) {
      db.apiLogs.unshift({
        id: nextId('apiLog'),
        userId: owner.id,
        tokenPrefix: tokenRow.prefix,
        endpoint: '/api/v1/shorten',
        statusCode: 400,
        message: checked.error,
        createdAt: new Date().toISOString(),
      });
      saveStore();
      res.status(400).json({ error: checked.error });
      return;
    }
    let alias = ensureDefaultAlias(db);
    if (req.body?.alias) {
      const a = validateAlias(String(req.body.alias));
      if (!a.ok || db.links.some((l) => l.alias === a.alias)) {
        res.status(400).json({ error: a.ok ? 'Alias already taken.' : a.error });
        return;
      }
      alias = a.alias;
    }
    const link = {
      id: nextId('link'),
      userId: owner.id,
      ownerUsername: owner.username,
      alias,
      originalUrl: checked.url,
      title: String(req.body?.title || '').trim().slice(0, 120) || new URL(checked.url).hostname,
      active: true,
      expiresAt: null,
      clicksTotal: 0,
      clicksValid: 0,
      clicksInvalid: 0,
      earningsUsd: 0,
      earningsBdt: 0,
      flaggedSuspicious: false,
      createdAt: new Date().toISOString(),
    };
    db.links.unshift(link);
    tokenRow.requestsToday += 1;
    tokenRow.requestsTotal += 1;
    tokenRow.lastUsedAt = new Date().toISOString();
    db.apiLogs.unshift({
      id: nextId('apiLog'),
      userId: owner.id,
      tokenPrefix: tokenRow.prefix,
      endpoint: '/api/v1/shorten',
      statusCode: 201,
      message: `Created /r/${alias}`,
      createdAt: new Date().toISOString(),
    });
    saveStore();
    res.status(201).json({
      status: 'ok',
      alias,
      short_url: `${req.protocol}://${req.get('host')}/r/${alias}`,
      original_url: checked.url,
    });
  });

  // ---- USER DASHBOARD ROUTES ----
  app.get('/api/user/dashboard', requireUser, (req: AuthedRequest, res) => {
    const db = getStore();
    const uid = req.authUser!.id;
    const links = db.links.filter((l) => l.userId === uid);
    const clicks = db.clicks.filter((c) => c.userId === uid);
    const wallet = getOrCreateWallet(uid);
    const transactions = db.transactions.filter((t) => t.userId === uid).slice(0, 8);
    const notifications = db.notifications
      .filter((n) => n.userId === null || n.userId === uid)
      .slice(0, 10)
      .map((n) => ({ ...n, read: n.readBy.includes(uid) }));

    res.json({
      stats: {
        totalLinks: links.length,
        totalClicks: links.reduce((s, l) => s + l.clicksTotal, 0),
        validClicks: links.reduce((s, l) => s + l.clicksValid, 0),
        invalidClicks: links.reduce((s, l) => s + l.clicksInvalid, 0),
        totalEarningsUsd: wallet.totalEarnedUsd,
        availableUsd: wallet.availableUsd,
        pendingUsd: wallet.pendingUsd,
        withdrawnUsd: wallet.withdrawnUsd,
        referralUsd: wallet.referralUsd,
        availableBdt: wallet.availableBdt,
        totalEarningsBdt: wallet.totalEarnedBdt,
        withdrawnBdt: wallet.withdrawnBdt,
      },
      dailySeries: buildDailySeries(clicks, 7),
      monthlySeries: buildDailySeries(clicks, 14),
      recentLinks: links.slice(0, 6),
      recentTransactions: transactions,
      notifications,
    });
  });

  app.get('/api/user/links', requireUser, (req: AuthedRequest, res) => {
    const uid = req.authUser!.id;
    const q = String(req.query.q || '').trim().toLowerCase();
    const status = String(req.query.status || 'all');
    let rows = getStore().links.filter((l) => l.userId === uid);
    if (q) rows = rows.filter((l) => l.alias.includes(q) || l.originalUrl.toLowerCase().includes(q) || l.title.toLowerCase().includes(q));
    if (status === 'active') rows = rows.filter((l) => l.active && !isLinkExpired(l.expiresAt));
    if (status === 'inactive') rows = rows.filter((l) => !l.active);
    if (status === 'expired') rows = rows.filter((l) => isLinkExpired(l.expiresAt));
    res.json({ links: rows });
  });

  app.post('/api/user/links', requireUser, (req: AuthedRequest, res) => {
    const db = getStore();
    const checked = validateSafeHttpUrl(String(req.body?.url || ''));
    if (!checked.ok) {
      res.status(400).json({ error: checked.error });
      return;
    }
    let alias = ensureDefaultAlias(db);
    const customAlias = String(req.body?.alias || '').trim();
    if (customAlias) {
      const a = validateAlias(customAlias);
      if (!a.ok) {
        res.status(400).json({ error: a.error });
        return;
      }
      if (db.links.some((l) => l.alias === a.alias)) {
        res.status(409).json({ error: 'Alias already in use. Choose another.' });
        return;
      }
      alias = a.alias;
    }
    const expiresRaw = req.body?.expiresAt ? String(req.body.expiresAt).trim() : '';
    const link = {
      id: nextId('link'),
      userId: req.authUser!.id,
      ownerUsername: req.authUser!.username,
      alias,
      originalUrl: checked.url,
      title: String(req.body?.title || '').trim().slice(0, 120) || new URL(checked.url).hostname,
      active: true,
      expiresAt: expiresRaw ? new Date(expiresRaw).toISOString() : null,
      clicksTotal: 0,
      clicksValid: 0,
      clicksInvalid: 0,
      earningsUsd: 0,
      earningsBdt: 0,
      flaggedSuspicious: false,
      createdAt: new Date().toISOString(),
    };
    db.links.unshift(link);
    saveStore();
    res.status(201).json({ link });
  });

  app.patch('/api/user/links/:id', requireUser, (req: AuthedRequest, res) => {
    const db = getStore();
    const link = db.links.find((l) => l.id === Number(req.params.id));
    if (!link || link.userId !== req.authUser!.id) {
      res.status(404).json({ error: 'Link not found.' });
      return;
    }
    if (typeof req.body?.url === 'string' && req.body.url.trim()) {
      const checked = validateSafeHttpUrl(req.body.url);
      if (!checked.ok) {
        res.status(400).json({ error: checked.error });
        return;
      }
      link.originalUrl = checked.url;
    }
    if (typeof req.body?.title === 'string') link.title = req.body.title.trim().slice(0, 120);
    if (typeof req.body?.active === 'boolean') link.active = req.body.active;
    if (req.body?.expiresAt !== undefined) {
      link.expiresAt = req.body.expiresAt ? new Date(String(req.body.expiresAt)).toISOString() : null;
    }
    saveStore();
    res.json({ link });
  });

  app.delete('/api/user/links/:id', requireUser, (req: AuthedRequest, res) => {
    const db = getStore();
    const idx = db.links.findIndex((l) => l.id === Number(req.params.id) && l.userId === req.authUser!.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Link not found.' });
      return;
    }
    db.links.splice(idx, 1);
    saveStore();
    res.json({ ok: true });
  });

  app.post('/api/user/mass-shrink', requireUser, (req: AuthedRequest, res) => {
    const db = getStore();
    if (!db.settings.massShrinkerEnabled) {
      res.status(403).json({ error: 'Mass URL Shrinker is currently disabled by administrator.' });
      return;
    }
    const parsed = parseMassUrls(String(req.body?.urls || ''), db.settings.massShrinkerMaxUrls);
    if (parsed.lines.length === 0) {
      res.status(400).json({ error: 'Enter at least one URL (one per line).' });
      return;
    }
    const seen = new Set<string>();
    const results: Array<{ input: string; status: 'created' | 'duplicate' | 'error'; alias?: string; error?: string }> = [];
    for (const rawLine of parsed.lines) {
      const checked = validateSafeHttpUrl(rawLine);
      if (!checked.ok) {
        results.push({ input: rawLine, status: 'error', error: checked.error });
        continue;
      }
      if (seen.has(checked.url)) {
        results.push({ input: rawLine, status: 'duplicate', error: 'Duplicate URL in this batch.' });
        continue;
      }
      seen.add(checked.url);
      const alias = ensureDefaultAlias(db);
      db.links.unshift({
        id: nextId('link'),
        userId: req.authUser!.id,
        ownerUsername: req.authUser!.username,
        alias,
        originalUrl: checked.url,
        title: new URL(checked.url).hostname,
        active: true,
        expiresAt: null,
        clicksTotal: 0,
        clicksValid: 0,
        clicksInvalid: 0,
        earningsUsd: 0,
        earningsBdt: 0,
        flaggedSuspicious: false,
        createdAt: new Date().toISOString(),
      });
      results.push({ input: checked.url, status: 'created', alias });
    }
    saveStore();
    res.json({
      maxUrls: db.settings.massShrinkerMaxUrls,
      exceeded: parsed.exceeded,
      totalSubmitted: parsed.totalSubmitted,
      results,
    });
  });

  app.get('/api/user/analytics', requireUser, (req: AuthedRequest, res) => {
    const uid = req.authUser!.id;
    const clicks = getStore().clicks.filter((c) => c.userId === uid);
    res.json({
      daily: buildDailySeries(clicks, 7),
      biweekly: buildDailySeries(clicks, 14),
      countries: buildBreakdown(clicks.map((c) => c.country)),
      devices: buildBreakdown(clicks.map((c) => c.device)),
      browsers: buildBreakdown(clicks.map((c) => c.browser)),
      operatingSystems: buildBreakdown(clicks.map((c) => c.os)),
      referrers: buildBreakdown(clicks.map((c) => c.referrer)).slice(0, 6),
      totals: {
        total: clicks.length,
        valid: clicks.filter((c) => c.valid).length,
        invalid: clicks.filter((c) => !c.valid).length,
      },
      recentClicks: clicks.slice(0, 25),
    });
  });

  app.get('/api/user/wallet', requireUser, (req: AuthedRequest, res) => {
    const uid = req.authUser!.id;
    const db = getStore();
    res.json({
      wallet: getOrCreateWallet(uid),
      transactions: db.transactions.filter((t) => t.userId === uid).slice(0, 50),
      rates: db.earningRates,
    });
  });

  app.get('/api/user/withdrawals', requireUser, (req: AuthedRequest, res) => {
    const uid = req.authUser!.id;
    const db = getStore();
    res.json({
      wallet: getOrCreateWallet(uid),
      payments: db.settings.payments,
      withdrawals: db.withdrawals.filter((w) => w.userId === uid),
    });
  });

  app.post('/api/user/withdrawals', requireUser, (req: AuthedRequest, res) => {
    const db = getStore();
    const uid = req.authUser!.id;
    const method = String(req.body?.method || '') as WithdrawalMethod;
    const currency = (String(req.body?.currency || 'USD').toUpperCase() === 'BDT' ? 'BDT' : 'USD') as Currency;
    const amount = Number(req.body?.amount);
    const accountDetails = String(req.body?.accountDetails || '').trim().slice(0, 220);

    const pm = db.settings.payments[method];
    if (!pm || !pm.enabled) {
      res.status(400).json({ error: 'Selected payment method is unavailable.' });
      return;
    }
    const min = getPaymentMethodMin(method, currency);
    if (!Number.isFinite(amount) || amount < min) {
      res.status(400).json({ error: `Minimum withdrawal for ${pm.label} is ${currency === 'BDT' ? '৳' : '$'}${min}.` });
      return;
    }
    if (accountDetails.length < 6) {
      res.status(400).json({ error: 'Please enter valid payment account details.' });
      return;
    }
    const wallet = getOrCreateWallet(uid);
    if (currency === 'BDT') {
      if (wallet.availableBdt < amount) {
        res.status(400).json({ error: 'Insufficient BDT available balance.' });
        return;
      }
      wallet.availableBdt = Number((wallet.availableBdt - amount).toFixed(4));
    } else {
      if (wallet.availableUsd < amount) {
        res.status(400).json({ error: 'Insufficient USD available balance.' });
        return;
      }
      wallet.availableUsd = Number((wallet.availableUsd - amount).toFixed(6));
    }

    const wd = {
      id: nextId('withdrawal'),
      userId: uid,
      username: req.authUser!.username,
      method,
      currency,
      amount: Number(amount.toFixed(2)),
      accountDetails,
      status: 'pending' as WithdrawalStatus,
      adminNote: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.withdrawals.unshift(wd);
    addTransaction({
      userId: uid,
      username: req.authUser!.username,
      type: 'withdrawal_hold',
      currency,
      amount: -wd.amount,
      balanceAfter: currency === 'BDT' ? wallet.availableBdt : wallet.availableUsd,
      description: `Withdrawal hold via ${pm.label} (#${wd.id})`,
      reference: `WD-${wd.id}`,
      actor: req.authUser!.username,
    });
    pushNotification({
      userId: uid,
      title: `Withdrawal #${wd.id} Submitted`,
      message: `Your ${pm.label} payout request of ${currency === 'BDT' ? '৳' : '$'}${wd.amount} is pending review.`,
      kind: 'withdrawal',
    });
    saveStore();
    res.status(201).json({ withdrawal: wd, wallet });
  });

  app.get('/api/user/referrals', requireUser, (req: AuthedRequest, res) => {
    const db = getStore();
    const uid = req.authUser!.id;
    const rows = db.referrals.filter((r) => r.referrerId === uid);
    res.json({
      referralCode: req.authUser!.referralCode,
      commissionPercent: db.settings.referralCommissionPercent,
      enabled: db.settings.referralsEnabled,
      referrals: rows,
      totalEarnedUsd: Number(rows.reduce((s, r) => s + r.earnedUsd, 0).toFixed(4)),
      totalEarnedBdt: Number(rows.reduce((s, r) => s + r.earnedBdt, 0).toFixed(2)),
    });
  });

  app.get('/api/user/api-tokens', requireUser, (req: AuthedRequest, res) => {
    const db = getStore();
    const uid = req.authUser!.id;
    const tokens = db.apiTokens
      .filter((t) => t.userId === uid)
      .map(({ tokenHash: _h, ...rest }) => rest);
    const logs = db.apiLogs.filter((l) => l.userId === uid).slice(0, 30);
    res.json({
      apiEnabled: db.settings.apiEnabled,
      dailyLimit: db.settings.apiDailyLimit,
      tokens,
      logs,
    });
  });

  app.post('/api/user/api-tokens', requireUser, (req: AuthedRequest, res) => {
    const db = getStore();
    const label = String(req.body?.label || 'Default Integration').trim().slice(0, 80);
    const plainToken = `nsg_${crypto.randomBytes(20).toString('hex')}`;
    const prefix = `${plainToken.slice(0, 8)}...${plainToken.slice(-4)}`;
    const row = {
      id: nextId('apiToken'),
      userId: req.authUser!.id,
      username: req.authUser!.username,
      label,
      prefix,
      tokenHash: hashOpaqueToken(plainToken),
      active: true,
      requestsToday: 0,
      requestsTotal: 0,
      lastUsedAt: null,
      createdAt: new Date().toISOString(),
    };
    db.apiTokens.unshift(row);
    saveStore();
    const { tokenHash: _h, ...safe } = row;
    res.status(201).json({ token: safe, secretOnce: plainToken });
  });

  app.post('/api/user/api-tokens/:id/regenerate', requireUser, (req: AuthedRequest, res) => {
    const db = getStore();
    const row = db.apiTokens.find((t) => t.id === Number(req.params.id) && t.userId === req.authUser!.id);
    if (!row) {
      res.status(404).json({ error: 'Token not found.' });
      return;
    }
    const plainToken = `nsg_${crypto.randomBytes(20).toString('hex')}`;
    row.prefix = `${plainToken.slice(0, 8)}...${plainToken.slice(-4)}`;
    row.tokenHash = hashOpaqueToken(plainToken);
    row.active = true;
    saveStore();
    const { tokenHash: _h, ...safe } = row;
    res.json({ token: safe, secretOnce: plainToken });
  });

  app.delete('/api/user/api-tokens/:id', requireUser, (req: AuthedRequest, res) => {
    const db = getStore();
    const row = db.apiTokens.find((t) => t.id === Number(req.params.id) && t.userId === req.authUser!.id);
    if (!row) {
      res.status(404).json({ error: 'Token not found.' });
      return;
    }
    row.active = false;
    saveStore();
    res.json({ ok: true });
  });

  app.get('/api/user/tickets', requireUser, (req: AuthedRequest, res) => {
    res.json({ tickets: getStore().tickets.filter((t) => t.userId === req.authUser!.id) });
  });

  app.post('/api/user/tickets', requireUser, (req: AuthedRequest, res) => {
    const db = getStore();
    const category = String(req.body?.category || 'General').trim().slice(0, 50);
    const subject = String(req.body?.subject || '').trim().slice(0, 140);
    const message = String(req.body?.message || '').trim().slice(0, 2000);
    if (subject.length < 4 || message.length < 8) {
      res.status(400).json({ error: 'Provide a clear subject and message.' });
      return;
    }
    const ticketId = nextId('ticket');
    const ticket = {
      id: ticketId,
      userId: req.authUser!.id,
      username: req.authUser!.username,
      category,
      subject,
      status: 'open' as TicketStatus,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      replies: [
        {
          id: nextId('reply'),
          ticketId,
          senderType: 'user' as const,
          senderName: req.authUser!.username,
          message,
          createdAt: new Date().toISOString(),
        },
      ],
    };
    db.tickets.unshift(ticket);
    saveStore();
    res.status(201).json({ ticket });
  });

  app.post('/api/user/tickets/:id/reply', requireUser, (req: AuthedRequest, res) => {
    const db = getStore();
    const ticket = db.tickets.find((t) => t.id === Number(req.params.id) && t.userId === req.authUser!.id);
    if (!ticket) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    const message = String(req.body?.message || '').trim().slice(0, 2000);
    if (!message) {
      res.status(400).json({ error: 'Reply message cannot be empty.' });
      return;
    }
    ticket.replies.push({
      id: nextId('reply'),
      ticketId: ticket.id,
      senderType: 'user',
      senderName: req.authUser!.username,
      message,
      createdAt: new Date().toISOString(),
    });
    ticket.status = 'open';
    ticket.updatedAt = new Date().toISOString();
    saveStore();
    res.json({ ticket });
  });

  app.get('/api/user/notifications', requireUser, (req: AuthedRequest, res) => {
    const uid = req.authUser!.id;
    const list = getStore()
      .notifications.filter((n) => n.userId === null || n.userId === uid)
      .map((n) => ({ ...n, read: n.readBy.includes(uid) }));
    res.json({ notifications: list });
  });

  app.post('/api/user/notifications/:id/read', requireUser, (req: AuthedRequest, res) => {
    const uid = req.authUser!.id;
    const note = getStore().notifications.find((n) => n.id === Number(req.params.id));
    if (note && (note.userId === null || note.userId === uid) && !note.readBy.includes(uid)) {
      note.readBy.push(uid);
      saveStore();
    }
    res.json({ ok: true });
  });

  app.patch('/api/user/profile', requireUser, (req: AuthedRequest, res) => {
    const u = req.authUser!;
    if (typeof req.body?.fullName === 'string') u.fullName = req.body.fullName.trim().slice(0, 100);
    if (['bkash', 'nagad', 'rocket', 'bank'].includes(String(req.body?.paymentMethod))) {
      u.paymentMethod = req.body.paymentMethod as WithdrawalMethod;
    }
    if (typeof req.body?.paymentAccount === 'string') u.paymentAccount = req.body.paymentAccount.trim().slice(0, 180);
    if (typeof req.body?.notifyEmail === 'boolean') u.notifyEmail = req.body.notifyEmail;
    if (typeof req.body?.notifyWithdrawals === 'boolean') u.notifyWithdrawals = req.body.notifyWithdrawals;
    if (typeof req.body?.notifyReferrals === 'boolean') u.notifyReferrals = req.body.notifyReferrals;
    saveStore();
    res.json({ user: stripUser(u) });
  });

  app.post('/api/user/change-password', requireUser, (req: AuthedRequest, res) => {
    const u = req.authUser!;
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');
    if (!verifyPassword(currentPassword, u.passwordHash)) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }
    if (newPassword.length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }
    u.passwordHash = hashPassword(newPassword);
    saveStore();
    res.json({ ok: true });
  });

  // ---- ADMIN AUTH & FIRST-RUN CLAIM ----
  app.get('/api/admin/setup-status', (_req, res) => {
    res.json({
      setupRequired: isAdminSetupRequired(),
      envPasscodeActive: Boolean((process.env.ADMIN_PASSCODE || '').trim()),
    });
  });

  app.post('/api/admin/claim-setup', (req, res) => {
    if (!isAdminSetupRequired()) {
      res.status(403).json({ error: 'Super Admin setup is already locked.' });
      return;
    }
    const username = String(req.body?.username || '').trim().toLowerCase();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!/^[a-z0-9_]{3,24}$/.test(username) || !email.includes('@') || password.length < 8) {
      res.status(400).json({ error: 'Enter a valid username (3–24 chars), email, and password (min 8 chars).' });
      return;
    }
    const admin = createAdminRecord({ username, email, password, role: 'super_admin' });
    admin.lastLoginAt = new Date().toISOString();
    recordActivity(admin.username, admin.role, 'admin.bootstrap', 'super_admin', 'Claimed initial Super Admin account and locked first-run setup.');
    recordLogin(admin.username, 'admin', true, 'Initial setup claimed', safeIp(req));
    saveStore();
    const token = signToken({ scope: 'admin', aid: admin.id, role: admin.role }, 86_400);
    res.status(201).json({ token, admin: stripAdmin(admin) });
  });

  app.post('/api/admin/login', (req, res) => {
    const ip = safeIp(req);
    const identifier = String(req.body?.identifier || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!checkRateLimit(`admin-login:${ip}:${identifier}`, 8, 60_000)) {
      res.status(429).json({ error: 'Too many admin login attempts. Please wait 1 minute.' });
      return;
    }

    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPasscode && password === envPasscode) {
      const db = getStore();
      const adminObj = {
        id: 0,
        username: 'env_super_admin',
        email: db.settings.contactEmail,
        role: 'super_admin' as AdminRole,
        permissions: [...ROLE_DEFAULT_PERMISSIONS.super_admin],
        active: true,
        createdAt: new Date().toISOString(),
        lastLoginAt: new Date().toISOString(),
      };
      recordLogin('env_super_admin', 'admin', true, 'Authenticated via ADMIN_PASSCODE', ip);
      saveStore();
      const token = signToken({ scope: 'admin', aid: 0, envAdmin: true, role: 'super_admin' }, 86_400);
      res.json({ token, admin: adminObj });
      return;
    }

    const db = getStore();
    const admin = db.admins.find((a) => (a.username === identifier || a.email === identifier) && a.active);
    if (!admin || !verifyPassword(password, admin.passwordHash)) {
      recordLogin(identifier || 'unknown', 'admin', false, 'Invalid admin credentials', ip);
      saveStore();
      res.status(401).json({ error: 'Invalid administrator credentials.' });
      return;
    }
    admin.lastLoginAt = new Date().toISOString();
    recordLogin(admin.username, 'admin', true, 'Signed in', ip);
    saveStore();
    const token = signToken({ scope: 'admin', aid: admin.id, role: admin.role }, 86_400);
    res.json({ token, admin: stripAdmin(admin) });
  });

  app.get('/api/admin/me', requireAdmin(), (req: AuthedRequest, res) => {
    res.json({ admin: stripAdmin(req.authAdmin!) });
  });

  // ---- ADMIN DASHBOARD ----
  app.get('/api/admin/dashboard', requireAdmin(), (_req, res) => {
    const db = getStore();
    const userCounts = {
      total: db.users.length,
      active: db.users.filter((u) => u.status === 'active').length,
      banned: db.users.filter((u) => u.status === 'banned').length,
      blocked: db.users.filter((u) => u.status === 'blocked').length,
      suspended: db.users.filter((u) => u.status === 'suspended').length,
    };
    const totalClicks = db.links.reduce((s, l) => s + l.clicksTotal, 0);
    const validClicks = db.links.reduce((s, l) => s + l.clicksValid, 0);
    const invalidClicks = db.links.reduce((s, l) => s + l.clicksInvalid, 0);
    const totalEarningsUsd = Number(db.wallets.reduce((s, w) => s + w.totalEarnedUsd, 0).toFixed(2));
    const pendingEarningsUsd = Number(db.wallets.reduce((s, w) => s + w.pendingUsd, 0).toFixed(2));
    const totalWithdrawalsUsd = Number(db.withdrawals.filter((w) => w.status === 'paid').reduce((s, w) => s + (w.currency === 'BDT' ? w.amount / db.earningRates.bdtPerUsd : w.amount), 0).toFixed(2));

    res.json({
      stats: {
        users: userCounts,
        totalLinks: db.links.length,
        activeLinks: db.links.filter((l) => l.active && !isLinkExpired(l.expiresAt)).length,
        totalClicks,
        validClicks,
        invalidClicks,
        totalEarningsUsd,
        pendingEarningsUsd,
        totalWithdrawalsUsd,
        pendingWithdrawals: db.withdrawals.filter((w) => w.status === 'pending').length,
        estimatedRevenueUsd: Number((totalEarningsUsd * 1.38).toFixed(2)),
      },
      clicksSeries: buildDailySeries(db.clicks, 7),
      countries: buildBreakdown(db.clicks.map((c) => c.country)).slice(0, 5),
      devices: buildBreakdown(db.clicks.map((c) => c.device)),
      recentUsers: db.users.slice(-5).reverse().map(stripUser),
      recentWithdrawals: db.withdrawals.slice(0, 5),
      recentActivities: db.activityLogs.slice(0, 8),
      suspiciousLinks: db.links.filter((l) => l.flaggedSuspicious),
    });
  });

  // ---- ADMIN USER MANAGEMENT ----
  app.get('/api/admin/users', requireAdmin('users'), (req, res) => {
    const db = getStore();
    const q = String(req.query.q || '').trim().toLowerCase();
    const status = String(req.query.status || 'all');
    let rows = db.users;
    if (status !== 'all') rows = rows.filter((u) => u.status === status);
    if (q) rows = rows.filter((u) => u.username.includes(q) || u.email.includes(q) || u.fullName.toLowerCase().includes(q));
    res.json({
      counts: {
        total: db.users.length,
        active: db.users.filter((u) => u.status === 'active').length,
        banned: db.users.filter((u) => u.status === 'banned').length,
        blocked: db.users.filter((u) => u.status === 'blocked').length,
        suspended: db.users.filter((u) => u.status === 'suspended').length,
      },
      users: rows.map((u) => {
        const w = getOrCreateWallet(u.id);
        const userLinks = db.links.filter((l) => l.userId === u.id);
        return {
          ...stripUser(u),
          linksCount: userLinks.length,
          clicksCount: userLinks.reduce((s, l) => s + l.clicksTotal, 0),
          availableUsd: w.availableUsd,
          availableBdt: w.availableBdt,
          totalEarnedUsd: w.totalEarnedUsd,
        };
      }),
    });
  });

  app.get('/api/admin/users/:id', requireAdmin('users'), (req, res) => {
    const db = getStore();
    const user = db.users.find((u) => u.id === Number(req.params.id));
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json({
      user: stripUser(user),
      wallet: getOrCreateWallet(user.id),
      links: db.links.filter((l) => l.userId === user.id),
      withdrawals: db.withdrawals.filter((w) => w.userId === user.id),
      transactions: db.transactions.filter((t) => t.userId === user.id).slice(0, 20),
    });
  });

  app.patch('/api/admin/users/:id/status', requireAdmin('users'), (req: AuthedRequest, res) => {
    const db = getStore();
    const user = db.users.find((u) => u.id === Number(req.params.id));
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const status = String(req.body?.status || '') as UserStatus;
    if (!['active', 'banned', 'blocked', 'suspended'].includes(status)) {
      res.status(400).json({ error: 'Invalid account status.' });
      return;
    }
    const reason = String(req.body?.reason || '').trim().slice(0, 220);
    updateUserStatus(user, status, reason);
    recordActivity(req.authAdmin!.username, req.authAdmin!.role, `user.${status}`, user.username, reason || `Changed status to ${status}`);
    pushNotification({
      userId: user.id,
      title: `Account Status Updated: ${status.toUpperCase()}`,
      message: reason || `Your account status has been set to ${status} by administration.`,
      kind: 'info',
    });
    saveStore();
    res.json({ user: stripUser(user) });
  });

  app.post('/api/admin/users/:id/balance', requireAdmin('finance'), (req: AuthedRequest, res) => {
    const db = getStore();
    const user = db.users.find((u) => u.id === Number(req.params.id));
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const mode = req.body?.mode === 'deduct' ? 'deduct' : 'add';
    const currency = (String(req.body?.currency || 'USD').toUpperCase() === 'BDT' ? 'BDT' : 'USD') as Currency;
    const amount = Number(req.body?.amount);
    const note = String(req.body?.note || 'Manual admin adjustment').trim().slice(0, 200);
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Amount must be greater than zero.' });
      return;
    }
    const wallet = getOrCreateWallet(user.id);
    let balanceAfter = 0;
    if (currency === 'BDT') {
      if (mode === 'deduct' && wallet.availableBdt < amount) {
        res.status(400).json({ error: 'User does not have enough BDT balance to deduct.' });
        return;
      }
      wallet.availableBdt = Number((wallet.availableBdt + (mode === 'add' ? amount : -amount)).toFixed(4));
      if (mode === 'add') wallet.totalEarnedBdt = Number((wallet.totalEarnedBdt + amount).toFixed(4));
      balanceAfter = wallet.availableBdt;
    } else {
      if (mode === 'deduct' && wallet.availableUsd < amount) {
        res.status(400).json({ error: 'User does not have enough USD balance to deduct.' });
        return;
      }
      wallet.availableUsd = Number((wallet.availableUsd + (mode === 'add' ? amount : -amount)).toFixed(6));
      if (mode === 'add') wallet.totalEarnedUsd = Number((wallet.totalEarnedUsd + amount).toFixed(6));
      balanceAfter = wallet.availableUsd;
    }
    const tx = addTransaction({
      userId: user.id,
      username: user.username,
      type: mode === 'add' ? 'admin_credit' : 'admin_debit',
      currency,
      amount: mode === 'add' ? amount : -amount,
      balanceAfter,
      description: note,
      reference: `ADM-${Date.now().toString(36).toUpperCase()}`,
      actor: req.authAdmin!.username,
    });
    recordActivity(req.authAdmin!.username, req.authAdmin!.role, `wallet.${mode}`, user.username, `${mode === 'add' ? '+' : '-'}${currency} ${amount} — ${note}`);
    saveStore();
    res.json({ wallet, transaction: tx });
  });

  app.delete('/api/admin/users/:id', requireAdmin('users'), (req: AuthedRequest, res) => {
    const db = getStore();
    const idx = db.users.findIndex((u) => u.id === Number(req.params.id));
    if (idx === -1) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const removed = db.users[idx];
    db.users.splice(idx, 1);
    db.links = db.links.filter((l) => l.userId !== removed.id);
    recordActivity(req.authAdmin!.username, req.authAdmin!.role, 'user.delete', removed.username, 'Deleted user account and associated links.');
    saveStore();
    res.json({ ok: true });
  });

  // ---- ADMIN LINKS & CLICKS ----
  app.get('/api/admin/links', requireAdmin('links'), (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const filter = String(req.query.filter || 'all');
    let rows = getStore().links;
    if (q) rows = rows.filter((l) => l.alias.includes(q) || l.originalUrl.toLowerCase().includes(q) || (l.ownerUsername || '').toLowerCase().includes(q));
    if (filter === 'active') rows = rows.filter((l) => l.active && !isLinkExpired(l.expiresAt));
    if (filter === 'inactive') rows = rows.filter((l) => !l.active);
    if (filter === 'suspicious') rows = rows.filter((l) => l.flaggedSuspicious);
    if (filter === 'expired') rows = rows.filter((l) => isLinkExpired(l.expiresAt));
    res.json({ links: rows });
  });

  app.patch('/api/admin/links/:id', requireAdmin('links'), (req: AuthedRequest, res) => {
    const db = getStore();
    const link = db.links.find((l) => l.id === Number(req.params.id));
    if (!link) {
      res.status(404).json({ error: 'Link not found.' });
      return;
    }
    if (typeof req.body?.active === 'boolean') link.active = req.body.active;
    if (typeof req.body?.flaggedSuspicious === 'boolean') link.flaggedSuspicious = req.body.flaggedSuspicious;
    if (typeof req.body?.title === 'string') link.title = req.body.title.trim().slice(0, 120);
    recordActivity(req.authAdmin!.username, req.authAdmin!.role, 'link.update', link.alias, `Updated link active=${link.active}, flagged=${link.flaggedSuspicious}`);
    saveStore();
    res.json({ link });
  });

  app.delete('/api/admin/links/:id', requireAdmin('links'), (req: AuthedRequest, res) => {
    const db = getStore();
    const idx = db.links.findIndex((l) => l.id === Number(req.params.id));
    if (idx === -1) {
      res.status(404).json({ error: 'Link not found.' });
      return;
    }
    const removed = db.links.splice(idx, 1)[0];
    recordActivity(req.authAdmin!.username, req.authAdmin!.role, 'link.delete', removed.alias, `Deleted short link /r/${removed.alias}`);
    saveStore();
    res.json({ ok: true });
  });

  app.get('/api/admin/clicks', requireAdmin('clicks'), (req, res) => {
    const filter = String(req.query.filter || 'all');
    let rows = getStore().clicks;
    if (filter === 'valid') rows = rows.filter((c) => c.valid);
    if (filter === 'invalid') rows = rows.filter((c) => !c.valid);
    res.json({
      totals: {
        total: getStore().clicks.length,
        valid: getStore().clicks.filter((c) => c.valid).length,
        invalid: getStore().clicks.filter((c) => !c.valid).length,
      },
      countries: buildBreakdown(getStore().clicks.map((c) => c.country)),
      devices: buildBreakdown(getStore().clicks.map((c) => c.device)),
      browsers: buildBreakdown(getStore().clicks.map((c) => c.browser)),
      referrers: buildBreakdown(getStore().clicks.map((c) => c.referrer)),
      clicks: rows.slice(0, 80),
    });
  });

  // ---- ADMIN FINANCE & WITHDRAWALS ----
  app.get('/api/admin/finance', requireAdmin('finance'), (_req, res) => {
    const db = getStore();
    const wallets = db.wallets.map((w) => {
      const user = db.users.find((u) => u.id === w.userId);
      return { ...w, username: user?.username || `user_${w.userId}`, status: user?.status || 'active' };
    });
    res.json({ wallets, transactions: db.transactions.slice(0, 60) });
  });

  app.post('/api/admin/finance/approve-pending/:userId', requireAdmin('finance'), (req: AuthedRequest, res) => {
    const db = getStore();
    const uid = Number(req.params.userId);
    const wallet = getOrCreateWallet(uid);
    if (wallet.pendingUsd <= 0) {
      res.status(400).json({ error: 'No pending USD balance to approve.' });
      return;
    }
    const amt = wallet.pendingUsd;
    const bdtAmt = Number((amt * db.earningRates.bdtPerUsd).toFixed(4));
    wallet.pendingUsd = 0;
    wallet.pendingBdt = 0;
    wallet.availableUsd = Number((wallet.availableUsd + amt).toFixed(6));
    wallet.approvedUsd = Number((wallet.approvedUsd + amt).toFixed(6));
    wallet.availableBdt = Number((wallet.availableBdt + bdtAmt).toFixed(4));
    const user = db.users.find((u) => u.id === uid);
    addTransaction({
      userId: uid,
      username: user?.username,
      type: 'pending_approved',
      currency: 'USD',
      amount: amt,
      balanceAfter: wallet.availableUsd,
      description: 'Pending eligible earnings approved by admin',
      reference: `APR-${Date.now().toString(36).toUpperCase()}`,
      actor: req.authAdmin!.username,
    });
    recordActivity(req.authAdmin!.username, req.authAdmin!.role, 'finance.approve_pending', user?.username || String(uid), `Approved $${amt}`);
    saveStore();
    res.json({ wallet });
  });

  app.get('/api/admin/withdrawals', requireAdmin('withdrawals'), (req, res) => {
    const status = String(req.query.status || 'all');
    let rows = getStore().withdrawals;
    if (status !== 'all') rows = rows.filter((w) => w.status === status);
    res.json({ withdrawals: rows });
  });

  app.patch('/api/admin/withdrawals/:id', requireAdmin('withdrawals'), (req: AuthedRequest, res) => {
    const db = getStore();
    const wd = db.withdrawals.find((w) => w.id === Number(req.params.id));
    if (!wd) {
      res.status(404).json({ error: 'Withdrawal request not found.' });
      return;
    }
    const nextStatus = String(req.body?.status || '') as WithdrawalStatus;
    if (!canTransitionWithdrawal(wd.status, nextStatus)) {
      res.status(400).json({ error: `Cannot change withdrawal from ${wd.status} to ${nextStatus}.` });
      return;
    }
    const note = String(req.body?.adminNote || '').trim().slice(0, 220);
    const ref = String(req.body?.transactionRef || '').trim().slice(0, 120);
    const wallet = getOrCreateWallet(wd.userId);

    if (nextStatus === 'rejected') {
      if (wd.currency === 'BDT') wallet.availableBdt = Number((wallet.availableBdt + wd.amount).toFixed(4));
      else wallet.availableUsd = Number((wallet.availableUsd + wd.amount).toFixed(6));
      addTransaction({
        userId: wd.userId,
        username: wd.username,
        type: 'withdrawal_refund',
        currency: wd.currency,
        amount: wd.amount,
        balanceAfter: wd.currency === 'BDT' ? wallet.availableBdt : wallet.availableUsd,
        description: `Refund for rejected withdrawal #${wd.id}${note ? ` — ${note}` : ''}`,
        reference: `WD-${wd.id}`,
        actor: req.authAdmin!.username,
      });
    } else if (nextStatus === 'paid') {
      if (wd.currency === 'BDT') wallet.withdrawnBdt = Number((wallet.withdrawnBdt + wd.amount).toFixed(4));
      else wallet.withdrawnUsd = Number((wallet.withdrawnUsd + wd.amount).toFixed(6));
      addTransaction({
        userId: wd.userId,
        username: wd.username,
        type: 'withdrawal_paid',
        currency: wd.currency,
        amount: 0,
        balanceAfter: wd.currency === 'BDT' ? wallet.availableBdt : wallet.availableUsd,
        description: `Withdrawal #${wd.id} marked Paid${ref ? ` (Ref: ${ref})` : ''}`,
        reference: ref || `WD-${wd.id}`,
        actor: req.authAdmin!.username,
      });
    }

    wd.status = nextStatus;
    wd.adminNote = note;
    if (ref) wd.transactionRef = ref;
    wd.updatedAt = new Date().toISOString();

    pushNotification({
      userId: wd.userId,
      title: `Withdrawal #${wd.id} ${nextStatus.toUpperCase()}`,
      message: `Your withdrawal of ${wd.currency === 'BDT' ? '৳' : '$'}${wd.amount} was marked ${nextStatus}.${ref ? ` Ref: ${ref}` : ''}`,
      kind: 'withdrawal',
    });
    recordActivity(req.authAdmin!.username, req.authAdmin!.role, `withdrawal.${nextStatus}`, `WD-${wd.id}`, `${wd.username} ${wd.currency} ${wd.amount}${ref ? ` ref=${ref}` : ''}`);
    saveStore();
    res.json({ withdrawal: wd });
  });

  // ---- ADMIN CPM, ADS, API, REFERRALS ----
  app.get('/api/admin/earning-rates', requireAdmin('earnings'), (_req, res) => {
    res.json({ earningRates: getStore().earningRates });
  });

  app.put('/api/admin/earning-rates', requireAdmin('earnings'), (req: AuthedRequest, res) => {
    const db = getStore();
    const r = req.body || {};
    db.earningRates = {
      enabled: typeof r.enabled === 'boolean' ? r.enabled : db.earningRates.enabled,
      bdCpmUsd: Math.max(0, Number(r.bdCpmUsd ?? db.earningRates.bdCpmUsd)),
      inCpmUsd: Math.max(0, Number(r.inCpmUsd ?? db.earningRates.inCpmUsd)),
      usCpmUsd: Math.max(0, Number(r.usCpmUsd ?? db.earningRates.usCpmUsd)),
      otherCpmUsd: Math.max(0, Number(r.otherCpmUsd ?? db.earningRates.otherCpmUsd)),
      bdtPerUsd: Math.max(1, Number(r.bdtPerUsd ?? db.earningRates.bdtPerUsd)),
      dailyCapUsd: Math.max(0.1, Number(r.dailyCapUsd ?? db.earningRates.dailyCapUsd)),
      minValidClickSeconds: Math.max(1, Number(r.minValidClickSeconds ?? db.earningRates.minValidClickSeconds)),
      duplicateWindowMinutes: Math.max(1, Number(r.duplicateWindowMinutes ?? db.earningRates.duplicateWindowMinutes)),
    };
    recordActivity(req.authAdmin!.username, req.authAdmin!.role, 'earnings.update', 'CPM Rates', `BD $${db.earningRates.bdCpmUsd}, IN $${db.earningRates.inCpmUsd}, US $${db.earningRates.usCpmUsd}`);
    saveStore();
    res.json({ earningRates: db.earningRates });
  });

  app.get('/api/admin/ads', requireAdmin('ads'), (_req, res) => {
    res.json({ adSettings: getStore().adSettings });
  });

  app.put('/api/admin/ads', requireAdmin('ads'), (req: AuthedRequest, res) => {
    const db = getStore();
    const a = req.body || {};
    const clampSec = (val: unknown, fallback: number) => Math.max(1, Math.min(120, Math.round(Number(val ?? fallback) || fallback)));
    db.adSettings = {
      enabled: typeof a.enabled === 'boolean' ? a.enabled : db.adSettings.enabled,
      networkName: String(a.networkName ?? db.adSettings.networkName).slice(0, 100),
      steps: 4,
      countdownSeconds: clampSec(a.step1Seconds ?? a.countdownSeconds, db.adSettings.step1Seconds),
      step1Seconds: clampSec(a.step1Seconds, db.adSettings.step1Seconds),
      step2Seconds: clampSec(a.step2Seconds, db.adSettings.step2Seconds),
      step3BlurSeconds: clampSec(a.step3BlurSeconds, db.adSettings.step3BlurSeconds),
      step3WaitSeconds: clampSec(a.step3WaitSeconds, db.adSettings.step3WaitSeconds),
      step4Seconds: clampSec(a.step4Seconds, db.adSettings.step4Seconds),
      finalWaitSeconds: clampSec(a.finalWaitSeconds, db.adSettings.finalWaitSeconds),
      pageTitle: String(a.pageTitle ?? db.adSettings.pageTitle).slice(0, 120),
      pageSubtitle: String(a.pageSubtitle ?? db.adSettings.pageSubtitle).slice(0, 220),
      scrollPromptText: String(a.scrollPromptText ?? db.adSettings.scrollPromptText).slice(0, 140),
      tapDualText: String(a.tapDualText ?? db.adSettings.tapDualText).slice(0, 40),
      pleaseWaitText: String(a.pleaseWaitText ?? db.adSettings.pleaseWaitText).slice(0, 40),
      nextContinueText: String(a.nextContinueText ?? db.adSettings.nextContinueText).slice(0, 40),
      getLinkText: String(a.getLinkText ?? db.adSettings.getLinkText).slice(0, 40),
      continueText: String(a.continueText ?? db.adSettings.continueText).slice(0, 50),
      securityCheckText: String(a.securityCheckText ?? db.adSettings.securityCheckText).slice(0, 80),
      slotTopText: String(a.slotTopText ?? db.adSettings.slotTopText).slice(0, 300),
      slotMidText: String(a.slotMidText ?? db.adSettings.slotMidText).slice(0, 300),
      slotBottomText: String(a.slotBottomText ?? db.adSettings.slotBottomText).slice(0, 300),
      safeModeNote: String(a.safeModeNote ?? db.adSettings.safeModeNote).slice(0, 300),
    };
    recordActivity(req.authAdmin!.username, req.authAdmin!.role, 'ads.update', 'Redirect System', `enabled=${db.adSettings.enabled}, 4-ad flow (${db.adSettings.step1Seconds}/${db.adSettings.step2Seconds}/${db.adSettings.step3BlurSeconds}+${db.adSettings.step3WaitSeconds}/${db.adSettings.step4Seconds}/final ${db.adSettings.finalWaitSeconds}s)`);
    saveStore();
    res.json({ adSettings: db.adSettings });
  });

  app.get('/api/admin/api-overview', requireAdmin('api'), (_req, res) => {
    const db = getStore();
    res.json({
      apiEnabled: db.settings.apiEnabled,
      apiDailyLimit: db.settings.apiDailyLimit,
      tokens: db.apiTokens.map(({ tokenHash: _h, ...rest }) => rest),
      logs: db.apiLogs.slice(0, 50),
    });
  });

  app.patch('/api/admin/api-settings', requireAdmin('api'), (req: AuthedRequest, res) => {
    const db = getStore();
    if (typeof req.body?.apiEnabled === 'boolean') db.settings.apiEnabled = req.body.apiEnabled;
    if (Number.isFinite(Number(req.body?.apiDailyLimit))) {
      db.settings.apiDailyLimit = Math.max(10, Math.min(50000, Number(req.body.apiDailyLimit)));
    }
    recordActivity(req.authAdmin!.username, req.authAdmin!.role, 'api.settings', 'Developer API', `enabled=${db.settings.apiEnabled}, limit=${db.settings.apiDailyLimit}`);
    saveStore();
    res.json({ apiEnabled: db.settings.apiEnabled, apiDailyLimit: db.settings.apiDailyLimit });
  });

  app.post('/api/admin/api-tokens/:id/revoke', requireAdmin('api'), (req: AuthedRequest, res) => {
    const db = getStore();
    const t = db.apiTokens.find((row) => row.id === Number(req.params.id));
    if (!t) {
      res.status(404).json({ error: 'Token not found.' });
      return;
    }
    t.active = false;
    recordActivity(req.authAdmin!.username, req.authAdmin!.role, 'api.revoke', t.prefix, `Revoked token for ${t.username || t.userId}`);
    saveStore();
    res.json({ ok: true });
  });

  app.get('/api/admin/referrals', requireAdmin('referrals'), (_req, res) => {
    const db = getStore();
    res.json({
      enabled: db.settings.referralsEnabled,
      commissionPercent: db.settings.referralCommissionPercent,
      referrals: db.referrals,
    });
  });

  app.patch('/api/admin/referrals/settings', requireAdmin('referrals'), (req: AuthedRequest, res) => {
    const db = getStore();
    if (typeof req.body?.enabled === 'boolean') db.settings.referralsEnabled = req.body.enabled;
    if (Number.isFinite(Number(req.body?.commissionPercent))) {
      db.settings.referralCommissionPercent = Math.max(0, Math.min(60, Number(req.body.commissionPercent)));
    }
    recordActivity(req.authAdmin!.username, req.authAdmin!.role, 'referrals.settings', 'Commission', `enabled=${db.settings.referralsEnabled}, rate=${db.settings.referralCommissionPercent}%`);
    saveStore();
    res.json({ enabled: db.settings.referralsEnabled, commissionPercent: db.settings.referralCommissionPercent });
  });

  // ---- ADMIN TICKETS & NOTIFICATIONS ----
  app.get('/api/admin/tickets', requireAdmin('tickets'), (req, res) => {
    const status = String(req.query.status || 'all');
    let rows = getStore().tickets;
    if (status !== 'all') rows = rows.filter((t) => t.status === status);
    res.json({ tickets: rows });
  });

  app.post('/api/admin/tickets/:id/reply', requireAdmin('tickets'), (req: AuthedRequest, res) => {
    const db = getStore();
    const ticket = db.tickets.find((t) => t.id === Number(req.params.id));
    if (!ticket) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    const message = String(req.body?.message || '').trim().slice(0, 2000);
    if (!message) {
      res.status(400).json({ error: 'Reply message cannot be empty.' });
      return;
    }
    ticket.replies.push({
      id: nextId('reply'),
      ticketId: ticket.id,
      senderType: 'admin',
      senderName: req.authAdmin!.username,
      message,
      createdAt: new Date().toISOString(),
    });
    ticket.status = 'answered';
    ticket.updatedAt = new Date().toISOString();
    pushNotification({
      userId: ticket.userId,
      title: `Support Reply: ${ticket.subject}`,
      message: `Administration replied to ticket #${ticket.id}.`,
      kind: 'support',
    });
    recordActivity(req.authAdmin!.username, req.authAdmin!.role, 'ticket.reply', `#${ticket.id}`, ticket.subject);
    saveStore();
    res.json({ ticket });
  });

  app.patch('/api/admin/tickets/:id/status', requireAdmin('tickets'), (req: AuthedRequest, res) => {
    const db = getStore();
    const ticket = db.tickets.find((t) => t.id === Number(req.params.id));
    if (!ticket) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    const status = String(req.body?.status || '') as TicketStatus;
    if (!['open', 'pending', 'answered', 'closed'].includes(status)) {
      res.status(400).json({ error: 'Invalid ticket status.' });
      return;
    }
    ticket.status = status;
    ticket.updatedAt = new Date().toISOString();
    recordActivity(req.authAdmin!.username, req.authAdmin!.role, 'ticket.status', `#${ticket.id}`, `Set status to ${status}`);
    saveStore();
    res.json({ ticket });
  });

  app.get('/api/admin/notifications', requireAdmin('notifications'), (_req, res) => {
    res.json({
      notifications: getStore().notifications,
      users: getStore().users.map((u) => ({ id: u.id, username: u.username })),
    });
  });

  app.post('/api/admin/notifications', requireAdmin('notifications'), (req: AuthedRequest, res) => {
    const title = String(req.body?.title || '').trim().slice(0, 140);
    const message = String(req.body?.message || '').trim().slice(0, 1000);
    const targetUserId = req.body?.userId === null || req.body?.userId === '' || req.body?.userId === undefined ? null : Number(req.body.userId);
    if (!title || !message) {
      res.status(400).json({ error: 'Title and message are required.' });
      return;
    }
    const note = pushNotification({
      userId: targetUserId,
      title,
      message,
      kind: targetUserId === null ? 'announcement' : 'info',
    });
    recordActivity(req.authAdmin!.username, req.authAdmin!.role, 'notification.send', targetUserId === null ? 'All Users' : `User #${targetUserId}`, title);
    saveStore();
    res.status(201).json({ notification: note });
  });

  // ---- ADMIN SETTINGS, PAYMENTS, SMTP ----
  app.get('/api/admin/settings', requireAdmin('settings'), (_req, res) => {
    res.json({ settings: getStore().settings });
  });

  app.put('/api/admin/settings', requireAdmin('settings'), (req: AuthedRequest, res) => {
    const db = getStore();
    const s = req.body || {};
    if (typeof s.siteName === 'string' && s.siteName.trim()) db.settings.siteName = s.siteName.trim().slice(0, 60);
    if (typeof s.tagline === 'string') db.settings.tagline = s.tagline.trim().slice(0, 80);
    if (typeof s.developerCredit === 'string') db.settings.developerCredit = s.developerCredit.trim().slice(0, 60);
    if (typeof s.description === 'string') db.settings.description = s.description.trim().slice(0, 400);
    if (typeof s.seoTitle === 'string') db.settings.seoTitle = s.seoTitle.trim().slice(0, 100);
    if (typeof s.seoDescription === 'string') db.settings.seoDescription = s.seoDescription.trim().slice(0, 260);
    if (typeof s.contactEmail === 'string') db.settings.contactEmail = s.contactEmail.trim().slice(0, 120);
    if (typeof s.footerText === 'string') db.settings.footerText = s.footerText.trim().slice(0, 240);
    if (typeof s.announcementBanner === 'string') db.settings.announcementBanner = s.announcementBanner.trim().slice(0, 240);
    if (typeof s.registrationEnabled === 'boolean') db.settings.registrationEnabled = s.registrationEnabled;
    if (typeof s.maintenanceMode === 'boolean') db.settings.maintenanceMode = s.maintenanceMode;
    if (s.defaultCurrency === 'USD' || s.defaultCurrency === 'BDT') db.settings.defaultCurrency = s.defaultCurrency;
    if (typeof s.massShrinkerEnabled === 'boolean') db.settings.massShrinkerEnabled = s.massShrinkerEnabled;
    if (Number.isFinite(Number(s.massShrinkerMaxUrls))) {
      db.settings.massShrinkerMaxUrls = Math.max(1, Math.min(100, Number(s.massShrinkerMaxUrls)));
    }
    if (s.payments && typeof s.payments === 'object') {
      (['bkash', 'nagad', 'rocket', 'bank'] as WithdrawalMethod[]).forEach((k) => {
        if (s.payments[k]) {
          db.settings.payments[k] = {
            enabled: Boolean(s.payments[k].enabled),
            label: String(s.payments[k].label || db.settings.payments[k].label).slice(0, 40),
            minUsd: Math.max(0.1, Number(s.payments[k].minUsd ?? db.settings.payments[k].minUsd)),
            minBdt: Math.max(10, Number(s.payments[k].minBdt ?? db.settings.payments[k].minBdt)),
            instructions: String(s.payments[k].instructions || db.settings.payments[k].instructions).slice(0, 260),
          };
        }
      });
    }
    recordActivity(req.authAdmin!.username, req.authAdmin!.role, 'settings.update', 'Website Settings', `Updated site configuration (${db.settings.siteName})`);
    saveStore();
    res.json({ settings: db.settings });
  });

  app.put('/api/admin/smtp', requireAdmin('settings'), (req: AuthedRequest, res) => {
    const db = getStore();
    const s = req.body || {};
    db.settings.smtp = {
      host: String(s.host || '').trim().slice(0, 120),
      port: Math.max(1, Math.min(65535, Number(s.port || 587))),
      encryption: ['none', 'tls', 'ssl'].includes(String(s.encryption)) ? s.encryption : 'tls',
      username: String(s.username || '').trim().slice(0, 120),
      senderName: String(s.senderName || 'NSG LINK').trim().slice(0, 80),
      senderEmail: String(s.senderEmail || '').trim().slice(0, 120),
      configured: Boolean(String(s.host || '').trim() && String(s.senderEmail || '').trim()),
    };
    recordActivity(req.authAdmin!.username, req.authAdmin!.role, 'smtp.update', 'Email Config', 'Updated SMTP settings (credentials are never echoed back).');
    saveStore();
    res.json({ smtp: db.settings.smtp });
  });

  app.post('/api/admin/smtp/test', requireAdmin('settings'), (_req, res) => {
    res.status(400).json({
      error: 'Live outbound SMTP test is disabled on shared/InfinityFree-compatible hosting environments where PHP mail() and outbound SMTP sockets are restricted.',
    });
  });

  // ---- ADMIN ROLES & LOGS ----
  app.get('/api/admin/admins', requireAdmin('admins'), (_req, res) => {
    res.json({
      admins: getStore().admins.map(stripAdmin),
      roleDefaults: ROLE_DEFAULT_PERMISSIONS,
    });
  });

  app.post('/api/admin/admins', requireAdmin('admins'), (req: AuthedRequest, res) => {
    if (req.authAdmin!.role !== 'super_admin') {
      res.status(403).json({ error: 'Only Super Admin can create administrator accounts.' });
      return;
    }
    const db = getStore();
    const username = String(req.body?.username || '').trim().toLowerCase();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const role = String(req.body?.role || 'support_admin') as AdminRole;
    if (!['super_admin', 'admin', 'support_admin', 'finance_admin'].includes(role)) {
      res.status(400).json({ error: 'Invalid role selected.' });
      return;
    }
    if (!/^[a-z0-9_]{3,24}$/.test(username) || !email.includes('@') || password.length < 8) {
      res.status(400).json({ error: 'Provide a valid username, email, and 8+ character password.' });
      return;
    }
    if (db.admins.some((a) => a.username === username || a.email === email)) {
      res.status(409).json({ error: 'Administrator username or email already exists.' });
      return;
    }
    const created = createAdminRecord({ username, email, password, role });
    recordActivity(req.authAdmin!.username, req.authAdmin!.role, 'admin.create', created.username, `Created role ${role}`);
    saveStore();
    res.status(201).json({ admin: stripAdmin(created) });
  });

  app.patch('/api/admin/admins/:id', requireAdmin('admins'), (req: AuthedRequest, res) => {
    if (req.authAdmin!.role !== 'super_admin') {
      res.status(403).json({ error: 'Only Super Admin can modify administrator accounts.' });
      return;
    }
    const db = getStore();
    const admin = db.admins.find((a) => a.id === Number(req.params.id));
    if (!admin) {
      res.status(404).json({ error: 'Admin account not found.' });
      return;
    }
    if (typeof req.body?.active === 'boolean') admin.active = req.body.active;
    if (['super_admin', 'admin', 'support_admin', 'finance_admin'].includes(String(req.body?.role))) {
      admin.role = req.body.role as AdminRole;
      admin.permissions = [...ROLE_DEFAULT_PERMISSIONS[admin.role]];
    }
    recordActivity(req.authAdmin!.username, req.authAdmin!.role, 'admin.update', admin.username, `role=${admin.role}, active=${admin.active}`);
    saveStore();
    res.json({ admin: stripAdmin(admin) });
  });

  app.get('/api/admin/logs', requireAdmin('logs'), (_req, res) => {
    const db = getStore();
    res.json({
      activityLogs: db.activityLogs.slice(0, 120),
      loginLogs: db.loginLogs.slice(0, 120),
    });
  });

  // ---- INFINITYFREE PHP + MYSQL ZIP EXPORT ----
  app.get('/api/admin/export-php', requireAdmin('settings'), (req: AuthedRequest, res) => {
    const zipBuf = buildInfinityFreePhpZip();
    recordActivity(req.authAdmin!.username, req.authAdmin!.role, 'export.php_package', 'nsg-link-infinityfree-php.zip', 'Generated and downloaded PHP 8 + MySQL InfinityFree bundle.');
    saveStore();
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="nsg-link-infinityfree-php.zip"');
    res.setHeader('Content-Length', String(zipBuf.length));
    res.end(zipBuf);
  });

  // ---- VITE MIDDLEWARE (DEV) OR STATIC SERVE (PROD) ----
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NSG LINK server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start NSG LINK server:', err);
  process.exit(1);
});

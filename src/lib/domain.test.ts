import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateSafeHttpUrl,
  validateAlias,
  parseMassUrls,
  calculateClickEarning,
  calculateReferralCommission,
  parseUserAgentSummary,
  canTransitionWithdrawal,
  hasAdminPermission,
  getUserStatusMessage,
  isLinkExpired,
  getRedirectStageMeta,
  calculateProgressPercent,
} from './domain.ts';

test('validateSafeHttpUrl accepts valid web URLs and rejects unsafe schemes or private hosts', () => {
  const ok1 = validateSafeHttpUrl('https://example.com/path?a=1');
  assert.equal(ok1.ok, true);
  const ok2 = validateSafeHttpUrl('youtube.com/watch?v=abc');
  assert.equal(ok2.ok, true);
  if (ok2.ok) assert.equal(ok2.url, 'https://youtube.com/watch?v=abc');

  assert.equal(validateSafeHttpUrl('javascript:alert(1)').ok, false);
  assert.equal(validateSafeHttpUrl('data:text/html,<script>').ok, false);
  assert.equal(validateSafeHttpUrl('http://localhost:3000/admin').ok, false);
  assert.equal(validateSafeHttpUrl('http://127.0.0.1/secret').ok, false);
  assert.equal(validateSafeHttpUrl('http://169.254.169.254/latest/meta-data').ok, false);
  assert.equal(validateSafeHttpUrl('').ok, false);
});

test('validateAlias blocks reserved routes and invalid characters', () => {
  assert.equal(validateAlias('my-link_2026').ok, true);
  assert.equal(validateAlias('ab').ok, false);
  assert.equal(validateAlias('admin').ok, false);
  assert.equal(validateAlias('api').ok, false);
  assert.equal(validateAlias('bad space').ok, false);
});

test('parseMassUrls enforces server-side maximum limit', () => {
  const raw = Array.from({ length: 25 }, (_, i) => `https://example.com/${i}`).join('\n');
  const parsed = parseMassUrls(raw, 20);
  assert.equal(parsed.totalSubmitted, 25);
  assert.equal(parsed.lines.length, 20);
  assert.equal(parsed.exceeded, true);
});

test('calculateClickEarning respects CPM, validity, and daily cap', () => {
  const rates = {
    enabled: true,
    bdCpmUsd: 3.5,
    inCpmUsd: 4.0,
    usCpmUsd: 10.0,
    otherCpmUsd: 2.5,
    bdtPerUsd: 120,
    dailyCapUsd: 0.02,
    minValidClickSeconds: 3,
    duplicateWindowMinutes: 30,
  };
  const validUs = calculateClickEarning('USA', rates, true, 0);
  assert.equal(validUs.earnedUsd, 0.01);
  assert.equal(validUs.earnedBdt, 1.2);
  assert.equal(validUs.capped, false);

  const invalid = calculateClickEarning('USA', rates, false, 0);
  assert.equal(invalid.earnedUsd, 0);
  assert.equal(invalid.earnedBdt, 0);

  const capped = calculateClickEarning('USA', rates, true, 0.02);
  assert.equal(capped.earnedUsd, 0);
  assert.equal(capped.capped, true);
});

test('calculateReferralCommission handles percent and disabled state', () => {
  assert.equal(calculateReferralCommission(1.0, 20, true), 0.2);
  assert.equal(calculateReferralCommission(1.0, 20, false), 0);
  assert.equal(calculateReferralCommission(0, 20, true), 0);
});

test('parseUserAgentSummary detects mobile Android Chrome correctly', () => {
  const ua = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/128.0 Mobile Safari/537.36';
  assert.deepEqual(parseUserAgentSummary(ua), {
    device: 'Mobile',
    browser: 'Chrome',
    os: 'Android',
  });
});

test('canTransitionWithdrawal prevents double payout or reopening rejected payouts', () => {
  assert.equal(canTransitionWithdrawal('pending', 'approved'), true);
  assert.equal(canTransitionWithdrawal('pending', 'paid'), true);
  assert.equal(canTransitionWithdrawal('approved', 'paid'), true);
  assert.equal(canTransitionWithdrawal('paid', 'rejected'), false);
  assert.equal(canTransitionWithdrawal('rejected', 'paid'), false);
});

test('hasAdminPermission enforces RBAC accurately', () => {
  assert.equal(hasAdminPermission('super_admin', [], 'admins'), true);
  assert.equal(hasAdminPermission('support_admin', ['tickets', 'users'], 'tickets'), true);
  assert.equal(hasAdminPermission('support_admin', ['tickets', 'users'], 'withdrawals'), false);
});

test('getUserStatusMessage returns restriction messages only for non-active statuses', () => {
  assert.equal(getUserStatusMessage('active'), null);
  assert.match(getUserStatusMessage('banned', 'Fraud') || '', /banned/i);
  assert.match(getUserStatusMessage('blocked') || '', /blocked/i);
  assert.match(getUserStatusMessage('suspended') || '', /suspended/i);
});

test('isLinkExpired evaluates timestamps properly', () => {
  assert.equal(isLinkExpired(null, '2026-12-19T00:00:00Z'), false);
  assert.equal(isLinkExpired('2026-12-18T00:00:00Z', '2026-12-19T00:00:00Z'), true);
  assert.equal(isLinkExpired('2026-12-20T00:00:00Z', '2026-12-19T00:00:00Z'), false);
});

test('getRedirectStageMeta returns the exact 4-ad + final security verification sequence', () => {
  const cfg = {
    step1Seconds: 30,
    step2Seconds: 30,
    step3BlurSeconds: 15,
    step3WaitSeconds: 5,
    step4Seconds: 30,
    finalWaitSeconds: 5,
  };
  assert.equal(getRedirectStageMeta(1, cfg).kind, 'progress_scroll');
  assert.equal(getRedirectStageMeta(1, cfg).primarySeconds, 30);
  assert.equal(getRedirectStageMeta(2, cfg).primarySeconds, 30);
  assert.equal(getRedirectStageMeta(3, cfg).kind, 'blur_tap_dual');
  assert.equal(getRedirectStageMeta(3, cfg).primarySeconds, 15);
  assert.equal(getRedirectStageMeta(3, cfg).secondarySeconds, 5);
  assert.equal(getRedirectStageMeta(4, cfg).primarySeconds, 30);
  assert.equal(getRedirectStageMeta(5, cfg).kind, 'security_final');
  assert.equal(getRedirectStageMeta(5, cfg).primarySeconds, 5);
});

test('calculateProgressPercent clamps smoothly between 1 and 100', () => {
  assert.equal(calculateProgressPercent(0, 30), 1);
  assert.equal(calculateProgressPercent(15000, 30), 50);
  assert.equal(calculateProgressPercent(35000, 30), 100);
});

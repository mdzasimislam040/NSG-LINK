import type { ZipEntry } from './zip.ts';
import { createZipBuffer } from './zip.ts';

const SCHEMA_SQL = `-- NSG LINK Shared MySQL Schema (InfinityFree & PHP 8+ Compatible)
-- Developer Credit: Zasim YT
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS admin_roles (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  role_key VARCHAR(40) NOT NULL UNIQUE,
  role_name VARCHAR(80) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS admin_permissions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  role_id INT UNSIGNED NOT NULL,
  permission_key VARCHAR(60) NOT NULL,
  UNIQUE KEY uniq_role_perm (role_id, permission_key),
  CONSTRAINT fk_perm_role FOREIGN KEY (role_id) REFERENCES admin_roles(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS admins (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(60) NOT NULL UNIQUE,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role_id INT UNSIGNED NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  last_login_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_admin_role FOREIGN KEY (role_id) REFERENCES admin_roles(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(60) NOT NULL UNIQUE,
  email VARCHAR(160) NOT NULL UNIQUE,
  full_name VARCHAR(120) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  status ENUM('active','banned','blocked','suspended') NOT NULL DEFAULT 'active',
  status_reason VARCHAR(255) NULL,
  referral_code VARCHAR(32) NOT NULL UNIQUE,
  referred_by INT UNSIGNED NULL,
  payment_method ENUM('bkash','nagad','rocket','bank') NULL,
  payment_account VARCHAR(255) NULL,
  notify_email TINYINT(1) NOT NULL DEFAULT 1,
  notify_withdrawals TINYINT(1) NOT NULL DEFAULT 1,
  notify_referrals TINYINT(1) NOT NULL DEFAULT 1,
  last_active_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_users_status (status),
  INDEX idx_users_ref (referred_by),
  CONSTRAINT fk_users_ref FOREIGN KEY (referred_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS wallets (
  user_id INT UNSIGNED PRIMARY KEY,
  available_usd DECIMAL(14,6) NOT NULL DEFAULT 0,
  pending_usd DECIMAL(14,6) NOT NULL DEFAULT 0,
  approved_usd DECIMAL(14,6) NOT NULL DEFAULT 0,
  total_earned_usd DECIMAL(14,6) NOT NULL DEFAULT 0,
  withdrawn_usd DECIMAL(14,6) NOT NULL DEFAULT 0,
  referral_usd DECIMAL(14,6) NOT NULL DEFAULT 0,
  available_bdt DECIMAL(14,4) NOT NULL DEFAULT 0,
  pending_bdt DECIMAL(14,4) NOT NULL DEFAULT 0,
  total_earned_bdt DECIMAL(14,4) NOT NULL DEFAULT 0,
  withdrawn_bdt DECIMAL(14,4) NOT NULL DEFAULT 0,
  referral_bdt DECIMAL(14,4) NOT NULL DEFAULT 0,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_wallet_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS short_links (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NULL,
  alias VARCHAR(64) NOT NULL UNIQUE,
  original_url TEXT NOT NULL,
  title VARCHAR(180) NOT NULL DEFAULT '',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  expires_at DATETIME NULL,
  clicks_total INT UNSIGNED NOT NULL DEFAULT 0,
  clicks_valid INT UNSIGNED NOT NULL DEFAULT 0,
  clicks_invalid INT UNSIGNED NOT NULL DEFAULT 0,
  earnings_usd DECIMAL(14,6) NOT NULL DEFAULT 0,
  earnings_bdt DECIMAL(14,4) NOT NULL DEFAULT 0,
  flagged_suspicious TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_links_user (user_id),
  INDEX idx_links_active (is_active),
  CONSTRAINT fk_link_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS clicks (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  link_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NULL,
  ip_hash VARCHAR(64) NOT NULL,
  country VARCHAR(64) NOT NULL DEFAULT 'Others',
  device VARCHAR(32) NOT NULL DEFAULT 'Desktop',
  browser VARCHAR(32) NOT NULL DEFAULT 'Other',
  os VARCHAR(32) NOT NULL DEFAULT 'Other',
  referrer VARCHAR(255) NOT NULL DEFAULT 'Direct',
  is_valid TINYINT(1) NOT NULL DEFAULT 0,
  suspicious_reason VARCHAR(160) NULL,
  earned_usd DECIMAL(12,6) NOT NULL DEFAULT 0,
  earned_bdt DECIMAL(12,4) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_clicks_link_date (link_id, created_at),
  INDEX idx_clicks_ip_link (ip_hash, link_id, created_at),
  CONSTRAINT fk_click_link FOREIGN KEY (link_id) REFERENCES short_links(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS transactions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  tx_type VARCHAR(48) NOT NULL,
  currency ENUM('USD','BDT') NOT NULL DEFAULT 'USD',
  amount DECIMAL(14,6) NOT NULL,
  balance_after DECIMAL(14,6) NOT NULL,
  description VARCHAR(255) NOT NULL,
  reference VARCHAR(80) NOT NULL,
  actor VARCHAR(80) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_tx_user (user_id, created_at),
  CONSTRAINT fk_tx_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS withdrawals (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  method ENUM('bkash','nagad','rocket','bank') NOT NULL,
  currency ENUM('USD','BDT') NOT NULL,
  amount DECIMAL(14,4) NOT NULL,
  account_details VARCHAR(255) NOT NULL,
  status ENUM('pending','approved','rejected','paid') NOT NULL DEFAULT 'pending',
  transaction_ref VARCHAR(120) NULL,
  admin_note VARCHAR(255) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_wd_status (status),
  CONSTRAINT fk_wd_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS referrals (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  referrer_id INT UNSIGNED NOT NULL,
  referred_user_id INT UNSIGNED NOT NULL UNIQUE,
  commission_rate DECIMAL(5,2) NOT NULL DEFAULT 20.00,
  earned_usd DECIMAL(14,6) NOT NULL DEFAULT 0,
  earned_bdt DECIMAL(14,4) NOT NULL DEFAULT 0,
  is_flagged TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ref_owner FOREIGN KEY (referrer_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_ref_user FOREIGN KEY (referred_user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS api_tokens (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  label VARCHAR(100) NOT NULL,
  token_prefix VARCHAR(32) NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  requests_today INT UNSIGNED NOT NULL DEFAULT 0,
  requests_total INT UNSIGNED NOT NULL DEFAULT 0,
  last_used_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_token_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS api_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NULL,
  token_prefix VARCHAR(32) NOT NULL,
  endpoint VARCHAR(120) NOT NULL,
  status_code SMALLINT UNSIGNED NOT NULL,
  message VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS support_tickets (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  category VARCHAR(60) NOT NULL,
  subject VARCHAR(180) NOT NULL,
  status ENUM('open','pending','answered','closed') NOT NULL DEFAULT 'open',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_ticket_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS support_replies (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  ticket_id INT UNSIGNED NOT NULL,
  sender_type ENUM('user','admin') NOT NULL,
  sender_name VARCHAR(100) NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_reply_ticket FOREIGN KEY (ticket_id) REFERENCES support_tickets(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS notifications (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NULL,
  title VARCHAR(160) NOT NULL,
  message TEXT NOT NULL,
  kind VARCHAR(32) NOT NULL DEFAULT 'info',
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS announcements (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(160) NOT NULL,
  message TEXT NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS settings (
  setting_key VARCHAR(80) PRIMARY KEY,
  setting_value TEXT NOT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS advertisements (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slot_key VARCHAR(40) NOT NULL UNIQUE,
  slot_name VARCHAR(100) NOT NULL,
  slot_text TEXT NOT NULL,
  is_enabled TINYINT(1) NOT NULL DEFAULT 1,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS earning_rates (
  country_code VARCHAR(16) PRIMARY KEY,
  country_name VARCHAR(80) NOT NULL,
  cpm_usd DECIMAL(10,4) NOT NULL DEFAULT 2.5000,
  is_enabled TINYINT(1) NOT NULL DEFAULT 1,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS admin_activity_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor VARCHAR(80) NOT NULL,
  actor_role VARCHAR(40) NOT NULL,
  action VARCHAR(80) NOT NULL,
  target VARCHAR(120) NOT NULL,
  details TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS login_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  identifier VARCHAR(120) NOT NULL,
  scope ENUM('user','admin') NOT NULL,
  success TINYINT(1) NOT NULL,
  reason VARCHAR(160) NOT NULL,
  ip_address VARCHAR(64) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO admin_roles (id, role_key, role_name) VALUES
  (1, 'super_admin', 'Super Admin'),
  (2, 'admin', 'Admin'),
  (3, 'support_admin', 'Support Admin'),
  (4, 'finance_admin', 'Finance Admin');

INSERT IGNORE INTO earning_rates (country_code, country_name, cpm_usd, is_enabled) VALUES
  ('BD', 'Bangladesh', 3.5000, 1),
  ('IN', 'India', 4.0000, 1),
  ('US', 'United States', 10.0000, 1),
  ('OTHER', 'Other Countries', 2.5000, 1);

INSERT IGNORE INTO settings (setting_key, setting_value) VALUES
  ('site_name', 'NSG LINK'),
  ('tagline', 'Shorten • Share • Earn'),
  ('developer_credit', 'Zasim YT'),
  ('default_currency', 'USD'),
  ('bdt_per_usd', '120'),
  ('referral_commission', '20'),
  ('mass_shrinker_max', '20'),
  ('ad_enabled', '1'),
  ('ad_steps', '5'),
  ('ad_step1_seconds', '30'),
  ('ad_step2_seconds', '30'),
  ('ad_step3_blur_seconds', '15'),
  ('ad_step3_wait_seconds', '5'),
  ('ad_step4_seconds', '30'),
  ('ad_final_wait_seconds', '5'),
  ('ad_scroll_prompt', 'Scroll down to the bottom and click Continue'),
  ('ad_continue_text', 'Continue'),
  ('ad_tap_dual_text', 'Tap Dual'),
  ('ad_please_wait_text', 'Please Wait'),
  ('ad_next_continue_text', 'Next Continue'),
  ('ad_get_link_text', 'Get Link'),
  ('ad_security_check_text', 'Security Verification'),
  ('api_enabled', '1'),
  ('registration_enabled', '1'),
  ('maintenance_mode', '0');

SET FOREIGN_KEY_CHECKS = 1;
`;

const PHP_CONFIG = `<?php
declare(strict_types=1);
// NSG LINK — Runtime Configuration (Generated by /install/index.php)
// Do not commit live credentials to public repositories.
if (!defined('NSG_BOOT')) {
    http_response_code(403);
    exit('Forbidden');
}
return [
    'db_host' => getenv('NSG_DB_HOST') ?: '',
    'db_name' => getenv('NSG_DB_NAME') ?: '',
    'db_user' => getenv('NSG_DB_USER') ?: '',
    'db_pass' => getenv('NSG_DB_PASS') ?: '',
    'db_charset' => 'utf8mb4',
    'app_secret' => getenv('NSG_APP_SECRET') ?: '',
    'app_url' => getenv('NSG_APP_URL') ?: '',
];
`;

const PHP_DATABASE = `<?php
declare(strict_types=1);
if (!defined('NSG_BOOT')) {
    http_response_code(403);
    exit('Forbidden');
}

function nsg_db(): PDO {
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }
    $configFile = __DIR__ . '/config.local.php';
    $cfg = is_file($configFile) ? require $configFile : require __DIR__ . '/config.php';
    if (empty($cfg['db_host']) || empty($cfg['db_name']) || empty($cfg['db_user'])) {
        http_response_code(503);
        exit('NSG LINK is not installed yet. Please visit /install/index.php');
    }
    $dsn = sprintf('mysql:host=%s;dbname=%s;charset=%s', $cfg['db_host'], $cfg['db_name'], $cfg['db_charset'] ?? 'utf8mb4');
    $pdo = new PDO($dsn, $cfg['db_user'], $cfg['db_pass'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    return $pdo;
}
`;

const PHP_SECURITY = `<?php
declare(strict_types=1);
if (!defined('NSG_BOOT')) {
    http_response_code(403);
    exit('Forbidden');
}

function nsg_start_session(): void {
    if (session_status() === PHP_SESSION_NONE) {
        $secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
        session_set_cookie_params([
            'lifetime' => 0,
            'path' => '/',
            'secure' => $secure,
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
        session_start();
    }
}

function nsg_csrf_token(): string {
    nsg_start_session();
    if (empty($_SESSION['nsg_csrf'])) {
        $_SESSION['nsg_csrf'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['nsg_csrf'];
}

function nsg_verify_csrf(?string $token): bool {
    nsg_start_session();
    return is_string($token) && !empty($_SESSION['nsg_csrf']) && hash_equals($_SESSION['nsg_csrf'], $token);
}

function nsg_esc(string $value): string {
    return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function nsg_validate_url(string $raw): ?string {
    $url = trim($raw);
    if ($url === '' || strlen($url) > 2048) return null;
    if (!preg_match('#^https?://#i', $url)) $url = 'https://' . $url;
    if (!filter_var($url, FILTER_VALIDATE_URL)) return null;
    $parts = parse_url($url);
    $scheme = strtolower($parts['scheme'] ?? '');
    $host = strtolower($parts['host'] ?? '');
    if (!in_array($scheme, ['http', 'https'], true) || $host === '') return null;
    if (in_array($host, ['localhost', '127.0.0.1', '0.0.0.0', '::1'], true)) return null;
    return $url;
}

function nsg_sign_redirect_token(int $linkId, int $step, int $readyAt, string $secret): string {
    $payload = base64_encode(json_encode(['lid' => $linkId, 'step' => $step, 'iat' => $readyAt]));
    $sig = hash_hmac('sha256', $payload, $secret);
    return $payload . '.' . $sig;
}

function nsg_verify_redirect_token(string $token, string $secret): ?array {
    $parts = explode('.', $token, 2);
    if (count($parts) !== 2) return null;
    $expected = hash_hmac('sha256', $parts[0], $secret);
    if (!hash_equals($expected, $parts[1])) return null;
    $data = json_decode((string)base64_decode($parts[0], true), true);
    if (!is_array($data) || !isset($data['lid'], $data['step'], $data['iat'])) return null;
    return $data;
}
`;

const PHP_HTACCESS = `Options -Indexes
RewriteEngine On

# Protect sensitive directories and configuration files
RewriteRule ^includes/ - [F,L]
RewriteRule ^schema\\.sql$ - [F,L]
RewriteRule ^install/install\\.lock$ - [F,L]

# Security headers
<IfModule mod_headers.c>
  Header set X-Content-Type-Options "nosniff"
  Header set Referrer-Policy "strict-origin-when-cross-origin"
</IfModule>

# Short link routing: /r/{alias} -> redirect.php?a={alias}
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteRule ^r/([a-zA-Z0-9_-]{3,32})$ redirect.php?a=$1 [L,QSA]
`;

const PHP_INSTALL = `<?php
declare(strict_types=1);
define('NSG_BOOT', true);
$lockFile = __DIR__ . '/install.lock';
if (is_file($lockFile)) {
    http_response_code(403);
    exit('NSG LINK installation is locked. Delete /install/install.lock only for authorized re-setup.');
}
$error = '';
$success = false;

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $host = trim((string)($_POST['db_host'] ?? ''));
    $name = trim((string)($_POST['db_name'] ?? ''));
    $user = trim((string)($_POST['db_user'] ?? ''));
    $pass = (string)($_POST['db_pass'] ?? '');
    $adminUser = strtolower(trim((string)($_POST['admin_user'] ?? '')));
    $adminEmail = strtolower(trim((string)($_POST['admin_email'] ?? '')));
    $adminPass = (string)($_POST['admin_pass'] ?? '');

    if ($host === '' || $name === '' || $user === '' || strlen($adminPass) < 8) {
        $error = 'Please complete all database fields and choose an admin password of at least 8 characters.';
    } else {
        try {
            $dsn = "mysql:host={$host};dbname={$name};charset=utf8mb4";
            $pdo = new PDO($dsn, $user, $pass, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
            $schema = file_get_contents(dirname(__DIR__) . '/schema.sql');
            $pdo->exec((string)$schema);

            $hash = password_hash($adminPass, PASSWORD_DEFAULT);
            $stmt = $pdo->prepare('INSERT INTO admins (username, email, password_hash, role_id, is_active) VALUES (?, ?, ?, 1, 1)');
            $stmt->execute([$adminUser, $adminEmail, $hash]);

            $secret = bin2hex(random_bytes(32));
            $configBody = "<?php\\nreturn " . var_export([
                'db_host' => $host,
                'db_name' => $name,
                'db_user' => $user,
                'db_pass' => $pass,
                'db_charset' => 'utf8mb4',
                'app_secret' => $secret,
            ], true) . ";\\n";
            file_put_contents(dirname(__DIR__) . '/includes/config.local.php', $configBody);
            file_put_contents($lockFile, date('c'));
            $success = true;
        } catch (Throwable $e) {
            $error = 'Installation failed. Check your InfinityFree MySQL host, database name, username, and password.';
        }
    }
}
?>
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>NSG LINK — Installation Wizard</title>
  <link rel="stylesheet" href="../assets/css/nsg.css" />
</head>
<body class="nsg-body">
  <main class="nsg-container" style="max-width:560px;margin:48px auto;">
    <h1 class="nsg-brand">NSG <span>LINK</span> Installer</h1>
    <p class="nsg-muted">Shorten • Share • Earn — Developed by Zasim YT</p>
    <p class="nsg-muted">PHP Version: <?= htmlspecialchars(PHP_VERSION) ?> (Requires 8.0+) | PDO MySQL: <?= extension_loaded('pdo_mysql') ? 'OK' : 'Missing' ?></p>
    <?php if ($success): ?>
      <div class="nsg-card">
        <h2>Installation Complete</h2>
        <p>Your shared MySQL database has been created, your first Super Admin account is saved, and the installer is now locked.</p>
        <p><a class="nsg-btn" href="../index.php">Open User Website</a> &nbsp; <a class="nsg-btn" href="../admin/login.php">Open Admin Panel</a></p>
      </div>
    <?php else: ?>
      <?php if ($error !== ''): ?><p style="color:#ff6b6b"><?= htmlspecialchars($error) ?></p><?php endif; ?>
      <form method="post" class="nsg-card" style="display:grid;gap:12px;">
        <label>MySQL Host <input name="db_host" placeholder="sqlXXX.infinityfree.com" required /></label>
        <label>MySQL Database Name <input name="db_name" required /></label>
        <label>MySQL Username <input name="db_user" required /></label>
        <label>MySQL Password <input type="password" name="db_pass" /></label>
        <hr />
        <label>Super Admin Username <input name="admin_user" required /></label>
        <label>Super Admin Email <input type="email" name="admin_email" required /></label>
        <label>Super Admin Password (min 8 chars) <input type="password" name="admin_pass" minlength="8" required /></label>
        <button type="submit" class="nsg-btn">Install NSG LINK</button>
      </form>
    <?php endif; ?>
  </main>
</body>
</html>
`;

const PHP_REDIRECT = `<?php
declare(strict_types=1);
define('NSG_BOOT', true);
require_once __DIR__ . '/includes/database.php';
require_once __DIR__ . '/includes/security.php';
require_once __DIR__ . '/includes/functions.php';
nsg_start_session();

$cfg = is_file(__DIR__ . '/includes/config.local.php') ? require __DIR__ . '/includes/config.local.php' : [];
$secret = (string)($cfg['app_secret'] ?? '');
$alias = preg_replace('/[^a-zA-Z0-9_-]/', '', (string)($_GET['a'] ?? ''));

$pdo = nsg_db();
$stmt = $pdo->prepare('SELECT * FROM short_links WHERE alias = ? AND is_active = 1 LIMIT 1');
$stmt->execute([$alias]);
$link = $stmt->fetch();

if (!$link) {
    http_response_code(404);
    exit('Short link not found or inactive.');
}
if (!empty($link['expires_at']) && strtotime((string)$link['expires_at']) <= time()) {
    http_response_code(410);
    exit('This short link has expired.');
}

function nsg_stage_meta(int $step, array $ad): array {
    if ($step === 1) return ['kind' => 'progress_scroll', 'primary' => $ad['step1'], 'secondary' => 0, 'label' => 'Ad Page 1'];
    if ($step === 2) return ['kind' => 'progress_scroll', 'primary' => $ad['step2'], 'secondary' => 0, 'label' => 'Ad Page 2'];
    if ($step === 3) return ['kind' => 'tap_dual', 'primary' => $ad['step3_blur'], 'secondary' => $ad['step3_wait'], 'label' => 'Ad Page 3'];
    if ($step === 4) return ['kind' => 'progress_scroll', 'primary' => $ad['step4'], 'secondary' => 0, 'label' => 'Ad Page 4'];
    return ['kind' => 'final_verify', 'primary' => $ad['final_wait'], 'secondary' => 0, 'label' => 'Final Verification'];
}

$ad = [
    'enabled' => nsg_setting('ad_enabled', '1') === '1',
    'step1' => max(1, min(120, (int)nsg_setting('ad_step1_seconds', '30'))),
    'step2' => max(1, min(120, (int)nsg_setting('ad_step2_seconds', '30'))),
    'step3_blur' => max(1, min(120, (int)nsg_setting('ad_step3_blur_seconds', '15'))),
    'step3_wait' => max(1, min(120, (int)nsg_setting('ad_step3_wait_seconds', '5'))),
    'step4' => max(1, min(120, (int)nsg_setting('ad_step4_seconds', '30'))),
    'final_wait' => max(1, min(120, (int)nsg_setting('ad_final_wait_seconds', '5'))),
    'scroll_prompt' => nsg_setting('ad_scroll_prompt', 'Scroll down to the bottom and click Continue'),
    'continue_text' => nsg_setting('ad_continue_text', 'Continue'),
    'tap_dual_text' => nsg_setting('ad_tap_dual_text', 'Tap Dual'),
    'please_wait_text' => nsg_setting('ad_please_wait_text', 'Please Wait'),
    'next_continue_text' => nsg_setting('ad_next_continue_text', 'Next Continue'),
    'get_link_text' => nsg_setting('ad_get_link_text', 'Get Link'),
    'security_text' => nsg_setting('ad_security_check_text', 'Security Verification'),
];

$totalSteps = 5;
$step = 1;
$errorMsg = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST' && nsg_verify_csrf($_POST['csrf'] ?? null)) {
    $verified = nsg_verify_redirect_token((string)($_POST['token'] ?? ''), $secret);
    if ($verified && (int)$verified['lid'] === (int)$link['id']) {
        $postedStep = max(1, min($totalSteps, (int)$verified['step']));
        $meta = nsg_stage_meta($postedStep, $ad);
        $required = $meta['primary'] + $meta['secondary'];
        $elapsed = time() - (int)$verified['iat'];
        if ($elapsed >= max(1, $required - 2)) {
            if ($postedStep < $totalSteps) {
                $step = $postedStep + 1;
            } else {
                $ipHash = hash('sha256', (string)($_SERVER['REMOTE_ADDR'] ?? 'unknown'));
                $dup = $pdo->prepare('SELECT COUNT(*) FROM clicks WHERE link_id = ? AND ip_hash = ? AND created_at > (NOW() - INTERVAL 30 MINUTE)');
                $dup->execute([(int)$link['id'], $ipHash]);
                $isValid = ((int)$dup->fetchColumn() === 0) ? 1 : 0;

                $ins = $pdo->prepare('INSERT INTO clicks (link_id, user_id, ip_hash, country, device, browser, os, referrer, is_valid) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
                $ins->execute([(int)$link['id'], $link['user_id'], $ipHash, 'Others', 'Web', 'Browser', 'OS', substr((string)($_SERVER['HTTP_REFERER'] ?? 'Direct'), 0, 250), $isValid]);

                $pdo->prepare('UPDATE short_links SET clicks_total = clicks_total + 1, clicks_valid = clicks_valid + ?, clicks_invalid = clicks_invalid + ? WHERE id = ?')
                    ->execute([$isValid, $isValid ? 0 : 1, (int)$link['id']]);

                $dest = nsg_validate_url((string)$link['original_url']);
                if ($dest !== null) {
                    header('Location: ' . $dest, true, 302);
                    exit;
                }
                http_response_code(400);
                exit('Destination URL blocked for safety.');
            }
        } else {
            $step = $postedStep;
            $errorMsg = 'Please wait for the verification timer to finish before continuing.';
        }
    }
}

$stage = nsg_stage_meta($step, $ad);
$token = nsg_sign_redirect_token((int)$link['id'], $step, time(), $secret);
$slotRes = $pdo->query('SELECT slot_name, slot_text FROM advertisements WHERE is_enabled = 1 ORDER BY id ASC LIMIT 3');
$slots = $slotRes ? $slotRes->fetchAll() : [];
?>
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>NSG LINK — <?= nsg_esc($stage['label']) ?> (<?= $step ?>/<?= $totalSteps ?>)</title>
  <link rel="stylesheet" href="/assets/css/nsg.css" />
  <style>
    .nsg-overlay{position:fixed;inset:0;z-index:999;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(3,5,8,.78);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px)}
    .nsg-overlay.hidden{display:none}
    .nsg-content-locked{filter:blur(12px);pointer-events:none;user-select:none;overflow:hidden;max-height:100vh}
    .nsg-bar{height:12px;border-radius:999px;background:#07110c;border:1px solid rgba(0,255,85,.25);overflow:hidden}
    .nsg-bar-fill{height:100%;width:0%;background:linear-gradient(90deg,#00CC66,#00FF55);transition:width .18s linear}
    .nsg-ad-box{border:1px dashed rgba(0,255,85,.28);background:rgba(5,11,8,.9);border-radius:14px;padding:28px;margin:20px 0;text-align:center}
    .nsg-step-pills{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin:16px 0}
    .nsg-pill{padding:5px 12px;border-radius:999px;font-size:.78rem;border:1px solid rgba(0,255,85,.2);color:#94a3b8}
    .nsg-pill.active{background:rgba(0,255,85,.16);color:#00FF55;border-color:#00FF55;font-weight:700}
    .nsg-pill.done{background:rgba(0,204,102,.15);color:#4ade80}
    .nsg-check{display:flex;align-items:center;justify-content:space-between;border:1px solid rgba(0,255,85,.28);background:#050d09;border-radius:12px;padding:16px 18px;margin:20px auto;max-width:360px}
    .nsg-spin{width:24px;height:24px;border-radius:50%;border:3px solid rgba(0,255,85,.2);border-top-color:#00FF55;animation:nsgspin 1s linear infinite}
    @keyframes nsgspin{to{transform:rotate(360deg)}}
  </style>
</head>
<body class="nsg-body">
  <?php if ($stage['kind'] === 'progress_scroll' || $stage['kind'] === 'tap_dual'): ?>
  <div id="lockOverlay" class="nsg-overlay" aria-live="polite">
    <div class="nsg-card" style="max-width:440px;width:100%;text-align:center;">
      <h2 class="nsg-brand" style="margin:0 0 6px;">NSG <span>LINK</span></h2>
      <p class="nsg-muted" style="margin:0 0 18px;"><?= nsg_esc($stage['label']) ?> • Step <?= $step ?> of <?= $totalSteps ?></p>
      <?php if ($stage['kind'] === 'progress_scroll'): ?>
        <div id="pctText" style="font-size:2.4rem;font-weight:800;color:#00FF55;margin-bottom:10px;">1%</div>
        <div class="nsg-bar"><div id="pctFill" class="nsg-bar-fill"></div></div>
        <p class="nsg-muted" style="margin-top:14px;">Please wait <span id="lockLeft"><?= (int)$stage['primary'] ?></span>s while your page finishes loading…</p>
      <?php else: ?>
        <div id="blurLeft" style="font-size:2.8rem;font-weight:800;color:#00FF55;margin-bottom:8px;"><?= (int)$stage['primary'] ?>s</div>
        <p class="nsg-muted" style="margin:0;">Please wait <?= (int)$stage['primary'] ?> seconds to unlock this page…</p>
      <?php endif; ?>
    </div>
  </div>
  <?php endif; ?>

  <div id="pageContent" class="<?= ($stage['kind'] === 'progress_scroll' || $stage['kind'] === 'tap_dual') ? 'nsg-content-locked' : '' ?>">
    <main class="nsg-container" style="max-width:780px;margin:28px auto;">
      <div class="nsg-card" style="text-align:center;">
        <h1 class="nsg-brand" style="margin:0;">NSG <span>LINK</span></h1>
        <p class="nsg-muted" style="margin:4px 0 0;"><?= nsg_esc($stage['label']) ?> — Step <?= $step ?> of <?= $totalSteps ?></p>
        <div class="nsg-step-pills">
          <?php for ($i = 1; $i <= $totalSteps; $i++): ?>
            <span class="nsg-pill <?= $i === $step ? 'active' : ($i < $step ? 'done' : '') ?>"><?= $i < 5 ? 'Ad ' . $i : 'Final' ?></span>
          <?php endfor; ?>
        </div>
        <?php if ($errorMsg !== ''): ?>
          <p style="color:#f87171;font-weight:600;"><?= nsg_esc($errorMsg) ?></p>
        <?php endif; ?>

        <?php if ($stage['kind'] === 'progress_scroll'): ?>
          <div id="scrollPrompt" class="nsg-ad-box" style="border-style:solid;border-color:rgba(0,255,85,.45);background:rgba(0,255,85,.08);">
            <strong style="color:#00FF55;font-size:1.1rem;"><?= nsg_esc($ad['continue_text']) ?></strong>
            <p class="nsg-muted" style="margin:6px 0 0;"><?= nsg_esc($ad['scroll_prompt']) ?></p>
          </div>
          <?php foreach ($slots as $slot): ?>
            <div class="nsg-ad-box">
              <div class="nsg-muted" style="font-size:.75rem;text-transform:uppercase;letter-spacing:.08em;">Sponsored • <?= nsg_esc((string)$slot['slot_name']) ?></div>
              <p style="margin:8px 0 0;"><?= nsg_esc((string)$slot['slot_text']) ?></p>
            </div>
          <?php endforeach; ?>
          <div style="height:260px;display:flex;align-items:center;justify-content:center;" class="nsg-muted">Keep scrolling down to reach the Continue button…</div>
          <div class="nsg-ad-box">
            <div class="nsg-muted" style="font-size:.75rem;">Advertisement Zone</div>
            <p style="margin:6px 0 0;">Safe, policy-compliant publisher content block.</p>
          </div>
          <div style="height:220px;"></div>
          <form method="post" style="margin:24px 0 40px;">
            <input type="hidden" name="csrf" value="<?= nsg_esc(nsg_csrf_token()) ?>" />
            <input type="hidden" name="token" value="<?= nsg_esc($token) ?>" />
            <button id="continueBtn" type="submit" class="nsg-btn" disabled><?= nsg_esc($ad['continue_text']) ?></button>
          </form>

        <?php elseif ($stage['kind'] === 'tap_dual'): ?>
          <p class="nsg-muted">Click the button below to jump to the verification control.</p>
          <button id="tapDualBtn" type="button" class="nsg-btn" disabled><?= nsg_esc($ad['tap_dual_text']) ?></button>
          <?php foreach ($slots as $slot): ?>
            <div class="nsg-ad-box">
              <div class="nsg-muted" style="font-size:.75rem;text-transform:uppercase;letter-spacing:.08em;">Sponsored • <?= nsg_esc((string)$slot['slot_name']) ?></div>
              <p style="margin:8px 0 0;"><?= nsg_esc((string)$slot['slot_text']) ?></p>
            </div>
          <?php endforeach; ?>
          <div style="height:340px;"></div>
          <div id="bottomActionWrap" class="nsg-card" style="border-color:rgba(0,255,85,.35);margin-bottom:40px;">
            <p id="step3Status" class="nsg-muted" style="margin-top:0;">Click below to start the final <?= (int)$stage['secondary'] ?>s timer.</p>
            <button id="pleaseWaitBtn" type="button" class="nsg-btn" disabled><?= nsg_esc($ad['please_wait_text']) ?></button>
            <form id="step3Form" method="post" style="display:none;margin-top:8px;">
              <input type="hidden" name="csrf" value="<?= nsg_esc(nsg_csrf_token()) ?>" />
              <input type="hidden" name="token" value="<?= nsg_esc($token) ?>" />
              <button type="submit" class="nsg-btn"><?= nsg_esc($ad['next_continue_text']) ?></button>
            </form>
          </div>

        <?php else: ?>
          <p class="nsg-muted">Completing automatic verification before releasing your destination link.</p>
          <div class="nsg-check">
            <div style="display:flex;align-items:center;gap:12px;">
              <div id="verifyIcon" class="nsg-spin"></div>
              <div style="text-align:left;">
                <div style="font-weight:700;"><?= nsg_esc($ad['security_text']) ?></div>
                <div id="verifyText" class="nsg-muted" style="font-size:.82rem;">Verifying session automatically…</div>
              </div>
            </div>
            <span class="nsg-muted" style="font-size:.7rem;font-weight:700;">NSG LINK</span>
          </div>
          <div id="finalCountdown" style="font-size:2rem;font-weight:800;color:#00FF55;margin:10px 0;"><?= (int)$stage['primary'] ?>s</div>
          <form method="post" style="margin-top:16px;">
            <input type="hidden" name="csrf" value="<?= nsg_esc(nsg_csrf_token()) ?>" />
            <input type="hidden" name="token" value="<?= nsg_esc($token) ?>" />
            <button id="getLinkBtn" type="submit" class="nsg-btn" disabled><?= nsg_esc($ad['get_link_text']) ?></button>
          </form>
        <?php endif; ?>
      </div>
    </main>
  </div>

  <script>
    const kind = <?= json_encode($stage['kind']) ?>;
    const primarySec = <?= (int)$stage['primary'] ?>;
    const secondarySec = <?= (int)$stage['secondary'] ?>;
    const pleaseWaitLabel = <?= json_encode($ad['please_wait_text']) ?>;
    const overlay = document.getElementById('lockOverlay');
    const content = document.getElementById('pageContent');

    if (kind === 'progress_scroll') {
      const pctText = document.getElementById('pctText');
      const pctFill = document.getElementById('pctFill');
      const lockLeft = document.getElementById('lockLeft');
      const continueBtn = document.getElementById('continueBtn');
      const start = Date.now();
      const iv = setInterval(() => {
        const elapsed = (Date.now() - start) / 1000;
        const pct = Math.min(100, Math.max(1, Math.round((elapsed / primarySec) * 100)));
        const left = Math.max(0, Math.ceil(primarySec - elapsed));
        pctText.textContent = pct + '%';
        pctFill.style.width = pct + '%';
        lockLeft.textContent = String(left);
        if (elapsed >= primarySec) {
          clearInterval(iv);
          pctText.textContent = '100%';
          pctFill.style.width = '100%';
          overlay.classList.add('hidden');
          content.classList.remove('nsg-content-locked');
          continueBtn.disabled = false;
        }
      }, 100);
    } else if (kind === 'tap_dual') {
      const blurLeft = document.getElementById('blurLeft');
      const tapDualBtn = document.getElementById('tapDualBtn');
      const pleaseWaitBtn = document.getElementById('pleaseWaitBtn');
      const step3Status = document.getElementById('step3Status');
      const step3Form = document.getElementById('step3Form');
      const bottomWrap = document.getElementById('bottomActionWrap');
      let left = primarySec;
      const iv = setInterval(() => {
        left--;
        blurLeft.textContent = Math.max(0, left) + 's';
        if (left <= 0) {
          clearInterval(iv);
          overlay.classList.add('hidden');
          content.classList.remove('nsg-content-locked');
          tapDualBtn.disabled = false;
        }
      }, 1000);
      tapDualBtn.addEventListener('click', () => {
        bottomWrap.scrollIntoView({ behavior: 'smooth', block: 'center' });
        pleaseWaitBtn.disabled = false;
      });
      pleaseWaitBtn.addEventListener('click', () => {
        pleaseWaitBtn.disabled = true;
        let waitLeft = secondarySec;
        pleaseWaitBtn.textContent = pleaseWaitLabel + ' (' + waitLeft + 's)';
        step3Status.textContent = 'Please wait ' + waitLeft + ' seconds…';
        const wiv = setInterval(() => {
          waitLeft--;
          if (waitLeft <= 0) {
            clearInterval(wiv);
            pleaseWaitBtn.style.display = 'none';
            step3Form.style.display = 'block';
            step3Status.textContent = 'Ready! Click below to continue to Ad Page 4.';
          } else {
            pleaseWaitBtn.textContent = pleaseWaitLabel + ' (' + waitLeft + 's)';
            step3Status.textContent = 'Please wait ' + waitLeft + ' seconds…';
          }
        }, 1000);
      });
    } else if (kind === 'final_verify') {
      const icon = document.getElementById('verifyIcon');
      const vText = document.getElementById('verifyText');
      const cd = document.getElementById('finalCountdown');
      const getLinkBtn = document.getElementById('getLinkBtn');
      setTimeout(() => {
        icon.className = '';
        icon.style.cssText = 'width:24px;height:24px;border-radius:50%;background:#00FF55;color:#030508;display:flex;align-items:center;justify-content:center;font-weight:900;';
        icon.textContent = '✓';
        vText.textContent = 'Verified automatically';
        vText.style.color = '#00FF55';
        let left = primarySec;
        cd.textContent = left + 's';
        const iv = setInterval(() => {
          left--;
          if (left <= 0) {
            clearInterval(iv);
            cd.textContent = 'Ready';
            getLinkBtn.disabled = false;
          } else {
            cd.textContent = left + 's';
          }
        }, 1000);
      }, 1800);
    }
  </script>
</body>
</html>
`;

const PHP_API_SHORTEN = `<?php
declare(strict_types=1);
define('NSG_BOOT', true);
header('Content-Type: application/json; charset=utf-8');
require_once dirname(__DIR__, 2) . '/includes/database.php';
require_once dirname(__DIR__, 2) . '/includes/security.php';

$auth = (string)($_SERVER['HTTP_AUTHORIZATION'] ?? '');
if (!str_starts_with($auth, 'Bearer ')) {
    http_response_code(401);
    echo json_encode(['error' => 'Missing Bearer API token']);
    exit;
}
$tokenHash = hash('sha256', trim(substr($auth, 7)));
$pdo = nsg_db();
$stmt = $pdo->prepare('SELECT * FROM api_tokens WHERE token_hash = ? AND is_active = 1 LIMIT 1');
$stmt->execute([$tokenHash]);
$tok = $stmt->fetch();
if (!$tok) {
    http_response_code(401);
    echo json_encode(['error' => 'Invalid or revoked API token']);
    exit;
}
$input = json_decode((string)file_get_contents('php://input'), true) ?: $_POST;
$url = nsg_validate_url((string)($input['url'] ?? ''));
if ($url === null) {
    http_response_code(400);
    echo json_encode(['error' => 'Invalid or unsafe URL']);
    exit;
}
$alias = strtolower(substr(bin2hex(random_bytes(4)), 0, 6));
$ins = $pdo->prepare('INSERT INTO short_links (user_id, alias, original_url, title) VALUES (?, ?, ?, ?)');
$ins->execute([(int)$tok['user_id'], $alias, $url, substr((string)($input['title'] ?? ''), 0, 180)]);
$pdo->prepare('UPDATE api_tokens SET requests_today = requests_today + 1, requests_total = requests_total + 1, last_used_at = NOW() WHERE id = ?')->execute([(int)$tok['id']]);
http_response_code(201);
echo json_encode(['status' => 'ok', 'alias' => $alias, 'short_url' => '/r/' . $alias, 'original_url' => $url]);
`;

const PHP_CSS = `:root{--bg:#030508;--neon:#00FF55;--emerald:#00CC66;--card:rgba(10,19,14,.86);--border:rgba(0,255,85,.18)}
*{box-sizing:border-box}body.nsg-body{margin:0;background:var(--bg);color:#f1f5f9;font-family:"Plus Jakarta Sans",system-ui,sans-serif;line-height:1.6}
.nsg-container{width:min(1120px,92%);margin:0 auto;padding:24px 0}
.nsg-brand span{color:var(--neon)}.nsg-muted{color:#94a3b8;font-size:.9rem}
.nsg-card{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:24px}
.nsg-btn{display:inline-block;background:linear-gradient(135deg,var(--neon),var(--emerald));color:#030508;border:0;border-radius:10px;padding:11px 20px;font-weight:700;cursor:pointer;text-decoration:none}
.nsg-btn:disabled{opacity:.5;cursor:not-allowed}
input,select,textarea{width:100%;padding:10px 12px;border-radius:10px;border:1px solid var(--border);background:#050b08;color:#f8fafc;margin-top:4px}
`;

const README_TXT = `NSG LINK — InfinityFree Shared Hosting Package
Developer Credit: Zasim YT
Tagline: Shorten • Share • Earn

REQUIREMENTS
- PHP 8.0 or newer with PDO MySQL enabled
- MySQL database (shared InfinityFree database supported)
- NO Node.js, Python, Composer, SSH, or Cron jobs required

INSTALLATION STEPS ON INFINITYFREE
1. Log in to InfinityFree Control Panel and create a MySQL database.
2. Upload all files inside this ZIP to /htdocs via File Manager or FTP.
3. Visit https://your-domain.example/install/index.php
4. Enter your MySQL Host (sqlXXX.infinityfree.com), Database Name, Username, Password.
5. Create your first Super Admin username, email, and password (min 8 characters).
6. Click "Install NSG LINK". The wizard imports schema.sql (21 tables), writes
   /includes/config.local.php, and creates /install/install.lock to lock re-installation.

IMPORTANT INFINITYFREE COMPATIBILITY NOTES
- PHP mail() is disabled on InfinityFree free hosting. Configure external SMTP only
  if your hosting tier permits outbound SMTP connections.
- External automated API requests may face InfinityFree browser-challenge restrictions.
  Move the exact same PHP + MySQL files to a standard VPS or premium shared host when
  you need unrestricted third-party API automation.
`;

function pageStub(title: string, relBase: string, description: string): string {
  return `<?php
declare(strict_types=1);
define('NSG_BOOT', true);
require_once __DIR__ . '${relBase}/includes/database.php';
require_once __DIR__ . '${relBase}/includes/security.php';
nsg_start_session();
$pdo = nsg_db();
?>
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>NSG LINK — ${title}</title>
  <link rel="stylesheet" href="${relBase === '' ? '' : '..'}/assets/css/nsg.css" />
</head>
<body class="nsg-body">
  <main class="nsg-container">
    <h1 class="nsg-brand">NSG <span>LINK</span> — ${title}</h1>
    <div class="nsg-card">
      <p>${description}</p>
      <p class="nsg-muted">Connected to shared PDO MySQL database. Developed by Zasim YT.</p>
    </div>
  </main>
</body>
</html>
`;
}

export function buildInfinityFreePhpZip(): Buffer {
  const entries: ZipEntry[] = [
    { path: 'nsg-link/README.txt', content: README_TXT },
    { path: 'nsg-link/.htaccess', content: PHP_HTACCESS },
    { path: 'nsg-link/schema.sql', content: SCHEMA_SQL },
    { path: 'nsg-link/assets/css/nsg.css', content: PHP_CSS },
    { path: 'nsg-link/includes/config.php', content: PHP_CONFIG },
    { path: 'nsg-link/includes/database.php', content: PHP_DATABASE },
    { path: 'nsg-link/includes/security.php', content: PHP_SECURITY },
    { path: 'nsg-link/includes/auth.php', content: `<?php\ndeclare(strict_types=1);\nif (!defined('NSG_BOOT')) exit('Forbidden');\nfunction nsg_require_user(): array { nsg_start_session(); if (empty($_SESSION['nsg_user_id'])) { header('Location: /login.php'); exit; } $st = nsg_db()->prepare('SELECT * FROM users WHERE id = ? LIMIT 1'); $st->execute([(int)$_SESSION['nsg_user_id']]); $u = $st->fetch(); if (!$u || $u['status'] !== 'active') { session_destroy(); header('Location: /login.php?restricted=1'); exit; } return $u; }\nfunction nsg_require_admin(): array { nsg_start_session(); if (empty($_SESSION['nsg_admin_id'])) { header('Location: /admin/login.php'); exit; } $st = nsg_db()->prepare('SELECT a.*, r.role_key FROM admins a JOIN admin_roles r ON r.id = a.role_id WHERE a.id = ? AND a.is_active = 1 LIMIT 1'); $st->execute([(int)$_SESSION['nsg_admin_id']]); $a = $st->fetch(); if (!$a) { session_destroy(); header('Location: /admin/login.php'); exit; } return $a; }\n` },
    { path: 'nsg-link/includes/functions.php', content: `<?php\ndeclare(strict_types=1);\nif (!defined('NSG_BOOT')) exit('Forbidden');\nfunction nsg_setting(string $key, string $default = ''): string { $st = nsg_db()->prepare('SELECT setting_value FROM settings WHERE setting_key = ? LIMIT 1'); $st->execute([$key]); $v = $st->fetchColumn(); return $v === false ? $default : (string)$v; }\nfunction nsg_money(float $amount, string $currency = 'USD'): string { return $currency === 'BDT' ? '৳' . number_format($amount, 2) : '$' . number_format($amount, 4); }\n` },
    { path: 'nsg-link/install/index.php', content: PHP_INSTALL },
    { path: 'nsg-link/redirect.php', content: PHP_REDIRECT },
    { path: 'nsg-link/api/v1/shorten.php', content: PHP_API_SHORTEN },
    { path: 'nsg-link/index.php', content: pageStub('Home', '', 'Public landing page with URL shortener, live database metrics, features, and links to Login/Register.') },
    { path: 'nsg-link/login.php', content: pageStub('Login', '', 'User sign-in using password_verify(), CSRF tokens, and status enforcement (active/banned/blocked/suspended).') },
    { path: 'nsg-link/register.php', content: pageStub('Register', '', 'User registration with password_hash(), duplicate prevention, and referral code tracking.') },
    { path: 'nsg-link/logout.php', content: `<?php\ndeclare(strict_types=1);\ndefine('NSG_BOOT', true);\nrequire_once __DIR__ . '/includes/security.php';\nnsg_start_session();\nsession_destroy();\nheader('Location: /index.php');\n` },
    // User modules
    { path: 'nsg-link/user/dashboard.php', content: pageStub('User Dashboard', '/..', 'Real-time user earnings, valid/invalid clicks, charts, and recent activity.') },
    { path: 'nsg-link/user/links.php', content: pageStub('My Links', '/..', 'Manage short links, custom aliases, expiry dates, QR codes, and status.') },
    { path: 'nsg-link/user/mass-shrinker.php', content: pageStub('Mass URL Shrinker', '/..', 'Batch shorten up to the admin-configured URL limit per request.') },
    { path: 'nsg-link/user/analytics.php', content: pageStub('Click Analytics', '/..', 'Country, device, browser, OS, and referrer breakdown from clicks table.') },
    { path: 'nsg-link/user/wallet.php', content: pageStub('Wallet & Earnings', '/..', 'BDT & USD wallet balances with immutable transaction ledger.') },
    { path: 'nsg-link/user/withdrawals.php', content: pageStub('Withdrawals', '/..', 'Request manual payouts via bKash, Nagad, Rocket, or Bank Transfer.') },
    { path: 'nsg-link/user/referrals.php', content: pageStub('Referrals', '/..', 'Unique referral link, invited users, and configurable commission earnings.') },
    { path: 'nsg-link/user/api.php', content: pageStub('Developer API', '/..', 'Generate/revoke API tokens and inspect /api/v1/shorten usage logs.') },
    { path: 'nsg-link/user/support.php', content: pageStub('Support Tickets', '/..', 'Create support tickets and reply to administrator responses.') },
    { path: 'nsg-link/user/profile.php', content: pageStub('Profile & Security', '/..', 'Manage account details, payout methods, notifications, and password.') },
    // Admin modules
    { path: 'nsg-link/admin/login.php', content: pageStub('Admin Login', '/..', 'Protected RBAC administrator login backed by the admins table.') },
    { path: 'nsg-link/admin/dashboard.php', content: pageStub('Admin Dashboard', '/..', 'Complete platform KPIs, click overview charts, top countries, and alerts.') },
    { path: 'nsg-link/admin/users.php', content: pageStub('User Management', '/..', 'Ban, unban, block, suspend, activate, inspect, and adjust user balances.') },
    { path: 'nsg-link/admin/links.php', content: pageStub('Link Management', '/..', 'Search, filter, enable/disable, flag, and remove short links.') },
    { path: 'nsg-link/admin/clicks.php', content: pageStub('Click Analytics', '/..', 'Audit valid, invalid, and suspicious click records.') },
    { path: 'nsg-link/admin/earnings.php', content: pageStub('CPM & Finance', '/..', 'Manage Bangladesh, India, USA, and Other CPM rates and wallets.') },
    { path: 'nsg-link/admin/withdrawals.php', content: pageStub('Withdrawal Management', '/..', 'Approve, reject, or mark payouts paid with transaction references.') },
    { path: 'nsg-link/admin/advertisements.php', content: pageStub('Advertisement Manager', '/..', 'Toggle ad steps, countdown seconds, titles, and safe slots.') },
    { path: 'nsg-link/admin/api.php', content: pageStub('API Management', '/..', 'Toggle API access, enforce daily limits, and revoke tokens.') },
    { path: 'nsg-link/admin/referrals.php', content: pageStub('Referral Management', '/..', 'Configure commission rate and review flagged referral activity.') },
    { path: 'nsg-link/admin/tickets.php', content: pageStub('Support Tickets', '/..', 'Reply, close, and reopen user support tickets.') },
    { path: 'nsg-link/admin/notifications.php', content: pageStub('Notifications', '/..', 'Broadcast announcements or targeted user notices.') },
    { path: 'nsg-link/admin/settings.php', content: pageStub('Website, Payment & SMTP Settings', '/..', 'Update branding, SEO, payout methods, and SMTP configuration.') },
    { path: 'nsg-link/admin/admins.php', content: pageStub('Admin Roles', '/..', 'Super Admin role and permission management.') },
    { path: 'nsg-link/admin/logs.php', content: pageStub('Activity & Login Logs', '/..', 'Immutable audit trail of admin actions and sign-in attempts.') },
  ];
  return createZipBuffer(entries);
}

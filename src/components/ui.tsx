import { useEffect, useState, type ReactNode } from 'react';
import { Check, Copy, Link2, QrCode, X } from 'lucide-react';
import { apiFetch } from '../lib/api';

export function BrandLogo({
  siteName = 'NSG LINK',
  size = 'md',
}: {
  siteName?: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const parts = siteName.trim().split(/\s+/);
  const first = parts[0] || 'NSG';
  const rest = parts.slice(1).join(' ');
  const iconCls = size === 'lg' ? 'w-9 h-9' : size === 'sm' ? 'w-6 h-6' : 'w-7 h-7';
  const textCls = size === 'lg' ? 'text-2xl' : size === 'sm' ? 'text-base' : 'text-lg';
  return (
    <span className={`inline-flex items-center gap-2 font-extrabold tracking-tight whitespace-nowrap shrink-0 ${textCls}`}>
      <span className={`${iconCls} rounded-lg bg-[#00FF55]/15 border border-[#00FF55]/40 inline-flex items-center justify-center text-[#00FF55] shrink-0`}>
        <Link2 className={size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4'} strokeWidth={2.6} />
      </span>
      <span className="text-white">
        {first}
        {rest ? <span className="text-[#00FF55] ml-1">{rest}</span> : null}
      </span>
    </span>
  );
}

export function EmeraldGlobe() {
  return (
    <div className="relative w-full max-w-[380px] aspect-square mx-auto flex items-center justify-center select-none pointer-events-none" aria-hidden="true">
      <div className="absolute inset-4 rounded-full bg-[radial-gradient(circle_at_35%_30%,rgba(0,255,85,0.28),rgba(0,204,102,0.08)_45%,transparent_72%)] blur-2xl" />
      <svg viewBox="0 0 360 360" className="relative w-full h-full drop-shadow-[0_0_32px_rgba(0,255,85,0.22)]">
        <defs>
          <radialGradient id="nsgGlobeFill" cx="35%" cy="32%" r="68%">
            <stop offset="0%" stopColor="#00FF55" stopOpacity="0.34" />
            <stop offset="45%" stopColor="#00AA44" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#030508" stopOpacity="0.92" />
          </radialGradient>
          <linearGradient id="nsgOrbit" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#00FF55" stopOpacity="0.7" />
            <stop offset="50%" stopColor="#00CC66" stopOpacity="0.15" />
            <stop offset="100%" stopColor="#00FF55" stopOpacity="0.55" />
          </linearGradient>
        </defs>
        {/* Outer orbit rings */}
        <ellipse cx="180" cy="180" rx="156" ry="58" transform="rotate(-18 180 180)" fill="none" stroke="url(#nsgOrbit)" strokeWidth="1.2" strokeDasharray="6 6" />
        <ellipse cx="180" cy="180" rx="164" ry="44" transform="rotate(22 180 180)" fill="none" stroke="url(#nsgOrbit)" strokeWidth="1" opacity="0.55" />
        {/* Core sphere */}
        <circle cx="180" cy="180" r="106" fill="url(#nsgGlobeFill)" stroke="#00FF55" strokeOpacity="0.36" strokeWidth="1.2" />
        {/* Latitude lines */}
        <ellipse cx="180" cy="180" rx="106" ry="26" fill="none" stroke="#00FF55" strokeOpacity="0.22" strokeWidth="1" />
        <ellipse cx="180" cy="144" rx="92" ry="18" fill="none" stroke="#00FF55" strokeOpacity="0.16" strokeWidth="1" />
        <ellipse cx="180" cy="216" rx="92" ry="18" fill="none" stroke="#00FF55" strokeOpacity="0.16" strokeWidth="1" />
        {/* Longitude lines */}
        <ellipse cx="180" cy="180" rx="34" ry="106" fill="none" stroke="#00FF55" strokeOpacity="0.22" strokeWidth="1" />
        <ellipse cx="180" cy="180" rx="72" ry="106" fill="none" stroke="#00FF55" strokeOpacity="0.18" strokeWidth="1" />
        <line x1="180" y1="74" x2="180" y2="286" stroke="#00FF55" strokeOpacity="0.16" strokeWidth="1" />
        {/* Connected network nodes representing global short links */}
        <path d="M122 152 Q180 112 232 146 T216 218 Q162 246 118 202 Z" fill="none" stroke="#00FF55" strokeOpacity="0.65" strokeWidth="1.4" />
        <circle cx="122" cy="152" r="4" fill="#00FF55" />
        <circle cx="232" cy="146" r="4.5" fill="#00FF55" />
        <circle cx="178" cy="134" r="3.5" fill="#d9ffe5" />
        <circle cx="216" cy="218" r="4" fill="#00CC66" />
        <circle cx="118" cy="202" r="3.5" fill="#00FF55" />
        <circle cx="312" cy="134" r="4" fill="#00FF55" />
        <circle cx="52" cy="224" r="3" fill="#00CC66" />
      </svg>
    </div>
  );
}

export function StatCard({
  label,
  value,
  sublabel,
  icon,
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  icon: ReactNode;
}) {
  return (
    <div className="nsg-glass rounded-xl p-5 flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-xs font-medium text-slate-400 truncate">{label}</p>
        <p className="mt-1.5 text-2xl font-bold text-white tabular-nums tracking-tight">{value}</p>
        {sublabel ? <p className="mt-1 text-xs text-[#00FF55]/90 leading-snug">{sublabel}</p> : null}
      </div>
      <div className="w-10 h-10 rounded-lg bg-[#00FF55]/10 border border-[#00FF55]/25 text-[#00FF55] flex items-center justify-center shrink-0">
        {icon}
      </div>
    </div>
  );
}

export function StatusText({ status }: { status: string }) {
  const s = status.toLowerCase();
  const color =
    s === 'active' || s === 'paid' || s === 'valid' || s === 'answered' || s === 'created'
      ? 'text-[#00FF55]'
      : s === 'pending' || s === 'approved' || s === 'suspended' || s === 'open' || s === 'duplicate'
        ? 'text-amber-400'
        : s === 'closed' || s === 'inactive'
          ? 'text-slate-400'
          : 'text-rose-400';
  return (
    <span className={`text-xs font-semibold capitalize ${color}`}>
      {status.replace(/_/g, ' ')}
    </span>
  );
}

export function CopyButton({ text, label = 'Copy', className = '' }: { text: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }
  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={`Copy ${label}`}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#00FF55]/25 bg-[#00FF55]/10 text-[#00FF55] hover:bg-[#00FF55]/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${className}`}
    >
      {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
      {copied ? 'Copied' : label}
    </button>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={title}>
      <div className="nsg-glass rounded-2xl w-full max-w-lg max-h-[88vh] overflow-y-auto p-6 shadow-2xl">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-white/10">
          <h2 className="text-lg font-bold text-white">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-lg border border-white/10 text-slate-300 hover:text-white hover:bg-white/10 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}

export function QrModal({ alias, onClose }: { alias: string | null; onClose: () => void }) {
  const [dataUrl, setDataUrl] = useState('');
  const [target, setTarget] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!alias) return;
    setDataUrl('');
    setErr('');
    apiFetch<{ dataUrl: string; target: string }>(`/api/qr/${encodeURIComponent(alias)}`)
      .then((res) => {
        setDataUrl(res.dataUrl);
        setTarget(res.target);
      })
      .catch((e) => setErr(e.message || 'Unable to generate QR code.'));
  }, [alias]);

  return (
    <Modal open={Boolean(alias)} title={`QR Code — /r/${alias || ''}`} onClose={onClose}>
      {err ? <p className="text-sm text-rose-400">{err}</p> : null}
      {!dataUrl && !err ? <p className="text-sm text-slate-400">Generating QR code...</p> : null}
      {dataUrl ? (
        <div className="flex flex-col items-center gap-4">
          <div className="p-3 rounded-xl border border-[#00FF55]/30 bg-[#030508]">
            <img src={dataUrl} alt={`QR code for ${target}`} className="w-56 h-56" />
          </div>
          <p className="text-xs font-mono text-slate-300 break-all text-center">{target}</p>
          <div className="flex items-center gap-3">
            <CopyButton text={target} label="Copy URL" />
            <a
              href={dataUrl}
              download={`nsg-${alias}.png`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold nsg-btn-primary whitespace-nowrap"
            >
              <QrCode className="w-3.5 h-3.5" />
              Download PNG
            </a>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

export function NoticeBanner({ type, message, onDismiss }: { type: 'error' | 'success' | 'info'; message: string; onDismiss?: () => void }) {
  if (!message) return null;
  const cls =
    type === 'error'
      ? 'border-rose-500/35 bg-rose-500/10 text-rose-200'
      : type === 'success'
        ? 'border-[#00FF55]/35 bg-[#00FF55]/10 text-[#d9ffe5]'
        : 'border-amber-500/35 bg-amber-500/10 text-amber-200';
  return (
    <div className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-sm ${cls}`} role={type === 'error' ? 'alert' : 'status'}>
      <span>{message}</span>
      {onDismiss ? (
        <button type="button" onClick={onDismiss} aria-label="Dismiss message" className="text-xs opacity-75 hover:opacity-100 cursor-pointer">
          <X className="w-4 h-4" />
        </button>
      ) : null}
    </div>
  );
}

export function EmptyState({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return (
    <div className="text-center py-12 px-4">
      <p className="text-base font-semibold text-white">{title}</p>
      <p className="mt-1.5 text-sm text-slate-400 max-w-md mx-auto">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export const INPUT_CLS =
  'w-full px-3.5 py-2.5 rounded-xl bg-[#050b08] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#00FF55]/60 focus:ring-1 focus:ring-[#00FF55]/40 transition-colors';
export const BTN_SECONDARY_CLS =
  'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer';
export const BTN_DANGER_CLS =
  'inline-flex items-center justify-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold border border-rose-500/35 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer';

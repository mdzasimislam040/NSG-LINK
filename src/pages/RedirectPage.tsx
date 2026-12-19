import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { calculateProgressPercent, type RedirectStageKind } from '../lib/domain';
import { BrandLogo, BTN_SECONDARY_CLS, NoticeBanner } from '../components/ui';

interface RedirectState {
  direct?: boolean;
  destinationUrl?: string;
  alias: string;
  title: string;
  step?: number;
  totalSteps?: number;
  stageKind?: RedirectStageKind;
  primarySeconds?: number;
  secondarySeconds?: number;
  stageTitle?: string;
  token?: string;
  ad?: {
    networkName: string;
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
  };
}

export function RedirectPage({
  alias,
  siteName,
  onNavigate,
}: {
  alias: string;
  siteName: string;
  onNavigate: (path: string) => void;
}) {
  const [data, setData] = useState<RedirectState | null>(null);
  const [error, setError] = useState('');
  const [advancing, setAdvancing] = useState(false);
  const [readyDest, setReadyDest] = useState<string | null>(null);
  const [clickInfo, setClickInfo] = useState<{ valid: boolean; earnedUsd: number } | null>(null);

  // Per-stage progress & blur state
  const [progressPct, setProgressPct] = useState(1);
  const [primaryLeft, setPrimaryLeft] = useState(0);
  const [primaryDone, setPrimaryDone] = useState(false);

  // Step 3 sub-states (Tap Dual -> auto-scroll -> Please Wait -> 5s -> Next Continue)
  const [tapDualClicked, setTapDualClicked] = useState(false);
  const [pleaseWaitStarted, setPleaseWaitStarted] = useState(false);
  const [secondaryLeft, setSecondaryLeft] = useState(0);
  const [secondaryDone, setSecondaryDone] = useState(false);

  // Step 5 sub-states (auto security check -> 5s timer -> Get Link)
  const [securityVerified, setSecurityVerified] = useState(false);
  const [finalLeft, setFinalLeft] = useState(0);
  const [finalReady, setFinalReady] = useState(false);

  const bottomActionRef = useRef<HTMLDivElement | null>(null);
  const stageStartRef = useRef<number>(Date.now());

  const resetStageTimers = (stageKind?: RedirectStageKind, primarySec = 30, secondarySec = 5) => {
    stageStartRef.current = Date.now();
    setProgressPct(1);
    setPrimaryLeft(primarySec);
    setPrimaryDone(false);
    setTapDualClicked(false);
    setPleaseWaitStarted(false);
    setSecondaryLeft(secondarySec);
    setSecondaryDone(false);
    setSecurityVerified(false);
    setFinalLeft(stageKind === 'security_final' ? primarySec : 0);
    setFinalReady(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  useEffect(() => {
    let active = true;
    setError('');
    setData(null);
    setReadyDest(null);
    apiFetch<RedirectState>(`/api/redirect/${encodeURIComponent(alias)}`)
      .then((res) => {
        if (!active) return;
        setData(res);
        if (res.direct && res.destinationUrl) {
          setReadyDest(res.destinationUrl);
        } else {
          resetStageTimers(res.stageKind, res.primarySeconds || 30, res.secondarySeconds || 5);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Short link could not be resolved.');
      });
    return () => {
      active = false;
    };
  }, [alias]);

  // Progress / Blur timer for Steps 1, 2, 3, and 4
  useEffect(() => {
    if (!data?.ad || readyDest) return;
    if (data.stageKind !== 'progress_scroll' && data.stageKind !== 'blur_tap_dual') return;

    const durationSec = Math.max(1, data.primarySeconds || 30);
    stageStartRef.current = Date.now();
    setProgressPct(1);
    setPrimaryLeft(durationSec);
    setPrimaryDone(false);

    const interval = window.setInterval(() => {
      const elapsedMs = Date.now() - stageStartRef.current;
      const pct = calculateProgressPercent(elapsedMs, durationSec);
      const remaining = Math.max(0, Math.ceil((durationSec * 1000 - elapsedMs) / 1000));
      setProgressPct(pct);
      setPrimaryLeft(remaining);
      if (elapsedMs >= durationSec * 1000) {
        setProgressPct(100);
        setPrimaryLeft(0);
        setPrimaryDone(true);
        window.clearInterval(interval);
      }
    }, 100);

    return () => window.clearInterval(interval);
  }, [data?.step, data?.stageKind, data?.primarySeconds, data?.ad, readyDest]);

  // Step 3 secondary 5-second countdown (after clicking Please Wait)
  useEffect(() => {
    if (!pleaseWaitStarted || secondaryDone) return;
    if (secondaryLeft <= 0) {
      setSecondaryDone(true);
      return;
    }
    const t = window.setTimeout(() => setSecondaryLeft((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [pleaseWaitStarted, secondaryLeft, secondaryDone]);

  // Step 5 automatic security verification animation (~1.8s)
  useEffect(() => {
    if (!data?.ad || readyDest || data.stageKind !== 'security_final') return;
    setSecurityVerified(false);
    setFinalReady(false);
    const total = Math.max(1, data.primarySeconds || 5);
    setFinalLeft(total);
    const t = window.setTimeout(() => {
      setSecurityVerified(true);
    }, 1800);
    return () => window.clearTimeout(t);
  }, [data?.step, data?.stageKind, data?.primarySeconds, data?.ad, readyDest]);

  // Step 5 final 5s countdown (starts right after automatic security check finishes)
  useEffect(() => {
    if (!data?.ad || readyDest || data.stageKind !== 'security_final' || !securityVerified) return;
    if (finalLeft <= 0) {
      setFinalReady(true);
      return;
    }
    const t = window.setTimeout(() => setFinalLeft((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [data?.stageKind, data?.ad, readyDest, securityVerified, finalLeft]);

  function handleTapDual() {
    setTapDualClicked(true);
    window.setTimeout(() => {
      bottomActionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  }

  function handlePleaseWaitClick() {
    if (pleaseWaitStarted) return;
    setPleaseWaitStarted(true);
    setSecondaryLeft(Math.max(1, data?.secondarySeconds || 5));
    setSecondaryDone(false);
  }

  async function handleAdvance(openDirectly = false) {
    if (!data?.token) return;
    setAdvancing(true);
    setError('');
    try {
      const res = await apiFetch<{
        done: boolean;
        step?: number;
        totalSteps?: number;
        stageKind?: RedirectStageKind;
        primarySeconds?: number;
        secondarySeconds?: number;
        stageTitle?: string;
        token?: string;
        destinationUrl?: string;
        valid?: boolean;
        earnedUsd?: number;
      }>(`/api/redirect/${encodeURIComponent(alias)}/advance`, {
        method: 'POST',
        body: JSON.stringify({ token: data.token }),
      });

      if (res.done && res.destinationUrl) {
        setReadyDest(res.destinationUrl);
        setClickInfo({ valid: Boolean(res.valid), earnedUsd: Number(res.earnedUsd || 0) });
        if (openDirectly) {
          window.open(res.destinationUrl, '_blank', 'noopener,noreferrer');
        }
      } else if (res.token) {
        setData((prev) =>
          prev
            ? {
                ...prev,
                step: res.step,
                totalSteps: res.totalSteps,
                stageKind: res.stageKind,
                primarySeconds: res.primarySeconds,
                secondarySeconds: res.secondarySeconds,
                stageTitle: res.stageTitle,
                token: res.token,
              }
            : prev
        );
        resetStageTimers(res.stageKind, res.primarySeconds || 30, res.secondarySeconds || 5);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not continue redirect.');
    } finally {
      setAdvancing(false);
    }
  }

  const isOverlayLocked =
    Boolean(data?.ad) &&
    !readyDest &&
    (data?.stageKind === 'progress_scroll' || data?.stageKind === 'blur_tap_dual') &&
    !primaryDone;

  const stepNum = data?.step || 1;
  const totalSteps = data?.totalSteps || 5;

  return (
    <div className="min-h-screen bg-[#030508] text-slate-100 nsg-grid-bg flex flex-col relative">
      {/* Full-Screen Blur Lock Overlay while timer / 1-100% progress runs */}
      {isOverlayLocked && data?.ad ? (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#030508]/76 backdrop-blur-xl"
          role="dialog"
          aria-modal="true"
          aria-label="Please wait while verification completes"
        >
          <div className="nsg-glass rounded-2xl w-full max-w-md p-6 sm:p-8 text-center space-y-5 shadow-[0_0_50px_rgba(0,255,85,0.16)] border-[#00FF55]/35">
            <div className="w-12 h-12 rounded-xl bg-[#00FF55]/15 border border-[#00FF55]/35 text-[#00FF55] mx-auto flex items-center justify-center">
              <Lock className="w-5 h-5" />
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[#00FF55]">
                Step {stepNum} of {totalSteps} · {data.stageTitle}
              </p>
              <h2 className="text-xl sm:text-2xl font-bold text-white">
                {data.stageKind === 'blur_tap_dual'
                  ? `Please Wait ${primaryLeft} Seconds`
                  : `Loading... ${progressPct}%`}
              </h2>
              <p className="text-xs sm:text-sm text-slate-400">
                {data.stageKind === 'blur_tap_dual'
                  ? `Screen is locked for ${data.primarySeconds} seconds. Please wait for the timer to clear.`
                  : `Please wait ${data.primarySeconds} seconds until loading reaches 100%. Clicking is paused while loading.`}
              </p>
            </div>

            {data.stageKind === 'progress_scroll' ? (
              <div className="space-y-2.5">
                <div className="w-full h-3.5 rounded-full bg-white/10 overflow-hidden border border-[#00FF55]/25">
                  <div
                    className="h-full bg-gradient-to-r from-[#00CC66] to-[#00FF55] transition-[width] duration-100 ease-linear"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="text-[#00FF55] font-semibold">{progressPct}%</span>
                  <span className="text-slate-400">{primaryLeft}s remaining</span>
                </div>
              </div>
            ) : (
              <div className="mx-auto w-28 h-28 rounded-2xl border border-[#00FF55]/40 bg-[#050c08] flex flex-col items-center justify-center">
                <span className="text-4xl font-extrabold font-mono text-[#00FF55] tabular-nums">{primaryLeft}</span>
                <span className="text-[11px] text-slate-400 mt-0.5">seconds</span>
              </div>
            )}

            <p className="text-[11px] text-slate-500">
              {data.ad.safeModeNote}
            </p>
          </div>
        </div>
      ) : null}

      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#030508]/92 backdrop-blur-md px-4 h-16 flex items-center justify-between">
        <button type="button" onClick={() => onNavigate('/')} className="cursor-pointer">
          <BrandLogo siteName={siteName} size="sm" />
        </button>
        <div className="flex items-center gap-3">
          {data?.ad && !readyDest ? (
            <span className="hidden sm:inline text-xs font-mono text-[#00FF55]">
              Stage {stepNum}/{totalSteps}
            </span>
          ) : null}
          <button type="button" onClick={() => onNavigate('/')} className={BTN_SECONDARY_CLS}>
            <ArrowLeft className="w-3.5 h-3.5" />
            Home
          </button>
        </div>
      </header>

      <main
        className={`flex-1 max-w-3xl w-full mx-auto px-4 py-8 space-y-6 transition-all duration-300 ${
          isOverlayLocked ? 'blur-md pointer-events-none select-none' : ''
        }`}
        aria-hidden={isOverlayLocked}
      >
        {error ? <NoticeBanner type="error" message={error} /> : null}

        {!data && !error ? (
          <div className="nsg-glass rounded-2xl p-10 text-center text-sm text-slate-400">
            Validating short link /r/{alias}...
          </div>
        ) : null}

        {/* Stage progress strip */}
        {data?.ad && !readyDest ? (
          <div className="nsg-glass rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#00FF55]">{data.stageTitle}</span>
              <span className="font-mono text-slate-400 tabular-nums">Step {stepNum} of {totalSteps}</span>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {[1, 2, 3, 4, 5].map((s) => (
                <div
                  key={s}
                  className={`h-1.5 rounded-full transition-colors ${
                    s < stepNum ? 'bg-[#00CC66]' : s === stepNum ? 'bg-[#00FF55]' : 'bg-white/10'
                  }`}
                />
              ))}
            </div>
          </div>
        ) : null}

        {/* STEPS 1, 2, 4 — Progress Blur -> Unlocked -> Scroll Down -> Bottom Continue */}
        {data?.ad && !readyDest && data.stageKind === 'progress_scroll' ? (
          <>
            <div className="nsg-glass rounded-2xl p-6 text-center space-y-4 border-[#00FF55]/30">
              {primaryDone ? (
                <>
                  <div className="inline-flex items-center gap-2 text-sm font-bold text-[#00FF55]">
                    <CheckCircle2 className="w-5 h-5" />
                    <span>{data.ad.continueText} — 100% Complete</span>
                  </div>
                  <p className="text-sm text-slate-200">{data.ad.scrollPromptText}</p>
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00FF55]">
                    <ArrowDown className="w-4 h-4" />
                    <span>Scroll Down to the bottom</span>
                  </div>
                </>
              ) : (
                <>
                  <h1 className="text-xl sm:text-2xl font-bold text-white">{data.ad.pageTitle}</h1>
                  <p className="text-sm text-slate-400">{data.ad.pageSubtitle}</p>
                </>
              )}
            </div>

            {/* Sponsor & Content Scroll Zone */}
            <div className="rounded-xl border border-white/10 bg-[#070d0a] px-4 py-8 text-center text-xs text-slate-400">
              {data.ad.slotTopText}
            </div>

            <div className="nsg-glass-subtle rounded-2xl p-6 space-y-3 text-sm text-slate-300 leading-relaxed">
              <h2 className="text-base font-bold text-white">About Safe Link Verification</h2>
              <p>
                NSG LINK verifies every step server-side using expiring cryptographic tokens to protect publishers and visitors from automated refresh abuse or unsafe destinations.
              </p>
              <p className="text-slate-400">
                Keep scrolling down carefully to reach the Continue button at the bottom of this page.
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#060b08] px-4 py-12 text-center text-xs text-slate-400">
              {data.ad.slotMidText}
            </div>

            <div className="nsg-glass-subtle rounded-2xl p-6 space-y-2 text-sm text-slate-400">
              <p className="font-semibold text-white">Link Summary</p>
              <p className="font-mono text-xs text-[#00FF55]">/r/{data.alias}</p>
              <p>{data.ad.safeModeNote}</p>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#070d0a] px-4 py-10 text-center text-xs text-slate-400">
              {data.ad.slotBottomText}
            </div>

            {/* Bottom Continue Button */}
            <div ref={bottomActionRef} className="nsg-glass rounded-2xl p-6 text-center space-y-3">
              <p className="text-xs text-slate-400">
                {primaryDone ? `Step ${stepNum} verified. Click below to proceed to Step ${stepNum + 1}.` : `Waiting for progress (${progressPct}%)...`}
              </p>
              <button
                type="button"
                disabled={!primaryDone || advancing}
                onClick={() => handleAdvance(false)}
                className="nsg-btn-primary px-8 py-3 rounded-xl text-sm inline-flex items-center gap-2 cursor-pointer"
              >
                {advancing ? 'Opening Next Page...' : data.ad.continueText}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </>
        ) : null}

        {/* STEP 3 — 15s Blur Timer -> Tap Dual -> Auto Scroll -> Please Wait -> 5s -> Next Continue */}
        {data?.ad && !readyDest && data.stageKind === 'blur_tap_dual' ? (
          <>
            <div className="nsg-glass rounded-2xl p-6 sm:p-8 text-center space-y-4 border-[#00FF55]/30">
              <h1 className="text-2xl font-bold text-white">
                {primaryDone ? 'Ready — Tap Dual to Continue' : `Please wait ${data.primarySeconds} seconds`}
              </h1>
              <p className="text-sm text-slate-400">
                {primaryDone
                  ? `Click "${data.ad.tapDualText}" below to scroll automatically to the next button.`
                  : 'Once the 15-second blur timer ends, the Tap Dual button will unlock.'}
              </p>
              <button
                type="button"
                disabled={!primaryDone}
                onClick={handleTapDual}
                className="nsg-btn-primary px-8 py-3 rounded-xl text-sm inline-flex items-center gap-2 cursor-pointer"
              >
                {data.ad.tapDualText}
                <ArrowDown className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#070d0a] px-4 py-10 text-center text-xs text-slate-400">
              {data.ad.slotTopText}
            </div>

            <div className="nsg-glass-subtle rounded-2xl p-6 space-y-2 text-sm text-slate-300">
              <h2 className="font-bold text-white">Intermediate Security Checkpoint</h2>
              <p className="text-slate-400">
                After scrolling down with {data.ad.tapDualText}, click {data.ad.pleaseWaitText} and allow {data.secondarySeconds} seconds to unlock {data.ad.nextContinueText}.
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#060b08] px-4 py-14 text-center text-xs text-slate-400">
              {data.ad.slotMidText}
            </div>

            <div className="rounded-xl border border-white/10 bg-[#070d0a] px-4 py-10 text-center text-xs text-slate-400">
              {data.ad.slotBottomText}
            </div>

            {/* Bottom Please Wait -> 5s -> Next Continue */}
            <div
              ref={bottomActionRef}
              className={`nsg-glass rounded-2xl p-6 sm:p-8 text-center space-y-4 ${
                tapDualClicked ? 'border-[#00FF55]/45' : ''
              }`}
            >
              {!pleaseWaitStarted ? (
                <>
                  <p className="text-sm text-slate-300">
                    Click <strong>{data.ad.pleaseWaitText}</strong> to start the final {data.secondarySeconds}-second check for this page.
                  </p>
                  <button
                    type="button"
                    disabled={!primaryDone}
                    onClick={handlePleaseWaitClick}
                    className="nsg-btn-primary px-8 py-3 rounded-xl text-sm inline-flex items-center gap-2 cursor-pointer"
                  >
                    {data.ad.pleaseWaitText}
                  </button>
                </>
              ) : !secondaryDone ? (
                <>
                  <p className="text-xs font-semibold text-amber-300">Please wait {secondaryLeft} seconds...</p>
                  <button type="button" disabled className="nsg-btn-primary px-8 py-3 rounded-xl text-sm inline-flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {data.ad.pleaseWaitText} ({secondaryLeft}s)
                  </button>
                </>
              ) : (
                <>
                  <p className="text-xs font-semibold text-[#00FF55]">Verified! Ready for Step 4.</p>
                  <button
                    type="button"
                    disabled={advancing}
                    onClick={() => handleAdvance(false)}
                    className="nsg-btn-primary px-8 py-3 rounded-xl text-sm inline-flex items-center gap-2 cursor-pointer"
                  >
                    {advancing ? 'Loading Step 4...' : data.ad.nextContinueText}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </>
        ) : null}

        {/* STEP 5 — Final Page: Automatic Security Verification + 5s Timer -> Get Link */}
        {data?.ad && !readyDest && data.stageKind === 'security_final' ? (
          <>
            <div className="rounded-xl border border-white/10 bg-[#070d0a] px-4 py-6 text-center text-xs text-slate-400">
              {data.ad.slotTopText}
            </div>

            <div className="nsg-glass rounded-2xl p-6 sm:p-10 text-center space-y-6 border-[#00FF55]/35">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-[#00FF55]">Final Page · Ready to Unlock</p>
                <h1 className="text-2xl sm:text-3xl font-bold text-white">{data.ad.securityCheckText}</h1>
                <p className="text-sm text-slate-400">
                  Security verification runs automatically. Once verified and the {data.primarySeconds}-second timer completes, click {data.ad.getLinkText}.
                </p>
              </div>

              {/* Clean NSG LINK automatic security verification box */}
              <div className="max-w-sm mx-auto rounded-xl border border-white/15 bg-[#050b08] px-5 py-4 flex items-center justify-between gap-4 text-left">
                <div className="flex items-center gap-3">
                  {securityVerified ? (
                    <CheckCircle2 className="w-7 h-7 text-[#00FF55] shrink-0" />
                  ) : (
                    <Loader2 className="w-7 h-7 text-[#00FF55] animate-spin shrink-0" />
                  )}
                  <div>
                    <p className="text-sm font-semibold text-white">
                      {securityVerified ? 'Verified Automatically' : 'Verifying Request...'}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {securityVerified ? 'Browser & token check passed' : 'Checking signed redirect token'}
                    </p>
                  </div>
                </div>
                <ShieldCheck className="w-5 h-5 text-[#00FF55]/75 shrink-0" />
              </div>

              <div className="mx-auto w-28 h-28 rounded-2xl border border-[#00FF55]/40 bg-[#050c08] flex flex-col items-center justify-center shadow-[0_0_28px_rgba(0,255,85,0.16)]">
                <span className="text-4xl font-extrabold font-mono text-[#00FF55] tabular-nums">
                  {!securityVerified ? '...' : finalLeft > 0 ? finalLeft : 'OK'}
                </span>
                <span className="text-[11px] text-slate-400 mt-0.5">
                  {!securityVerified ? 'verifying' : finalLeft > 0 ? 'seconds' : 'ready'}
                </span>
              </div>

              <div>
                <button
                  type="button"
                  disabled={!securityVerified || !finalReady || advancing}
                  onClick={() => handleAdvance(true)}
                  className="nsg-btn-primary px-10 py-3.5 rounded-xl text-sm inline-flex items-center gap-2 cursor-pointer"
                >
                  {advancing ? 'Opening Link...' : data.ad.getLinkText}
                  <ExternalLink className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#070d0a] px-4 py-6 text-center text-xs text-slate-400">
              {data.ad.slotBottomText}
            </div>
          </>
        ) : null}

        {/* Destination Unlocked */}
        {readyDest ? (
          <div className="nsg-glass rounded-2xl p-8 sm:p-10 text-center space-y-5">
            <div className="w-12 h-12 rounded-xl bg-[#00FF55]/15 border border-[#00FF55]/35 text-[#00FF55] mx-auto flex items-center justify-center">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h1 className="text-2xl font-bold text-white">Your final link is open &amp; ready</h1>
            <p className="text-sm text-slate-400 break-all font-mono">{readyDest}</p>
            {clickInfo ? (
              <p className="text-xs text-slate-400">
                Click recorded ({clickInfo.valid ? 'Verified valid visit' : 'Filtered duplicate / flagged'})
                {clickInfo.earnedUsd > 0 ? ` · Publisher credited $${clickInfo.earnedUsd.toFixed(4)}` : ''}
              </p>
            ) : null}
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <a
                href={readyDest}
                target="_blank"
                rel="noopener noreferrer"
                className="nsg-btn-primary px-7 py-3 rounded-xl text-sm inline-flex items-center gap-2"
              >
                Open Destination Link
                <ExternalLink className="w-4 h-4" />
              </a>
              <button type="button" onClick={() => onNavigate('/')} className={BTN_SECONDARY_CLS}>
                Return to {siteName}
              </button>
            </div>
          </div>
        ) : null}
      </main>
    </div>
  );
}

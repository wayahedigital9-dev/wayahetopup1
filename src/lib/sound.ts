export type SoundKind = 'tap' | 'qrReady' | 'paid' | 'success' | 'error' | 'coin';

const SOUND_PREF_KEY = 'wd_sound_enabled';
let audioCtx: AudioContext | null = null;

export function isSoundEnabled(): boolean {
  try {
    const val = localStorage.getItem(SOUND_PREF_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export function setSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_PREF_KEY, String(enabled));
  } catch {
    // Ignore storage errors
  }
}

function getAudioContext(): AudioContext | null {
  try {
    if (typeof window === 'undefined') return null;
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

export function unlockAudio(): void {
  getAudioContext();
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.25
) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(Math.min(0.35, gainPeak), now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

function triggerHapticPattern(kind: SoundKind) {
  try {
    const tgHaptic = (window as any)?.Telegram?.WebApp?.HapticFeedback;
    if (tgHaptic) {
      if (kind === 'paid' || kind === 'success') tgHaptic.notificationOccurred('success');
      else if (kind === 'error') tgHaptic.notificationOccurred('error');
      else tgHaptic.impactOccurred('light');
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      if (kind === 'paid') navigator.vibrate([30, 40, 30]);
      else if (kind === 'success') navigator.vibrate([20, 30, 20, 30, 60]);
      else if (kind === 'error') navigator.vibrate([80]);
      else navigator.vibrate(8);
    }
  } catch {
    // Ignore
  }
}

export function playSound(kind: SoundKind): void {
  triggerHapticPattern(kind);

  if (!isSoundEnabled()) return;
  if (typeof document !== 'undefined' && document.hidden && kind !== 'paid' && kind !== 'success') {
    return;
  }

  const ctx = getAudioContext();
  if (!ctx) return;

  switch (kind) {
    case 'tap':
      playTone(ctx, 520, 0, 0.035, 'triangle', 0.12);
      break;
    case 'qrReady':
      playTone(ctx, 587.33, 0, 0.09, 'sine', 0.18);
      playTone(ctx, 880, 0.08, 0.14, 'sine', 0.22);
      break;
    case 'paid':
      playTone(ctx, 880, 0, 0.16, 'sine', 0.28);
      playTone(ctx, 1318.51, 0.11, 0.28, 'sine', 0.32);
      break;
    case 'success':
      playTone(ctx, 659.25, 0, 0.12, 'sine', 0.24);
      playTone(ctx, 880, 0.09, 0.14, 'sine', 0.28);
      playTone(ctx, 1318.51, 0.18, 0.32, 'triangle', 0.32);
      break;
    case 'error':
      playTone(ctx, 340, 0, 0.12, 'triangle', 0.2);
      playTone(ctx, 240, 0.1, 0.18, 'triangle', 0.2);
      break;
    case 'coin':
      playTone(ctx, 1180, 0, 0.04, 'sine', 0.1);
      break;
  }
}

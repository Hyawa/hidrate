let context: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (typeof window === 'undefined' || !window.AudioContext) return null;
  if (!context) {
    context = new window.AudioContext();
  }
  return context;
}

/** Deve ser chamado no primeiro gesto do usuário para destravar o áudio. */
export async function unlockAudio(): Promise<void> {
  const ctx = getContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      // Alguns WebViews bloqueiam até o primeiro gesto; tentamos de novo depois.
    }
  }
}

function beep(ctx: AudioContext, startAt: number, duration = 0.16): void {
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(880, startAt);
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(0.28, startAt + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
  oscillator.connect(gain);
  gain.connect(ctx.destination);
  oscillator.start(startAt);
  oscillator.stop(startAt + duration + 0.02);
}

/** Três pulsos curtos em ~880 Hz, conforme docs/SPECS.md §7. */
export async function playAlarm(): Promise<void> {
  const ctx = getContext();
  if (!ctx) return;
  await unlockAudio();
  const now = ctx.currentTime + 0.02;
  beep(ctx, now);
  beep(ctx, now + 0.28);
  beep(ctx, now + 0.56);
}

export function isAudioAvailable(): boolean {
  return typeof window !== 'undefined' && Boolean(window.AudioContext);
}

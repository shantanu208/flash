// Pure Web Audio API sound effects (zero external asset dependencies)
let audioCtx = null;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!audioCtx) {
    try {
      audioCtx = new AudioContextClass();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq, durationSec, type = 'sine', volume = 0.08, delaySec = 0) {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const startAt = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startAt);
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(volume, startAt + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startAt);
    osc.stop(startAt + durationSec + 0.02);
  } catch {
    // Ignore audio errors in restricted sandboxes
  }
}

export function playFlipSound(enabled) {
  if (!enabled) return;
  playTone(520, 0.09, 'sine', 0.07, 0);
  playTone(680, 0.08, 'sine', 0.05, 0.04);
}

export function playStepSound(enabled) {
  if (!enabled) return;
  playTone(440, 0.06, 'triangle', 0.05, 0);
}

export function playMasteredSound(enabled, isMastered) {
  if (!enabled) return;
  if (isMastered) {
    playTone(587.33, 0.11, 'sine', 0.08, 0);
    playTone(880, 0.16, 'sine', 0.09, 0.07);
  } else {
    playTone(420, 0.09, 'sine', 0.05, 0);
  }
}

export function playTickSound(enabled) {
  if (!enabled) return;
  playTone(760, 0.05, 'sine', 0.04, 0);
}

export function playQuizCorrectSound(enabled) {
  if (!enabled) return;
  playTone(523.25, 0.1, 'sine', 0.08, 0);
  playTone(659.25, 0.1, 'sine', 0.08, 0.06);
  playTone(783.99, 0.18, 'sine', 0.09, 0.12);
}

export function playQuizCompleteSound(enabled) {
  if (!enabled) return;
  playTone(523.25, 0.12, 'sine', 0.08, 0);
  playTone(659.25, 0.12, 'sine', 0.08, 0.08);
  playTone(783.99, 0.12, 'sine', 0.08, 0.16);
  playTone(1046.5, 0.28, 'sine', 0.1, 0.24);
}

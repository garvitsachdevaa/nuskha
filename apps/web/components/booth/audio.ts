'use client';
// Audio playback with interruption support. The first tap (language picker) unlocks
// autoplay, after which play() works without further gestures in Chrome/Safari.
let unlocked = false;
let currentAudio: HTMLAudioElement | null = null;

export function markUnlocked() {
  unlocked = true;
}
export function isUnlocked() {
  return unlocked;
}

/** Play `url` after stopping any currently-playing AI clip. Returns when playback starts. */
export async function playAudio(url: string): Promise<void> {
  if (!url) return;
  stopCurrent();
  try {
    const a = new Audio(url);
    currentAudio = a;
    a.onended = () => {
      if (currentAudio === a) currentAudio = null;
    };
    await a.play();
  } catch (e) {
    console.warn('[booth] audio play failed (needs a user gesture?):', e);
  }
}

/** Stop whatever AI clip is playing right now — barge-in support. */
export function stopCurrent(): void {
  if (currentAudio) {
    try {
      currentAudio.pause();
      currentAudio.currentTime = 0;
    } catch {
      /* noop */
    }
    currentAudio = null;
  }
}

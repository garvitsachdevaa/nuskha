'use client';
// Minimal audio playback. The first tap (language picker) unlocks autoplay,
// after which play() works without further gestures in Chrome/Safari.
let unlocked = false;
export function markUnlocked() {
  unlocked = true;
}
export function isUnlocked() {
  return unlocked;
}
export async function playAudio(url: string): Promise<void> {
  if (!url) return;
  try {
    const a = new Audio(url);
    await a.play();
  } catch (e) {
    console.warn('[booth] audio play failed (needs a user gesture?):', e);
  }
}

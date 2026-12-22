// The live simulator and the replay chart must use the same delivery distribution.
export function roll(freeHit, n = Math.random()) {
  if (n < 0.025) return 'wide';
  if (n < 0.035) return 'no_ball';
  if (n < 0.087 && !freeHit) return 'wicket';
  return n < 0.32 ? 0 : n < 0.68 ? 1 : n < 0.8 ? 2 : n < 0.82 ? 3 : n < 0.95 ? 4 : 6;
}

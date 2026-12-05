const AVATAR_TONES = [
  { background: "var(--avatar-0-bg)", color: "var(--avatar-0-fg)" },
  { background: "var(--avatar-1-bg)", color: "var(--avatar-1-fg)" },
  { background: "var(--avatar-2-bg)", color: "var(--avatar-2-fg)" },
  { background: "var(--avatar-3-bg)", color: "var(--avatar-3-fg)" },
  { background: "var(--avatar-4-bg)", color: "var(--avatar-4-fg)" },
];

/**
 * Deterministic theme-aware avatar colors per anonymous handle.
 */
export function avatarStyleForHandle(handle: string): { background: string; color: string } {
  let hash = 0;
  for (let i = 0; i < handle.length; i += 1) {
    hash = (hash * 31 + handle.charCodeAt(i)) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

// Automatic sign-out rules (used by app/components/IdleSignOut.tsx). No imports, so it can be tested on its own.
//
// NEXT_PUBLIC_IDLE_MINUTES = minutes without a touch, click or key before COR signs this device out.
// Not set (or 0) = off. The charting page waits four times as long: hands are busy during a case.

export const LAST_ACTIVE_KEY = 'cor_last_active'
export const WARN_MS = 60_000
const CHART_FACTOR = 4

export function idleLimitMs(setting: string | undefined, path: string): number {
  const min = Number(setting)
  if (!Number.isFinite(min) || min <= 0) return 0
  const ms = Math.max(min, 2) * 60_000
  return path === '/chart' || path.startsWith('/chart/') ? ms * CHART_FACTOR : ms
}

export type IdleState = 'active' | 'warn' | 'expired'
/** `last` = when this device was last used; null = not known yet, which counts as now. */
export function idleState(last: number | null, now: number, limitMs: number): IdleState {
  if (!limitMs || last === null) return 'active'
  const idle = now - last
  if (idle >= limitMs) return 'expired'
  return idle >= limitMs - WARN_MS ? 'warn' : 'active'
}

export function readLastActive(): number | null {
  try { const n = Number(localStorage.getItem(LAST_ACTIVE_KEY)); return n > 0 ? n : null } catch { return null }
}
export function markActive(now = Date.now()) {
  try { localStorage.setItem(LAST_ACTIVE_KEY, String(now)) } catch { /* private mode: nothing to keep */ }
}

// Neon + COR red icon set (Dec 2026 redesign).
// Resting: cyan glow tile with one red detail. Active (the screen you're on): the tile's glow
// and outline switch to red ("R2"). Locked (free tier): dimmed with a small red lock.

import { createElement } from 'react'

export type NeonName = 'Home' | 'Ask' | 'Log' | 'Team' | 'Library' | 'Teach' | 'Equipment' | 'Schedule'

const CYAN = '#5eeaff'
const RED = '#ff4d5a'

type Part = { el: 'path' | 'circle' | 'rect'; attrs: Record<string, string | number>; tone: 'base' | 'accent' | 'fill' }

const GLYPHS: Record<NeonName, Part[]> = {
  Home: [
    { el: 'path', attrs: { d: 'M12 3.2 3 10.2V20a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-9.8z' }, tone: 'base' },
    { el: 'path', attrs: { d: 'M9.6 21v-5.4a.6.6 0 0 1 .6-.6h3.6a.6.6 0 0 1 .6.6V21z' }, tone: 'fill' },
  ],
  Ask: [
    { el: 'path', attrs: { d: 'M4 5h16v11H10l-4 3.5V16H4z' }, tone: 'base' },
    { el: 'path', attrs: { d: 'M7 10.5h2.5L11 8l2 5 1.5-2.5H17' }, tone: 'accent' },
  ],
  Log: [
    { el: 'path', attrs: { d: 'M5 18.5V4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5 1.5 1.5 0 0 0 6.5 21H19' }, tone: 'base' },
    { el: 'path', attrs: { d: 'M12 13.2 9.9 11.1a1.35 1.35 0 0 1 2.1-1.7 1.35 1.35 0 0 1 2.1 1.7z' }, tone: 'fill' },
  ],
  Team: [
    { el: 'circle', attrs: { cx: 9, cy: 9, r: 3 }, tone: 'base' },
    { el: 'path', attrs: { d: 'M3.5 20v-1a5.5 5.5 0 0 1 11 0v1' }, tone: 'base' },
    { el: 'circle', attrs: { cx: 17, cy: 8, r: 2 }, tone: 'accent' },
    { el: 'path', attrs: { d: 'M16.5 13.6a4.5 4.5 0 0 1 4 4.4V20' }, tone: 'accent' },
  ],
  Library: [
    { el: 'rect', attrs: { x: 4, y: 4, width: 4.5, height: 16 }, tone: 'base' },
    { el: 'rect', attrs: { x: 10.5, y: 4, width: 4.5, height: 16 }, tone: 'base' },
    { el: 'path', attrs: { d: 'm16.6 5.6 3.2-.8 3 14.2-3.2.8z' }, tone: 'accent' },
  ],
  Teach: [
    { el: 'path', attrs: { d: 'M2 9.5 12 5l10 4.5-10 4.5z' }, tone: 'base' },
    { el: 'path', attrs: { d: 'M6 11.3v4.2c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5v-4.2' }, tone: 'base' },
    { el: 'path', attrs: { d: 'M20 10v5' }, tone: 'accent' },
    { el: 'circle', attrs: { cx: 20, cy: 16.3, r: 1.3 }, tone: 'fill' },
  ],
  Equipment: [
    { el: 'circle', attrs: { cx: 12, cy: 12, r: 8 }, tone: 'base' },
    { el: 'path', attrs: { d: 'M12 7v10' }, tone: 'base' },
    { el: 'circle', attrs: { cx: 12, cy: 7, r: 1.7 }, tone: 'fill' },
    { el: 'circle', attrs: { cx: 12, cy: 17, r: 1.7 }, tone: 'fill' },
  ],
  Schedule: [
    { el: 'rect', attrs: { x: 4, y: 5, width: 16, height: 15 }, tone: 'base' },
    { el: 'path', attrs: { d: 'M4 10h16M8 3v4M16 3v4' }, tone: 'base' },
    { el: 'rect', attrs: { x: 13, y: 13, width: 3.5, height: 3.5 }, tone: 'fill' },
  ],
}

// Glyphs drawn larger than the rest (Clifton, Dec 18: Ask icon bigger, label unchanged).
const GLYPH_SCALE: Partial<Record<NeonName, number>> = { Ask: 1.22 }

/** The bare glyph (no tile). Used in the phone tab bar for items that aren't selected. */
export function NeonGlyph({ name, size = 22, active = false, dim = false }: { name: NeonName; size?: number; active?: boolean; dim?: boolean }) {
  const base = active ? '#ff6b76' : CYAN
  const accent = active ? '#ffffff' : RED
  const scale = GLYPH_SCALE[name] ?? 1
  const glow = active ? 'drop-shadow(0 0 4px rgba(255,77,90,0.9))' : 'drop-shadow(0 0 3px rgba(94,234,255,0.6))'
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ filter: dim ? 'none' : glow, opacity: dim ? 0.35 : 1, display: 'block', overflow: 'visible' }}>
      <g transform={scale === 1 ? undefined : `translate(12 12) scale(${scale}) translate(-12 -12)`}>
      {GLYPHS[name].map((p, i) => {
        if (p.tone === 'fill') return createElement(p.el, { key: i, ...p.attrs, fill: accent })
        const isHomeBody = name === 'Home' && i === 0
        return createElement(p.el, {
          key: i, ...p.attrs,
          fill: isHomeBody ? (active ? 'rgba(255,77,90,0.25)' : 'rgba(94,234,255,0.22)') : 'none',
          stroke: p.tone === 'accent' ? accent : base,
          strokeWidth: (active ? 1.7 : 1.6) / scale,
          strokeLinecap: 'square', strokeLinejoin: isHomeBody ? 'round' : 'miter',
        })
      })}
      </g>
    </svg>
  )
}

export function LockBadge({ size = 11 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ display: 'block' }}>
      <rect x="5" y="11" width="14" height="10" rx="2" fill={RED} />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke={RED} strokeWidth="2.4" />
    </svg>
  )
}

/** Glow tile with the glyph inside. */
export default function NeonIcon({ name, size = 36, active = false, locked = false }: { name: NeonName; size?: number; active?: boolean; locked?: boolean }) {
  const g = Math.round(size * 0.56)
  const tile = (
    <div style={{
      width: size, height: size, borderRadius: Math.round(size * 0.28), boxSizing: 'border-box', flexShrink: 0,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: active ? '#1a0a10' : '#0a121d',
      border: active ? '1px solid rgba(255,77,90,0.95)' : '1px solid rgba(94,234,255,0.4)',
      boxShadow: active ? '0 0 18px rgba(255,77,90,0.5), inset 0 0 12px rgba(255,77,90,0.22)' : '0 0 14px rgba(94,234,255,0.14)',
      opacity: locked ? 0.35 : 1, filter: locked ? 'grayscale(0.6)' : 'none',
      transition: 'box-shadow 0.2s ease, border-color 0.2s ease, background 0.2s ease',
    }}>
      <NeonGlyph name={name} size={g} active={active} />
    </div>
  )
  if (!locked) return tile
  return (
    <div style={{ position: 'relative', flexShrink: 0 }}>
      {tile}
      <div style={{ position: 'absolute', right: -5, bottom: -5, width: 17, height: 17, borderRadius: '50%', background: '#0d1117', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <LockBadge />
      </div>
    </div>
  )
}

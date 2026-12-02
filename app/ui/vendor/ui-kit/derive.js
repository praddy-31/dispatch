// ui-design-styles · derive.js
// Seed colours → every colour and size token a style needs. Plain ES module, no dependencies,
// runs in the browser (Tauri/WebKit, Electron) and in Node (check.mjs).
//
//   import { deriveTheme, applyTheme, toCss } from './derive.js'
//   const theme = deriveTheme('rex', { bg: '#06101a', fg: '#b8cdd9', accent: '#4fe3c1' })
//   applyTheme(theme)                       // sets --tokens on :root and data-style / data-mode
//   toCss(theme, ':root')                   // or write them into a static stylesheet
//
// Text tiers and strokes are *solved* to contrast targets against the canvas (not fixed offsets),
// so any seed gives the measured ratios. Surfaces are fixed OKLCH-lightness steps from the canvas.
// Copy this file into the project unchanged; customise through the seed and `opts`, not by editing.

// ------------------------------------------------------------------ colour maths (OKLab / OKLCH)

const clamp01 = (x) => Math.min(1, Math.max(0, x))
const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const toGam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)

export function hexToRgb(hex) {
  let h = hex.replace('#', '').trim()
  if (h.length === 3) h = [...h].map((c) => c + c).join('')
  const n = parseInt(h.slice(0, 6), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}
export function rgbToHex([r, g, b]) {
  const x = (v) => Math.round(clamp01(v) * 255).toString(16).padStart(2, '0')
  return `#${x(r)}${x(g)}${x(b)}`
}
function rgbToOklab([r, g, b]) {
  r = toLin(r); g = toLin(g); b = toLin(b)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}
function oklabToRgbUnclamped([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    toGam(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    toGam(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    toGam(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ]
}
const inGamut = (rgb) => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4)

/** hex → { l, c, h } (h in degrees) */
export function oklch(hex) {
  const [L, a, b] = rgbToOklab(hexToRgb(hex))
  return { l: L, c: Math.hypot(a, b), h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 }
}
/** { l, c, h } → hex, reducing chroma until it fits sRGB */
export function fromOklch({ l, c, h }) {
  l = clamp01(l)
  const rad = (h * Math.PI) / 180
  const at = (cc) => oklabToRgbUnclamped([l, cc * Math.cos(rad), cc * Math.sin(rad)])
  if (inGamut(at(c))) return rgbToHex(at(c))
  let lo = 0, hi = c
  for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (inGamut(at(mid))) lo = mid; else hi = mid }
  return rgbToHex(at(lo))
}
export function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map(toLin)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}
/** colour `hex` at `alpha` laid over `under` → opaque hex (for contrast checks of alpha tokens) */
export function over(hex, alpha, under) {
  const f = hexToRgb(hex), u = hexToRgb(under)
  return rgbToHex(f.map((v, i) => v * alpha + u[i] * (1 - alpha)))
}
/** mix in OKLab: t = share of a */
export function mix(a, b, t) {
  const A = rgbToOklab(hexToRgb(a)), B = rgbToOklab(hexToRgb(b))
  const rgb = oklabToRgbUnclamped(A.map((v, i) => v * t + B[i] * (1 - t)))
  return rgbToHex(rgb.map(clamp01))
}
export const alpha = (hex, a) => {
  const [r, g, b] = hexToRgb(hex).map((v) => Math.round(v * 255))
  return `rgb(${r} ${g} ${b} / ${+a.toFixed(3)})`
}
const step = (base, dl, cScale = 1) => fromOklch({ ...base, l: base.l + dl, c: base.c * cScale })

/** lightness (same h, c) whose contrast against `canvasHex` is `target`, moving away from the canvas */
function solveTier(canvasHex, { h, c }, target, dir) {
  const L0 = oklch(canvasHex).l
  let lo = L0, hi = dir > 0 ? 1 : 0
  if (contrast(fromOklch({ l: hi, c, h }), canvasHex) < target) return fromOklch({ l: hi, c, h })
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2
    if (contrast(fromOklch({ l: mid, c, h }), canvasHex) < target) lo = mid; else hi = mid
  }
  return fromOklch({ l: hi, c, h })
}

// ------------------------------------------------------------------ styles (presets)

// Ladders: fixed ΔL for surfaces, contrast targets for text and strokes. `dark` values; light mirrors
// them with its own column where it was measured. Contrast targets apply to both modes.
const LADDERS = {
  // Rex: medians over 27 dark themes (measured, themes.json). Light column measured too.
  rex: {
    surfaces: {
      dark:  { content: 0.018, chrome: 0.030, raised: 0.070 },
      light: { content: 0.007, chrome: -0.030, raised: 0.012 },
    },
    targets: { text2: 5.3, text3: 3.6, stroke: 2.0, strokeSubtle: 1.5 },
  },
  // Zed One: content is the darkest well, chrome lighter (measured, one.json). Light = default (mirrored).
  zed: {
    surfaces: {
      dark:  { content: 0.0, chrome: 0.082, raised: 0.032, panel: 0.032 },
      light: { content: 0.0, chrome: -0.035, raised: 0.0, panel: -0.015 },
    },
    targets: { text2: 5.7, text3: 3.6, stroke: 1.4, strokeSubtle: 1.1 },
  },
  // Linear: chrome a notch dimmer than content (rule from their posts; numbers are defaults).
  linear: {
    surfaces: {
      dark:  { content: 0.025, chrome: 0.0, raised: 0.06 },
      light: { content: 0.0, chrome: -0.02, raised: 0.0 },
    },
    targets: { text2: 5.0, text3: 3.4, stroke: 1.7, strokeSubtle: 1.3 },
  },
}

// Sizes in px unless noted. Source per value is documented in styles/<name>.md.
const BASE_SIZES = {
  'font-ui': '-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif',
  'font-mono': '"JetBrains Mono", "SF Mono", ui-monospace, Menlo, monospace',
  'font-reading': 'var(--font-ui)',
  'fs-xs': 11, 'fs-sm': 12, 'fs-md': 13, 'fs-lg': 14, 'fs-xl': 15,
  'lh-ui': 1.3, 'lh-prose': 1.55, 'fw-strong': 600,
  'row-h': 28, 'row-h-lg': 32, 'control-h': 28, 'control-h-sm': 22, 'icon': 16,
  'pad-x': 10, 'gap': 8, 'gutter': 6,
  'radius-sm': 4, 'radius': 6, 'radius-md': 8, 'radius-lg': 10, 'radius-xl': 12,
  'sidebar-w': 240, 'sidebar-min': 160, 'sidebar-max': 480, 'rail-w': 44, 'traffic-w': 76,
  'tabbar-h': 32, 'header-h': 30, 'statusbar-h': 24,
  'tab-h': 26, 'tab-pad-x': 10, 'tab-gap': 6, 'tab-radius': 6, 'tab-fs': 12, 'tab-label-max': 170, 'tab-min-w': 72,
  'palette-w': 640, 'dialog-w': 480, 'prose-max': '46rem',
  'dur-fast': '100ms', 'dur': '140ms', 'dur-move': '220ms', 'ease': 'cubic-bezier(.2,.8,.2,1)',
  'dim-inactive': 0.7, 'dim-window-active': 0.8, 'dim-window-other': 0.5,
  'hairline': 1, 'blur': '20px',
}

export const STYLES = {
  rex: {
    ladder: 'rex',
    behaviour: { selected: 'pressed', primary: 'solid', groupLabel: 'sentence', ring: true, tabs: 'pill' },
    sizes: { 'tabbar-h': 36, 'radius-lg': 10, 'radius-xl': 12, 'tab-h': 28, 'tab-radius': 8 },
  },
  herdr: {
    ladder: 'rex',
    behaviour: { selected: 'raised', primary: 'solid', groupLabel: 'sentence', ring: false, tabs: 'pill' },
    sizes: {
      'font-ui': '"Geist", -apple-system, system-ui, sans-serif',
      'fs-xs': 10.5, 'fs-sm': 11, 'fs-md': 12, 'fs-lg': 13, 'fs-xl': 15,
      'row-h': 28, 'row-h-lg': 32, 'control-h': 26, 'control-h-sm': 18,
      'pad-x': 9, 'gutter': 6,
      'radius-sm': 4, 'radius': 6, 'radius-md': 7, 'radius-lg': 9, 'radius-xl': 9,
      'tabbar-h': 34, 'header-h': 30,
      'tab-h': 29, 'tab-pad-x': 10, 'tab-gap': 7, 'tab-radius': 7, 'tab-fs': 12.8, 'tab-label-max': 170,
    },
  },
  orca: {
    ladder: 'fixed-orca',
    behaviour: { selected: 'raised-ring', primary: 'solid', groupLabel: 'upper', ring: true, tabs: 'flat' },
    sizes: {
      'fs-xs': 10, 'fs-sm': 11, 'fs-md': 13, 'fs-lg': 14, 'fs-xl': 16, 'lh-ui': 1.35,
      'row-h': 32, 'control-h': 32, 'control-h-sm': 24,
      'radius-sm': 4, 'radius': 6, 'radius-md': 8, 'radius-lg': 10, 'radius-xl': 14,
      'dur': '150ms', 'ease': 'cubic-bezier(.16,1,.3,1)',
      'tabbar-h': 32, 'tab-h': 32, 'tab-radius': 0, 'tab-fs': 12,
    },
  },
  zed: {
    ladder: 'zed',
    behaviour: { selected: 'pressed', primary: 'filled', groupLabel: 'sentence', ring: false, tabs: 'flat' },
    sizes: {
      'fs-xs': 12, 'fs-sm': 13, 'fs-md': 14, 'fs-lg': 16, 'fs-xl': 16,
      'row-h': 26, 'control-h': 24, 'control-h-sm': 20,
      'radius-sm': 4, 'radius': 6, 'radius-md': 6, 'radius-lg': 8, 'radius-xl': 10,
      'sidebar-w': 240, 'tabbar-h': 32, 'statusbar-h': 26, 'dim-inactive': 1,
      'tab-h': 32, 'tab-radius': 0, 'tab-fs': 13, 'tab-pad-x': 12,
    },
  },
  linear: {
    ladder: 'linear',
    behaviour: { selected: 'pressed', primary: 'accent', groupLabel: 'sentence', ring: true, tabs: 'pill' },
    sizes: {
      'tab-h': 26, 'tab-radius': 6, 'tab-fs': 12, 'tab-pad-x': 9,
      'font-ui': '"Inter Variable", "Inter", -apple-system, system-ui, sans-serif',
      'fs-xs': 11, 'fs-sm': 12, 'fs-md': 13, 'fs-lg': 15, 'fs-xl': 20, 'lh-ui': 1.4, 'fw-strong': 590,
      'row-h': 32, 'row-h-lg': 36, 'control-h': 28, 'control-h-sm': 24,
      'radius-sm': 4, 'radius': 6, 'radius-md': 8, 'radius-lg': 10, 'radius-xl': 12,
      'sidebar-w': 244, 'tabbar-h': 40, 'header-h': 40,
    },
  },
  raycast: {
    ladder: 'rex',
    behaviour: { selected: 'pressed', primary: 'solid', groupLabel: 'title', ring: false, tabs: 'underline' },
    sizes: {
      'tab-h': 30, 'tab-radius': 0, 'tab-fs': 13,
      'fs-xs': 11, 'fs-sm': 12, 'fs-md': 14, 'fs-lg': 14, 'fs-xl': 18,
      'row-h': 40, 'row-h-lg': 44, 'control-h': 28,
      'radius-sm': 4, 'radius': 6, 'radius-md': 8, 'radius-lg': 10, 'radius-xl': 12,
      'palette-w': 750, 'pad-x': 12,
    },
  },
  calm: { // Things 3 + Ghostty: native macOS calm (web fallback for the same look)
    ladder: 'rex',
    behaviour: { selected: 'accent-dim', primary: 'accent', groupLabel: 'title', ring: true, tabs: 'segmented' },
    sizes: {
      'fs-xs': 11, 'fs-sm': 12, 'fs-md': 13, 'fs-lg': 15, 'fs-xl': 22,
      'row-h': 30, 'row-h-lg': 36, 'control-h': 28, 'pad-x': 12, 'gap': 10,
      'radius-sm': 5, 'radius': 8, 'radius-md': 10, 'radius-lg': 12, 'radius-xl': 16,
      'sidebar-w': 220, 'tabbar-h': 52, 'tab-h': 26, 'tab-radius': 7, 'tab-fs': 13,
    },
  },
}

// Orca's shadcn neutral, as measured (fixed hex, not themeable from a seed). text3 is a default:
// dark = Orca's ring grey, light #8a8a8a because its ring #a1a1a1 is only 2.6:1.
const ORCA_FIXED = {
  dark: { canvas: '#0a0a0a', content: '#0a0a0a', chrome: '#171717', raised: '#262626', panel: '#171717',
    text: '#f0f0f0', text2: '#acacac', text3: '#737373', stroke: 'rgb(255 255 255 / 0.15)',
    strokeSubtle: 'rgb(255 255 255 / 0.07)', hover: '#404040' },
  light: { canvas: '#ffffff', content: '#ffffff', chrome: '#fafafa', raised: '#f5f5f5', panel: '#fafafa',
    text: '#0a0a0a', text2: '#696969', text3: '#8a8a8a', stroke: '#e5e5e5', strokeSubtle: '#efefef',
    hover: '#f5f5f5' },
}

// Fallback status hues when the seed has no ANSI colours (OKLCH hue, chroma).
const STATUS_DEFAULT = { danger: [25, 0.16], success: [150, 0.13], warning: [80, 0.14], info: [250, 0.13] }
const ANSI_SLOT = { danger: 1, success: 2, warning: 3, info: 4 }

// ------------------------------------------------------------------ derivation

/**
 * @param {keyof STYLES} styleName
 * @param {{bg:string, fg:string, accent:string, ansi?:string[], status?:Record<string,string>, states?:Record<string,string>}} seed
 *   ansi: 16 terminal colours; slots 1–4 become danger/success/warning/info.
 *   status: named theme colours instead of slots, e.g. Palette's { danger: red, success: green,
 *     warning: yellow, info: blue }. Wins over ansi. Kept when they read at 4.5:1, else same hue relit.
 *   states: domain states (e.g. { blunder:'#…', done: 'success' }) — a hex, or the name of a status.
 * @param {{mode?:'dark'|'light', contrast?:number, density?:'comfortable'|'compact', layout?:string,
 *          extra?:Record<string,string>, boostText?:boolean, fonts?:{ui?:string, mono?:string, reading?:string,
 *          readingSize?:number}, tabs?:'pill'|'flat'|'underline'|'segmented', surfaceAlpha?:number}} opts
 *   contrast: Linear-style slider; 1 = measured targets, >1 stronger, <1 softer (0.6–1.6).
 *   layout: take sizes AND behaviour (selected row, primary button, group-label case, focus ring) from
 *     another style, colours from `styleName`. The one allowed mix, e.g. deriveTheme('rex', seed, { layout: 'orca' }).
 *   extra: app colour tokens that can't be derived (e.g. Palette's own colours, a fixed paper white for
 *     plot previews): { 'chart-1': '#…' } → --chart-1. The only other place hex may appear.
 *   fonts: { ui, mono, reading } family names chosen by the user (font picker); system fallbacks are
 *     appended, so a missing font degrades to the platform font instead of Times.
 *     readingSize (px) → --fs-reading (default 15).
 *   surfaceAlpha: 0–1. For windows the owner made translucent (whole-window glass): content, chrome, panel
 *     and raised become the same colours at this opacity so the glass shows through. Text tiers are still
 *     solved against the opaque colours, so check contrast with the glass at its most transparent setting.
 *   tabs: override the layout's tab variant ('pill' | 'flat' | 'underline' | 'segmented').
 *   boostText: raise `text` (same hue) until it reaches 9:1 on the hardest surface. Use for themes the
 *     app owns (built-ins); leave off for user-chosen themes (Palette), whose fg is kept as given.
 */
export function deriveTheme(styleName, seed, opts = {}) {
  const colourStyle = STYLES[styleName]
  const layoutStyle = STYLES[opts.layout ?? styleName]
  if (!colourStyle || !layoutStyle) throw new Error(`unknown style; one of ${Object.keys(STYLES).join(', ')}`)
  // colours (the ladder) from styleName; sizes + behaviour from the layout style
  const style = { ladder: colourStyle.ladder, behaviour: layoutStyle.behaviour, sizes: layoutStyle.sizes }
  const bg = seed.bg, fg = seed.fg, accentHex = seed.accent
  const mode = opts.mode ?? (oklch(bg).l < 0.6 ? 'dark' : 'light')
  const dir = mode === 'dark' ? 1 : -1
  const k = opts.contrast ?? 1
  const T = (target) => 1 + (target - 1) * k
  const base = oklch(bg)
  const t = {}

  if (style.ladder === 'fixed-orca') {
    const o = ORCA_FIXED[mode]
    Object.assign(t, {
      canvas: o.canvas, content: o.content, chrome: o.chrome, panel: o.panel, raised: o.raised,
      text: o.text, 'text-2': o.text2, 'text-3': o.text3, stroke: o.stroke, 'stroke-subtle': o.strokeSubtle,
    })
  } else {
    const L = LADDERS[style.ladder]
    const s = L.surfaces[mode]
    const tierHue = { h: base.h, c: Math.min(base.c, 0.04) }
    const surf = {
      content: step(base, s.content), chrome: step(base, s.chrome),
      panel: step(base, s.panel ?? s.content), raised: step(base, s.raised),
    }
    // Text tiers are solved against the surface where they are hardest to read (lightest in dark mode,
    // darkest in light mode), so secondary text clears its target on popovers too, not only the canvas.
    const worst = [bg, ...Object.values(surf)].sort((a, b) => dir * (oklch(b).l - oklch(a).l))[0]
    Object.assign(t, {
      canvas: bg,
      ...surf,
      text: fg,
      'text-2': solveTier(worst, tierHue, T(L.targets.text2), dir),
      'text-3': solveTier(worst, tierHue, T(L.targets.text3), dir),
      stroke: solveTier(bg, tierHue, T(L.targets.stroke), dir),
      'stroke-subtle': solveTier(bg, tierHue, T(L.targets.strokeSubtle), dir),
    })
  }

  // The surface where coloured text is hardest to read; status colours are solved against it too.
  const hardest = [t.canvas, t.content, t.chrome, t.raised].sort((a, b) => dir * (oklch(b).l - oklch(a).l))[0]
  if (opts.boostText && contrast(fg, hardest) < 9) {
    const f = oklch(fg)
    t.text = solveTier(hardest, { h: f.h, c: f.c }, 9, dir)
  }

  // States: the foreground at alpha, over any surface (Rex, measured).
  Object.assign(t, {
    control: alpha(fg, 0.023),
    hover: style.ladder === 'fixed-orca' ? ORCA_FIXED[mode].hover : alpha(fg, 0.048),
    pressed: alpha(fg, 0.085),
    hairline: alpha(fg, mode === 'dark' ? 0.08 : 0.1),
    input: alpha(fg, mode === 'dark' ? 0.15 : 0.18),
    backdrop: mode === 'dark' ? 'rgb(0 0 0 / 0.5)' : 'rgb(0 0 0 / 0.18)',
    shadow: alpha(mode === 'dark' ? '#000000' : fg, mode === 'dark' ? 0.4 : 0.12),
  })

  // Accent family: one hue, many jobs.
  const acc = oklch(accentHex)
  const onAccent = [bg, fg, '#000000', '#ffffff'].sort((a, b) => contrast(b, accentHex) - contrast(a, accentHex))[0]
  Object.assign(t, {
    accent: accentHex,
    'accent-on': contrast(bg, accentHex) >= 4.5 ? bg : onAccent,
    // non-text marks on the accent (switch knob, check mark) only need 3:1; prefer the canvas colour
    'accent-knob': [bg, '#ffffff', fg, '#000000'].find((x) => contrast(x, accentHex) >= 3) ?? onAccent,
    'accent-dim': alpha(accentHex, mode === 'dark' ? 0.12 : 0.12),
    'accent-dim-subtle': alpha(accentHex, 0.05),
    'accent-ring': alpha(accentHex, mode === 'dark' ? 0.18 : 0.2),
    'accent-line': accentHex,
    'accent-container': fromOklch({ l: base.l + (mode === 'dark' ? 0.09 : -0.03), c: Math.min(acc.c * 0.35, 0.06), h: acc.h }),
    // primary button: ink on paper (Herdr `solid`), unless the style uses the accent.
    solid: fg,
    'solid-on': bg,
  })

  // Accent as small text (unread counts, links, highlighted labels): the accent itself when it reads at
  // 4.5:1 on every surface, otherwise the same hue relit. Marks (rings, pills, lines) keep `accent`.
  {
    const a = oklch(accentHex)
    t['accent-text'] = contrast(accentHex, hardest) >= 4.5 ? accentHex : solveTier(hardest, { h: a.h, c: a.c }, 4.5, dir)
  }

  // Status role sets: x, x-bg (10% alpha, Zed), x-border, x-container, x-on-container, x-on (Rex).
  const status = {}
  for (const [name, [h, c]] of Object.entries(STATUS_DEFAULT)) {
    const fromAnsi = seed.status?.[name] ?? seed.ansi?.[ANSI_SLOT[name]]
    // Theme (ANSI/Palette) colours are kept when they read at 4.5:1 on every surface; otherwise the same
    // hue and chroma are moved in lightness until they do, so the theme still looks like itself.
    const keepOrFix = (hex) => {
      if (contrast(hex, hardest) >= 4.5) return hex
      const o = oklch(hex)
      return solveTier(hardest, { h: o.h, c: o.c }, 4.5, dir)
    }
    const x = fromAnsi ? keepOrFix(fromAnsi) : solveTier(hardest, { h, c }, 4.5, dir)
    status[name] = x
    const xo = oklch(x)
    Object.assign(t, {
      [name]: x,
      [`${name}-bg`]: alpha(x, 0.1),
      [`${name}-border`]: mix(x, bg, 0.4),
      [`${name}-container`]: fromOklch({ l: base.l + (mode === 'dark' ? 0.08 : -0.03), c: Math.min(xo.c * 0.35, 0.06), h: xo.h }),
      [`${name}-on-container`]: solveTier(hardest, { h: xo.h, c: Math.min(xo.c, 0.12) }, 7, dir),
      [`${name}-on`]: [bg, '#000000', '#ffffff'].sort((a, b) => contrast(b, x) - contrast(a, x))[0],
    })
  }

  // Domain states (chess blunder, habit done, agent working…): named tokens, same triple.
  for (const [name, v] of Object.entries(seed.states ?? {})) {
    const x = status[v] ?? v
    Object.assign(t, { [`state-${name}`]: x, [`state-${name}-bg`]: alpha(x, 0.1), [`state-${name}-border`]: mix(x, bg, 0.4) })
  }

  // Behaviour switches become tokens so components.css stays style-agnostic.
  const b = style.behaviour
  t['row-selected'] = { pressed: t.pressed, raised: t.raised, 'raised-ring': t.raised, 'accent-dim': t['accent-dim'] }[b.selected]
  t['row-selected-ring'] = b.selected === 'raised-ring' ? t.stroke : 'transparent'
  t['btn-primary'] = b.primary === 'accent' ? t.accent : b.primary === 'filled' ? t.raised : t.solid
  t['btn-primary-on'] = b.primary === 'accent' ? t['accent-on'] : b.primary === 'filled' ? t.text : t['solid-on']
  t['focus-ring'] = b.ring ? t['accent-ring'] : 'transparent'
  t['focus-line'] = t.accent

  for (const [name, v] of Object.entries(opts.extra ?? {})) t[name] = v
  if (opts.surfaceAlpha !== undefined && opts.surfaceAlpha < 1) {
    for (const k of ['content', 'chrome', 'panel', 'raised']) if (/^#/.test(t[k])) t[k] = alpha(t[k], opts.surfaceAlpha)
  }

  const sizes = { ...BASE_SIZES, ...style.sizes }
  const q = (f) => (/^[\w-]+$/.test(f) && !/\s/.test(f) ? f : `"${f.replace(/"/g, '')}"`)
  const f = opts.fonts ?? {}
  if (f.ui) sizes['font-ui'] = `${q(f.ui)}, ${BASE_SIZES['font-ui']}`
  if (f.mono) sizes['font-mono'] = `${q(f.mono)}, ${BASE_SIZES['font-mono']}`
  if (f.reading) sizes['font-reading'] = `${q(f.reading)}, var(--font-ui)`
  sizes['fs-reading'] = f.readingSize ?? 15
  if (opts.density === 'compact') { sizes['row-h'] -= 4; sizes['control-h'] -= 4; sizes['pad-x'] -= 2 }

  return { style: styleName, layout: opts.layout ?? styleName, mode, behaviour: { ...b, tabs: opts.tabs ?? b.tabs }, colors: t, sizes }
}

const px = (k, v) => (typeof v === 'number' && !/^(lh-|fw-|dim-)/.test(k) ? `${v}px` : String(v))

/** CSS text: `${selector} { --canvas: …; … }` */
export function toCss(theme, selector = ':root') {
  const lines = [
    ...Object.entries(theme.colors).map(([k, v]) => `  --${k}: ${v};`),
    ...Object.entries(theme.sizes).map(([k, v]) => `  --${k}: ${px(k, v)};`),
    `  --group-label-transform: ${theme.behaviour.groupLabel === 'upper' ? 'uppercase' : 'none'};`,
    `  --group-label-tracking: ${theme.behaviour.groupLabel === 'upper' ? '0.06em' : '0'};`,
    `  color-scheme: ${theme.mode};`,
  ]
  return `${selector} {\n${lines.join('\n')}\n}\n`
}

// Token sheets are constructable stylesheets (document.adoptedStyleSheets): CSP style-src does not apply to
// them, so they work in Tauri apps whose CSP carries a nonce (Tauri adds one at runtime, which makes the
// browser ignore 'unsafe-inline' and silently drop any <style> element created by script). Falls back to a
// <style> element only where adoptedStyleSheets doesn't exist (WebKit < 16.4).
const sheets = new Map()
function setSheet(id, cssText) {
  const doc = globalThis.document
  if (!doc) return
  if ('adoptedStyleSheets' in doc && typeof CSSStyleSheet === 'function') {
    let sh = sheets.get(id)
    if (!sh) { sh = new CSSStyleSheet(); sheets.set(id, sh); doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sh] }
    sh.replaceSync(cssText)
    return
  }
  let tag = doc.getElementById(id)
  if (!tag) { tag = doc.createElement('style'); tag.id = id; doc.head.prepend(tag) }
  tag.textContent = cssText
}

/** Apply to the document (browser only). Re-run on theme change; it replaces the previous set. */
export function applyTheme(theme, el = globalThis.document?.documentElement) {
  if (!el) return
  // No transitions while the new tokens land (first paint or theme switch), then back on.
  // If the page already had .uids-static (screenshots), it stays: offscreen WebKit runs no animations.
  const keep = el.classList.contains('uids-static') || el.dataset.keepStatic
  el.classList.add('uids-static')
  setSheet('uids-tokens', toCss(theme, ':root'))
  el.dataset.style = theme.style
  el.dataset.mode = theme.mode
  el.dataset.layout = theme.layout
  el.dataset.tabs = theme.behaviour.tabs
  void el.offsetHeight
  if (!keep) setTimeout(() => el.classList.remove('uids-static'), 60)
}

/** Different sizes for one region (e.g. Orca-sized Settings in a Herdr-sized window): tokens scoped to `selector`. */
export function applyScoped(theme, selector, id = `uids-scoped-${selector}`) {
  setSheet(id, toCss(theme, selector))
}

/** Light + dark from two seeds, following the OS unless the user picked one (data-theme on <html>). */
export function applyAuto(styleName, seeds, opts = {}) {
  const mq = globalThis.matchMedia?.('(prefers-color-scheme: dark)')
  const pick = () => {
    const forced = document.documentElement.dataset.theme
    const mode = forced === 'light' || forced === 'dark' ? forced : mq?.matches ? 'dark' : 'light'
    applyTheme(deriveTheme(styleName, seeds[mode], { ...opts, mode }))
  }
  mq?.addEventListener?.('change', pick)
  pick()
  return pick
}

/** Contrast report for check.mjs and for tests: tier → ratio against the canvas. */
export function contrastReport(theme) {
  const c = theme.colors
  const solid = (v, under = c.canvas) => {
    const m = /^rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)$/.exec(v)
    return m ? over(rgbToHex([m[1] / 255, m[2] / 255, m[3] / 255]), +m[4], under) : v
  }
  const r = (tok, under = 'canvas') => +contrast(solid(c[tok], solid(c[under])), solid(c[under])).toFixed(2)
  return {
    text: r('text'), 'text-2': r('text-2'), 'text-3': r('text-3'),
    'text-2/chrome': r('text-2', 'chrome'), 'text-2/raised': r('text-2', 'raised'),
    stroke: r('stroke'), 'stroke-subtle': r('stroke-subtle'),
    'btn-primary-on': +contrast(solid(c['btn-primary-on']), solid(c['btn-primary'])).toFixed(2),
    'accent-on': +contrast(c['accent-on'], c.accent).toFixed(2),
    danger: r('danger'), success: r('success'), warning: r('warning'), info: r('info'),
    'chrome/content': +contrast(solid(c.chrome), solid(c.content)).toFixed(2),
    // accent used as text (unread counts, links) on the tab bar / sidebar
    'accent-text/chrome': +contrast(c['accent-text'], solid(c.chrome)).toFixed(2),
    'accent-danger-hue': +Math.min(Math.abs(oklch(c.accent).h - oklch(c.danger).h), 360 - Math.abs(oklch(c.accent).h - oklch(c.danger).h)).toFixed(0),
  }
}

// ------------------------------------------------------------------ starting seeds
// Use these until the owner picks a theme (e.g. from Palette). measured = taken from the app;
// default = chosen here to fit the style (replace when measured). See styles/<name>.md.
export const DEFAULT_SEEDS = {
  rex:     { dark:  { bg: '#06101a', fg: '#b8cdd9', accent: '#4fe3c1' },          // measured: Abyssal Trench
             light: { bg: '#fbfbfa', fg: '#1d2125', accent: '#2f6fde' } },          // default
  herdr:   { dark:  { bg: '#0f0f10', fg: '#d4d4d6', accent: '#7aa2f7' },          // default ("graphite"-like)
             light: { bg: '#f7f6f3', fg: '#232220', accent: '#3a66d0' } },          // default ("paper"-like)
  orca:    { dark:  { bg: '#0a0a0a', fg: '#f0f0f0', accent: '#a3a3a3' },          // measured neutrals; accent = ring
             light: { bg: '#ffffff', fg: '#0a0a0a', accent: '#525252' } },
  zed:     { dark:  { bg: '#282c33', fg: '#dce0e5', accent: '#74ade8' },          // measured: One Dark
             light: { bg: '#fafafa', fg: '#242529', accent: '#5c78e2' } },          // measured: One Light
  linear:  { dark:  { bg: '#08090a', fg: '#f7f8f8', accent: '#5e6ad2' },          // unofficial estimate
             light: { bg: '#fcfcfd', fg: '#1b1b1f', accent: '#5e6ad2' } },          // default
  raycast: { dark:  { bg: '#1c1c1e', fg: '#ececed', accent: '#6e8efb' },          // default (brand red would read as danger)
             light: { bg: '#f6f6f7', fg: '#1f1f21', accent: '#3d63e0' } },          // default
  calm:    { dark:  { bg: '#1e1f22', fg: '#e6e6e8', accent: '#4d8ef7' },          // default
             light: { bg: '#ffffff', fg: '#222326', accent: '#2a6de0' } },          // default
}

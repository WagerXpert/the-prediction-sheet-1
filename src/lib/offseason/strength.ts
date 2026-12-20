// Position groups, player value, and team-strength model for the off-season
// simulator. Erasable-syntax TypeScript only — the data build script imports
// this file directly with Node's type stripping.

export type PosGroup = 'QB' | 'RB' | 'WR' | 'TE' | 'OL' | 'DL' | 'LB' | 'DB' | 'ST'

export function posGroup(pos: string | null | undefined): PosGroup {
  switch ((pos ?? '').toUpperCase()) {
    case 'QB': case 'PRO': case 'DUAL': return 'QB'
    case 'RB': case 'APB': case 'FB': case 'HB': return 'RB'
    case 'WR': case 'ATH': return 'WR'
    case 'TE': return 'TE'
    case 'OL': case 'OT': case 'OG': case 'C': case 'IOL': case 'G': case 'T': return 'OL'
    case 'DL': case 'DT': case 'DE': case 'EDGE': case 'NT': return 'DL'
    case 'LB': case 'ILB': case 'OLB': return 'LB'
    case 'DB': case 'CB': case 'S': case 'FS': case 'SS': return 'DB'
    case 'K': case 'P': case 'PK': case 'LS': case 'ST': return 'ST'
    default: return 'WR'
  }
}

/** Default rating for players with no recruiting rating (walk-ons, older transfers). */
export const DEFAULT_RATING = 0.72

export function ratingFromStars(stars: number | null | undefined): number {
  switch (stars) {
    case 5: return 0.97
    case 4: return 0.90
    case 3: return 0.82
    case 2: return 0.75
    default: return DEFAULT_RATING
  }
}

const POS_VALUE_MULT: Record<PosGroup, number> = {
  QB: 1.6, OL: 1.15, DL: 1.15, WR: 1.0, DB: 1.0, LB: 0.95, RB: 0.85, TE: 0.85, ST: 0.25,
}

/** Placeholder market value (dollars) — steeply convex in rating. `scale` is calibrated by the build script. */
export function playerValue(rating: number, grp: PosGroup, scale = 1): number {
  const x = Math.max(0, (Math.max(rating, 0.7) - 0.7) / 0.3)
  const raw = (25_000 + 4_000_000 * x * x * x) * POS_VALUE_MULT[grp] * scale
  return Math.max(5_000, Math.round(raw / 5_000) * 5_000)
}

// How many players per group count toward team strength, and their weight.
export const SLOTS: Record<PosGroup, { n: number; w: number }> = {
  QB: { n: 1, w: 0.20 },
  RB: { n: 1, w: 0.05 },
  WR: { n: 3, w: 0.12 },
  TE: { n: 1, w: 0.04 },
  OL: { n: 5, w: 0.20 },
  DL: { n: 4, w: 0.17 },
  LB: { n: 3, w: 0.08 },
  DB: { n: 4, w: 0.12 },
  ST: { n: 0, w: 0 },
}

/** True freshmen rarely play up to their recruiting rating right away. */
const FRESHMAN_PENALTY = 0.05
export const effectiveRating = (p: { r: number; kind?: string }) => (p.kind === 'hs' ? p.r - FRESHMAN_PENALTY : p.r)

/** Raw weighted average rating of a roster's starters (empty slots count as 0.6). */
export function rawStrength(players: { grp: PosGroup; r: number }[]): number {
  let total = 0
  let weight = 0
  for (const g of Object.keys(SLOTS) as PosGroup[]) {
    const { n, w } = SLOTS[g]
    if (!n) continue
    const top = players.filter(p => p.grp === g).map(p => p.r).sort((a, b) => b - a).slice(0, n)
    while (top.length < n) top.push(0.6)
    total += w * (top.reduce((s, x) => s + x, 0) / n)
    weight += w
  }
  return total / weight
}

/** Map raw strength onto the 30–99 scale the game simulator uses. */
export function toRating(raw: number, norm: { mean: number; sd: number }): number {
  const z = (raw - norm.mean) / (norm.sd || 1)
  return Math.max(30, Math.min(99, Math.round(70 + 12 * z)))
}

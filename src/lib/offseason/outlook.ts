// 2027 power ratings: last season's rating, moved by how much the roster improved or declined
// (recruiting class, portal additions and losses, draft and eligibility departures).
import { buildChart, lineupStrength, TEMPLATE, type DepthSlot } from './depth'
import type { OffseasonDataset, OffseasonPlayer, OffseasonTeam } from './types'
import { powerRating } from './season'

export interface Outlook {
  power: number   // last season's power rating
  before: number  // starting-lineup strength last season
  drift: number   // league-wide average change, so an average off-season is worth zero
}

const POINTS_PER_SD = 16 // rating points per standard deviation of roster strength

const projected = (t: OffseasonTeam) => [...t.roster.filter(p => p.st === 'ret'), ...t.incoming]

/** Rating for a team that ends the off-season with starting-lineup strength `after`. */
export const nextRating = (o: Outlook, after: number, sd: number) =>
  Math.max(30, Math.min(99, Math.round(o.power + ((after - o.before) / (sd || 1)) * POINTS_PER_SD - o.drift)))

export function leagueOutlook(ds: OffseasonDataset, depth: Record<string, { slots: DepthSlot[] }>): Record<string, Outlook & { rating: number }> {
  const teams = Object.values(ds.teams).map(t => {
    const base = depth[t.id]?.slots ?? TEMPLATE
    const strength = (players: OffseasonPlayer[]) => lineupStrength(buildChart(base, players, null), players)
    return { t, before: strength(t.roster), after: strength(projected(t)) }
  })
  const drift = teams.reduce((s, x) => s + ((x.after - x.before) / (ds.norm.sd || 1)) * POINTS_PER_SD, 0) / teams.length
  return Object.fromEntries(teams.map(({ t, before, after }) => {
    const o = { power: powerRating(t.name, t.strength), before, drift }
    return [t.id, { ...o, rating: nextRating(o, after, ds.norm.sd) }]
  }))
}

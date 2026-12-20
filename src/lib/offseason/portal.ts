// Whether a portal player will come. Levels use the same 30-99 scale as power ratings.
import type { OffseasonPlayer } from './types'
import { effectiveRating } from './strength'
import { groupsFor, unitOf, type Chart } from './depth'

export const OFFERS = [
  { label: 'Market value', mult: 1, pull: 0 },
  { label: '+25%', mult: 1.25, pull: 3 },
  { label: '+50%', mult: 1.5, pull: 6 },
]

type Stats = Record<string, Record<string, number>>

/** A season that gets a player recruited: real production, not a few snaps. */
export function bigSeason(s: Stats | undefined): boolean {
  if (!s) return false
  return (s.passing?.YDS ?? 0) >= 1800 || (s.rushing?.YDS ?? 0) >= 700 || (s.receiving?.YDS ?? 0) >= 600
    || (s.defensive?.TOT ?? 0) >= 60 || (s.defensive?.SACKS ?? 0) >= 5 || (s.interceptions?.INT ?? 0) >= 3
}

/** The level of program a portal player expects, from their recruiting rating and last season's role. */
export function wantedLevel(r: number, originPower: number, starter: boolean, big: boolean): number {
  const pedigree = Math.max(40, Math.min(99, 55 + (r - 0.8) * 250))
  // Highly rated players who barely played are looking for snaps and will drop down a level.
  if (!starter && !big) return Math.round(Math.max(40, pedigree - 25))
  return Math.round(Math.min(99, Math.max(originPower + (big ? 10 : 0), pedigree - 8)))
}

/** Would this player start in the current lineup? */
export function wouldStart(p: OffseasonPlayer, chart: Chart, players: OffseasonPlayer[]): boolean {
  const byId = new Map(players.map(x => [x.id, x]))
  return Object.entries(chart).some(([slot, ids]) => {
    if (unitOf(slot) === 'special' || !groupsFor(slot).includes(p.grp)) return false
    const starter = byId.get(ids[0] ?? '')
    return !starter || effectiveRating(p) > effectiveRating(starter)
  })
}

export function signChance(want: number, programPower: number, starts: boolean, pull: number): number {
  const gap = programPower - want
  const chance = 1 / (1 + Math.exp(-(gap + 4 + (starts ? 4 : want >= 75 ? -30 : -10) + pull) / 5))
  // No amount of money or playing time closes a huge step down.
  return Math.max(0.01, Math.min(gap <= -20 ? 0.02 : 0.97, chance))
}

/** The same player gives the same answer for a given off-season, so reloading can't re-roll it. */
export function offerRoll(seed: string, playerId: string): number {
  let h = 0x811c9dc5
  for (const c of `${playerId}|${seed}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193)
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

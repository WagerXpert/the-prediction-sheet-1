// Depth chart rules. A chart is { slot label → player ids, starter first }.
import type { OffseasonPlayer, PosGroup } from './types'
import { SLOTS, effectiveRating } from './strength'

export interface DepthSlot { slot: string; ids: string[] }
export type Chart = Record<string, string[]>
export type Unit = 'offense' | 'defense' | 'special'

const SPECIAL = new Set(['PT', 'PK', 'KO', 'LS', 'H', 'PR', 'KR'])
const RETURNERS = new Set(['PR', 'KR'])
const IGNORED = new Set(['RES', 'DRAFT'])
const OFFENSE = /^(QB|RB|FB|WR.*|TE.*|SB.*|LT|LG|C|RG|RT|QT|QG|SG|ST)$/
const DL = new Set(['DE', 'NT', 'DT', 'LDE', 'LDT', 'RDT', 'RDE', 'EDGE', 'RUSH', 'JACK', 'BUCK', 'LEO'])
const DB = new Set(['LCB', 'RCB', 'FCB', 'BCB', 'SS', 'FS', 'BS', 'NB', 'STAR', 'SPUR', 'VIPER', 'VYPER', 'ROVER', 'SPEAR', 'WHIP', 'CASH'])

// Used for the few teams without a published chart.
export const TEMPLATE: DepthSlot[] = ['WR-X', 'WR-Z', 'WR-SL', 'LT', 'LG', 'C', 'RG', 'RT', 'TE', 'QB', 'RB', 'LDE', 'NT', 'DT', 'RDE', 'WLB', 'MLB', 'LCB', 'SS', 'FS', 'RCB', 'NB', 'PK', 'PT', 'KR', 'PR']
  .map(slot => ({ slot, ids: [] }))

export const unitOf = (slot: string): Unit => (SPECIAL.has(slot) ? 'special' : OFFENSE.test(slot) ? 'offense' : 'defense')
export const lineOf = (slot: string): 'DL' | 'LB' | 'DB' => (DL.has(slot) ? 'DL' : DB.has(slot) ? 'DB' : 'LB')

/** Position groups whose players can back up a slot. */
export function groupsFor(slot: string): PosGroup[] {
  if (RETURNERS.has(slot)) return ['WR', 'RB', 'DB']
  if (SPECIAL.has(slot)) return ['ST']
  if (slot.startsWith('WR') || slot.startsWith('SB')) return ['WR']
  if (slot.startsWith('TE')) return ['TE']
  if (slot === 'QB') return ['QB']
  if (slot === 'RB' || slot === 'FB') return ['RB']
  if (OFFENSE.test(slot)) return ['OL']
  const line = lineOf(slot)
  return line === 'LB' ? ['LB'] : line === 'DL' ? ['DL'] : ['DB']
}

const usable = (slots: DepthSlot[]) => slots.filter(s => !IGNORED.has(s.slot))

/**
 * The chart to display: the user's saved order (else the published order), minus anyone who has left.
 * A player holds one offense/defense spot; empty starting spots go to the best unused player.
 * A newcomer who hasn't been placed yet takes a starting spot if clearly better than its starter.
 */
export function buildChart(base: DepthSlot[], players: OffseasonPlayer[], saved: Chart | null): Chart {
  const slots = usable(base)
  const available = new Set(players.map(p => p.id))
  const used = new Set<string>()
  const chart: Chart = {}
  // Saved slots claim their players first.
  const ordered = [...slots].sort((a, b) => Number(!!saved?.[b.slot]) - Number(!!saved?.[a.slot]))
  for (const { slot, ids } of ordered) {
    const special = unitOf(slot) === 'special'
    const list = [...new Set(saved?.[slot] ?? ids)].filter(id => available.has(id) && (special || !used.has(id)))
    if (!special) list.forEach(id => used.add(id))
    chart[slot] = list
  }
  const best = [...players].sort((a, b) => effectiveRating(b) - effectiveRating(a))
  for (const { slot } of slots) {
    if (chart[slot].length) continue
    const special = unitOf(slot) === 'special'
    const groups = groupsFor(slot)
    const pick = best.find(p => groups.includes(p.grp) && (special || !used.has(p.id)))
    if (pick) { chart[slot] = [pick.id]; if (!special) used.add(pick.id) }
  }

  const byId = new Map(players.map(p => [p.id, p]))
  for (const p of best) {
    if (!p.kind || used.has(p.id)) continue
    // The weakest starter this newcomer is clearly better than.
    let target: string | null = null
    let weakest = effectiveRating(p) - UPGRADE_MARGIN
    for (const { slot } of slots) {
      const starter = byId.get(chart[slot][0] ?? '')
      if (unitOf(slot) === 'special' || !starter || !groupsFor(slot).includes(p.grp)) continue
      if (effectiveRating(starter) < weakest) { weakest = effectiveRating(starter); target = slot }
    }
    if (target) { chart[target].unshift(p.id); used.add(p.id) }
  }
  return chart
}

const UPGRADE_MARGIN = 0.01

/** Team strength from the players actually starting. Short position groups are topped up from the bench. */
export function lineupStrength(chart: Chart, players: OffseasonPlayer[]): number {
  const byId = new Map(players.map(p => [p.id, p]))
  const starters = Object.entries(chart).filter(([slot]) => unitOf(slot) !== 'special')
  const starting = new Set(starters.map(([, ids]) => ids[0]))
  let total = 0, weight = 0
  for (const g of Object.keys(SLOTS) as PosGroup[]) {
    const { n, w } = SLOTS[g]
    if (!n) continue
    const list = starters.filter(([slot]) => groupsFor(slot)[0] === g)
      .map(([, ids]) => byId.get(ids[0] ?? '')).filter(p => p !== undefined).map(effectiveRating)
    const bench = players.filter(p => p.grp === g && !starting.has(p.id)).map(effectiveRating).sort((a, b) => b - a)
    while (list.length < n) list.push(bench.shift() ?? 0.6)
    total += w * (list.reduce((s, x) => s + x, 0) / list.length)
    weight += w
  }
  return total / weight
}

/** Put a player at `index` of `slot`. Moving a starter onto another starting spot swaps the two. */
export function movePlayer(chart: Chart, id: string, slot: string, index: number): Chart {
  const next: Chart = Object.fromEntries(Object.entries(chart).map(([k, v]) => [k, [...v]]))
  const special = unitOf(slot) === 'special'
  const from = special ? slot : Object.keys(next).find(k => unitOf(k) !== 'special' && next[k].includes(id))
  const target = (next[slot] ??= [])

  if (from && from !== slot && index === 0 && next[from][0] === id && target.length) {
    next[from][0] = target[0]
    target[0] = id
    return next
  }
  if (from) next[from] = next[from].filter(x => x !== id)
  next[slot].splice(Math.min(index, next[slot].length), 0, id)
  return next
}

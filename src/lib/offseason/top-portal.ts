import type { CfbdPortalEntry } from '@/lib/cfbd/client'
import depthCharts from '@/data/offseason/depth.json'
import playerStats from '@/data/offseason/stats.json'
import { playerKey } from './live'
import { withPhotoIds } from './photos'
import { bigSeason } from './portal'
import { posGroup } from './strength'

export const TOP_N = 150
export const TOP_QBS = 25 // quarterbacks are always listed this deep, even past the top 150

const starterIds = new Set(
  Object.values(depthCharts as Record<string, { slots: { slot: string; ids: string[] }[] }>)
    .flatMap(c => c.slots.filter(s => s.slot !== 'RES' && s.slot !== 'DRAFT').map(s => s.ids[0]?.slice(1)))
)
const stats = playerStats.players as unknown as Record<string, { stats: Record<string, Record<string, number>> }>

/**
 * Portal players ranked 1, 2, 3… by rating. Many share a rating, so ties go to whoever
 * produced more last season, then started, then has more stars.
 * Returns the top 150 plus any of the top 25 quarterbacks ranked below them.
 */
export function topPortalPlayers(portal: CfbdPortalEntry[]) {
  const ranked = portal
    .filter(e => e.rating != null)
    .map(e => {
      const name = `${e.firstName} ${e.lastName}`.trim()
      const grp = posGroup(e.position)
      const [{ pid }] = withPhotoIds([{ id: 'x', n: name, pos: e.position ?? '?', grp, cls: 2, r: e.rating!, s: e.stars, v: 0, from: e.origin }])
      const proof = pid ? (bigSeason(stats[pid]?.stats) ? 2 : 0) + (starterIds.has(pid) ? 1 : 0) : 0
      return { ...e, name, grp, proof, key: playerKey(name, e.origin) }
    })
    .sort((a, b) => b.rating! - a.rating! || b.proof - a.proof || (b.stars ?? 0) - (a.stars ?? 0) || a.name.localeCompare(b.name))

  let qbs = 0
  return ranked
    .map((e, i) => ({ ...e, rank: i + 1, qbRank: e.grp === 'QB' ? ++qbs : null }))
    .filter(e => e.rank <= TOP_N || (e.qbRank !== null && e.qbRank <= TOP_QBS))
}

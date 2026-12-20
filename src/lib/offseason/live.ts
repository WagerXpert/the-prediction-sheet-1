// Keeps the built data current: signings and new portal entries from CFBD, refreshed every few hours.
import { cfbd, type CfbdPortalEntry } from '@/lib/cfbd/client'
import { getOffseasonDataset } from './data'
import { posGroup, ratingFromStars, playerValue } from './strength'
import type { OffseasonDataset, OffseasonPlayer } from './types'

const REFRESH_SECONDS = 6 * 60 * 60 // about 120 CFBD calls a month
const VALUE_SCALE = 0.26            // matches the price level build-offseason-data.mjs settles on

export const playerKey = (name: string, from: string) =>
  name.toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, '').replace(/[^a-z]/g, '') + '|' + from

export async function getPortal(): Promise<CfbdPortalEntry[] | null> {
  try {
    return await cfbd.portal(getOffseasonDataset().season, { revalidateSeconds: REFRESH_SECONDS })
  } catch (err) {
    console.error('portal refresh failed:', err instanceof Error ? err.message : err)
    return null
  }
}

/** The built dataset with signed players moved to their new school and new entries added. */
export async function getLiveDataset(): Promise<OffseasonDataset> {
  const base = getOffseasonDataset()
  const portal = await getPortal()
  if (!portal) return base

  const teams = Object.fromEntries(Object.values(base.teams).map(t => [t.id, { ...t, roster: [...t.roster], incoming: [...t.incoming] }]))
  const teamByName = new Map(Object.values(teams).map(t => [t.name, t]))
  const pool = new Map(base.pool.map(p => [playerKey(p.n, p.from ?? ''), p]))
  const placed = new Set(Object.values(base.teams).flatMap(t => t.incoming.filter(p => p.from).map(p => playerKey(p.n, p.from!))))

  for (const e of portal) {
    const name = `${e.firstName} ${e.lastName}`.trim()
    const key = playerKey(name, e.origin)
    if (placed.has(key)) continue
    let player: OffseasonPlayer | undefined = pool.get(key)

    if (!player) { // entered the portal after the data was built
      const origin = teamByName.get(e.origin)
      const i = origin?.roster.findIndex(p => playerKey(p.n, e.origin) === key) ?? -1
      const known = i >= 0 ? origin!.roster[i] : undefined
      if (known) origin!.roster[i] = { ...known, st: 'portal' }
      const grp = known?.grp ?? posGroup(e.position)
      const r = e.rating ?? known?.r ?? ratingFromStars(e.stars)
      player = {
        id: `l${key}`, n: name, pos: e.position ?? known?.pos ?? '?', grp, cls: Math.min((known?.cls ?? 1) + 1, 5),
        r, s: e.stars ?? known?.s ?? null, v: known?.v ?? playerValue(r, grp, VALUE_SCALE), from: e.origin, kind: 'transfer',
      }
      pool.set(key, player)
    }

    if (e.destination) {
      pool.delete(key)
      teamByName.get(e.destination)?.incoming.push(player)
    }
  }

  return { ...base, teams, pool: [...pool.values()].sort((a, b) => b.r - a.r) }
}

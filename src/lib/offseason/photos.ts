import { getOffseasonDataset } from './data'
import type { OffseasonPlayer } from './types'
import stats from '@/data/offseason/stats.json'
import manual from '@/data/offseason/photos.json'

// Manual photos: { "<player id>": "<image URL or /path in public/>" }. Freshman ids look like "h273683".
const overrides = manual as Record<string, string>
const transferIds = stats.byName as Record<string, string>

// Same normalization as scripts/build-player-stats.mjs
const statKey = (name: string, team: string) =>
  name.toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, '').replace(/[^a-z]/g, '') + '|' + team

let rosterIds: Map<string, string> | null = null
function getRosterIds() {
  if (!rosterIds) {
    rosterIds = new Map()
    for (const t of Object.values(getOffseasonDataset().teams))
      for (const p of t.roster) rosterIds.set(statKey(p.n, t.name), p.id.slice(1))
  }
  return rosterIds
}

/** Adds the CFBD/ESPN athlete id (and any manual photo) to each player. */
export function withPhotoIds(players: OffseasonPlayer[]): OffseasonPlayer[] {
  return players.map(p => {
    let pid: string | undefined
    if (p.id.startsWith('r')) pid = p.id.slice(1)
    else if (p.from) {
      const key = statKey(p.n, p.from)
      pid = getRosterIds().get(key) ?? transferIds[key]
    }
    return { ...p, pid, photo: overrides[p.id] }
  })
}

import { NextResponse, type NextRequest } from 'next/server'
import data from '@/data/offseason/stats.json'

type Stats = Record<string, Record<string, number>>
const { season, players, byName } = data as unknown as {
  season: number
  players: Record<string, { team: string; stats: Stats }>
  byName: Record<string, string>
}

// Must match statKey() in scripts/build-player-stats.mjs
const statKey = (name: string, team: string) =>
  name.toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, '').replace(/[^a-z]/g, '') + '|' + team

/** GET ?id=<roster player id> or ?name=<name>&team=<previous school> */
export function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams
  const id = q.get('id') ?? byName[statKey(q.get('name') ?? '', q.get('team') ?? '')]
  const player = id ? players[id] : undefined
  return NextResponse.json({ season, team: player?.team ?? null, stats: player?.stats ?? null })
}

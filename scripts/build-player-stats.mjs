// Builds src/data/offseason/stats.json (last season's player stats) from the CFBD API.
//   node --env-file=.env.local scripts/build-player-stats.mjs
// Run after build-offseason-data.mjs, or any time to pick up new games.
import { writeFileSync, readFileSync } from 'node:fs'

const KEY = process.env.CFBD_API_KEY
if (!KEY) throw new Error('CFBD_API_KEY missing — run with --env-file=.env.local')
const SEASON = 2026
const CATEGORIES = ['passing', 'rushing', 'receiving', 'defensive', 'interceptions', 'fumbles', 'kicking', 'punting', 'kickReturns', 'puntReturns']
// Must match statKey() in src/app/api/offseason/player-stats/route.ts
const statKey = (name, team) => (name ?? '').toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, '').replace(/[^a-z]/g, '') + '|' + team

const data = JSON.parse(readFileSync(new URL('../src/data/offseason/data.json', import.meta.url), 'utf8'))
const teams = Object.values(data.teams)
// Only keep players the simulator can show: current rosters (by id) and transfers (by name + old school).
const rosterIds = new Set(teams.flatMap(t => t.roster.map(p => p.id.slice(1))))
const transfers = new Set([...data.pool, ...teams.flatMap(t => t.incoming)].filter(p => p.from).map(p => statKey(p.n, p.from)))

const players = {}, byName = {}
for (const category of CATEGORIES) {
  const res = await fetch(`https://api.collegefootballdata.com/stats/player/season?year=${SEASON}&category=${category}`, { headers: { Authorization: `Bearer ${KEY}` } })
  if (!res.ok) throw new Error(`${category} → ${res.status}`)
  for (const row of await res.json()) {
    const key = statKey(row.player, row.team)
    const isTransfer = transfers.has(key)
    if (!isTransfer && !rosterIds.has(row.playerId)) continue
    if (isTransfer) byName[key] = row.playerId
    const p = (players[row.playerId] ??= { team: row.team, stats: {} })
    ;(p.stats[category] ??= {})[row.statType] = Number(row.stat)
  }
}

writeFileSync(new URL('../src/data/offseason/stats.json', import.meta.url), JSON.stringify({ season: SEASON, generatedAt: new Date().toISOString(), players, byName }))
console.log(`players with stats ${Object.keys(players).length}, transfers matched ${Object.keys(byName).length}/${transfers.size}`)

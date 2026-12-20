// Builds src/data/offseason/schedule.json: the 2027 league schedule (from FBSchedules) and 2026 records (CFBD).
//   node --env-file=.env.local scripts/build-schedules.mjs
// Re-run as conferences publish dates. Games a team is still missing are filled with "projected" opponents.
import { writeFileSync, readFileSync } from 'node:fs'

const KEY = process.env.CFBD_API_KEY
if (!KEY) throw new Error('CFBD_API_KEY missing — run with --env-file=.env.local')
const SEASON = 2027, GAMES = 12, WEEKS = 14
const KICKOFF = Date.parse('2027-08-28')
const data = JSON.parse(readFileSync(new URL('../src/data/offseason/data.json', import.meta.url), 'utf8'))
const teams = Object.values(data.teams)
const slug = s => s.toLowerCase().normalize('NFD').replace(/&/g, 'and').replace(/[^a-z]/g, '')
// FBSchedules / schedule names that differ from CFBD's.
const ALIAS = { connecticut: 'uconn', miamioh: 'miamioh', miamiohio: 'miamioh', miamifl: 'miami', appalachianstate: 'appstate', louisianamonroe: 'ulmonroe', ulm: 'ulmonroe', northcarolinastate: 'ncstate', mississippi: 'olemiss', centralflorida: 'ucf', southerncalifornia: 'usc', hawaii: 'hawaii', sanjosestate: 'sanjosestate', umass: 'massachusetts', southernmiss: 'southernmiss', southernmississippi: 'southernmiss', fiu: 'floridainternational', utsa: 'utsa', texassanantonio: 'utsa', samhoustonstate: 'samhouston', louisianalafayette: 'louisiana', brighamyoung: 'byu', texaschristian: 'tcu', southernmethodist: 'smu', louisianastate: 'lsu' }
// Schools whose FBSchedules page address isn't just their name.
const PAGE = { Pittsburgh: 'pitt', 'South Florida': 'usf', 'Miami (OH)': 'miami-ohio', 'App State': 'appalachian-state', 'San José State': 'san-jose-state', Massachusetts: 'umass', 'Western Kentucky': 'wku', 'Florida International': 'fiu', 'UL Monroe': 'ulm' }
Object.assign(ALIAS, { pitt: 'pittsburgh', usf: 'southflorida', wku: 'westernkentucky' })
const byName = new Map(teams.map(t => [slug(t.name), t.id]))
const idOf = name => byName.get(slug(name)) ?? byName.get(ALIAS[slug(name)]) ?? null

const get = async url => {
  const res = await fetch(url)
  if (res.status === 404) return ''
  if (!res.ok) throw new Error(`${url} → ${res.status}`)
  return res.text()
}
const index = await get('https://fbschedules.com/college-football-schedules/')
const pages = new Map() // team id → FBSchedules slug
for (const [, s] of index.matchAll(/https:\/\/fbschedules\.com\/ncaa\/([a-z0-9-]+)\//g)) {
  const id = idOf(s)
  if (id && !pages.has(id)) pages.set(id, s)
}

const events = [], noPage = []
for (const t of teams) {
  const s = PAGE[t.name] ?? pages.get(t.id) ?? t.name.toLowerCase().replace(/[^a-z ]/g, '').trim().replace(/ +/g, '-')
  await new Promise(r => setTimeout(r, 1000)) // be polite
  const page = await get(`https://fbschedules.com/${SEASON}-${s}-football-schedule/`)
  let found = 0
  for (const [, json] of page.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)) {
    let e
    try { e = JSON.parse(json) } catch { continue }
    if (e['@type'] !== 'SportsEvent') continue
    const home = e.homeTeam?.name, away = e.awayTeam?.name
    if (!home || !away) continue
    events.push({ home, away, date: e.startDate, venue: e.location?.name ?? null })
    found++
  }
  if (!found) noPage.push(t.name)
}

// Each game appears on both teams' pages: keep one, preferring a dated copy.
const unique = new Map()
for (const e of events) {
  const h = idOf(e.home) ?? e.home, a = idOf(e.away) ?? e.away
  if (h === a) continue
  const key = [h, a].sort().join('|')
  const week = e.date?.startsWith(String(SEASON)) ? Math.max(1, Math.min(WEEKS, Math.floor((Date.parse(e.date) - KICKOFF) / 6048e5) + 1)) : null
  const prev = unique.get(key)
  if (!prev || (!prev.week && week)) unique.set(key, { home: h, away: a, week, venue: e.venue })
}

// A team's usual home stadium; "home" games anywhere else are neutral-site.
const venues = {}
for (const g of unique.values()) if (g.venue && data.teams[g.home]) (venues[g.home] ??= []).push(g.venue)
const usual = Object.fromEntries(Object.entries(venues).map(([id, v]) => [id, [...v].sort((a, b) => v.filter(x => x === b).length - v.filter(x => x === a).length)[0]]))

const busy = Object.fromEntries(teams.map(t => [t.id, new Set()]))
const played = new Set()
const games = []
const room = id => !data.teams[id] || busy[id].size < GAMES
const add = (home, away, week, neutral, projected) => {
  games.push({ home, away, week, ...(neutral && { neutral: true }), ...(projected && { projected: true }) })
  busy[home]?.add(week); busy[away]?.add(week)
  played.add([home, away].sort().join('|'))
}
// Open week for both teams, spreading undated games through the middle of the season.
const ORDER = [5, 7, 9, 11, 13, 6, 8, 10, 12, 14, 4, 3, 2, 1]
const openWeek = (a, b) => ORDER.find(w => !busy[a]?.has(w) && !busy[b]?.has(w))

// Rivalry games close the regular season. An announced date always wins; this places the undated ones.
const RIVALS = [
  ['Ohio State', 'Michigan'], ['Alabama', 'Auburn'], ['Texas', 'Texas A&M'], ['Ole Miss', 'Mississippi State'],
  ['Tennessee', 'Vanderbilt'], ['Georgia', 'Georgia Tech'], ['Florida', 'Florida State'], ['Clemson', 'South Carolina'],
  ['Kentucky', 'Louisville'], ['Oklahoma', 'Missouri'], ['LSU', 'Arkansas'], ['USC', 'UCLA'], ['Oregon', 'Washington'],
  ['Indiana', 'Purdue'], ['Illinois', 'Northwestern'], ['Minnesota', 'Wisconsin'], ['Iowa', 'Nebraska'], ['Maryland', 'Rutgers'],
  ['Michigan State', 'Penn State'], ['North Carolina', 'NC State'], ['Virginia', 'Virginia Tech'], ['Arizona', 'Arizona State'],
  ['Kansas', 'Kansas State'], ['BYU', 'Utah'], ['Miami (OH)', 'Ohio'],
]
const rivalry = new Set(RIVALS.map(pair => pair.map(idOf).sort().join('|')))
const rank = g => (g.week ? 2 : rivalry.has([g.home, g.away].sort().join('|')) ? 1 : 0)
for (const g of unique.values()) g.rivalry = rivalry.has([g.home, g.away].sort().join('|'))
const list = [...unique.values()].sort((a, b) => rank(b) - rank(a))
for (const g of list) {
  if (!room(g.home) || !room(g.away)) continue
  if (!g.week && g.rivalry) g.week = WEEKS
  const week = g.week && !busy[g.home]?.has(g.week) && !busy[g.away]?.has(g.week) ? g.week : openWeek(g.home, g.away)
  if (week) add(g.home, g.away, week, g.venue && usual[g.home] && g.venue !== usual[g.home], false)
}
const announced = games.length

// Fill unannounced games: conference opponents first, then anyone, then a non-FBS opponent.
let flip = false
for (const sameConf of [true, false]) {
  for (const t of [...teams].sort((a, b) => busy[a.id].size - busy[b.id].size)) {
    const others = teams.filter(o => o.id !== t.id && (o.conf === t.conf) === sameConf)
      .sort((a, b) => busy[a.id].size - busy[b.id].size || slug(t.name + a.name).localeCompare(slug(t.name + b.name)))
    for (const o of others) {
      if (busy[t.id].size >= GAMES) break
      if (busy[o.id].size >= GAMES || played.has([t.id, o.id].sort().join('|'))) continue
      const week = openWeek(t.id, o.id)
      if (week) { flip = !flip; add(flip ? t.id : o.id, flip ? o.id : t.id, week, false, true) }
    }
  }
}
for (const t of teams) while (busy[t.id].size < GAMES) add(t.id, 'FCS opponent', openWeek(t.id, null), false, true)

const res = await fetch(`https://api.collegefootballdata.com/records?year=${SEASON - 1}`, { headers: { Authorization: `Bearer ${KEY}` } })
if (!res.ok) throw new Error(`records → ${res.status}`)
const records = {}
for (const r of await res.json()) if (data.teams[r.teamId]) records[r.teamId] = [r.total.wins, r.total.losses]

games.sort((a, b) => a.week - b.week)
writeFileSync(new URL('../src/data/offseason/schedule.json', import.meta.url), JSON.stringify({ season: SEASON, generatedAt: new Date().toISOString(), games, records }))
console.log(`games ${games.length}: announced ${announced}, projected ${games.length - announced}; records ${Object.keys(records).length}`)
console.log(`teams with no ${SEASON} page: ${noPage.length} ${noPage.join(', ')}`)
const per = {}
for (const t of teams) { const n = games.filter(g => !g.projected && (g.home === t.id || g.away === t.id)).length; (per[t.conf] ??= []).push(n) }
console.log('average announced games per team:', Object.fromEntries(Object.entries(per).map(([c, v]) => [c, +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1)])))
const osu = teams.find(t => t.name === 'Ohio State')
for (const g of games.filter(g => g.home === osu.id || g.away === osu.id)) console.log(g.week, data.teams[g.away]?.name ?? g.away, '@', data.teams[g.home]?.name ?? g.home, g.neutral ? '(neutral)' : '', g.projected ? '(projected)' : '')

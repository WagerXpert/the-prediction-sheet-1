// Builds src/data/offseason/data.json from the CFBD API.
//   node --env-file=.env.local scripts/build-offseason-data.mjs
// Re-run any time to refresh portal entries / commits. Team budgets live in
// src/data/offseason/budgets.json — created on first run, then NEVER overwritten
// so your edits stick.
import { writeFileSync, readFileSync, existsSync } from 'node:fs'
import { posGroup, ratingFromStars, DEFAULT_RATING, playerValue, rawStrength, toRating } from '../src/lib/offseason/strength.ts'

const KEY = process.env.CFBD_API_KEY
if (!KEY) throw new Error('CFBD_API_KEY missing — run with --env-file=.env.local')
const SEASON = 2027 // the off-season we're simulating
const CUR = 2026    // rosters are the current season's
const api = async path => {
  const res = await fetch('https://api.collegefootballdata.com' + path, { headers: { Authorization: `Bearer ${KEY}` } })
  if (!res.ok) throw new Error(`${path} → ${res.status}`)
  return res.json()
}
const norm = s => (s ?? '').toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, '').replace(/[^a-z]/g, '')

console.log('Fetching…')
const [teamsRaw, rosterRaw, portal27, portal26, hs27, games27] = await Promise.all([
  api(`/teams?year=${CUR}`),
  api(`/roster?year=${CUR}`),
  api(`/player/portal?year=${SEASON}`),
  api(`/player/portal?year=${CUR}`),
  api(`/recruiting/players?year=${SEASON}`),
  api(`/games?year=${SEASON}&seasonType=regular`).catch(() => []),
])
const passingRaw = await api(`/stats/player/season?year=${CUR}&category=passing`)
const recruitYears = await Promise.all([2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026].map(y => api(`/recruiting/players?year=${y}`)))
let scheduleSeason = SEASON
let games = games27
if (!games.length) { scheduleSeason = CUR; games = await api(`/games?year=${CUR}&seasonType=regular`) }

const fbs = teamsRaw.filter(t => t.classification === 'fbs')
const teamIdByName = new Map(fbs.map(t => [t.school, String(t.id)]))

// recruit id → rating/stars
const recruitById = new Map()
for (const list of recruitYears) for (const r of list) recruitById.set(String(r.id), r)
// 2026 transfers have no recruit link on the roster — use the 2026 portal rating by (name, destination)
const portal26Rating = new Map()
for (const p of portal26) if (p.destination && p.rating != null) portal26Rating.set(norm(p.firstName + p.lastName) + '|' + p.destination, p)

// 2027 portal index by (name, origin)
const portalByKey = new Map()
for (const p of portal27) portalByKey.set(norm(p.firstName + p.lastName) + '|' + p.origin, p)

const mk = (o) => ({ ...o, grp: posGroup(o.pos) })
const teams = {}
for (const t of fbs) {
  teams[String(t.id)] = {
    id: String(t.id), name: t.school, abbr: t.abbreviation, mascot: t.mascot, conf: t.conference ?? 'FBS Independents',
    color: t.color, logo: t.logos?.[0] ?? null, budget: 0, strength: 0, roster: [], incoming: [], schedule: [],
  }
}

// ── Current rosters ───────────────────────────────────────────────────
const rosterRating = new Map() // norm(name)|team → {r, s, cls}
for (const p of rosterRaw) {
  const tid = teamIdByName.get(p.team)
  if (!tid) continue
  const name = `${p.firstName} ${p.lastName}`.trim()
  const key = norm(name) + '|' + p.team
  let rec = (p.recruitIds ?? []).map(id => recruitById.get(String(id))).find(Boolean)
  const t26 = portal26Rating.get(norm(name) + '|' + p.team)
  const stars = rec?.stars ?? t26?.stars ?? null
  const r = rec?.rating ?? t26?.rating ?? ratingFromStars(stars)
  // The roster endpoint's `year` field is unreliable (almost everyone is "1"), so class year is
  // derived from the recruiting class: 2026 recruit = Fr … 2023 recruit = Sr, 2022 or earlier = 5th year+.
  // Players with no recruiting record (walk-ons, some transfers) are estimated as sophomores.
  const est = !rec
  const cls = rec ? Math.max(1, Math.min(6, CUR - rec.year + 1)) : 2
  const inPortal = portalByKey.has(key)
  rosterRating.set(key, { r, s: stars, cls, est })
  teams[tid].roster.push(mk({
    id: `r${p.id}`, n: name, pos: p.position ?? '?', cls, r, s: stars, v: 0,
    est, st: inPortal ? 'portal' : cls >= 5 ? 'sr' : 'ret', ht: p.height ?? null, wt: p.weight ?? null,
  }))
}

// ── Draft board (src/data/offseason/draft.json — edit by hand as players declare) ──
//   status "declared" / "likely" → leaves the roster when the off-season starts
//   status "returning" → announced a return: stays, no draft tag, never treated as a potential cut
//   status "projected" / "undecided" → stays on the roster, flagged as a draft watch
const DRAFT_FILE = new URL('../src/data/offseason/draft.json', import.meta.url)
const draftList = existsSync(DRAFT_FILE) ? JSON.parse(readFileSync(DRAFT_FILE, 'utf8')).players ?? [] : []
for (const d of draftList) {
  const t = Object.values(teams).find(x => x.name === d.team)
  const p = t?.roster.find(x => norm(x.n) === norm(d.name))
  if (!p) { console.warn(`draft.json: could not find ${d.name} (${d.team}) on the current roster`); continue }
  if (d.status === 'returning') { if (p.st !== 'portal') p.st = 'ret'; p.back = true; continue }
  p.rank = d.rank ?? null
  if (d.status === 'declared' || d.status === 'likely') { p.st = 'draft'; p.draft = d.status }
  else p.draft = d.status === 'undecided' ? 'undecided' : 'projected'
}

// ── Incoming: 2027 high-school signees ────────────────────────────────
for (const r of hs27) {
  const tid = r.committedTo ? teamIdByName.get(r.committedTo) : null
  if (!tid) continue
  teams[tid].incoming.push(mk({
    id: `h${r.id}`, n: r.name, pos: r.position ?? '?', cls: 1, r: r.rating ?? ratingFromStars(r.stars), s: r.stars ?? null,
    v: 0, kind: 'hs', ht: r.height ?? null, wt: r.weight ?? null,
  }))
}

// ── Portal: committed → destination's incoming; uncommitted → pool ────
const pool = []
let pIdx = 0
for (const p of portal27) {
  const name = `${p.firstName} ${p.lastName}`.trim()
  const known = rosterRating.get(norm(name) + '|' + p.origin)
  const stars = p.stars ?? known?.s ?? null
  const player = mk({
    id: `p${pIdx++}`, n: name, pos: p.position ?? '?', cls: known ? Math.min(known.cls + 1, 5) : 2, est: !known || known.est,
    r: p.rating ?? known?.r ?? ratingFromStars(stars), s: stars, v: 0, from: p.origin, kind: 'transfer',
  })
  const destId = p.destination ? teamIdByName.get(p.destination) : null
  if (destId) teams[destId].incoming.push(player)
  else if (!p.destination) pool.push(player)
}

// Returning (non-senior, non-portal) players age one class for next season.
const projected = t => [
  ...t.roster.filter(p => p.st === 'ret').map(p => ({ ...p, cls: p.cls + 1 })),
  ...t.incoming,
]

// ── Budgets (editable file; only created if missing) ──────────────────
const BUDGET_FILE = new URL('../src/data/offseason/budgets.json', import.meta.url)
const budgetByTeam = existsSync(BUDGET_FILE) ? JSON.parse(readFileSync(BUDGET_FILE, 'utf8')) : {}
delete budgetByTeam._source
const defaultBudget = t => ({ SEC: 20_500_000, 'Big Ten': 20_500_000, 'Big 12': 18_000_000, ACC: 18_000_000, 'American Athletic': 8_000_000 })[t.conf]
  ?? (t.name === 'Notre Dame' ? 20_500_000 : 6_000_000)
let added = 0
for (const t of Object.values(teams)) {
  if (budgetByTeam[t.name] == null) { budgetByTeam[t.name] = defaultBudget(t); added++ }
  t.budget = budgetByTeam[t.name]
}
const sorted = Object.fromEntries(Object.entries(budgetByTeam).sort(([a], [b]) => a.localeCompare(b)))
const prev = existsSync(BUDGET_FILE) ? JSON.parse(readFileSync(BUDGET_FILE, 'utf8')) : {}
writeFileSync(BUDGET_FILE, JSON.stringify({ ...(prev._source ? { _source: prev._source } : {}), ...sorted }, null, 2) + '\n')

// ── Calibrate values so a top-quartile Power-conference payroll ≈ 90% of the top-quartile Power budget ──
const POWER = new Set(['SEC', 'Big Ten', 'Big 12', 'ACC'])
const payrolls = Object.values(teams).filter(t => POWER.has(t.conf)).map(t => projected(t).reduce((s, p) => s + playerValue(p.r, p.grp), 0)).sort((a, b) => a - b)
const median = payrolls[Math.floor(payrolls.length * 0.75)] // 75th-percentile Power payroll
const powerBudgets = Object.values(teams).filter(t => POWER.has(t.conf)).map(t => t.budget).sort((a, b) => a - b)
const scale = (0.9 * powerBudgets[Math.floor(powerBudgets.length * 0.75)]) / median
console.log(`median 75th-pct Power payroll at scale 1: $${Math.round(median).toLocaleString()} → scale ${scale.toFixed(2)}`)
const reval = p => { p.v = playerValue(p.r, p.grp, scale); return p }
for (const t of Object.values(teams)) { t.roster.forEach(reval); t.incoming.forEach(reval) }
pool.forEach(reval)

// ── Potential cuts ───────────────────────────────────────────────
// Real rosters shed far more players than the ones who've already announced: walk-on cuts,
// buried depth-chart transfers, medical retirements. Until the portal actually opens, estimate it:
// if next season's roster would exceed ROSTER_TARGET, the lowest-rated returning players (never
// kickers/punters/long snappers) are flagged `att` ("potential cut"). The app pre-releases them,
// and the user can bring any of them back with "Keep".
const ROSTER_TARGET = 98
let attTotal = 0
for (const t of Object.values(teams)) {
  const ret = t.roster.filter(p => p.st === 'ret')
  const need = Math.max(0, ret.length + t.incoming.length - ROSTER_TARGET)
  const order = ret.filter(p => p.grp !== 'ST' && !p.back).sort((a, b) => a.r - b.r || b.cls - a.cls)
  for (const p of order.slice(0, need)) { p.att = true; attTotal++ }
}
console.log('projected attrition flagged:', attTotal)

// ── Over-budget allowance ─────────────────────────────────────────────
// The richest programs can exceed their budget (booster collectives, one-off deals); small programs can't.
// 0 below a $20M budget, scaling up to $15M at $50M+.
for (const t of Object.values(teams)) {
  const f = Math.max(0, Math.min(1, (t.budget - 20_000_000) / 30_000_000))
  t.overage = Math.round((15_000_000 * f) / 250_000) * 250_000
}

// ── On3 market valuations (fixed values for the top ~50 football players) ──
// Values are On3's NIL valuation, with quarterbacks scaled by 2026 passing efficiency so a bad season
// (e.g. Bryce Underwood: 6 TD / 7 INT, 6.7 YPA) marks the valuation down and a great one marks it up.
const ON3_FILE = new URL('../src/data/offseason/on3-nil.json', import.meta.url)
const on3 = existsSync(ON3_FILE) ? JSON.parse(readFileSync(ON3_FILE, 'utf8')).players : []
const passBy = new Map()
for (const r of passingRaw) { const k = norm(r.player) + '|' + r.team; (passBy.get(k) ?? passBy.set(k, {}).get(k))[r.statType] = Number(r.stat) }
const passerRating = s => (s && s.ATT >= 100) ? (8.4 * s.YDS + 330 * s.TD + 100 * s.COMPLETIONS - 200 * s.INT) / s.ATT : null
const perfFactor = pr => pr == null ? 1 : Math.max(0.5, Math.min(1.15, 0.5 + ((pr - 90) / 70) * 0.65))
let on3Matched = 0
const allPlayers = [...Object.values(teams).flatMap(t => t.roster.map(p => [p, t])), ...Object.values(teams).flatMap(t => t.incoming.map(p => [p, t])), ...pool.map(p => [p, null])]
for (const o of on3) {
  const hits = allPlayers.filter(([p, t]) => norm(p.n) === norm(o.name) && (!o.school || !t || o.school.startsWith(t.name) || t.name.startsWith(o.school)))
  if (!hits.length) { console.warn(`on3: no match for ${o.name} (${o.school ?? '?'})`); continue }
  for (const [p, t] of hits) {
    const pr = p.grp === 'QB' && t ? passerRating(passBy.get(norm(p.n) + '|' + t.name)) : null
    p.v = Math.round((o.value * perfFactor(pr)) / 5_000) * 5_000
    p.fx = true // fixed market value: not scaled by the conference price level
    if (pr != null) p.pr = Math.round(pr)
  }
  on3Matched++
}
console.log(`On3 valuations matched: ${on3Matched}/${on3.length}`)

// ── Price level per conference ────────────────────────────────────────
// A given player costs less at a MAC school than at an SEC school. Each conference gets a multiplier
// so its median payroll ≈ 90% of its median budget (team-to-team differences inside a conference remain).
const med = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)] }
const payrollOf = (t, fixed) => projected(t).filter(p => !!p.fx === fixed).reduce((s, p) => s + p.v, 0)
const confMult = {}
for (const conf of new Set(Object.values(teams).map(t => t.conf))) {
  const ts = Object.values(teams).filter(t => t.conf === conf)
  const target = 0.9 * med(ts.map(t => t.budget)) - med(ts.map(t => payrollOf(t, true)))
  confMult[conf] = Math.max(0.05, Math.round((target / med(ts.map(t => payrollOf(t, false)))) * 1000) / 1000)
}
for (const t of Object.values(teams)) t.valueMult = confMult[t.conf]
console.log('price level by conference:', confMult)

// ── Team strength normalization (30–99 scale) ─────────────────────────
const raws = Object.values(teams).map(t => rawStrength(projected(t)))
const mean = raws.reduce((s, x) => s + x, 0) / raws.length
const sd = Math.sqrt(raws.reduce((s, x) => s + (x - mean) ** 2, 0) / raws.length)
for (const t of Object.values(teams)) t.strength = toRating(rawStrength(projected(t)), { mean, sd })

// ── Schedules ─────────────────────────────────────────────────────────
for (const g of games) {
  const h = teamIdByName.get(g.homeTeam), a = teamIdByName.get(g.awayTeam)
  if (h) teams[h].schedule.push({ opp: g.awayTeam, oppId: a ?? null, home: !g.neutralSite })
  if (a) teams[a].schedule.push({ opp: g.homeTeam, oppId: h ?? null, home: false })
}

// Slim the output: sort rosters by rating for stable display.
for (const t of Object.values(teams)) { t.roster.sort((a, b) => b.r - a.r); t.incoming.sort((a, b) => b.r - a.r) }
pool.sort((a, b) => b.r - a.r)

const out = { generatedAt: new Date().toISOString(), season: SEASON, scheduleSeason, norm: { mean, sd }, teams, pool }
writeFileSync(new URL('../src/data/offseason/data.json', import.meta.url), JSON.stringify(out))
const tl = Object.values(teams)
console.log(`teams ${tl.length}, current roster players ${tl.reduce((s, t) => s + t.roster.length, 0)}, incoming ${tl.reduce((s, t) => s + t.incoming.length, 0)} (HS ${tl.reduce((s, t) => s + t.incoming.filter(p => p.kind === 'hs').length, 0)}), pool ${pool.length}`)
console.log(`schedule season ${scheduleSeason}, budgets added ${added}`)
const tx = tl.find(t => t.name === 'Texas'); console.log('Texas:', tx.roster.length, 'roster', tx.roster.filter(p => p.st === 'sr').length, 'sr', tx.roster.filter(p => p.st === 'portal').length, 'portal', tx.incoming.length, 'incoming', tx.schedule.length, 'games, strength', tx.strength)

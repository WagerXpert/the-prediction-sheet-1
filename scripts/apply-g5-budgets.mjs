// Sets budgets for the smaller conferences from their 2026 results.
//   node --env-file=.env.local scripts/apply-g5-budgets.mjs   (then rerun build-offseason-data.mjs)
// Teams are ranked within their conference by overall win % (tiebreak: point differential),
// then spread between each conference's [worst, best] budget. `curve` > 1 pushes more
// of the money to the top teams.
import { readFileSync, writeFileSync } from 'node:fs'

const RANGES = {
  'Mid-American':      { lo: 1_000_000,  hi: 3_500_000,  curve: 1.8 }, // top 5–7 well ahead of the rest
  'Mountain West':     { lo: 3_000_000,  hi: 12_000_000, curve: 1.5 }, // top ~3 larger
  'American Athletic': { lo: 5_000_000,  hi: 16_000_000, curve: 1.0 }, // ~10M average
  'Conference USA':    { lo: 3_500_000,  hi: 11_000_000, curve: 1.0 },
  'Sun Belt':          { lo: 5_000_000,  hi: 13_000_000, curve: 1.0 },
}
const KEY = process.env.CFBD_API_KEY
const res = await fetch('https://api.collegefootballdata.com/games?year=2026&seasonType=regular', { headers: { Authorization: `Bearer ${KEY}` } })
const games = await res.json()
const data = JSON.parse(readFileSync(new URL('../src/data/offseason/data.json', import.meta.url), 'utf8'))
const byName = new Map(Object.values(data.teams).map(t => [t.name, t]))

const rec = new Map()
const add = (n, w, diff) => { if (!byName.has(n)) return; const r = rec.get(n) ?? { w: 0, l: 0, diff: 0 }; w ? r.w++ : r.l++; r.diff += diff; rec.set(n, r) }
for (const g of games) {
  if (!g.completed || g.homePoints == null || g.awayPoints == null) continue
  const d = g.homePoints - g.awayPoints
  add(g.homeTeam, d > 0, d); add(g.awayTeam, d < 0, -d)
}

const budgetFile = new URL('../src/data/offseason/budgets.json', import.meta.url)
const budgets = JSON.parse(readFileSync(budgetFile, 'utf8'))
for (const [conf, { lo, hi, curve }] of Object.entries(RANGES)) {
  const teams = Object.values(data.teams).filter(t => t.conf === conf)
    .map(t => ({ name: t.name, ...(rec.get(t.name) ?? { w: 0, l: 0, diff: 0 }) }))
    .sort((a, b) => (b.w / Math.max(1, b.w + b.l)) - (a.w / Math.max(1, a.w + a.l)) || b.diff - a.diff)
  const n = teams.length
  console.log(`\n${conf} (${n})`)
  teams.forEach((t, i) => {
    const frac = n > 1 ? (n - 1 - i) / (n - 1) : 1
    const v = Math.round((lo + (hi - lo) * Math.pow(frac, curve)) / 50_000) * 50_000
    budgets[t.name] = v
    console.log(`  ${String(i + 1).padStart(2)}. ${t.name.padEnd(24)} ${t.w}-${t.l}  $${(v / 1e6).toFixed(2)}M`)
  })
}
const { _source, ...rest } = budgets
const note = (_source ?? '') + ' MAC, Mountain West, American, CUSA and Sun Belt budgets are set by scripts/apply-g5-budgets.mjs from 2026 results (rank within conference spread across your per-conference ranges).'
writeFileSync(budgetFile, JSON.stringify({ _source: note.trim(), ...Object.fromEntries(Object.entries(rest).sort(([a], [b]) => a.localeCompare(b))) }, null, 2) + '\n')

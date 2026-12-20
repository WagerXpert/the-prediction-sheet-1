// Builds src/data/offseason/depth.json (this season's depth charts) from Ourlads.
//   node scripts/build-depth-charts.mjs
// Run after build-offseason-data.mjs: players are matched to the roster ids in data.json.
import { writeFileSync, readFileSync } from 'node:fs'

const BASE = 'https://www.ourlads.com/ncaa-football-depth-charts/'
const data = JSON.parse(readFileSync(new URL('../src/data/offseason/data.json', import.meta.url), 'utf8'))
const norm = s => s.toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, '').replace(/[^a-z]/g, '')
const slug = s => s.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '')
const decode = s => s.replace(/<[^>]+>/g, '').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16))).replace(/&amp;/g, '&').replace(/&apos;/g, "'").replace(/&nbsp;/g, ' ').trim()
const get = async url => {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url} → ${res.status}`)
  return res.text()
}

// Ourlads school names that differ from CFBD's.
const ALIAS = { olemiss: 'mississippi', ncstate: 'northcarolinastate', ucf: 'centralflorida', uconn: 'connecticut', miamioh: 'miamiohio', appstate: 'appalachianstate', ulmonroe: 'louisianamonroe' }

const index = await get(BASE)
const links = new Map() // slug(school) → page path
for (const m of index.matchAll(/<div class='ncaa-tm-school'>([^<]+)<\/div>(?:(?!ncaa-tm-school).)*?href='depth-chart\.aspx\?s=([a-z0-9-]+)&(?:amp;)?id=(\d+)'/g)) {
  links.set(slug(decode(m[1])), `depth-chart/${m[2]}/${m[3]}`)
}

const out = {}, missing = []
let matched = 0, unmatched = 0
for (const team of Object.values(data.teams)) {
  const key = slug(team.name)
  const path = links.get(key) ?? links.get(ALIAS[key])
  if (!path) { missing.push(team.name); continue }
  await new Promise(r => setTimeout(r, 1000)) // be polite
  const page = await get(BASE + path)
  const byName = new Map(team.roster.map(p => [norm(p.n), p.id]))
  const slots = []
  for (const [, row] of page.matchAll(/<tr[^>]*>(.*?)<\/tr>/gs)) {
    const cells = [...row.matchAll(/<td[^>]*>(.*?)<\/td>/gs)].map(m => decode(m[1]))
    if (cells.length < 3) continue
    const ids = []
    for (let i = 2; i < cells.length; i += 2) {
      // "Smith Jr., Will RS JR/TR" → "Will Smith"
      const m = cells[i].match(/^(.+?),\s*(.+?)(?:\s+(?:RS\s+)?(?:FR|SO|JR|SR|GR)(?:\/TR)?)?$/)
      if (!m) continue
      const id = byName.get(norm(`${m[2]} ${m[1]}`))
      if (id) { ids.push(id); matched++ } else unmatched++
    }
    slots.push({ slot: cells[0], ids })
  }
  if (!slots.some(s => s.ids.length)) { missing.push(team.name); continue }
  out[team.id] = { updated: page.match(/Updated:\s*([\d/]+)/)?.[1] ?? null, slots }
}

writeFileSync(new URL('../src/data/offseason/depth.json', import.meta.url), JSON.stringify(out))
console.log(`teams with charts ${Object.keys(out).length}/${Object.keys(data.teams).length}, players matched ${matched}, unmatched ${unmatched}`)
if (missing.length) console.log('no chart:', missing.join(', '))

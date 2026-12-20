'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Moves, Tag } from '@/lib/offseason/report'
import { effectiveRating } from '@/lib/offseason/strength'
import { buildChart, lineupStrength, unitOf, groupsFor, TEMPLATE } from '@/lib/offseason/depth'
import { OFFERS, signChance, wouldStart, offerRoll } from '@/lib/offseason/portal'
import { nextRating, type Outlook } from '@/lib/offseason/outlook'
import type { OffseasonPlayer, OffseasonTeam, PosGroup } from '@/lib/offseason/types'
import PlayerStats from './PlayerStats'
import PlayerPhoto from './PlayerPhoto'
import DepthChart from './DepthChart'
import SeasonSim, { type League, type SeasonState } from './SeasonSim'
import type { Chart, DepthSlot } from '@/lib/offseason/depth'

type Phase = 'current' | 'roster' | 'portal' | 'depth' | 'sim'
interface Saved { phase: Phase; released: string[]; signed: string[]; depth?: Chart | null; run?: SeasonState | null; raised?: Record<string, number>; rejected?: string[]; offerSeed?: string }

const ROSTER_LIMIT = 105
const GROUPS: PosGroup[] = ['QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'LB', 'DB', 'ST']
const CLASS = ['', 'FR', 'SO', 'JR', 'SR', '5TH']
const PHASES: { id: Phase; label: string }[] = [
  { id: 'current', label: '1 · Current Roster' },
  { id: 'roster', label: '2 · Manage Roster' },
  { id: 'portal', label: '3 · Transfer Portal' },
  { id: 'depth', label: '4 · Depth Chart' },
  { id: 'sim', label: '5 · Simulate' },
]

const percent = (x: number) => `${Math.round(x * 100)}%`

function money(n: number) {
  const a = Math.abs(n)
  const s = a >= 1_000_000 ? `$${(a / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M` : `$${Math.round(a / 1000)}K`
  return n < 0 ? `-${s}` : s
}

function Stars({ n }: { n: number | null }) {
  return <span className="text-amber-500 text-xs tracking-tighter">{n ? '★'.repeat(n) : <span className="text-zinc-300">—</span>}</span>
}

function StatusBadge({ p }: { p: OffseasonPlayer }) {
  if (p.st === 'ret' && p.att) return <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-700">POTENTIAL CUT</span>
  if (p.st === 'sr') return <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-zinc-200 text-zinc-600">OUT OF ELIGIBILITY</span>
  if (p.st === 'draft') {
    return (
      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-100 text-purple-700">
        {p.draft === 'declared' ? 'DECLARED FOR DRAFT' : 'LIKELY TO DECLARE'}
      </span>
    )
  }
  if (p.st === 'portal') return <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-orange-100 text-orange-700">IN PORTAL</span>
  return <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#84cc16]/15 text-[#3f6212]">RETURNING</span>
}

function PosFilter({ value, onChange }: { value: PosGroup | 'All'; onChange: (g: PosGroup | 'All') => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {(['All', ...GROUPS] as const).map(g => (
        <button
          key={g}
          onClick={() => onChange(g)}
          className={`text-xs font-semibold px-2.5 py-1 rounded-full border transition-colors ${
            value === g ? 'bg-black text-white border-black' : 'bg-white text-zinc-500 border-zinc-200 hover:border-zinc-400'
          }`}
        >
          {g}
        </button>
      ))}
    </div>
  )
}

function PlayerRow({ p, right, sub }: { p: OffseasonPlayer; right?: React.ReactNode; sub?: string }) {
  const [showStats, setShowStats] = useState(false)
  return (
    <div className="flex items-center gap-3 px-4 py-2.5 border-b border-zinc-100 last:border-0">
      <span className="w-9 text-[11px] font-bold text-zinc-400 shrink-0">{p.pos}</span>
      <PlayerPhoto p={p} />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold truncate">
          <button type="button" onClick={() => setShowStats(true)} title="View stats" className="font-semibold hover:text-[#65a30d] hover:underline">{p.n}</button>
          {p.att && <span className="ml-2 text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 align-middle">POTENTIAL CUT</span>}
          {p.draft && p.st !== 'draft' && <span className="ml-2 text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-50 text-purple-600 align-middle">DRAFT WATCH{p.rank ? ` #${p.rank}` : ''}</span>}
        </p>
        <p className="text-[11px] text-zinc-400 truncate">
          {CLASS[p.cls]}{p.est ? '*' : ''}{p.from ? ` · from ${p.from}` : ''}{p.kind === 'hs' ? ' · 2027 signee' : ''}{sub ? ` · ${sub}` : ''}
        </p>
      </div>
      <Stars n={p.s} />
      <span className="w-12 text-right text-xs text-zinc-500 tabular-nums hidden sm:block">{(p.r * 100).toFixed(1)}</span>
      <span className="w-16 text-right text-sm font-bold tabular-nums">{money(p.v)}</span>
      <div className="w-24 flex justify-end shrink-0">{right}</div>
      {showStats && <PlayerStats p={p} onClose={() => setShowStats(false)} />}
    </div>
  )
}

export default function OffseasonClient({
  team: teamIn, league, outlook, season, pool: poolIn, norm, depthBase,
}: {
  team: OffseasonTeam
  league: League
  outlook: Outlook
  season: number
  pool: OffseasonPlayer[]
  norm: { mean: number; sd: number }
  depthBase: DepthSlot[] | null
}) {
  // Player values are stored at one global price level; each conference has its own multiplier.
  const mult = teamIn.valueMult ?? 1
  const adj = (p: OffseasonPlayer): OffseasonPlayer => (p.fx ? p : { ...p, v: Math.max(5_000, Math.round((p.v * mult) / 5_000) * 5_000) })
  const team = useMemo(() => ({ ...teamIn, roster: teamIn.roster.map(adj), incoming: teamIn.incoming.map(adj) }), [teamIn]) // eslint-disable-line react-hooks/exhaustive-deps
  const pool = useMemo(() => poolIn.map(adj), [poolIn]) // eslint-disable-line react-hooks/exhaustive-deps
  const storageKey = `offseason:v1:${team.id}`
  const [ready, setReady] = useState(false)
  const [depth, setDepth] = useState<Chart | null>(null)
  const [run, setRun] = useState<SeasonState | null>(null)
  const [rejected, setRejected] = useState<Set<string>>(new Set())
  const [raised, setRaised] = useState<Record<string, number>>({}) // signed player id → offer multiplier
  const [offerSeed, setOfferSeed] = useState('')
  const [offering, setOffering] = useState<string | null>(null)
  const [news, setNews] = useState<{ ok: boolean; text: string } | null>(null)
  const [chartOpen, setChartOpen] = useState(false)
  const [phase, setPhase] = useState<Phase>('current')
  const [released, setReleased] = useState<Set<string>>(new Set())
  const [signed, setSigned] = useState<Set<string>>(new Set())
  const [pos, setPos] = useState<PosGroup | 'All'>('All')
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<'value' | 'rating'>('value')
  const [limit, setLimit] = useState(60)

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey)
      if (raw) {
        const s = JSON.parse(raw) as Saved
        setPhase(s.phase); setReleased(new Set(s.released)); setSigned(new Set(s.signed)); setDepth(s.depth ?? null)
        if (s.run) { setRun(s.run); setPhase('sim') }
        setRejected(new Set(s.rejected ?? [])); setRaised(s.raised ?? {})
        setOfferSeed(s.offerSeed ?? String(Math.random()))
      } else {
        setOfferSeed(String(Math.random()))
      }
    } catch { /* ignore corrupt state */ }
    setReady(true)
  }, [storageKey])

  useEffect(() => {
    if (!ready) return
    const s: Saved = { phase, released: [...released], signed: [...signed], depth, run, rejected: [...rejected], raised, offerSeed }
    localStorage.setItem(storageKey, JSON.stringify(s))
  }, [ready, phase, released, signed, depth, run, rejected, raised, offerSeed, storageKey])

  // Next season's roster before any user changes: returning players move up a class + incoming signees/transfers.
  const base = useMemo<OffseasonPlayer[]>(
    () => [...team.roster.filter(p => p.st === 'ret').map(p => ({ ...p, cls: Math.min(p.cls + 1, 5) })), ...team.incoming],
    [team]
  )
  const signedPlayers = useMemo(
    () => pool.filter(p => signed.has(p.id)).map(p => (raised[p.id] ? { ...p, v: Math.round((p.v * raised[p.id]) / 5_000) * 5_000 } : p)),
    [pool, signed, raised]
  )
  const active = useMemo(() => [...base.filter(p => !released.has(p.id)), ...signedPlayers], [base, released, signedPlayers])

  const payroll = active.reduce((s, p) => s + p.v, 0)
  const capSpace = team.budget - payroll
  // Last season's power rating, moved by how the roster you've built compares with last year's.
  const baseRating = league.teams[team.id].strength
  const chart = buildChart(depthBase ?? TEMPLATE, active, depth)
  const rating = nextRating(outlook, lineupStrength(chart, active), norm.sd)
  const overage = team.overage ?? 0
  const overBudget = capSpace < -overage            // beyond even the allowed over-budget room
  const inLuxury = capSpace < 0 && !overBudget      // over budget, but within what this program can absorb
  const overRoster = active.length > ROSTER_LIMIT
  const canSim = !overBudget && !overRoster

  const matches = (p: OffseasonPlayer) =>
    (pos === 'All' || p.grp === pos) && (!search || p.n.toLowerCase().includes(search.toLowerCase()))
  const bySort = (a: OffseasonPlayer, b: OffseasonPlayer) => (sort === 'value' ? b.v - a.v : b.r - a.r)

  // What you changed, for the season overview.
  function moves(): Moves {
    const starting = new Set(Object.entries(chart).filter(([slot]) => unitOf(slot) !== 'special').map(([, ids]) => ids[0]))
    const move = (p: OffseasonPlayer, cost?: number) => ({ name: p.n, pos: p.pos, r: p.r, ...(p.from && { from: p.from }), ...(cost !== undefined && { cost }), starter: starting.has(p.id) })
    const lastStarters = new Set((depthBase ?? []).map(s => s.ids[0]))
    const tagOf = (p: OffseasonPlayer): Tag => (p.kind === 'hs' ? 'freshman' : p.kind === 'transfer' ? 'portal' : lastStarters.has(p.id) ? 'starter' : 'other')
    const byRating = (a: OffseasonPlayer, b: OffseasonPlayer) => b.r - a.r
    return {
      rating: run?.rating ?? rating,
      lastRating: outlook.power,
      signed: [...signedPlayers].sort(byRating).map(p => move(p, p.v)),
      freshmen: active.filter(p => p.kind === 'hs').sort(byRating).map(p => move(p)),
      released: base.filter(p => released.has(p.id) && !p.att).sort(byRating).map(p => move(p)),
      lineup: Object.entries(chart).flatMap(([slot, ids]) => {
        const p = active.find(x => x.id === ids[0])
        return p ? [{ slot, name: p.n, pos: p.pos, tag: tagOf(p) }] : []
      }),
    }
  }

  function reset() {
    if (!confirm('Reset this team and start the off-season over?')) return
    setPhase('current'); setReleased(new Set()); setSigned(new Set()); setDepth(null); setRun(null); setRejected(new Set()); setRaised({}); setOfferSeed(String(Math.random())); setNews(null); setPos('All'); setSearch(''); setLimit(60)
  }
  function toggle(set: Set<string>, id: string, setter: (s: Set<string>) => void) {
    const n = new Set(set)
    if (n.has(id)) n.delete(id); else n.add(id)
    setter(n)
  }
  function offer(p: OffseasonPlayer, i: number, chance: number) {
    const { mult } = OFFERS[i]
    setOffering(null)
    if (offerRoll(offerSeed, p.id) < chance) {
      setSigned(new Set(signed).add(p.id))
      setRaised({ ...raised, [p.id]: mult })
      setNews({ ok: true, text: `${p.n} committed to ${team.name}!` })
    } else {
      setRejected(new Set(rejected).add(p.id))
      setNews({ ok: false, text: `${p.n} turned you down and is off your board.` })
    }
  }
  function go(p: Phase) { setPhase(p); setPos('All'); setSearch(''); setLimit(60) }

  const saveRun = useCallback((s: SeasonState) => setRun(s), [])

  if (!ready) return <div className="py-20 text-center text-zinc-400 text-sm">Loading…</div>

  const header = (
    <div className="rounded-2xl border border-zinc-200 p-5 mb-5">
      <div className="flex items-center gap-4 flex-wrap">
        {team.logo
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={team.logo} alt="" className="h-14 w-14 object-contain" />
          : null}
        <div className="flex-1 min-w-[160px]">
          <p className="text-xs font-bold tracking-[0.2em] uppercase text-[#65a30d]">{season} Off-Season · {team.conf}</p>
          <h1 className="text-3xl font-black">{team.name}</h1>
        </div>
        {phase !== 'current' && (
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-4 text-center">
            <div><p className="text-[10px] uppercase text-zinc-400 font-bold">Rating</p><p className={`font-black ${rating > outlook.power ? 'text-[#65a30d]' : rating < outlook.power ? 'text-red-600' : ''}`}>{rating}</p><p className="text-[10px] text-zinc-400">was {outlook.power}</p></div>
            <div><p className="text-[10px] uppercase text-zinc-400 font-bold">Budget</p><p className="font-black">{money(team.budget)}</p></div>
            <div><p className="text-[10px] uppercase text-zinc-400 font-bold">Payroll</p><p className="font-black">{money(payroll)}</p></div>
            <div><p className="text-[10px] uppercase text-zinc-400 font-bold">Cap Space</p><p className={`font-black ${overBudget ? 'text-red-600' : inLuxury ? 'text-orange-500' : 'text-[#65a30d]'}`}>{money(capSpace)}</p>{overage > 0 && <p className="text-[10px] text-zinc-400">can go {money(overage)} over</p>}</div>
            <div><p className="text-[10px] uppercase text-zinc-400 font-bold">Roster</p><p className={`font-black ${overRoster ? 'text-red-600' : ''}`}>{active.length}/{ROSTER_LIMIT}</p></div>
          </div>
        )}
      </div>
      <div className="flex gap-1 mt-4 border-t border-zinc-100 pt-3 flex-wrap items-center">
        {PHASES.map(ph => {
          // Once the season kicks off the roster is final, but every step stays open to look back through.
          const locked = phase === 'current' && ph.id !== 'current' && !run
          return (
            <button
              key={ph.id}
              // Starters get set before the season: the first trip to Simulate goes through the depth chart.
              onClick={() => { if (locked) return; go(ph.id === 'sim' && !run && phase !== 'depth' && phase !== 'sim' ? 'depth' : ph.id) }}
              disabled={locked}
              className={`text-xs font-bold px-3 py-1.5 rounded-lg transition-colors ${
                phase === ph.id ? 'bg-black text-white' : locked ? 'text-zinc-300 cursor-default' : 'text-zinc-500 hover:bg-zinc-100'
              }`}
            >
              {ph.label}
            </button>
          )
        })}
        {phase !== 'depth' && <button onClick={() => setChartOpen(true)} className="ml-auto text-xs font-bold px-3 py-1.5 rounded-lg border border-zinc-300 hover:border-black">View depth chart</button>}
        <button onClick={reset} className={`${phase === 'depth' ? 'ml-auto' : 'ml-3'} text-xs font-semibold text-zinc-400 hover:text-red-600`}>Reset team</button>
      </div>
      {chartOpen && (
        <DepthChart
          title={phase === 'current' ? `${team.name} · ${season - 1} depth chart` : `${team.name} · ${season} depth chart`}
          players={phase === 'current' ? team.roster : active}
          base={depthBase}
          saved={phase === 'current' ? null : depth}
          editable={phase !== 'current' && !run}
          onChange={setDepth}
          onClose={() => setChartOpen(false)}
        />
      )}
    </div>
  )

  const luxuryBanner = inLuxury && phase !== 'current' ? (
    <div className="mb-4 px-4 py-2.5 rounded-xl bg-orange-50 border border-orange-200 text-sm text-orange-700 font-medium">
      Over budget by {money(-capSpace)} — {team.name} can absorb up to {money(overage)} through booster and collective money, so you can keep signing, but every dollar over the budget is a risk.
    </div>
  ) : null

  // ── 1 · Current roster ─────────────────────────────────────────────
  if (phase === 'current') {
    const rows = team.roster.filter(matches)
    const cnt = (s: string) => team.roster.filter(p => p.st === s).length
    return (
      <div>
        {header}
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <p className="text-sm text-zinc-500 flex-1 min-w-[260px]">
            This is the {season - 1} roster as it stands today.{' '}
            <b>{cnt('sr')}</b> are out of eligibility, <b>{cnt('draft')}</b> have declared or are likely to declare for the draft, <b>{cnt('portal')}</b> are in the transfer portal, and{' '}
            <b>{cnt('ret')}</b> return (seniors get a 5th year), of whom about <b>{team.roster.filter(p => p.att).length}</b> are potential cuts (walk-ons and depth players). Starting the off-season removes those groups and adds your {team.incoming.length} incoming players.
          </p>
          {!run && <button onClick={() => { setReleased(new Set(team.roster.filter(p => p.att).map(p => p.id))); go('roster') }} className="px-5 py-2.5 bg-[#84cc16] text-black font-bold text-sm rounded-xl hover:bg-[#65a30d] transition-colors">
            Start Off-Season →
          </button>}
        </div>
        <div className="flex flex-wrap gap-3 mb-3 items-center">
          <PosFilter value={pos} onChange={setPos} />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search…" className="px-3 py-1.5 rounded-lg border border-zinc-200 text-sm" />
        </div>
        <div className="rounded-2xl border border-zinc-200 overflow-hidden">
          {rows.map(p => <PlayerRow key={p.id} p={p} right={<StatusBadge p={p} />} />)}
          {rows.length === 0 && <p className="p-6 text-sm text-zinc-400 text-center">No players match.</p>}
        </div>
        <p className="text-[11px] text-zinc-400 mt-3">* Class year estimated for players with no recruiting record (walk-ons / some transfers). Eligibility assumes the 5-year rule: this year&apos;s seniors return for a 5th year; anyone further along is out. Top draft prospects marked LIKELY TO DECLARE leave too; players marked DRAFT WATCH stay until they declare.</p>
      </div>
    )
  }

  // ── 2 · Manage roster ──────────────────────────────────────────────
  if (phase === 'roster') {
    const rows = base.filter(matches).sort(bySort)
    return (
      <div>
        {header}
        {luxuryBanner}
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <p className="text-sm text-zinc-500 flex-1 min-w-[260px]">
            Release players to free cap space and roster spots — they go into the portal. Next season&apos;s roster = returning players + incoming signees.
            Players tagged <b>POTENTIAL CUT</b> start out released (the walk-ons and depth players every roster trims) — hit Keep to bring one back.
            {released.size > 0 && <> <b>{released.size}</b> released.</>}
          </p>
          <button onClick={() => go('portal')} className="px-5 py-2.5 bg-[#84cc16] text-black font-bold text-sm rounded-xl hover:bg-[#65a30d] transition-colors">
            Go to Transfer Portal →
          </button>
        </div>
        <div className="flex flex-wrap gap-3 mb-3 items-center">
          <PosFilter value={pos} onChange={setPos} />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search…" className="px-3 py-1.5 rounded-lg border border-zinc-200 text-sm" />
          <select value={sort} onChange={e => setSort(e.target.value as 'value' | 'rating')} className="px-2 py-1.5 rounded-lg border border-zinc-200 text-sm bg-white">
            <option value="value">Sort: value</option><option value="rating">Sort: rating</option>
          </select>
        </div>
        <div className="rounded-2xl border border-zinc-200 overflow-hidden">
          {rows.slice(0, limit).map(p => {
            const out = released.has(p.id)
            return (
              <div key={p.id} className={out ? 'opacity-40' : ''}>
                <PlayerRow
                  p={p}
                  right={
                    <button
                      disabled={!!run}
                      onClick={() => toggle(released, p.id, setReleased)}
                      className={`text-xs font-bold px-3 py-1 rounded-lg border transition-colors ${
                        out ? 'border-[#84cc16] text-[#3f6212] hover:bg-[#84cc16]/10' : 'border-zinc-300 text-zinc-600 hover:border-red-300 hover:text-red-600'
                      }`}
                    >
                      {out ? 'Keep' : 'Release'}
                    </button>
                  }
                />
              </div>
            )
          })}
        </div>
        {rows.length > limit && (
          <button onClick={() => setLimit(limit + 100)} className="mt-3 text-sm font-semibold text-[#65a30d] hover:underline">Show more ({rows.length - limit} left)</button>
        )}
      </div>
    )
  }

  // ── 3 · Transfer portal ────────────────────────────────────────────
  if (phase === 'portal') {
    const available = pool.filter(p => !signed.has(p.id) && matches(p)).sort(bySort)
    return (
      <div>
        {header}
        {luxuryBanner}
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <p className="text-sm text-zinc-500 flex-1 min-w-[260px]">
            {pool.length - signed.size - rejected.size} portal players available. Make an offer: players weigh your program, whether they&apos;d start, and the money. You get one offer each.
            {signed.size > 0 && <> You&apos;ve signed <b>{signed.size}</b>.</>}
          </p>
          <button onClick={() => go('depth')} className="px-5 py-2.5 bg-[#84cc16] text-black font-bold text-sm rounded-xl hover:bg-[#65a30d] transition-colors">
            Set Depth Chart →
          </button>
        </div>
        {news && (
          <p role="status" className={`mb-4 px-4 py-2.5 rounded-xl border text-sm font-bold ${news.ok ? 'bg-[#84cc16]/10 border-[#84cc16]/40 text-[#3f6212]' : 'bg-red-50 border-red-200 text-red-700'}`}>{news.text}</p>
        )}
        {signedPlayers.length > 0 && (
          <div className="rounded-2xl border border-[#84cc16]/40 bg-[#84cc16]/5 overflow-hidden mb-4">
            <p className="px-4 py-2 text-xs font-bold uppercase tracking-wide text-[#3f6212]">Your portal signings</p>
            {signedPlayers.map(p => (
              <PlayerRow key={p.id} p={p} right={!run && <button onClick={() => toggle(signed, p.id, setSigned)} className="text-xs font-bold px-3 py-1 rounded-lg border border-zinc-300 text-zinc-600 hover:border-red-300 hover:text-red-600">Cut</button>} />
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-3 mb-3 items-center">
          <PosFilter value={pos} onChange={setPos} />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search…" className="px-3 py-1.5 rounded-lg border border-zinc-200 text-sm" />
          <select value={sort} onChange={e => setSort(e.target.value as 'value' | 'rating')} className="px-2 py-1.5 rounded-lg border border-zinc-200 text-sm bg-white">
            <option value="value">Sort: value</option><option value="rating">Sort: rating</option>
          </select>
        </div>
        <div className="rounded-2xl border border-zinc-200 overflow-hidden">
          {!run && available.slice(0, limit).map(p => {
            const full = active.length >= ROSTER_LIMIT
            const starts = wouldStart(p, chart, active)
            const chanceFor = (pull: number) => signChance(p.want ?? 55, outlook.power, starts, pull)
            const gone = rejected.has(p.id)
            const odds = chanceFor(0)
            return (
              <div key={p.id} className={gone ? 'opacity-40' : ''}>
                <PlayerRow
                  p={p}
                  sub={gone ? 'declined your offer' : `${percent(odds)} interest${starts ? ' · would start' : ''}`}
                  right={
                    <button
                      onClick={() => setOffering(offering === p.id ? null : p.id)}
                      disabled={gone || full}
                      title={full ? 'Roster is full' : ''}
                      className="text-xs font-bold px-3 py-1 rounded-lg bg-black text-white hover:bg-zinc-800 disabled:bg-zinc-200 disabled:text-zinc-400 disabled:cursor-not-allowed transition-colors"
                    >
                      {gone ? 'Declined' : 'Offer'}
                    </button>
                  }
                />
                {offering === p.id && !gone && (
                  <div className="flex flex-wrap items-center gap-2 px-4 py-3 bg-zinc-50 border-b border-zinc-100">
                    <p className="text-xs font-bold text-zinc-500 mr-auto">One shot: pick your offer</p>
                    {OFFERS.map((o, k) => {
                      const cost = Math.round((p.v * o.mult) / 5_000) * 5_000
                      return (
                        <button
                          key={o.label}
                          onClick={() => offer(p, k, chanceFor(o.pull))}
                          disabled={cost > capSpace + overage}
                          className="text-xs px-3 py-1.5 rounded-lg border border-zinc-300 bg-white hover:border-black disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <b>{o.label}</b> · {money(cost)} · {percent(chanceFor(o.pull))}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
          {run && <p className="p-6 text-sm text-zinc-400 text-center">The season has started, so the portal is closed.</p>}
          {!run && available.length === 0 && <p className="p-6 text-sm text-zinc-400 text-center">No players match.</p>}
        </div>
        {!run && available.length > limit && (
          <button onClick={() => setLimit(limit + 100)} className="mt-3 text-sm font-semibold text-[#65a30d] hover:underline">Show more ({available.length - limit} left)</button>
        )}
      </div>
    )
  }

  // ── 4 · Depth chart ────────────────────────────────────────────────
  if (phase === 'depth') {
    return (
      <div>
        {header}
        {luxuryBanner}
        <p className="text-sm text-zinc-500 mb-4">Set your starters before the season. They decide your rating, which is now <b>{rating}</b>.</p>
        <DepthChart
          inline
          title={`${team.name} · ${season} depth chart`}
          players={active}
          base={depthBase}
          saved={depth}
          editable={!run}
          onChange={setDepth}
          onConfirm={() => go('sim')}
        />
      </div>
    )
  }

  // ── 5 · Simulate ───────────────────────────────────────────────────
  const delta = rating - baseRating
  return (
    <div>
      {header}
      {luxuryBanner}
      <div className="grid sm:grid-cols-3 gap-4 mb-5">
        <div className="rounded-2xl border border-zinc-200 p-5">
          <p className="text-[10px] uppercase text-zinc-400 font-bold">Power Rating</p>
          <p className="text-4xl font-black">{rating}</p>
          <p className={`text-xs font-semibold ${delta > 0 ? 'text-[#65a30d]' : delta < 0 ? 'text-red-600' : 'text-zinc-400'}`}>
            {delta === 0 ? 'Same as the no-moves baseline' : `${delta > 0 ? '+' : ''}${delta} vs. no-moves baseline (${baseRating})`}
          </p>
        </div>
        <div className="rounded-2xl border border-zinc-200 p-5 sm:col-span-2">
          <p className="text-[10px] uppercase text-zinc-400 font-bold mb-2">Starters by group</p>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
            {GROUPS.filter(g => g !== 'ST').map(g => {
              const starters = Object.entries(chart)
                .filter(([slot]) => unitOf(slot) !== 'special' && groupsFor(slot)[0] === g)
                .map(([, ids]) => active.find(p => p.id === ids[0])).filter(p => p !== undefined)
              const avg = starters.reduce((s, p) => s + effectiveRating(p), 0) / Math.max(1, starters.length)
              return <span key={g}><b>{g}</b> <span className="text-zinc-500">{starters.length ? (avg * 100).toFixed(0) : '—'} ({active.filter(p => p.grp === g).length})</span></span>
            })}
          </div>
        </div>
      </div>

      {!canSim && !run && (
        <div className="mb-4 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 font-medium">
          {overBudget && <>You&apos;re {money(-capSpace)} over budget{overage > 0 ? ` (this program can only absorb ${money(overage)})` : ''}. </>}
          {overRoster && <>Your roster has {active.length} players — the limit is {ROSTER_LIMIT}. </>}
          Go back and release players before simulating.
        </div>
      )}

      <SeasonSim league={league} teamId={team.id} season={season} rating={rating} state={run} canStart={canSim} moves={moves()} onChange={saveRun} />
    </div>
  )
}

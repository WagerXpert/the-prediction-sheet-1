'use client'

import { useState } from 'react'
import { savePickAction } from '@/lib/offseason/save-picks'
import type { OffseasonPlayer, PosGroup } from '@/lib/offseason/types'
import PlayerPhoto from '../offseason/[teamId]/PlayerPhoto'
import PlayerStats from '../offseason/[teamId]/PlayerStats'

interface Team { id: string; name: string; logo: string | null }
interface Share { teamId: string; pct: number }

export interface PortalRow {
  key: string
  rank: number
  qbRank: number | null
  player: OffseasonPlayer
  stars: number | null
  signed: { teamId: string | null; name: string } | null
  pick: string | null
  fans: Share[]
  voters: number
  fit: Share[]
  rumors: { team: string; teamId: string | null; pct: number | null; source: string; url: string; date: string }[]
}

const GROUPS: PosGroup[] = ['QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'LB', 'DB', 'ST']
const VIEWS = ['All', 'Unsigned', 'Signed', 'My picks'] as const

function Logo({ t }: { t?: Team }) {
  // eslint-disable-next-line @next/next/no-img-element
  return t?.logo ? <img src={t.logo} alt="" loading="lazy" className="h-5 w-5 object-contain shrink-0" /> : null
}

export default function PortalPredictor({ rows, teams, canPick }: { rows: PortalRow[]; teams: Team[]; canPick: boolean }) {
  const byId = new Map(teams.map(t => [t.id, t]))
  const [picks, setPicks] = useState<Record<string, string | null>>(() => Object.fromEntries(rows.map(r => [r.key, r.pick])))
  const [choosing, setChoosing] = useState<PortalRow | null>(null)
  const [teamSearch, setTeamSearch] = useState('')
  const [search, setSearch] = useState('')
  const [pos, setPos] = useState<PosGroup | 'All'>('All')
  const [view, setView] = useState<(typeof VIEWS)[number]>('All')
  const [error, setError] = useState('')
  const [stats, setStats] = useState<OffseasonPlayer | null>(null)

  const decided = rows.filter(r => r.signed && picks[r.key])
  const correct = decided.filter(r => picks[r.key] === r.signed!.teamId).length
  const shown = rows.filter(r =>
    (pos === 'All' || r.player.grp === pos) &&
    (!search || r.player.n.toLowerCase().includes(search.toLowerCase())) &&
    (view === 'All' || (view === 'Signed' ? !!r.signed : view === 'Unsigned' ? !r.signed : !!picks[r.key])))

  async function choose(row: PortalRow, teamId: string | null) {
    const before = picks[row.key]
    setPicks(p => ({ ...p, [row.key]: teamId }))
    setChoosing(null)
    setError('')
    const res = await savePickAction(row.key, teamId).catch(() => ({ error: 'Saving failed. Check your connection.' }))
    if ('error' in res) {
      setPicks(p => ({ ...p, [row.key]: before }))
      setError(res.error)
    }
  }

  const shares = (list: Share[]) => list.map(s => (
    <span key={s.teamId} className="inline-flex items-center gap-1"><Logo t={byId.get(s.teamId)} />{byId.get(s.teamId)?.name} <b>{s.pct}%</b></span>
  ))

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <p className="text-sm font-bold mr-auto">
          {Object.values(picks).filter(Boolean).length} picks
          {decided.length > 0 && <> · <span className="text-[#65a30d]">{correct} right</span> of {decided.length} decided</>}
        </p>
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search players…" className="px-3 py-1.5 rounded-lg border border-zinc-200 text-sm" />
        <select value={pos} onChange={e => setPos(e.target.value as PosGroup | 'All')} className="px-2 py-1.5 rounded-lg border border-zinc-200 text-sm bg-white">
          <option value="All">All positions</option>{GROUPS.map(g => <option key={g}>{g}</option>)}
        </select>
        <select value={view} onChange={e => setView(e.target.value as (typeof VIEWS)[number])} className="px-2 py-1.5 rounded-lg border border-zinc-200 text-sm bg-white">
          {VIEWS.map(v => <option key={v}>{v}</option>)}
        </select>
      </div>
      {error && <p role="alert" className="mb-3 text-sm font-bold text-red-600">{error}</p>}

      <div className="space-y-3">
        {shown.map(r => {
          const pick = picks[r.key]
          const right = r.signed && pick ? pick === r.signed.teamId : null
          const glow = right === true ? 'border-green-500 shadow-[0_0_18px_rgba(34,197,94,0.55)]' : right === false ? 'border-red-500 shadow-[0_0_18px_rgba(239,68,68,0.55)]' : 'border-zinc-200'
          return (
            <div key={r.key} className={`rounded-2xl border-2 p-4 ${glow}`}>
              <div className="flex items-center gap-3">
                <span className="w-8 text-xs font-black text-zinc-400 tabular-nums">{r.rank}</span>
                <button type="button" onClick={() => setStats(r.player)} aria-label={`View ${r.player.n}'s stats`} className="rounded-full hover:ring-2 hover:ring-[#84cc16]">
                  <PlayerPhoto p={r.player} className="h-14 w-14" />
                </button>
                <div className="flex-1 min-w-0">
                  <button type="button" onClick={() => setStats(r.player)} title="View stats" className="block max-w-full truncate font-black hover:text-[#65a30d] hover:underline">{r.player.n}</button>
                  <p className="text-xs text-zinc-500">{r.player.pos}{r.qbRank !== null && <b className="text-black"> · QB #{r.qbRank}</b>} · from {r.player.from} · <span className="text-amber-500">{'★'.repeat(r.stars ?? 0)}</span> {(r.player.r * 100).toFixed(1)}</p>
                  {r.signed && <p className="text-xs font-bold flex items-center gap-1 mt-0.5"><Logo t={byId.get(r.signed.teamId ?? '')} />Signed with {r.signed.name}</p>}
                </div>
                {!r.signed && (
                  <button
                    onClick={() => { setTeamSearch(''); setChoosing(r) }}
                    disabled={!canPick}
                    aria-label={`Pick a team for ${r.player.n}`}
                    className="h-10 w-10 shrink-0 rounded-full bg-black text-white text-2xl leading-none hover:bg-zinc-800 disabled:opacity-30"
                  >
                    +
                  </button>
                )}
              </div>

              {pick && (
                <p className="mt-3 flex items-center gap-2 text-sm rounded-lg bg-zinc-50 px-3 py-2">
                  <span className="text-[10px] uppercase font-bold text-zinc-400">Your pick</span>
                  <Logo t={byId.get(pick)} /><b>{byId.get(pick)?.name}</b>
                  {right !== null && <span className={`ml-auto text-xs font-black ${right ? 'text-green-600' : 'text-red-600'}`}>{right ? 'CORRECT' : 'MISSED'}</span>}
                </p>
              )}

              <div className="mt-3 space-y-1 text-xs text-zinc-600">
                {!r.signed && r.rumors.length > 0 && (
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="w-24 text-[10px] uppercase font-bold text-zinc-400">Rumored</span>
                    {r.rumors.map(x => (
                      <a key={x.team + x.source} href={x.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:underline" title={x.date}>
                        <Logo t={byId.get(x.teamId ?? '')} />{x.team}{x.pct !== null && <b> {x.pct}%</b>}<span className="text-zinc-400">({x.source})</span>
                      </a>
                    ))}
                  </p>
                )}
                {!r.signed && r.fit.length > 0 && <p className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="w-24 text-[10px] uppercase font-bold text-zinc-400">Fit estimate</span>{shares(r.fit)}</p>}
                {r.fans.length > 0 && <p className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="w-24 text-[10px] uppercase font-bold text-zinc-400">Fan picks ({r.voters})</span>{shares(r.fans)}</p>}
              </div>
            </div>
          )
        })}
        {shown.length === 0 && <p className="py-10 text-center text-sm text-zinc-400">No players match.</p>}
      </div>
      <p className="text-xs text-zinc-400 mt-4">Rumored schools come from the linked reports. The fit estimate is our own model, not a report.</p>

      {stats && <PlayerStats p={stats} onClose={() => setStats(null)} />}

      {choosing && (
        <div role="dialog" aria-modal="true" aria-label="Pick a team" onClick={() => setChoosing(null)} onKeyDown={e => e.key === 'Escape' && setChoosing(null)} className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div onClick={e => e.stopPropagation()} className="w-full max-w-sm rounded-2xl bg-white p-4 flex flex-col max-h-[80vh]">
            <p className="font-black mb-2">Where will {choosing.player.n} go?</p>
            <input autoFocus value={teamSearch} onChange={e => setTeamSearch(e.target.value)} placeholder="Search teams…" className="px-3 py-2 rounded-lg border border-zinc-200 text-sm mb-2" />
            <div className="overflow-y-auto">
              {teams.filter(t => t.name !== choosing.player.from && t.name.toLowerCase().includes(teamSearch.toLowerCase())).map(t => (
                <button key={t.id} onClick={() => choose(choosing, t.id)} className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-left hover:bg-zinc-100 ${picks[choosing.key] === t.id ? 'bg-zinc-100 font-bold' : ''}`}>
                  <Logo t={t} />{t.name}
                </button>
              ))}
            </div>
            <div className="flex justify-between mt-3">
              {picks[choosing.key] ? <button onClick={() => choose(choosing, null)} className="text-sm font-semibold text-red-600">Remove pick</button> : <span />}
              <button onClick={() => setChoosing(null)} className="text-sm font-semibold text-zinc-500">Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

'use client'

import { useState } from 'react'
import type { PlayerMove, Report, Tag } from '@/lib/offseason/report'

const TABS = ['Overview', 'Your moves', 'Depth chart', 'Results'] as const
const DOT: Record<Tag, string> = { starter: 'bg-green-500', portal: 'bg-blue-500', freshman: 'bg-red-500', other: 'bg-zinc-300' }
const money = (n: number) => (n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M` : `$${Math.round(n / 1000)}K`)

function Players({ title, list, empty }: { title: string; list: PlayerMove[]; empty: string }) {
  return (
    <div className="rounded-xl border border-zinc-200 overflow-hidden mb-3">
      <p className="px-3 py-2 text-xs font-bold uppercase tracking-wide bg-zinc-50">{title}</p>
      {list.length === 0 && <p className="p-3 text-sm text-zinc-400">{empty}</p>}
      {list.map((p, i) => (
        <div key={i} className="flex items-center gap-3 px-3 py-2 border-t border-zinc-100 text-sm">
          <span className="w-10 text-[11px] font-bold text-zinc-400">{p.pos}</span>
          <span className="flex-1 min-w-0 truncate font-semibold">{p.name}{p.from && <span className="font-normal text-zinc-400"> from {p.from}</span>}</span>
          {p.starter && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-green-100 text-green-700">STARTER</span>}
          <span className="w-10 text-right text-xs text-zinc-500 tabular-nums">{(p.r * 100).toFixed(1)}</span>
          {p.cost !== undefined && <span className="w-14 text-right text-xs font-bold tabular-nums">{money(p.cost)}</span>}
        </div>
      ))}
    </div>
  )
}

export default function SeasonReport({ report: r }: { report: Report }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Overview')
  // The moves that mattered most: newcomers who start, best first.
  const top = [...r.signed, ...r.freshmen].filter(p => p.starter).sort((a, b) => b.r - a.r).slice(0, 5)

  return (
    <div className="rounded-2xl border border-zinc-200 p-5 mb-5">
      <p className="text-[10px] uppercase tracking-[0.2em] font-bold text-[#65a30d] mb-3">{r.teamName} · {r.season} season overview</p>
      <div className="flex flex-wrap items-center gap-5 mb-4">
        <div className={`h-24 w-24 rounded-2xl flex items-center justify-center text-6xl font-black ${'AB'.includes(r.grade) ? 'bg-[#84cc16] text-black' : r.grade === 'C' ? 'bg-amber-300 text-black' : 'bg-red-500 text-white'}`}>{r.grade}</div>
        <div className="flex-1 min-w-[220px]">
          <p className="text-xl font-black">{r.verdict}</p>
          <p className="text-sm text-zinc-500">{r.standard}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-1 mb-4 border-b border-zinc-100 pb-3">
        {TABS.map(t => (
          <button key={t} onClick={() => setTab(t)} className={`text-xs font-bold px-3 py-1.5 rounded-lg ${tab === t ? 'bg-black text-white' : 'text-zinc-500 hover:bg-zinc-100'}`}>{t}</button>
        ))}
      </div>

      {tab === 'Overview' && (
        <>
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center mb-4">
            {[
              ['Record', r.record], [`${r.season - 1} record`, r.lastRecord], ['Conference', r.conference], ['Playoff', r.playoff],
              ['Points per game', r.ppg], ['Allowed per game', r.papg], ['Best win', r.bestWin], ['Worst loss', r.worstLoss],
              ['Rating', `${r.lastRating} → ${r.rating}`], ['National champion', r.champion],
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl bg-zinc-50 p-3">
                <dt className="text-[10px] uppercase font-bold text-zinc-400">{k}</dt>
                <dd className="text-sm font-black">{v}</dd>
              </div>
            ))}
          </dl>
          <Players title="Top moves" list={top} empty="None of your newcomers cracked the starting lineup." />
          <Players title={`Players you signed (${r.signed.length})`} list={r.signed} empty="You didn't sign anyone from the portal." />
        </>
      )}

      {tab === 'Your moves' && (
        <>
          <Players title={`Portal signings (${r.signed.length})`} list={r.signed} empty="You didn't sign anyone from the portal." />
          <Players title={`Players you released (${r.released.length})`} list={r.released} empty="You didn't release anyone." />
          <Players title={`Incoming freshmen (${r.freshmen.length})`} list={r.freshmen} empty="No incoming freshmen." />
        </>
      )}

      {tab === 'Depth chart' && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {r.lineup.map((s, i) => (
            <div key={i} className="flex items-center gap-2 rounded-lg border border-zinc-200 px-3 py-2 text-sm">
              <span className="w-12 text-[10px] font-bold text-zinc-400">{s.slot}</span>
              <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${DOT[s.tag] ?? DOT.other}`} />
              <span className="truncate font-semibold">{s.name}</span>
            </div>
          ))}
        </div>
      )}

      {tab === 'Results' && (
        <div className="rounded-xl border border-zinc-200 overflow-hidden">
          {r.games.map((g, i) => (
            <div key={i} className="flex items-center gap-3 px-3 py-2 border-b border-zinc-100 last:border-0 text-sm">
              <span className="w-28 text-[11px] font-bold text-zinc-400">{g.label}</span>
              <span className="flex-1 truncate font-semibold">{g.at ? '@ ' : 'vs '}{g.opp}</span>
              <span className={`font-black tabular-nums ${g.us > g.them ? 'text-[#65a30d]' : 'text-red-600'}`}>{g.us > g.them ? 'W' : 'L'} {g.us}-{g.them}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

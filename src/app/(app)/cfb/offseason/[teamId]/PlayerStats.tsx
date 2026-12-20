'use client'

import { useEffect, useRef, useState } from 'react'
import type { OffseasonPlayer } from '@/lib/offseason/types'
import PlayerPhoto from './PlayerPhoto'

type Stats = Record<string, Record<string, number>>
interface Result { season: number; team: string | null; stats: Stats | null }

// Display order; each column is [CFBD statType, label].
const SECTIONS: { key: string; title: string; cols: [string, string][] }[] = [
  { key: 'passing', title: 'Passing', cols: [['COMPLETIONS', 'CMP'], ['ATT', 'ATT'], ['PCT', 'PCT'], ['YDS', 'YDS'], ['YPA', 'Y/A'], ['TD', 'TD'], ['INT', 'INT']] },
  { key: 'rushing', title: 'Rushing', cols: [['CAR', 'CAR'], ['YDS', 'YDS'], ['YPC', 'AVG'], ['TD', 'TD'], ['LONG', 'LONG']] },
  { key: 'receiving', title: 'Receiving', cols: [['REC', 'REC'], ['YDS', 'YDS'], ['YPR', 'AVG'], ['TD', 'TD'], ['LONG', 'LONG']] },
  { key: 'defensive', title: 'Defense', cols: [['TOT', 'TKL'], ['SOLO', 'SOLO'], ['TFL', 'TFL'], ['SACKS', 'SACK'], ['QB HUR', 'HUR'], ['PD', 'PD'], ['TD', 'TD']] },
  { key: 'interceptions', title: 'Interceptions', cols: [['INT', 'INT'], ['YDS', 'YDS'], ['TD', 'TD']] },
  { key: 'fumbles', title: 'Fumbles', cols: [['FUM', 'FUM'], ['LOST', 'LOST'], ['REC', 'REC']] },
  { key: 'kicking', title: 'Kicking', cols: [['FGM', 'FGM'], ['FGA', 'FGA'], ['LONG', 'LONG'], ['XPM', 'XPM'], ['XPA', 'XPA'], ['PTS', 'PTS']] },
  { key: 'punting', title: 'Punting', cols: [['NO', 'NO'], ['YDS', 'YDS'], ['YPP', 'AVG'], ['In 20', 'IN 20'], ['TB', 'TB'], ['LONG', 'LONG']] },
  { key: 'kickReturns', title: 'Kick returns', cols: [['NO', 'NO'], ['YDS', 'YDS'], ['AVG', 'AVG'], ['TD', 'TD'], ['LONG', 'LONG']] },
  { key: 'puntReturns', title: 'Punt returns', cols: [['NO', 'NO'], ['YDS', 'YDS'], ['AVG', 'AVG'], ['TD', 'TD'], ['LONG', 'LONG']] },
]

// CFBD returns completion percentage as a fraction.
const format = (type: string, v: number | undefined) =>
  v === undefined ? '—' : type === 'PCT' ? `${(v * 100).toFixed(1)}%` : v.toLocaleString()

export default function PlayerStats({ p, onClose }: { p: OffseasonPlayer; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const freshman = p.kind === 'hs'
  const [result, setResult] = useState<Result | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal()
  }, [])

  useEffect(() => {
    if (freshman) return
    const query = p.pid
      ? new URLSearchParams({ id: p.pid })
      : new URLSearchParams({ name: p.n, team: p.from ?? '' })
    let cancelled = false
    fetch(`/api/offseason/player-stats?${query}`)
      .then(res => { if (!res.ok) throw new Error(); return res.json() })
      .then((r: Result) => { if (!cancelled) setResult(r) })
      .catch(() => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true }
  }, [p, freshman])

  const sections = SECTIONS.filter(s => result?.stats?.[s.key])

  return (
    <dialog
      ref={ref}
      onClose={e => { e.stopPropagation(); onClose() }}
      onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close() }}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] max-h-[85vh] rounded-2xl border border-zinc-200 p-0 text-black backdrop:bg-black/40"
    >
      <div className="p-5">
        <div className="flex items-start gap-3 mb-4">
          <PlayerPhoto p={p} className="h-16 w-16" />
          <div className="flex-1 min-w-0">
            <h2 className="text-xl font-black">{p.n}</h2>
            <p className="text-xs text-zinc-400">
              {p.pos}{result?.stats ? ` · ${result.season} stats at ${result.team}` : ''}
            </p>
          </div>
          <button onClick={() => ref.current?.close()} aria-label="Close" className="text-zinc-400 hover:text-black text-lg leading-none">✕</button>
        </div>

        {freshman ? <p className="text-sm text-zinc-500">Incoming freshman — no college stats yet.</p>
          : failed ? <p className="text-sm text-red-600">Couldn&apos;t load stats. Close and try again.</p>
          : !result ? <p className="text-sm text-zinc-400">Loading…</p>
          : sections.length === 0 ? <p className="text-sm text-zinc-500">No {result.season} stats recorded for this player.</p>
          : sections.map(s => (
            <div key={s.key} className="mb-4 last:mb-0">
              <p className="text-[10px] uppercase tracking-wide text-[#65a30d] font-bold mb-1">{s.title}</p>
              <div className="grid grid-cols-4 sm:grid-cols-7 gap-y-2 rounded-xl bg-zinc-50 p-3">
                {s.cols.map(([type, label]) => (
                  <div key={type} className="text-center">
                    <p className="text-[10px] font-bold text-zinc-400">{label}</p>
                    <p className="text-sm font-bold tabular-nums">{format(type, result.stats![s.key][type])}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}
      </div>
    </dialog>
  )
}

'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import type { OffseasonTeamSummary } from '@/lib/offseason/data'

function money(n: number) {
  return n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M` : `$${Math.round(n / 1000)}K`
}

export default function TeamPicker({ teams }: { teams: OffseasonTeamSummary[] }) {
  const [q, setQ] = useState('')
  const [conf, setConf] = useState('All')
  const confs = useMemo(() => ['All', ...[...new Set(teams.map(t => t.conf))].sort()], [teams])
  const shown = teams.filter(t => (conf === 'All' || t.conf === conf) && t.name.toLowerCase().includes(q.toLowerCase()))

  return (
    <div className="mt-8">
      <div className="flex flex-wrap gap-3 mb-5">
        <input
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder="Search teams…"
          className="px-4 py-2 rounded-xl border border-zinc-200 text-sm w-64 focus:outline-none focus:border-[#84cc16]"
        />
        <select
          value={conf}
          onChange={e => setConf(e.target.value)}
          className="px-3 py-2 rounded-xl border border-zinc-200 text-sm bg-white"
        >
          {confs.map(c => <option key={c}>{c}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
        {shown.map(t => (
          <Link
            key={t.id}
            href={`/cfb/offseason/${t.id}`}
            className="flex items-center gap-3 p-3 rounded-xl border border-zinc-200 hover:border-[#84cc16] hover:shadow-sm transition-all"
          >
            {t.logo
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={t.logo} alt="" className="h-10 w-10 object-contain shrink-0" />
              : <div className="h-10 w-10 shrink-0 rounded-full bg-zinc-100" />}
            <div className="min-w-0">
              <p className="text-sm font-bold truncate">{t.name}</p>
              <p className="text-[11px] text-zinc-400 truncate">{t.conf} · {money(t.budget)}</p>
            </div>
          </Link>
        ))}
      </div>
      {shown.length === 0 && <p className="text-sm text-zinc-400 mt-6">No teams match.</p>}
    </div>
  )
}

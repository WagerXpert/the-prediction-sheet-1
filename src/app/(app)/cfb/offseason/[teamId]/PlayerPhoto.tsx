'use client'

import { useState } from 'react'
import type { OffseasonPlayer } from '@/lib/offseason/types'

// ESPN uses the same athlete ids as CFBD. Players without a headshot fall back to initials.
const espnHeadshot = (id: string) =>
  `https://a.espncdn.com/combiner/i?img=/i/headshots/college-football/players/full/${id}.png&w=160&h=116`

export default function PlayerPhoto({ p, className = 'h-10 w-10' }: { p: OffseasonPlayer; className?: string }) {
  const [broken, setBroken] = useState(false)
  const src = p.photo ?? (p.pid ? espnHeadshot(p.pid) : null)
  const initials = p.n.split(' ').slice(0, 2).map(w => w[0]).join('')

  return (
    <span className={`${className} shrink-0 rounded-full bg-zinc-100 overflow-hidden flex items-center justify-center text-xs font-bold text-zinc-400`}>
      {src && !broken
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-cover" />
        : initials}
    </span>
  )
}

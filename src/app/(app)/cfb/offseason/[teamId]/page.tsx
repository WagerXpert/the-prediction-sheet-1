import { createClient } from '@/lib/supabase/server'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import type { Metadata } from 'next'
import { getLiveDataset } from '@/lib/offseason/live'
import { withPhotoIds } from '@/lib/offseason/photos'
import depthCharts from '@/data/offseason/depth.json'
import type { DepthSlot } from '@/lib/offseason/depth'
import { leagueOutlook } from '@/lib/offseason/outlook'
import { bigSeason, wantedLevel } from '@/lib/offseason/portal'
import playerStats from '@/data/offseason/stats.json'
import darkLogos from '@/data/offseason/dark-logos.json'
import schedule from '@/data/offseason/schedule.json'
import OffseasonClient from './OffseasonClient'

export const metadata: Metadata = { title: 'Off-Season Simulator' }

export default async function OffseasonTeamPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect(`/login?redirectTo=/cfb/offseason/${teamId}`)

  const ds = await getLiveDataset()
  const team = ds.teams[teamId]
  if (!team) notFound()

  // Everything the season sim needs about the other 137 teams.
  const charts = depthCharts as Record<string, { slots: DepthSlot[] }>
  const outlook = leagueOutlook(ds, charts)

  // What each portal player is looking for, from their role and production last season.
  const starters = new Set(Object.values(charts).flatMap(c => c.slots.filter(s => s.slot !== 'RES' && s.slot !== 'DRAFT').map(s => s.ids[0]?.slice(1))))
  const stats = playerStats.players as unknown as Record<string, { stats: Record<string, Record<string, number>> }>
  const teamByName = new Map(Object.values(ds.teams).map(t => [t.name, t]))
  const pool = withPhotoIds(ds.pool).map(p => {
    const origin = teamByName.get(p.from ?? '')
    const power = origin ? outlook[origin.id].power : 45
    return { ...p, want: wantedLevel(p.r, power, !!p.pid && starters.has(p.pid), bigSeason(p.pid ? stats[p.pid]?.stats : undefined)) }
  })
  const league = {
    teams: Object.fromEntries(Object.values(ds.teams).map(t => [t.id, { id: t.id, name: t.name, abbr: t.abbr ?? t.name, logo: t.logo, conf: t.conf, strength: outlook[t.id].rating, dark: darkLogos.includes(t.id) }])),
    games: schedule.games,
    records: schedule.records as unknown as Record<string, [number, number]>,
  }

  return (
    <div className="max-w-5xl mx-auto px-6 py-8">
      <div className="mb-3 flex items-center gap-2 text-sm text-zinc-400">
        <Link href="/cfb" className="hover:text-black transition-colors">CFB Hub</Link>
        <span>/</span>
        <Link href="/cfb/offseason" className="hover:text-black transition-colors">Off-Season Simulator</Link>
        <span>/</span>
        <span className="text-zinc-700 font-medium">{team.name}</span>
      </div>
      <OffseasonClient
        team={{ ...team, roster: withPhotoIds(team.roster), incoming: withPhotoIds(team.incoming), schedule: [] }}
        league={league}
        outlook={outlook[teamId]}
        season={ds.season}
        pool={pool}
        norm={ds.norm}
        depthBase={charts[teamId]?.slots ?? null}
      />
    </div>
  )
}

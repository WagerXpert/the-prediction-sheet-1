import { createClient } from '@/lib/supabase/server'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import type { Metadata } from 'next'
import { getOffseasonDataset, getOffseasonTeam } from '@/lib/offseason/data'
import OffseasonClient from './OffseasonClient'

export const metadata: Metadata = { title: 'Off-Season Simulator' }

export default async function OffseasonTeamPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect(`/login?redirectTo=/cfb/offseason/${teamId}`)

  const team = getOffseasonTeam(teamId)
  if (!team) notFound()
  const ds = getOffseasonDataset()

  // Opponent ratings for the schedule (baseline projected strength; non-FBS opponents get a flat 45).
  const schedule = team.schedule.map(g => ({
    ...g,
    oppRating: g.oppId && ds.teams[g.oppId] ? ds.teams[g.oppId].strength : 45,
  }))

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
        team={{ ...team, schedule: [] }}
        schedule={schedule}
        scheduleSeason={ds.scheduleSeason}
        season={ds.season}
        pool={ds.pool}
        norm={ds.norm}
      />
    </div>
  )
}

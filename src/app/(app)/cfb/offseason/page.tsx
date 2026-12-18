import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import type { Metadata } from 'next'
import { getOffseasonTeamSummaries, getOffseasonDataset } from '@/lib/offseason/data'
import TeamPicker from './TeamPicker'

export const metadata: Metadata = { title: 'College Football Off-Season Simulator' }

export default async function OffseasonPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?redirectTo=/cfb/offseason')

  const teams = getOffseasonTeamSummaries()
  const { season } = getOffseasonDataset()

  return (
    <div className="max-w-5xl mx-auto px-6 py-10">
      <div className="mb-2 flex items-center gap-2 text-sm text-zinc-400">
        <Link href="/cfb" className="hover:text-black transition-colors">CFB Hub</Link>
        <span>/</span>
        <span className="text-zinc-700 font-medium">Off-Season Simulator</span>
      </div>
      <p className="text-xs font-bold tracking-[0.2em] uppercase text-[#65a30d] mb-1">{season} Off-Season · Beta</p>
      <h1 className="text-4xl font-black">College Football Off-Season Simulator</h1>
      <p className="text-zinc-500 mt-1 max-w-2xl">
        Pick a program, manage the roster, work the transfer portal inside your budget, then simulate next season.
      </p>
      <TeamPicker teams={teams} />
    </div>
  )
}

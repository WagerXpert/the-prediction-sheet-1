import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { fetchAllRows } from '@/lib/supabase/paginate'
import { getLiveDataset, getPortal } from '@/lib/offseason/live'
import { topPortalPlayers } from '@/lib/offseason/top-portal'
import { leagueOutlook } from '@/lib/offseason/outlook'
import { buildChart, TEMPLATE, type DepthSlot } from '@/lib/offseason/depth'
import { bigSeason, signChance, wantedLevel, wouldStart } from '@/lib/offseason/portal'
import { withPhotoIds } from '@/lib/offseason/photos'
import { posGroup } from '@/lib/offseason/strength'
import depthCharts from '@/data/offseason/depth.json'
import playerStats from '@/data/offseason/stats.json'
import rumors from '@/data/portal/rumors.json'
import PortalPredictor, { type PortalRow } from './PortalPredictor'

export const metadata: Metadata = { title: 'Portal Predictor' }

export default async function PortalPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?redirectTo=/cfb/portal')

  const [ds, portal] = await Promise.all([getLiveDataset(), getPortal()])
  const charts = depthCharts as Record<string, { slots: DepthSlot[] }>
  const outlook = leagueOutlook(ds, charts)
  const teams = Object.values(ds.teams)
  const teamByName = new Map(teams.map(t => [t.name, t]))

  // Each team's projected lineup, to know where a player would start.
  const rosters = teams.map(t => {
    const players = [...t.roster.filter(p => p.st === 'ret'), ...t.incoming]
    return { t, players, chart: buildChart(charts[t.id]?.slots ?? TEMPLATE, players, null) }
  })
  const lastStarters = new Set(Object.values(charts).flatMap(c => c.slots.filter(s => s.slot !== 'RES' && s.slot !== 'DRAFT').map(s => s.ids[0]?.slice(1))))
  const stats = playerStats.players as unknown as Record<string, { stats: Record<string, Record<string, number>> }>

  // Picks: your own, plus how everyone voted.
  let votes: { user_id: string; player_key: string; team_id: string }[] = []
  let picksReady = true
  try {
    const service = createServiceClient()
    votes = await fetchAllRows((from, to) =>
      service.from('portal_predictions').select('user_id, player_key, team_id').eq('season', ds.season).order('player_key').order('user_id').range(from, to))
  } catch {
    picksReady = false
  }

  const rows: PortalRow[] = topPortalPlayers(portal ?? []).map((e, i) => {
    const origin = teamByName.get(e.origin)
    const [photo] = withPhotoIds([{ id: `x${i}`, n: e.name, pos: e.position ?? '?', grp: posGroup(e.position), cls: 2, r: e.rating!, s: e.stars, v: 0, from: e.origin, kind: 'transfer' }])
    const want = wantedLevel(e.rating!, origin ? outlook[origin.id].power : 45, !!photo.pid && lastStarters.has(photo.pid), bigSeason(photo.pid ? stats[photo.pid]?.stats : undefined))
    const reported = rumors.filter(r => r.player === e.name && r.from === e.origin)
    const dest = e.destination ? teamByName.get(e.destination) : undefined

    // Our own estimate: programs near the level he wants, where he'd play, weighted up if he's been linked there.
    const weights = e.destination ? [] : rosters.filter(x => x.t.name !== e.origin).map(({ t, players, chart }) => {
      const power = outlook[t.id].power
      const near = Math.exp(-(((power - want - 3) / 7) ** 2))
      const linked = reported.some(r => r.team === t.name)
      return { id: t.id, w: signChance(want, power, wouldStart(photo, chart, players), 0) * near * (linked ? 8 : 1) }
    })
    const total = weights.reduce((s, x) => s + x.w, 0) || 1
    const fit = weights.sort((a, b) => b.w - a.w).slice(0, 3).map(x => ({ teamId: x.id, pct: Math.round((x.w / total) * 100) }))

    const mine = votes.filter(v => v.player_key === e.key)
    const counts = new Map<string, number>()
    for (const v of mine) counts.set(v.team_id, (counts.get(v.team_id) ?? 0) + 1)

    return {
      key: e.key, rank: e.rank, qbRank: e.qbRank, player: photo, stars: e.stars,
      signed: e.destination ? { teamId: dest?.id ?? null, name: e.destination } : null,
      pick: mine.find(v => v.user_id === user.id)?.team_id ?? null,
      fans: [...counts].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([teamId, n]) => ({ teamId, pct: Math.round((n / mine.length) * 100) })),
      voters: mine.length,
      fit,
      rumors: reported.map(r => ({ team: r.team, teamId: teamByName.get(r.team)?.id ?? null, pct: r.pct as number | null, source: r.source, url: r.url, date: r.date })),
    }
  })

  return (
    <div className="max-w-4xl mx-auto px-6 py-8">
      <div className="mb-3 flex items-center gap-2 text-sm text-zinc-400">
        <Link href="/cfb" className="hover:text-black transition-colors">CFB Hub</Link>
        <span>/</span>
        <span className="text-zinc-700 font-medium">Portal Predictor</span>
      </div>
      <h1 className="text-3xl font-black">Transfer Portal Predictor</h1>
      <p className="text-zinc-500 mt-1 mb-5">Pick where the top 150 portal players will land. Signings update automatically.</p>
      {!portal && <p className="mb-4 text-sm text-red-600">The portal list couldn&apos;t be loaded. Try again shortly.</p>}
      {!picksReady && <p className="mb-4 text-sm text-red-600">Picks can&apos;t be saved right now.</p>}
      <PortalPredictor
        rows={rows}
        canPick={picksReady}
        teams={teams.map(t => ({ id: t.id, name: t.name, logo: t.logo })).sort((a, b) => a.name.localeCompare(b.name))}
      />
    </div>
  )
}

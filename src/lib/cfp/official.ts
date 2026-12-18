// The real, committee-selected College Football Playoff field.
//
// Once the CFP field is announced, brackets in the app stop being simulated /
// hand-built and use this instead. Seeds 5–12 come from CFBD's first-round
// games (each carries `playoff.homeSeed` / `awaySeed`); the four bye seeds
// (1–4) aren't in any game until the quarterfinals are published, so they're
// filled from the final College Football Playoff Committee ranking — the four
// highest-ranked teams not already in the first round, in ranking order.
// If CFBD later publishes quarterfinal games with seeds, those win.
//
// Returns null until the field is actually known, which is the signal for the
// rest of the app to keep its pre-selection behaviour.

import { createClient } from '@/lib/supabase/server'
import { cfbd, type CfbdGame } from '@/lib/cfbd/client'
import { CURRENT_SEASON } from '@/lib/utils/constants'
import { fetchAllRows } from '@/lib/supabase/paginate'
import type { CFPSeed } from './selection'
import type { CFPRankedTeam } from './rankings'

export interface OfficialCFPField {
  seedings: CFPSeed[]
  rankings: CFPRankedTeam[]
}

interface DbTeam {
  id: string
  name: string
  abbreviation: string | null
  logo_url: string | null
  color: string | null
  conference_id: string | null
  conferences: { name: string; abbreviation: string } | null
}

/** Pure: seed number → CFBD school name, from the CFP games CFBD has published. */
export function seedsFromCfpGames(games: CfbdGame[]): Map<number, string> {
  const bySeed = new Map<number, string>()
  for (const g of games) {
    if (g.playoff?.competition !== 'cfp') continue
    if (g.playoff.homeSeed && g.homeTeam) bySeed.set(g.playoff.homeSeed, g.homeTeam)
    if (g.playoff.awaySeed && g.awayTeam) bySeed.set(g.playoff.awaySeed, g.awayTeam)
  }
  return bySeed
}

/**
 * Pure: complete the 12-team field. `committee` is the final committee ranking
 * (best first); any seed CFBD hasn't published yet is filled from it. Returns
 * schools indexed by seed-1, or null if the field can't be completed.
 */
export function completeField(bySeed: Map<number, string>, committee: string[]): string[] | null {
  if (bySeed.size < 8) return null // first-round games not published yet → field not announced
  const taken = new Set(bySeed.values())
  const spare = committee.filter(s => !taken.has(s))
  const field: string[] = []
  for (let seed = 1; seed <= 12; seed++) {
    const school = bySeed.get(seed) ?? spare.shift()
    if (!school) return null
    field.push(school)
  }
  return new Set(field).size === 12 ? field : null
}

export async function getOfficialCFPField(season = CURRENT_SEASON): Promise<OfficialCFPField | null> {
  try {
    const [postGames, rankingWeeks] = await Promise.all([
      cfbd.games(season, 'postseason', { revalidateSeconds: 900 }),
      cfbd.rankings(season, undefined, 'regular', { revalidateSeconds: 900 }),
    ])

    const bySeed = seedsFromCfpGames(postGames)
    if (bySeed.size < 8) return null

    // Latest committee poll (the one released on selection day).
    const committeeWeeks = rankingWeeks.filter(w => w.polls.some(p => p.poll === 'Playoff Committee Rankings'))
    const latest = committeeWeeks[committeeWeeks.length - 1]
    const committeeRanks = latest?.polls.find(p => p.poll === 'Playoff Committee Rankings')?.ranks ?? []
    const committee = [...committeeRanks].sort((a, b) => a.rank - b.rank)

    const fieldSchools = completeField(bySeed, committee.map(r => r.school))
    if (!fieldSchools) return null

    const supabase = await createClient()
    const [{ data: teamRows }, games] = await Promise.all([
      supabase
        .from('teams')
        .select('id, name, abbreviation, logo_url, color, conference_id, conferences(name, abbreviation)')
        .eq('sport_id', 'cfb'),
      // Paginated — completed regular-season games exceed PostgREST's row cap.
      fetchAllRows<{
        home_team_id: string | null
        away_team_id: string | null
        home_team_points: number | null
        away_team_points: number | null
        conference_game: boolean | null
      }>((from, to) =>
        supabase
          .from('games')
          .select('home_team_id, away_team_id, home_team_points, away_team_points, conference_game')
          .eq('sport_id', 'cfb')
          .eq('season', season)
          .eq('season_type', 'regular')
          .eq('status', 'completed')
          .range(from, to)
      ),
    ])

    const teamByName = new Map<string, DbTeam>()
    for (const t of (teamRows ?? []) as unknown as DbTeam[]) {
      // Prefer the FBS (conference-linked) row if a name is duplicated.
      if (!teamByName.has(t.name) || t.conference_id) teamByName.set(t.name, t)
    }

    const wins = new Map<string, number>(), losses = new Map<string, number>()
    const cWins = new Map<string, number>(), cLosses = new Map<string, number>()
    const bump = (m: Map<string, number>, id: string) => m.set(id, (m.get(id) ?? 0) + 1)
    for (const g of games) {
      if (!g.home_team_id || !g.away_team_id || g.home_team_points == null || g.away_team_points == null) continue
      const homeWon = g.home_team_points > g.away_team_points
      const w = homeWon ? g.home_team_id : g.away_team_id
      const l = homeWon ? g.away_team_id : g.home_team_id
      bump(wins, w); bump(losses, l)
      if (g.conference_game) { bump(cWins, w); bump(cLosses, l) }
    }

    const committeeRankBySchool = new Map(committee.map(r => [r.school, r.rank]))

    const toRanked = (school: string, rank: number): CFPRankedTeam | null => {
      const t = teamByName.get(school)
      if (!t) return null
      return {
        rank,
        team_id: t.id,
        team_name: t.name,
        team_abbr: t.abbreviation,
        team_logo: t.logo_url,
        team_color: t.color,
        conf_id: t.conference_id ?? '',
        conf_name: t.conferences?.name ?? '',
        conf_abbr: t.conferences?.abbreviation ?? '',
        overall_wins: wins.get(t.id) ?? 0,
        overall_losses: losses.get(t.id) ?? 0,
        conf_wins: cWins.get(t.id) ?? 0,
        conf_losses: cLosses.get(t.id) ?? 0,
        is_conf_champ: false,
        is_auto_bid: false,
        is_guaranteed: false,
        cfp_score: 0,
        win_pct: 0,
        sos_pct: 0,
        quality_wins: 0,
      }
    }

    const seedings: CFPSeed[] = []
    for (let i = 0; i < 12; i++) {
      const school = fieldSchools[i]
      const r = toRanked(school, committeeRankBySchool.get(school) ?? i + 1)
      if (!r) {
        console.error(`[cfp/official] team "${school}" not found in teams table — falling back`)
        return null
      }
      seedings.push({
        seed: i + 1,
        team_id: r.team_id,
        team_name: r.team_name,
        team_abbr: r.team_abbr,
        team_logo: r.team_logo,
        team_color: r.team_color,
        conf_name: r.conf_name,
        conf_abbr: r.conf_abbr,
        is_auto_bid: false,
        is_guaranteed: false,
        is_bye: i < 4,
        overall_wins: r.overall_wins,
        overall_losses: r.overall_losses,
        conf_wins: r.conf_wins,
        conf_losses: r.conf_losses,
        cfp_rank: r.rank,
      })
    }

    // Committee top 25 for the "CFP Rankings" tab (skip any school we can't map).
    const rankings = committee
      .slice(0, 25)
      .map(r => toRanked(r.school, r.rank))
      .filter((r): r is CFPRankedTeam => r !== null)

    return { seedings, rankings }
  } catch (err) {
    console.error('[cfp/official] failed to load official CFP field:', err)
    return null
  }
}

/** Same teams in the same seed order? (Ignores record/logo refreshes.) */
export function sameField(a: { seed: number; team_id: string }[], b: { seed: number; team_id: string }[]): boolean {
  if (a.length !== b.length) return false
  const key = (s: { seed: number; team_id: string }) => `${s.seed}:${s.team_id}`
  const bk = new Set(b.map(key))
  return a.every(s => bk.has(key(s)))
}

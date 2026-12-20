import { computeCFPRankings, type TeamGameResult } from '@/lib/cfp/rankings'
import { winProbability } from '@/lib/cfp/simulation'
import { TEAM_RATINGS } from '@/lib/cfp/team-ratings'

// One simulated 2027 season: every FBS game, the 24-team playoff and a grade.
// Fully determined by (seed, user's team rating), so a reload replays the same season.

export interface LeagueTeam { id: string; name: string; abbr: string; logo: string | null; conf: string; strength: number; dark?: boolean }
export interface LeagueGame { home: string; away: string; week: number; neutral?: boolean; projected?: boolean }
export interface Result extends LeagueGame { homeScore: number; awayScore: number }
export interface PlayoffGame { home: string; away: string; homeSeed: number; awaySeed: number; homeScore: number; awayScore: number }
export interface Season {
  weeks: Result[][]           // index 0 = week 1
  seeds: string[]             // playoff field, seed 1 first
  rounds: PlayoffGame[][]     // 5 rounds; games are in bracket order (top to bottom)
  champion: string
  confChamps: string[]
}

export const WEEKS = 14
const POWER_WEIGHT = 0.5 // committee points per power-rating point

// Schools listed under a different name in TEAM_RATINGS.
const RATING_NAMES: Record<string, string> = { 'App State': 'Appalachian State', 'San José State': 'San Jose State', UConn: 'Connecticut', 'UL Monroe': 'Louisiana Monroe', "Hawai'i": 'Hawaii' }

/** The site's power rating for a school. Exact names only: "Missouri State" must not pick up Missouri's. */
export const powerRating = (name: string, fallback: number) => TEAM_RATINGS[RATING_NAMES[name] ?? name] ?? fallback
export const ROUND_NAMES = ['First Round', 'Second Round', 'Quarterfinals', 'Semifinals', 'National Championship']
const POWER = new Set(['SEC', 'Big Ten', 'Big 12', 'ACC'])
// Top-8 seeds in bracket order: left half (1, 8, 4, 5) then right half (2, 7, 3, 6).
const BRACKET = [1, 8, 4, 5, 2, 7, 3, 6]

function rng(seed: string) {
  let a = 0x811c9dc5
  for (let i = 0; i < seed.length; i++) a = Math.imul(a ^ seed.charCodeAt(i), 0x01000193)
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function simulateSeason(seed: string, teams: Record<string, LeagueTeam>, games: LeagueGame[], userId: string, userRating: number): Season {
  const random = rng(seed)
  const rating = (id: string) => (id === userId ? userRating : teams[id]?.strength ?? 45)

  function play(home: string, away: string, neutral: boolean) {
    const diff = rating(home) - rating(away) + (neutral ? 0 : 3)
    const homeWins = random() < winProbability(rating(home), rating(away), neutral)
    const edge = Math.max(0, homeWins ? diff : -diff)
    const loser = [10, 13, 14, 17, 20, 21, 23, 24, 27][Math.floor(random() * 9)]
    const margin = [3, 3, 4, 6, 7, 7, 10, 14][Math.floor(random() * 8)] + Math.round(random() * edge * 0.7)
    return { homeScore: homeWins ? loser + margin : loser, awayScore: homeWins ? loser : loser + margin }
  }

  const weeks: Result[][] = Array.from({ length: WEEKS }, () => [])
  for (const g of games) weeks[g.week - 1].push({ ...g, ...play(g.home, g.away, !!g.neutral) })

  // Same committee model as the full season simulator (record, schedule, quality wins,
  // conference titles), plus the power rating so a proven program beats a lesser one on a similar record.
  const results: Record<string, TeamGameResult[]> = {}
  weeks.flat().forEach((g, i) => {
    const conference = !!teams[g.home] && !!teams[g.away] && teams[g.home].conf === teams[g.away].conf && teams[g.home].conf !== 'FBS Independents'
    for (const [id, opponent_id, won] of [[g.home, g.away, g.homeScore > g.awayScore], [g.away, g.home, g.awayScore > g.homeScore]] as const) {
      if (teams[id]) (results[id] ??= []).push({ game_id: String(i), opponent_id, won, conference_game: conference })
    }
  })
  const committee = computeCFPRankings({
    teams: Object.values(teams).map(t => ({ id: t.id, name: t.name, abbreviation: t.abbr, logo_url: t.logo, color: null, conference_id: t.conf, conference_name: t.conf, conference_abbr: t.conf })),
    results,
  })
  const score = new Map(committee.map(t => [t.team_id, t.cfp_score + (rating(t.team_id) - 70) * POWER_WEIGHT]))
  const ranked = committee.map(t => t.team_id).sort((a, b) => score.get(b)! - score.get(a)!)
  const champs = new Map(committee.filter(t => t.is_conf_champ && t.conf_name !== 'FBS Independents').map(t => [t.conf_name, t.team_id]))

  // Automatic bids: the four power champions and the top Group of 6 team. The other 19 are at-large.
  const auto = [...champs].filter(([conf]) => POWER.has(conf)).map(([, id]) => id)
  const g6 = ranked.find(id => !POWER.has(teams[id].conf) && teams[id].conf !== 'FBS Independents')
  if (g6) auto.push(g6)
  const field = new Set(auto)
  for (const id of ranked) { if (field.size >= 24) break; field.add(id) }
  const seeds = ranked.filter(id => field.has(id))

  const match = (a: number, b: number, neutral: boolean): PlayoffGame => {
    const [hi, lo] = a < b ? [a, b] : [b, a]
    return { home: seeds[hi - 1], away: seeds[lo - 1], homeSeed: hi, awaySeed: lo, ...play(seeds[hi - 1], seeds[lo - 1], neutral) }
  }
  const winner = (g: PlayoffGame) => (g.homeScore > g.awayScore ? g.homeSeed : g.awaySeed)

  // Fixed bracket, no reseeding. First two rounds on campus, then neutral sites.
  const first = BRACKET.map(s => match(17 - s, 16 + s, false))
  const rounds = [first, BRACKET.map((s, i) => match(s, winner(first[i]), false))]
  while (rounds[rounds.length - 1].length > 1) {
    const prev = rounds[rounds.length - 1]
    rounds.push(Array.from({ length: prev.length / 2 }, (_, i) => match(winner(prev[i * 2]), winner(prev[i * 2 + 1]), true)))
  }
  const final = rounds[4][0]
  return { weeks, seeds, rounds, champion: seeds[winner(final) - 1], confChamps: [...champs.values()] }
}

export interface Summary {
  wins: number; losses: number; confWins: number; confLosses: number
  seed: number | null; playoffWins: number; champion: boolean; wonConf: boolean
  pointsFor: number; pointsAgainst: number
  bestWin: string | null; worstLoss: string | null
  grade: 'A' | 'B' | 'C' | 'D' | 'F'; standard: string; verdict: string
}

const GRADES = ['F', 'D', 'C', 'B', 'A'] as const

export function summarize(season: Season, teams: Record<string, LeagueTeam>, userId: string, last: [number, number] | undefined): Summary {
  let wins = 0, losses = 0, confWins = 0, confLosses = 0, pointsFor = 0, pointsAgainst = 0, playoffWins = 0
  let best: string | null = null, worst: string | null = null
  const me = teams[userId]
  const str = (id: string) => teams[id]?.strength ?? 45

  const tally = (g: { home: string; away: string; homeScore: number; awayScore: number }, playoff: boolean) => {
    if (g.home !== userId && g.away !== userId) return
    const home = g.home === userId
    const mine = home ? g.homeScore : g.awayScore, theirs = home ? g.awayScore : g.homeScore
    const opp = home ? g.away : g.home
    pointsFor += mine; pointsAgainst += theirs
    if (mine > theirs) {
      wins++
      if (playoff) playoffWins++
      if (!best || str(opp) > str(best)) best = opp
    } else {
      losses++
      if (!worst || str(opp) < str(worst)) worst = opp
    }
    if (!playoff && teams[opp]?.conf === me.conf && me.conf !== 'FBS Independents') { if (mine > theirs) confWins++; else confLosses++ }
  }
  season.weeks.flat().forEach(g => tally(g, false))
  season.rounds.flat().forEach(g => tally(g, true))

  const seedIndex = season.seeds.indexOf(userId)
  const seed = seedIndex < 0 ? null : seedIndex + 1
  const champion = season.champion === userId
  const playoff = seed !== null
  // Rounds survived: a bye counts as getting through the first round.
  const reached = !playoff ? 0 : (seed <= 8 ? 2 : 1) + playoffWins

  // What this program is expected to do, from where its roster ranks before any moves.
  const rank = Object.values(teams).filter(t => t.strength > me.strength).length + 1
  let level: number, standard: string
  if (rank <= 12) {
    standard = 'National title contender: reach the quarterfinals or better.'
    level = reached >= 3 ? 4 : reached === 2 ? 3 : playoff || wins >= 10 ? 2 : wins >= 8 ? 1 : 0
  } else if (rank <= 35) {
    standard = 'Playoff hopeful: make the playoff and win a game.'
    level = playoffWins > 0 ? 4 : playoff || wins >= 10 ? 3 : wins >= 8 ? 2 : wins >= 6 ? 1 : 0
  } else if (rank <= 80) {
    standard = 'Solid program: a 10-win season or a playoff spot is outstanding.'
    level = playoff || wins >= 10 ? 4 : wins >= 8 ? 3 : wins >= 6 ? 2 : wins >= 4 ? 1 : 0
  } else {
    standard = 'Building program: a winning season is a good year.'
    level = playoff || wins >= 9 ? 4 : wins >= 7 ? 3 : wins >= 5 ? 2 : wins >= 3 ? 1 : 0
  }

  // Then compare with last season.
  const change = last ? wins - last[0] : 0
  if (change >= 2) level++
  if (change <= -3) level--
  level = champion ? 4 : Math.max(0, Math.min(4, level))
  const verdict = champion ? 'National champions. It does not get better than this.'
    : [`A season to forget.`, 'Well short of the standard.', 'An average year for this program.', 'A good season.', 'An outstanding season.'][level]

  return {
    wins, losses, confWins, confLosses, seed, playoffWins, champion, wonConf: season.confChamps.includes(userId),
    pointsFor, pointsAgainst, bestWin: best, worstLoss: worst, grade: GRADES[level], standard, verdict,
  }
}

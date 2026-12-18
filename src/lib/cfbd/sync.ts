import { createServiceClient } from '@/lib/supabase/server'
import { cfbd } from './client'
import { CURRENT_SEASON, GAME_STATUS, POSTSEASON_WEEK } from '@/lib/utils/constants'
import { fetchAllRows } from '@/lib/supabase/paginate'

// Week 0  = games before week1Start  (early-kickoff Saturday, e.g. 8/29)
// Week 1  = week1Start through the day before week2Start (Tue 9/1 – Sun 9/6)
// Week 2+ = Monday-boundary 7-day windows starting at week2Start
const CFB_WEEK_CONFIG: Record<number, { week1Start: string; week2Start: string }> = {
  2026: { week1Start: '2026-09-01', week2Start: '2026-09-07' },
}

function cfbWeekFromDate(dateStr: string | null, apiWeek: number, season: number): number {
  const cfg = CFB_WEEK_CONFIG[season]
  if (!cfg || !dateStr) return apiWeek
  const gameDate = dateStr.slice(0, 10) // YYYY-MM-DD
  if (gameDate < cfg.week1Start) return 0
  if (gameDate < cfg.week2Start) return 1
  const msPerDay = 1000 * 60 * 60 * 24
  const days = Math.floor(
    (new Date(gameDate).getTime() - new Date(cfg.week2Start).getTime()) / msPerDay
  )
  return Math.floor(days / 7) + 2
}

export type SyncResult =
  | { ok: true; records: number; elapsed_ms: number; detail?: string }
  | { ok: false; error: string }

// ---------------------------------------------------------------------------
// Sync: FBS conferences + teams
// ---------------------------------------------------------------------------

export async function syncTeams(season = CURRENT_SEASON): Promise<SyncResult> {
  const t0 = Date.now()
  const db = createServiceClient()

  try {
    // Ensure sport row exists
    await db.from('sports').upsert(
      { id: 'cfb', name: 'College Football', abbreviation: 'CFB', is_active: true },
      { onConflict: 'id' }
    )

    const [cfbdConfs, cfbdTeams] = await Promise.all([
      cfbd.conferences(),
      cfbd.teams(season),
    ])

    const fbsTeams = cfbdTeams.filter(t => t.classification === 'fbs')
    const fbsConfNames = new Set(fbsTeams.map(t => t.conference).filter(Boolean) as string[])
    const relevantConfs = cfbdConfs.filter(c => fbsConfNames.has(c.name))

    // ---- Conferences -------------------------------------------------------
    const { data: existingConfs } = await db
      .from('conferences')
      .select('id, external_id, name')
      .eq('sport_id', 'cfb')

    const confByExtId = new Map(
      existingConfs?.filter(c => c.external_id).map(c => [c.external_id!, c.id]) ?? []
    )
    // Also index by name so we can merge with existing seed rows instead of inserting duplicates
    const confByName = new Map(
      existingConfs?.map(c => [c.name, c.id]) ?? []
    )

    for (const c of relevantConfs) {
      const extId = String(c.id)
      const row = {
        sport_id: 'cfb',
        external_id: extId,
        name: c.name,
        abbreviation: c.abbreviation || c.short_name || c.name.slice(0, 12),
      }
      if (confByExtId.has(extId)) {
        // Already linked by CFBD numeric id — just update
        await db.from('conferences').update(row).eq('id', confByExtId.get(extId)!)
      } else if (confByName.has(c.name)) {
        // A seed row with the same name exists — update it and claim the CFBD id (no new row)
        const existingId = confByName.get(c.name)!
        await db.from('conferences').update({ ...row, external_id: extId }).eq('id', existingId)
        confByExtId.set(extId, existingId)
      } else {
        const { data } = await db.from('conferences').insert(row).select('id, external_id').single()
        if (data) confByExtId.set(extId, data.id)
      }
    }

    // Refresh name → id map after upserts
    const { data: allConfs } = await db
      .from('conferences')
      .select('id, name')
      .eq('sport_id', 'cfb')
    const confByNameFinal = new Map(allConfs?.map(c => [c.name, c.id]) ?? [])

    // ---- Teams -------------------------------------------------------------
    const { data: existingTeams } = await db
      .from('teams')
      .select('id, external_id, name')
      .eq('sport_id', 'cfb')

    const teamByExtId = new Map(
      existingTeams?.filter(t => t.external_id).map(t => [t.external_id!, t.id]) ?? []
    )
    // Index by name to merge with seed rows instead of inserting duplicates
    const teamByName = new Map(
      existingTeams?.map(t => [t.name, t.id]) ?? []
    )

    const toInsert: any[] = []
    const toUpdate: { id: string; row: object }[] = []

    for (const t of fbsTeams) {
      const extId = String(t.id)
      const row = {
        sport_id: 'cfb',
        external_id: extId,
        conference_id: t.conference ? confByNameFinal.get(t.conference) ?? null : null,
        name: t.school,
        abbreviation: t.abbreviation,
        mascot: t.mascot,
        logo_url: t.logos?.[0] ?? null,
        color: t.color,
        alt_color: t.alt_color,
      }
      if (teamByExtId.has(extId)) {
        toUpdate.push({ id: teamByExtId.get(extId)!, row })
      } else if (teamByName.has(t.school)) {
        // Seed team with same name — update it with CFBD data (no new row)
        toUpdate.push({ id: teamByName.get(t.school)!, row: { ...row, external_id: extId } })
        teamByExtId.set(extId, teamByName.get(t.school)!)
      } else {
        toInsert.push(row as any)
      }
    }

    if (toInsert.length) {
      const { error } = await db.from('teams').insert(toInsert as any)
      if (error) throw error
    }
    for (const { id, row } of toUpdate) {
      await db.from('teams').update(row).eq('id', id)
    }

    const records = fbsTeams.length
    await db.from('sync_log').insert({
      sport_id: 'cfb',
      sync_type: 'teams',
      season,
      week: null,
      status: 'success',
      records_affected: records,
      error_message: null,
    })

    return { ok: true, records, elapsed_ms: Date.now() - t0 }
  } catch (err: any) {
    const error = String(err?.message ?? err)
    await db.from('sync_log').insert({
      sport_id: 'cfb',
      sync_type: 'teams',
      season,
      week: null,
      status: 'error',
      records_affected: null,
      error_message: error,
    })
    return { ok: false, error }
  }
}

// ---------------------------------------------------------------------------
// Sync: full season schedule (regular + postseason)
// ---------------------------------------------------------------------------

export async function syncSchedule(season = CURRENT_SEASON): Promise<SyncResult> {
  const t0 = Date.now()
  const db = createServiceClient()

  try {
    const [regularGames, postGames] = await Promise.all([
      cfbd.games(season, 'regular'),
      cfbd.games(season, 'postseason'),
    ])
    const allGames = [...regularGames, ...postGames]

    // Build team name → id map
    const { data: teams } = await db
      .from('teams')
      .select('id, name, external_id')
      .eq('sport_id', 'cfb')
    const teamByName = new Map(teams?.map(t => [t.name, t.id]) ?? [])
    const teamByExtId_sched = new Map(
      teams?.filter(t => t.external_id).map(t => [t.external_id!, t.id]) ?? []
    )

    // Create stub records for FCS opponents not already in the DB
    const scheduledSchools = new Set([
      ...allGames.map(g => g.homeTeam),
      ...allGames.map(g => g.awayTeam),
    ])
    const missingSchools = [...scheduledSchools].filter(name => name && !teamByName.has(name))

    if (missingSchools.length > 0) {
      const cfbdAllTeams = await cfbd.teams(season)
      const cfbdBySchool = new Map(cfbdAllTeams.map(t => [t.school, t]))

      for (const school of missingSchools) {
        const t = cfbdBySchool.get(school)
        const extId = t ? String(t.id) : null

        // Skip if we already have a team with this external_id (e.g. from a prior sync)
        if (extId && teamByExtId_sched.has(extId)) {
          teamByName.set(school, teamByExtId_sched.get(extId)!)
          continue
        }

        const row = {
          sport_id: 'cfb',
          external_id: extId,
          conference_id: null as string | null,
          name: school,
          abbreviation: t?.abbreviation ?? null,
          mascot: t?.mascot ?? null,
          logo_url: t?.logos?.[0] ?? null,
          color: t?.color ?? null,
          alt_color: t?.alt_color ?? null,
        }

        if (extId) {
          const { data } = await db
            .from('teams')
            .upsert(row, { onConflict: 'sport_id,external_id' })
            .select('id, name')
            .single()
          if (data) teamByName.set(data.name, data.id)
        } else {
          const { data } = await db
            .from('teams')
            .insert(row)
            .select('id, name')
            .maybeSingle()
          if (data) teamByName.set(data.name, data.id)
        }
      }
    }

    // Build existing external_id → game id map. Paginated — a season has more
    // rows than PostgREST's default max-rows-per-request, so a plain `.select()`
    // here would silently see only the first page and treat already-synced
    // games outside it as new, causing duplicate-key insert failures.
    const existingGames = await fetchAllRows<{ id: string; external_id: number | null }>(
      (from, to) =>
        db
          .from('games')
          .select('id, external_id')
          .eq('sport_id', 'cfb')
          .eq('season', season)
          .range(from, to)
    )
    const gameByExtId = new Map(
      existingGames.filter(g => g.external_id != null).map(g => [String(g.external_id!), g.id])
    )

    const toInsert: object[] = []
    const toUpdate: { id: string; row: object }[] = []

    for (const g of allGames) {
      const extId = String(g.id)
      const row = {
        sport_id: 'cfb',
        external_id: g.id,
        season: g.season,
        season_type: g.seasonType ?? 'regular',
        // Every bowl + CFP game goes in one postseason "CFP Week" — CFBD calls
        // them all week 1, which would collide with regular-season Week 1.
        week: g.seasonType === 'regular'
          ? cfbWeekFromDate(g.startDate, g.week, g.season)
          : POSTSEASON_WEEK,
        game_date: g.startDate,
        home_team_id: teamByName.get(g.homeTeam) ?? null,
        away_team_id: teamByName.get(g.awayTeam) ?? null,
        home_team_points: g.homePoints,
        away_team_points: g.awayPoints,
        status: g.completed ? GAME_STATUS.COMPLETED : GAME_STATUS.SCHEDULED,
        neutral_site: g.neutralSite ?? false,
        conference_game: g.conferenceGame ?? false,
        notes: g.notes,
      }
      if (gameByExtId.has(extId)) {
        toUpdate.push({ id: gameByExtId.get(extId)!, row })
      } else {
        toInsert.push(row)
      }
    }

    if (toInsert.length) {
      const { error } = await db.from('games').insert(toInsert as any)
      if (error) throw error
    }
    for (const { id, row } of toUpdate) {
      await db.from('games').update(row).eq('id', id)
    }

    const records = allGames.length
    await db.from('sync_log').insert({
      sport_id: 'cfb',
      sync_type: 'schedule',
      season,
      week: null,
      status: 'success',
      records_affected: records,
      error_message: null,
    })

    return { ok: true, records, elapsed_ms: Date.now() - t0 }
  } catch (err: any) {
    const error = String(err?.message ?? err)
    await db.from('sync_log').insert({
      sport_id: 'cfb',
      sync_type: 'schedule',
      season,
      week: null,
      status: 'error',
      records_affected: null,
      error_message: error,
    })
    return { ok: false, error }
  }
}

// ---------------------------------------------------------------------------
// Sync: game results for a specific week (or full season) + grade predictions
// ---------------------------------------------------------------------------

/**
 * Lowest week (this season) that still has an unfinished pickable game — the
 * week an hourly sync actually needs to check, instead of re-scanning/re-grading
 * the whole season every run. Same "open week" definition used for pick
 * reminders: only games between two FBS teams count, so a non-FBS game that
 * slipped into the schedule sync (CFBD's /games endpoint isn't classification-
 * filtered) and never gets marked completed can't stall the sync forever.
 */
export async function getCurrentSyncWeek(db: ReturnType<typeof createServiceClient>, season = CURRENT_SEASON): Promise<number | null> {
  type Row = {
    week: number
    home_team: { conference_id: string | null } | null
    away_team: { conference_id: string | null } | null
  }

  // Paginated — a season can have more incomplete rows than PostgREST's
  // default max-rows-per-request, so a plain `.select()` here would only see
  // the first page and could miss earlier, still-incomplete weeks entirely.
  const data = await fetchAllRows<Row>((from, to) =>
    db
      .from('games')
      .select(
        `week,
         home_team:teams!games_home_team_id_fkey(conference_id),
         away_team:teams!games_away_team_id_fkey(conference_id)`
      )
      .eq('sport_id', 'cfb')
      .eq('season', season)
      .not('week', 'is', null)
      .neq('status', GAME_STATUS.COMPLETED)
      .order('week')
      .range(from, to) as unknown as PromiseLike<{ data: Row[] | null; error: unknown }>
  )

  if (!data.length) return null

  const syncWeek = data.find(
    (g) => g.home_team?.conference_id != null && g.away_team?.conference_id != null
  )

  return syncWeek?.week ?? null
}

export async function syncResults(season = CURRENT_SEASON, week?: number): Promise<SyncResult> {
  const t0 = Date.now()
  const db = createServiceClient()

  try {
    // Fetch completed games from CFBD
    const cfbdGames = week === POSTSEASON_WEEK
      ? await cfbd.games(season, 'postseason')
      : week
      ? await cfbd.weekGames(season, week)
      : [
          ...(await cfbd.games(season, 'regular')),
          ...(await cfbd.games(season, 'postseason')),
        ]

    const completedGames = cfbdGames.filter(g => g.completed)

    // Update our games table with scores + completed status. Paginated — a
    // season has more game rows than PostgREST's default max-rows-per-request,
    // so a plain `.select()` here would silently only see the first page and
    // permanently miss updating any completed game outside it.
    const ourGames = await fetchAllRows<{ id: string; external_id: number | null }>(
      (from, to) =>
        db
          .from('games')
          .select('id, external_id')
          .eq('sport_id', 'cfb')
          .eq('season', season)
          .range(from, to)
    )

    const gameByExtId = new Map(
      ourGames.filter(g => g.external_id != null).map(g => [String(g.external_id!), g.id])
    )

    const gamesToUpdate = completedGames
      .map(g => ({ ourId: gameByExtId.get(String(g.id)), g }))
      .filter(x => x.ourId != null) as { ourId: string; g: typeof completedGames[number] }[]

    await Promise.all(
      gamesToUpdate.map(({ ourId, g }) =>
        db.from('games').update({
          home_team_points: g.homePoints,
          away_team_points: g.awayPoints,
          status: GAME_STATUS.COMPLETED,
        }).eq('id', ourId)
      )
    )
    const updatedGames = gamesToUpdate.length

    // Grade game pick predictions
    await gradeGamePicks(db, season, week)

    // Record + standings grading is cheap (parallelized, season-wide but
    // small row counts) — run it every sync so those stay live too.
    await gradePredictionRecords(db, season)
    await gradePredictionStandings(db, season)

    const syncType = week ? `results_week_${week}` : 'results_season'
    await db.from('sync_log').insert({
      sport_id: 'cfb',
      sync_type: syncType,
      season,
      week: week ?? null,
      status: 'success',
      records_affected: updatedGames,
      error_message: null,
    })

    return {
      ok: true,
      records: updatedGames,
      elapsed_ms: Date.now() - t0,
      detail: `Updated ${updatedGames} games`,
    }
  } catch (err: any) {
    const error = String(err?.message ?? err)
    await db.from('sync_log').insert({
      sport_id: 'cfb',
      sync_type: week ? `results_week_${week}` : 'results_season',
      season,
      week: week ?? null,
      status: 'error',
      records_affected: null,
      error_message: error,
    })
    return { ok: false, error }
  }
}

// ---------------------------------------------------------------------------
// Grading helpers
// ---------------------------------------------------------------------------

async function gradeGamePicks(db: ReturnType<typeof createServiceClient>, season: number, week?: number) {
  // Fetch completed games with scores. Paginated — as the season progresses
  // this can exceed PostgREST's default max-rows-per-request, which would
  // otherwise silently drop later games from grading.
  const games = await fetchAllRows<{
    id: string
    home_team_id: string | null
    away_team_id: string | null
    home_team_points: number | null
    away_team_points: number | null
  }>((from, to) => {
    let query = db
      .from('games')
      .select('id, home_team_id, away_team_id, home_team_points, away_team_points')
      .eq('sport_id', 'cfb')
      .eq('season', season)
      .eq('status', GAME_STATUS.COMPLETED)
    if (week) query = query.eq('week', week)
    return query.range(from, to)
  })
  if (!games.length) return

  await Promise.all(games.map(async game => {
    if (game.home_team_points === null || game.away_team_points === null) return
    const winnerId =
      game.home_team_points > game.away_team_points ? game.home_team_id : game.away_team_id

    // Find all picks for this game
    const { data: picks } = await db
      .from('predictions_game')
      .select('id, picked_team_id')
      .eq('game_id', game.id)

    if (!picks?.length) return

    await Promise.all(picks.map(pick => {
      const isCorrect = pick.picked_team_id === winnerId
      return db.from('predictions_game').update({
        is_correct: isCorrect,
        points_awarded: isCorrect ? 1 : 0,
      }).eq('id', pick.id)
    }))
  }))
}

async function gradePredictionRecords(db: ReturnType<typeof createServiceClient>, season: number) {
  // Paginated — a full season of completed games can exceed PostgREST's
  // default max-rows-per-request, which would otherwise silently undercount
  // some teams' actual wins/losses.
  const games = await fetchAllRows<{
    home_team_id: string | null
    away_team_id: string | null
    home_team_points: number | null
    away_team_points: number | null
  }>((from, to) =>
    db
      .from('games')
      .select('home_team_id, away_team_id, home_team_points, away_team_points')
      .eq('sport_id', 'cfb')
      .eq('season', season)
      .eq('season_type', 'regular')
      .eq('status', GAME_STATUS.COMPLETED)
      .range(from, to)
  )

  if (!games.length) return

  // Tally wins per team
  const wins: Record<string, number> = {}
  const losses: Record<string, number> = {}

  for (const g of games) {
    if (!g.home_team_id || !g.away_team_id || g.home_team_points === null || g.away_team_points === null) continue
    const homeWon = g.home_team_points > g.away_team_points
    const winnerId = homeWon ? g.home_team_id : g.away_team_id
    const loserId = homeWon ? g.away_team_id : g.home_team_id
    wins[winnerId] = (wins[winnerId] ?? 0) + 1
    losses[loserId] = (losses[loserId] ?? 0) + 1
  }

  const { data: preds } = await db
    .from('predictions_record')
    .select('id, team_id, predicted_wins')

  if (!preds?.length) return

  await Promise.all(preds.map(pred => {
    const actualWins = wins[pred.team_id] ?? 0
    const actualLosses = losses[pred.team_id] ?? 0
    const diff = Math.abs(pred.predicted_wins - actualWins)
    // Scoring: exact = 3pts, off by 1 = 1pt, else 0
    const points = diff === 0 ? 3 : diff === 1 ? 1 : 0
    return db.from('predictions_record').update({
      actual_wins: actualWins,
      actual_losses: actualLosses,
      is_correct: diff === 0,
      points_awarded: points,
    }).eq('id', pred.id)
  }))
}

async function gradePredictionStandings(db: ReturnType<typeof createServiceClient>, season: number) {
  // Count conference wins per team for the season. Paginated — see the note
  // in gradePredictionRecords above.
  const games = await fetchAllRows<{
    home_team_id: string | null
    away_team_id: string | null
    home_team_points: number | null
    away_team_points: number | null
    conference_game: boolean | null
  }>((from, to) =>
    db
      .from('games')
      .select('home_team_id, away_team_id, home_team_points, away_team_points, conference_game')
      .eq('sport_id', 'cfb')
      .eq('season', season)
      .eq('season_type', 'regular')
      .eq('status', GAME_STATUS.COMPLETED)
      .eq('conference_game', true)
      .range(from, to)
  )

  if (!games.length) return

  const confWins: Record<string, number> = {}
  for (const g of games) {
    if (!g.home_team_id || !g.away_team_id || g.home_team_points === null || g.away_team_points === null) continue
    const homeWon = g.home_team_points > g.away_team_points
    const winnerId = homeWon ? g.home_team_id : g.away_team_id
    confWins[winnerId] = (confWins[winnerId] ?? 0) + 1
  }

  // Get all conferences and their teams
  const { data: confs } = await db
    .from('conferences')
    .select('id, teams(id)')
    .eq('sport_id', 'cfb')

  if (!confs?.length) return

  // Calculate actual rank within each conference (1 = most conf wins)
  const actualRankByTeam: Record<string, number> = {}
  for (const conf of confs) {
    const teams = (conf.teams ?? []) as { id: string }[]
    const ranked = [...teams].sort(
      (a, b) => (confWins[b.id] ?? 0) - (confWins[a.id] ?? 0)
    )
    ranked.forEach((t, idx) => {
      actualRankByTeam[t.id] = idx + 1
    })
  }

  const { data: preds } = await db
    .from('predictions_standings')
    .select('id, team_id, predicted_rank')

  if (!preds?.length) return

  await Promise.all(preds.map(pred => {
    const actualRank = actualRankByTeam[pred.team_id] ?? null
    if (actualRank === null) return null
    const diff = Math.abs(pred.predicted_rank - actualRank)
    // Scoring: exact = 3pts, off by 1 = 1pt, else 0
    const points = diff === 0 ? 3 : diff === 1 ? 1 : 0
    return db.from('predictions_standings').update({
      actual_rank: actualRank,
      points_awarded: points,
    }).eq('id', pred.id)
  }))
}

// ---------------------------------------------------------------------------
// Sync: AP Top 25 rankings → rankings table
// ---------------------------------------------------------------------------

export async function syncRankings(season = CURRENT_SEASON, week?: number): Promise<SyncResult> {
  const t0 = Date.now()
  const db = createServiceClient()

  try {
    // Try the requested season first; fall back to previous season when preseason polls aren't out yet
    let weekData = await cfbd.rankings(season, week)
    const usingFallback = !weekData.length
    if (usingFallback) {
      weekData = await cfbd.rankings(season - 1)
    }
    if (!weekData.length) {
      return { ok: true, records: 0, elapsed_ms: Date.now() - t0, detail: 'No ranking data available from CFBD' }
    }

    // Most recent week in the response
    const latest = weekData[weekData.length - 1]
    const apPoll = latest.polls.find(p => p.poll === 'AP Top 25')
    if (!apPoll) {
      return { ok: true, records: 0, elapsed_ms: Date.now() - t0, detail: 'AP Top 25 not found in response' }
    }

    // When falling back to prior season, store as current season week 0 (preseason placeholder)
    const storeSeason = season
    const storeWeek = usingFallback ? 0 : latest.week

    // Build team name → DB id map
    const { data: teams } = await db.from('teams').select('id, name').eq('sport_id', 'cfb')
    const teamByName = new Map(teams?.map(t => [t.name, t.id]) ?? [])

    const rows = apPoll.ranks.map(r => ({
      sport_id: 'cfb',
      season: storeSeason,
      week: storeWeek,
      poll: 'AP Top 25',
      rank: r.rank,
      team_id: teamByName.get(r.school) ?? null,
      team_name: r.school,
      first_place_votes: r.firstPlaceVotes ?? null,
      points: r.points ?? null,
    }))

    await (db as any).from('rankings')
      .delete()
      .eq('sport_id', 'cfb')
      .eq('season', storeSeason)
      .eq('week', storeWeek)
      .eq('poll', 'AP Top 25')

    const { error } = await (db as any).from('rankings').insert(rows)
    if (error) throw error

    const detail = usingFallback
      ? `Used ${season - 1} final rankings as preseason placeholder (${season} poll not yet released)`
      : undefined

    return { ok: true, records: rows.length, elapsed_ms: Date.now() - t0, detail }
  } catch (err: any) {
    return { ok: false, error: String(err?.message ?? err) }
  }
}

'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import SeasonReport from '@/components/cfb/SeasonReport'
import type { Moves, Report } from '@/lib/offseason/report'
import { saveSeasonAction } from '@/lib/offseason/save-actions'
import { simulateSeason, summarize, ROUND_NAMES, WEEKS, type LeagueGame, type LeagueTeam, type PlayoffGame } from '@/lib/offseason/season'

export interface League { teams: Record<string, LeagueTeam>; games: LeagueGame[]; records: Record<string, [number, number]> }
// step = weeks + playoff rounds revealed; completed/savedId record the end-of-season choice
export interface SeasonState { seed: string; rating: number; step: number; completed?: boolean; savedId?: string }

const SPEEDS = [0.1, 0.25, 0.5, 1, 2, 4, 8]
const TOTAL = WEEKS + ROUND_NAMES.length

// White edge so black and very dark logos show up on the dark panels.
const OUTLINE = ['1px 0', '-1px 0', '0 1px', '0 -1px'].map(o => `drop-shadow(${o} 0 white)`).join(' ')

function Logo({ t, size = 'h-8 w-8' }: { t?: LeagueTeam; size?: string }) {
  return t?.logo
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={t.logo} alt="" className={`${size} object-contain shrink-0`} style={t.dark ? { filter: OUTLINE } : undefined} />
    : <span className={`${size} shrink-0 rounded-full bg-white/10`} />
}

export default function SeasonSim({ league, teamId, season, rating, state, canStart, moves, onChange }: {
  league: League
  teamId: string
  season: number
  rating: number
  state: SeasonState | null
  canStart: boolean
  moves: Moves
  onChange: (s: SeasonState) => void
}) {
  const { teams } = league
  const me = teams[teamId]
  const [speed, setSpeed] = useState(3) // index into SPEEDS
  const [target, setTarget] = useState(0) // autoplay until this many steps are revealed

  const sim = useMemo(
    () => (state ? simulateSeason(state.seed, teams, league.games, teamId, state.rating) : null),
    [state?.seed, state?.rating, teams, league.games, teamId] // eslint-disable-line react-hooks/exhaustive-deps
  )
  const step = state?.step ?? 0
  const playing = target > step
  const bracket = useRef<HTMLDivElement>(null)

  // Bring the bracket into view when the regular season ends.
  useEffect(() => {
    if (step === WEEKS) bracket.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [step])

  useEffect(() => {
    if (!state || target <= state.step) return
    const timer = setTimeout(() => onChange({ ...state, step: state.step + 1 }), 1100 / SPEEDS[speed])
    return () => clearTimeout(timer)
  }, [state, target, speed, onChange])

  // The first press locks in the season; there is no re-roll.
  function playTo(n: number) {
    if (!state) {
      if (!canStart) return
      onChange({ seed: `${teamId}-${Date.now()}-${Math.random()}`, rating, step: 0 })
    }
    setTarget(n)
  }

  const schedule = Array.from({ length: WEEKS }, (_, i) => league.games.find(g => g.week === i + 1 && (g.home === teamId || g.away === teamId)))
  const results = schedule.map((g, i) => (g && i < step ? sim!.weeks[i].find(r => r.home === g.home && r.away === g.away) : undefined))
  const playoffShown = Math.max(0, step - WEEKS)
  const myGames = [
    ...results.filter(r => r !== undefined),
    ...(sim?.rounds.slice(0, playoffShown).flat().filter(g => g.home === teamId || g.away === teamId) ?? []),
  ]
  const wins = myGames.filter(g => (g.home === teamId) === (g.homeScore > g.awayScore)).length
  const summary = sim && step >= TOTAL ? summarize(sim, teams, teamId, league.records[teamId]) : null
  const seed = sim ? sim.seeds.indexOf(teamId) + 1 : 0

  const [asking, setAsking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')

  function report(): Report {
    const s = summary!
    const name = (id: string | null) => (id ? teams[id]?.name ?? id : '—')
    const line = (g: { home: string; away: string; homeScore: number; awayScore: number }, label: string) => {
      const home = g.home === teamId
      return { label, opp: name(home ? g.away : g.home), at: !home, us: home ? g.homeScore : g.awayScore, them: home ? g.awayScore : g.homeScore }
    }
    const games = s.wins + s.losses
    return {
      version: 1, teamId, teamName: me.name, season, grade: s.grade, verdict: s.verdict, standard: s.standard,
      record: `${s.wins}-${s.losses}`,
      lastRecord: league.records[teamId]?.join('-') ?? '—',
      conference: me.conf === 'FBS Independents' ? '—' : `${s.confWins}-${s.confLosses}${s.wonConf ? ' · Champs' : ''}`,
      playoff: s.champion ? 'National champions' : !s.seed ? 'Missed' : `No. ${s.seed} seed · ${s.playoffWins} win${s.playoffWins === 1 ? '' : 's'}`,
      ppg: (s.pointsFor / games).toFixed(1), papg: (s.pointsAgainst / games).toFixed(1),
      bestWin: name(s.bestWin), worstLoss: name(s.worstLoss), champion: teams[sim!.champion].name,
      ...moves,
      games: [
        ...results.flatMap((r, i) => (r ? [line(r, `Week ${i + 1}`)] : [])),
        ...sim!.rounds.flatMap((round, i) => round.filter(g => g.home === teamId || g.away === teamId).map(g => line(g, ROUND_NAMES[i]))),
      ],
    }
  }

  async function save() {
    setSaving(true)
    setSaveError('')
    const res = await saveSeasonAction(report()).catch(() => ({ error: 'Saving failed. Check your connection.' }))
    setSaving(false)
    if ('error' in res) return setSaveError(res.error)
    onChange({ ...state!, completed: true, savedId: res.id })
    setAsking(false)
  }

  const action = step < WEEKS
    ? { label: 'Sim regular season', to: WEEKS }
    : step < TOTAL ? { label: `Sim ${ROUND_NAMES[playoffShown]}`, to: step + 1 } : null

  function game(g: PlayoffGame | undefined, round: number, key: number) {
    if (!g) return <div key={key} className="rounded-lg border border-dashed border-white/15 h-[52px] flex items-center justify-center text-[10px] text-white/30 uppercase">Up next</div>
    const done = round < playoffShown
    const line = (id: string, s: number, score: number, other: number) => (
      <div className={`flex items-center gap-1 px-1 h-[26px] ${id === teamId ? 'bg-[#84cc16]/25' : ''} ${done && score < other ? 'opacity-40' : ''}`}>
        <span className="w-3 text-[9px] text-white/40">{s}</span>
        <Logo t={teams[id]} size="h-3.5 w-3.5" />
        <span className="flex-1 min-w-0 text-[10px] font-bold whitespace-nowrap overflow-hidden">{teams[id].abbr}</span>
        <span className="text-[11px] font-black tabular-nums">{done ? score : '—'}</span>
      </div>
    )
    return (
      <div key={key} className="rounded-lg border border-white/20 overflow-hidden bg-white/5">
        {line(g.home, g.homeSeed, g.homeScore, g.awayScore)}
        {line(g.away, g.awaySeed, g.awayScore, g.homeScore)}
      </div>
    )
  }

  // Left half feeds in from the left, right half from the right, like a TV bracket.
  function column(round: number, half: 0 | 1) {
    const count = [4, 4, 2, 1][round]
    // A round's matchups are known once the round before it has been played.
    const known = sim && step >= WEEKS && playoffShown >= round
    return (
      <div key={`${round}-${half}`} className="flex-1 flex flex-col min-w-0">
        <p className="text-[10px] font-bold uppercase text-white/40 text-center mb-2">{ROUND_NAMES[round]}</p>
        <div className="flex-1 flex flex-col justify-around gap-2">
          {Array.from({ length: count }, (_, i) => game(known ? sim.rounds[round][half * count + i] : undefined, round, i))}
        </div>
      </div>
    )
  }

  return (
    <div>
      <div className="rounded-2xl bg-zinc-900 text-white p-4 mb-5">
        <div className="flex flex-wrap items-center gap-5 mb-4">
          <div className="flex items-center gap-3">
            <Logo t={me} size="h-12 w-12" />
            <p className="text-2xl font-black italic uppercase">{season} Season</p>
          </div>
          <div className="text-center">
            <p className="text-4xl font-black italic tabular-nums">{wins}-{myGames.length - wins}</p>
            <p className="text-[10px] uppercase text-white/50 font-bold">Team record</p>
          </div>
          <div className="flex-1 min-w-[220px]">
            <div className="flex justify-between text-xs font-bold text-white/60"><label htmlFor="sim-speed">SPEED</label><span className="text-white">{SPEEDS[speed]}×</span></div>
            <input id="sim-speed" type="range" min={0} max={SPEEDS.length - 1} step={1} value={speed} onChange={e => setSpeed(Number(e.target.value))} className="w-full accent-[#84cc16]" />
            <div className="flex justify-between text-[10px] text-white/40">{SPEEDS.map(s => <span key={s}>{s}×</span>)}</div>
          </div>
          {playing ? (
            <button onClick={() => setTarget(0)} className="px-6 py-3 rounded-xl border border-white/30 font-black uppercase italic">Pause</button>
          ) : action ? (
            <div className="flex flex-col gap-1">
              <button onClick={() => playTo(action.to)} disabled={!state && !canStart} className="px-6 py-3 rounded-xl bg-[#84cc16] text-black font-black uppercase italic disabled:opacity-40">{action.label}</button>
              <button onClick={() => playTo(TOTAL)} disabled={!state && !canStart} className="text-xs font-bold text-white/60 hover:text-white disabled:opacity-40">Sim through the title game</button>
            </div>
          ) : null}
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-7 gap-2">
          {schedule.map((g, i) => {
            if (!g) return <div key={i} className="rounded-xl border border-dashed border-white/15 p-2 min-h-[112px] flex flex-col"><p className="text-[10px] font-bold text-white/40">WEEK {i + 1}</p><p className="m-auto font-black italic text-white/30">BYE</p></div>
            const home = g.home === teamId
            const oppId = home ? g.away : g.home
            const opp = teams[oppId]
            const r = results[i]
            const won = r && home === r.homeScore > r.awayScore
            return (
              <button
                key={i}
                type="button"
                onClick={() => playTo(i + 1)}
                disabled={i < step || playing || (!state && !canStart)}
                title={g.projected ? 'Projected opponent: this game is not announced yet' : ''}
                className={`rounded-xl border p-2 min-h-[112px] flex flex-col items-center gap-1 ${r ? (won ? 'border-[#84cc16] bg-[#84cc16]/10' : 'border-red-500 bg-red-500/10') : i === step ? 'border-white' : 'border-white/15'} enabled:hover:bg-white/10`}
              >
                <p className="self-start text-[10px] font-bold text-white/40">WEEK {i + 1}{g.projected ? ' *' : ''}</p>
                <Logo t={opp} />
                <p className="text-xs font-bold truncate max-w-full">{g.neutral ? 'vs' : home ? 'vs' : 'at'} {opp?.abbr ?? oppId}</p>
                {r ? <p className={`text-xs font-black ${won ? 'text-[#a3e635]' : 'text-red-400'}`}>{won ? 'W' : 'L'} {home ? r.homeScore : r.awayScore}-{home ? r.awayScore : r.homeScore}</p> : <p className="text-white/50">▷</p>}
              </button>
            )
          })}
        </div>
        {schedule.some(g => g?.projected) && <p className="text-[10px] text-white/40 mt-2">* Projected opponent: not announced yet.</p>}
      </div>

      {sim && step >= WEEKS && (
        <div ref={bracket} className="rounded-2xl bg-zinc-900 text-white p-4 mb-5 scroll-mt-20">
          <p className="text-center text-xl font-black italic uppercase text-amber-300">24-Team College Football Playoff</p>
          <p className="text-center text-xs text-white/50 mb-3">
            {seed ? `${me.name} is in as the No. ${seed} seed${seed <= 8 ? ' with a first-round bye' : ''}.` : `${me.name} missed the playoff.`}
          </p>
          {action && (
            <div className="flex flex-wrap items-center justify-center gap-3 mb-4">
              {playing ? (
                <button onClick={() => setTarget(0)} className="px-6 py-2.5 rounded-xl border border-white/30 font-black uppercase italic">Pause</button>
              ) : (
                <>
                  <button onClick={() => playTo(action.to)} className="px-6 py-2.5 rounded-xl bg-[#84cc16] text-black font-black uppercase italic">{action.label}</button>
                  <button onClick={() => playTo(TOTAL)} className="px-6 py-2.5 rounded-xl border border-white/30 font-black uppercase italic hover:bg-white/10">Sim entire playoff</button>
                </>
              )}
              <label className="flex items-center gap-2 text-xs font-bold text-white/60">
                SPEED
                <input type="range" min={0} max={SPEEDS.length - 1} step={1} value={speed} onChange={e => setSpeed(Number(e.target.value))} className="w-32 accent-[#84cc16]" />
                <span className="w-9 text-white">{SPEEDS[speed]}×</span>
              </label>
            </div>
          )}
          <div className="overflow-x-auto">
            <div className="flex gap-1.5 min-w-[900px] min-h-[380px]">
              {[0, 1, 2, 3].map(r => column(r, 0))}
              <div className="flex-1 flex flex-col justify-center gap-3 min-w-0">
                <p className="text-[10px] font-bold uppercase text-amber-300 text-center">National Championship</p>
                {game(playoffShown >= 4 ? sim.rounds[4][0] : undefined, 4, 0)}
                <div className="flex flex-col items-center gap-1">
                  {playoffShown >= 5 && (<><Logo t={teams[sim.champion]} size="h-14 w-14" /><p className="text-sm font-black text-center">{teams[sim.champion].name}<br />National Champions</p></>)}
                </div>
              </div>
              {[3, 2, 1, 0].map(r => column(r, 1))}
            </div>
          </div>
        </div>
      )}

      {summary && sim && (
        <>
          <SeasonReport report={report()} />
          <div className="flex flex-wrap items-center justify-end gap-3">
            {state!.savedId ? (
              <p className="text-sm font-bold text-[#3f6212]">Saved to your profile. <Link href={`/profile/offseason/${state!.savedId}`} className="underline">View it</Link></p>
            ) : (
              <>
                {state!.completed && <p className="text-sm text-zinc-500">Season complete, not saved.</p>}
                <button onClick={() => { setSaveError(''); setAsking(true) }} className="px-6 py-3 rounded-xl bg-[#84cc16] text-black font-black uppercase italic">
                  {state!.completed ? 'Save to profile' : 'Complete season'}
                </button>
              </>
            )}
          </div>
          <p className="text-xs text-zinc-400 mt-3 text-right">Use the steps above to look back through your changes. To play another season, use Reset team.</p>
        </>
      )}

      {asking && (
        <div role="dialog" aria-modal="true" aria-label="Save season" className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5">
            <h2 className="text-xl font-black mb-1">Save this season?</h2>
            <p className="text-sm text-zinc-500 mb-4">Keep your grade, moves, depth chart and results on your profile.</p>
            {saveError && <p className="text-sm text-red-600 mb-3">{saveError}</p>}
            <div className="flex gap-2 justify-end">
              <button onClick={() => { onChange({ ...state!, completed: true }); setAsking(false) }} disabled={saving} className="px-4 py-2 rounded-lg border border-zinc-300 text-sm font-bold">Don&apos;t save</button>
              <button onClick={save} disabled={saving} className="px-4 py-2 rounded-lg bg-[#84cc16] text-black text-sm font-bold disabled:opacity-50">{saving ? 'Saving…' : 'Save to profile'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

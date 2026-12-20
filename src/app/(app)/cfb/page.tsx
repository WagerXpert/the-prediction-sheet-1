import type { Metadata } from 'next'
import Link from 'next/link'
import { CURRENT_SEASON } from '@/lib/utils/constants'
import { LiveScoreboard } from '@/components/cfb/LiveScoreboard'
import { getOfficialCFPField } from '@/lib/cfp/official'

export const metadata: Metadata = { title: 'CFB Hub' }

// Reads the official CFP field (cookies-based Supabase client), so it must render per request.
export const dynamic = 'force-dynamic'

export default async function CFBHubPage() {
  const officialCFP = !!(await getOfficialCFPField())
  return (
    <div className="max-w-4xl mx-auto px-6 py-10">
      <LiveScoreboard />

      <div className="mb-10">
        <p className="text-xs font-bold tracking-[0.2em] uppercase text-[#65a30d] mb-2">
          {CURRENT_SEASON} CFB Season
        </p>
        <h1 className="text-4xl font-black">CFB Hub</h1>
        <p className="text-zinc-500 mt-1">Choose a prediction mode to get started.</p>
      </div>

      {/* Mode 1: Full Season Mode â€” featured */}
      <Link
        href="/cfb/full-season"
        className="flex flex-col sm:flex-row items-start sm:items-center gap-5 p-7 mb-5 rounded-2xl bg-black text-white hover:bg-zinc-900 transition-all group"
      >
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-2">
            <span className="text-xs font-bold tracking-[0.2em] uppercase text-[#84cc16]">Featured Mode</span>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#84cc16] text-black">Main</span>
          </div>
          <h2 className="text-2xl font-black">Full Season Mode</h2>
          <p className="text-zinc-400 text-sm mt-1.5 leading-relaxed max-w-lg">
            Pick every game for your selected conferences. Automatically generates conference standings,
            crowns conference champions, and {officialCFP ? 'then predicts the official CFP bracket.' : 'builds your full CFP playoff bracket â€” all from your picks.'}
          </p>
          <div className="flex flex-wrap gap-2 mt-3">
            {['Game Picks', 'Conf Standings', 'Conf Championships', 'CFP Bracket'].map(tag => (
              <span key={tag} className="text-[11px] font-semibold px-2 py-1 rounded-full bg-white/10 text-zinc-300">
                {tag}
              </span>
            ))}
          </div>
        </div>
        <span className="text-[#84cc16] text-2xl font-black group-hover:translate-x-1 transition-transform shrink-0">â†’</span>
      </Link>

      {/* Transfer Portal Predictor */}
      <Link
        href="/cfb/portal"
        className="flex flex-col sm:flex-row items-start sm:items-center gap-5 p-6 mb-5 rounded-2xl border-2 border-black hover:bg-zinc-50 transition-all group"
      >
        <div className="flex-1">
          <span className="text-xs font-bold tracking-[0.2em] uppercase text-[#65a30d]">New</span>
          <h2 className="text-2xl font-black mt-1">Transfer Portal Predictor</h2>
          <p className="text-sm text-zinc-500 mt-1">Pick where the top 150 portal players will sign and see how you did.</p>
        </div>
        <span className="text-sm font-bold text-zinc-400 group-hover:text-[#65a30d]">Make picks →</span>
      </Link>

      {/* Off-Season Simulator */}
      <Link
        href="/cfb/offseason"
        className="flex flex-col sm:flex-row items-start sm:items-center gap-5 p-6 mb-5 rounded-2xl border-2 border-black hover:bg-zinc-50 transition-all group"
      >
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-2">
            <span className="text-xs font-bold tracking-[0.2em] uppercase text-[#65a30d]">New</span>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-black text-white">Beta</span>
          </div>
          <h2 className="text-2xl font-black">College Football Off-Season Simulator</h2>
          <p className="text-zinc-500 text-sm mt-1.5 leading-relaxed max-w-lg">
            Take over any program. Manage your roster, work the transfer portal inside your budget,
            then simulate next season.
          </p>
          <div className="flex flex-wrap gap-2 mt-3">
            {['Roster Management', 'Transfer Portal', 'Team Budgets', 'Season Sim'].map(tag => (
              <span key={tag} className="text-[11px] font-semibold px-2 py-1 rounded-full bg-zinc-100 text-zinc-500">{tag}</span>
            ))}
          </div>
        </div>
        <span className="text-black text-2xl font-black group-hover:translate-x-1 transition-transform shrink-0">â†’</span>
      </Link>

      {/* Modes 2, 3, 4 */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">

        {/* Mode 2: CFB Pick'em */}
        <Link
          href="/cfb/game-picks"
          className="flex flex-col gap-4 p-6 rounded-2xl border-2 border-[#84cc16]/40 bg-[#84cc16]/5 hover:border-[#84cc16] hover:shadow-md transition-all group"
        >
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-2">
              <p className="text-xs font-bold tracking-[0.2em] uppercase text-[#65a30d]">Weekly Mode</p>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#84cc16] text-black">Leaderboard</span>
            </div>
            <h2 className="text-xl font-black">CFB Pick'em</h2>
            <p className="text-sm text-zinc-500 mt-1.5 leading-relaxed">
              Pick the winner of every CFB game each week. One week opens at a time â€” make your
              picks before kickoff, then see how you stack up on the public leaderboard.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {['Week by Week', 'All Games', 'Public Leaderboard'].map(tag => (
              <span key={tag} className="text-[11px] font-medium px-2 py-1 rounded-full bg-[#84cc16]/10 text-[#3f6212]">
                {tag}
              </span>
            ))}
          </div>
          <span className="text-sm font-bold text-[#65a30d] group-hover:text-[#3f6212] transition-colors">
            Make your picks â†’
          </span>
        </Link>

        {/* Mode 3: Team Season Tracker */}
        <Link
          href="/cfb/team-tracker"
          className="flex flex-col gap-4 p-6 rounded-2xl border border-zinc-200 hover:border-[#84cc16] hover:shadow-md transition-all group"
        >
          <div className="flex-1">
            <p className="text-xs font-bold tracking-[0.2em] uppercase text-zinc-400 mb-2">Team Mode</p>
            <h2 className="text-xl font-black">Team Season Tracker</h2>
            <p className="text-sm text-zinc-500 mt-1.5 leading-relaxed">
              Follow any FBS team all season. Predict their game results week by week, then see exactly
              how your picks hold up as real games are played.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {['Any FBS Team', 'Pick by Pick', 'Track Accuracy'].map(tag => (
              <span key={tag} className="text-[11px] font-medium px-2 py-1 rounded-full bg-zinc-100 text-zinc-500">
                {tag}
              </span>
            ))}
          </div>
          <span className="text-sm font-bold text-zinc-400 group-hover:text-[#84cc16] transition-colors">
            Pick a team â†’
          </span>
        </Link>

        {/* Mode 4: Playoff Mode */}
        <Link
          href="/cfb/playoff"
          className="flex flex-col gap-4 p-6 rounded-2xl border border-zinc-200 hover:border-[#84cc16] hover:shadow-md transition-all group"
        >
          <div className="flex-1">
            <p className="text-xs font-bold tracking-[0.2em] uppercase text-zinc-400 mb-2">Playoff Mode</p>
            <h2 className="text-xl font-black">CFP Bracket</h2>
            <p className="text-sm text-zinc-500 mt-1.5 leading-relaxed">
              {officialCFP
                ? 'The official 12-team College Football Playoff field is set. Predict the bracket round by round, all the way to the national champion.'
                : 'Jump straight to the 12-team College Football Playoff. Run a simulation to auto-fill the field, or hand-pick the teams yourself â€” then predict the bracket round by round.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {[officialCFP ? 'Official Field' : 'Sim or Manual', '12-Team Field', 'Pick the Champion'].map(tag => (
              <span key={tag} className="text-[11px] font-medium px-2 py-1 rounded-full bg-zinc-100 text-zinc-500">
                {tag}
              </span>
            ))}
          </div>
          <span className="text-sm font-bold text-zinc-400 group-hover:text-[#84cc16] transition-colors">
            Build bracket â†’
          </span>
        </Link>

      </div>
    </div>
  )
}

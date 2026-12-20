import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import ProfileForm from '@/components/ProfileForm'
import { deleteSeasonAction } from '@/lib/offseason/save-actions'
import { isReport } from '@/lib/offseason/report'

export const metadata: Metadata = { title: 'Your Profile' }

export default async function ProfilePage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login?redirectTo=/profile')

  const [{ data: profile }, { data: teams }] = await Promise.all([
    supabase
      .from('profiles')
      .select('display_name, username, bio, favorite_team_id, email_reminders_opt_in')
      .eq('id', user.id)
      .single(),
    supabase
      .from('teams')
      .select('id, name, abbreviation')
      .eq('sport_id', 'cfb')
      .order('name'),
  ])

  const { data: saves, error: savesError } = await supabase
    .from('offseason_saves')
    .select('id, report, created_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })

  return (
    <div className="max-w-xl mx-auto px-6 py-10">
      <div className="mb-8">
        <h1 className="text-3xl font-black">Your Profile</h1>
        <p className="text-zinc-500 mt-1">Customize how you appear on the leaderboard.</p>
      </div>

      <ProfileForm
        userId={user.id}
        email={user.email ?? ''}
        initial={{
          displayName: profile?.display_name ?? '',
          username: profile?.username ?? '',
          bio: profile?.bio ?? '',
          favoriteTeamId: profile?.favorite_team_id ?? null,
          emailRemindersOptIn: profile?.email_reminders_opt_in ?? true,
        }}
        teams={teams ?? []}
      />

      <section className="mt-10">
        <h2 className="text-xl font-black mb-3">Saved off-seasons</h2>
        {savesError ? <p className="text-sm text-zinc-400">Saved seasons aren&apos;t available right now.</p>
          : !saves?.length ? <p className="text-sm text-zinc-400">Nothing saved yet. Finish a season in the <Link href="/cfb/offseason" className="underline">Off-Season Simulator</Link>.</p>
          : saves.map(s => isReport(s.report) && (
            <div key={s.id} className="flex items-center gap-3 rounded-xl border border-zinc-200 px-4 py-3 mb-2">
              <span className="text-2xl font-black w-8">{s.report.grade}</span>
              <Link href={`/profile/offseason/${s.id}`} className="flex-1 min-w-0 hover:underline">
                <p className="text-sm font-bold truncate">{s.report.teamName} · {s.report.season} · {s.report.record}</p>
                <p className="text-xs text-zinc-400">Saved {new Date(s.created_at).toLocaleDateString('en-US')}</p>
              </Link>
              <form action={deleteSeasonAction}>
                <input type="hidden" name="id" value={s.id} />
                <button className="text-xs font-semibold text-zinc-400 hover:text-red-600">Delete</button>
              </form>
            </div>
          ))}
      </section>
    </div>
  )
}

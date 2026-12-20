import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import SeasonReport from '@/components/cfb/SeasonReport'
import { isReport } from '@/lib/offseason/report'

export const metadata: Metadata = { title: 'Saved Season' }

export default async function SavedSeasonPage({ params }: { params: Promise<{ saveId: string }> }) {
  const { saveId } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect(`/login?redirectTo=/profile/offseason/${saveId}`)

  const { data } = await supabase.from('offseason_saves').select('report').eq('id', saveId).eq('user_id', user.id).maybeSingle()
  if (!data || !isReport(data.report)) notFound()

  return (
    <div className="max-w-3xl mx-auto px-6 py-8">
      <Link href="/profile" className="text-sm text-zinc-400 hover:text-black">← Your profile</Link>
      <div className="mt-3"><SeasonReport report={data.report} /></div>
    </div>
  )
}

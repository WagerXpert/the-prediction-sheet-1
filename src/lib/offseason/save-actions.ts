'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { isReport, type Report } from './report'
import type { Json } from '@/lib/supabase/types'

export async function saveSeasonAction(report: Report): Promise<{ id: string } | { error: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Sign in to save.' }
  if (!isReport(report) || JSON.stringify(report).length > 100_000) return { error: 'That season could not be saved.' }

  const { data, error } = await supabase
    .from('offseason_saves')
    .insert({ user_id: user.id, team_id: report.teamId, season: report.season, report: report as unknown as Json })
    .select('id')
    .single()
  if (error) {
    console.error('offseason save failed:', error.message)
    return { error: 'Saving failed. Try again later.' }
  }
  revalidatePath('/profile')
  return { id: data.id }
}

export async function deleteSeasonAction(formData: FormData): Promise<void> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return
  await supabase.from('offseason_saves').delete().eq('id', String(formData.get('id'))).eq('user_id', user.id)
  revalidatePath('/profile')
}

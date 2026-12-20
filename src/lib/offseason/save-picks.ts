'use server'

import { revalidatePath } from 'next/cache'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { getOffseasonDataset } from './data'
import { getPortal } from './live'
import { topPortalPlayers } from './top-portal'

/** Writes go through here (not straight from the browser) so nobody can pick a player who already signed. */
export async function savePickAction(playerKey: string, teamId: string | null): Promise<{ ok: true } | { error: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Sign in to make picks.' }

  const ds = getOffseasonDataset()
  const portal = await getPortal()
  if (!portal) return { error: "Can't check the portal right now. Try again shortly." }
  const player = topPortalPlayers(portal).find(p => p.key === playerKey)
  if (!player) return { error: 'That player is no longer in the top 150.' }
  if (player.destination) return { error: `${player.name} has already signed.` }
  if (teamId !== null && !ds.teams[teamId]) return { error: 'Unknown team.' }

  const table = createServiceClient().from('portal_predictions')
  const { error } = teamId === null
    ? await table.delete().eq('user_id', user.id).eq('season', ds.season).eq('player_key', playerKey)
    : await table.upsert({ user_id: user.id, season: ds.season, player_key: playerKey, team_id: teamId, updated_at: new Date().toISOString() })
  if (error) {
    console.error('portal pick failed:', error.message)
    return { error: 'Saving failed. Try again later.' }
  }
  revalidatePath('/cfb/portal')
  return { ok: true }
}

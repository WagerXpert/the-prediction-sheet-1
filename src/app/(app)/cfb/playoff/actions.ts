'use server'

import { createClient } from '@/lib/supabase/server'
import { CURRENT_SEASON } from '@/lib/utils/constants'
import {
  createOrRegenerateSimBracket,
  createManualBracket,
  savePlayoffPick,
  clearPlayoffPicks,
  updatePlayoffSeedings,
  resetPlayoffBracket,
  type CFPSeed,
} from '@/lib/data/playoff'
import { getOfficialCFPField } from '@/lib/cfp/official'

// Once the real CFP field is announced, nobody builds their own — the bracket
// is the real one and only game picks are editable. Enforced here (server side)
// so it can't be bypassed from the client.
async function assertNoCustomBrackets(): Promise<void> {
  if (await getOfficialCFPField()) {
    throw new Error('The official CFP field is set — brackets can no longer be generated or customized.')
  }
}


export async function generateSimBracketAction(): Promise<{ id: string; seedings: CFPSeed[] }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')
  await assertNoCustomBrackets()

  const bracket = await createOrRegenerateSimBracket(user.id, CURRENT_SEASON)
  return { id: bracket.id, seedings: bracket.seedings }
}

export async function createManualBracketAction(teamIds: string[]): Promise<{ id: string; seedings: CFPSeed[] }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')
  await assertNoCustomBrackets()
  if (teamIds.length !== 12) throw new Error('Exactly 12 teams required')

  const bracket = await createManualBracket(user.id, teamIds, CURRENT_SEASON)
  return { id: bracket.id, seedings: bracket.seedings }
}

export async function savePlayoffPickAction(
  bracketId: string,
  round: number,
  gameIndex: number,
  winnerTeamId: string
): Promise<void> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')
  await savePlayoffPick(bracketId, round, gameIndex, winnerTeamId)
}

export async function clearPlayoffPicksAction(bracketId: string, keys: string[]): Promise<void> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')
  await clearPlayoffPicks(bracketId, keys)
}

export async function updatePlayoffSeedingsAction(bracketId: string, seedings: CFPSeed[]): Promise<void> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')
  await assertNoCustomBrackets()
  await updatePlayoffSeedings(bracketId, seedings)
}

export async function resetPlayoffBracketAction(): Promise<void> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')
  await assertNoCustomBrackets()
  await resetPlayoffBracket(user.id, CURRENT_SEASON)
}

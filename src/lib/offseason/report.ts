// A finished season, frozen: what the overview shows and what gets saved to a profile.
export type Tag = 'starter' | 'portal' | 'freshman' | 'other'

export interface PlayerMove { name: string; pos: string; r: number; from?: string; cost?: number; starter: boolean }

export interface Report {
  version: 1
  teamId: string
  teamName: string
  season: number
  grade: 'A' | 'B' | 'C' | 'D' | 'F'
  verdict: string
  standard: string
  record: string
  lastRecord: string
  conference: string
  playoff: string
  ppg: string
  papg: string
  bestWin: string
  worstLoss: string
  champion: string
  rating: number
  lastRating: number
  signed: PlayerMove[]
  freshmen: PlayerMove[]
  released: PlayerMove[]
  lineup: { slot: string; name: string; pos: string; tag: Tag }[]
  games: { label: string; opp: string; at: boolean; us: number; them: number }[]
}

export type Moves = Pick<Report, 'signed' | 'freshmen' | 'released' | 'lineup' | 'rating' | 'lastRating'>

export const isReport = (x: unknown): x is Report => {
  const r = x as Report
  return !!r && r.version === 1 && typeof r.teamName === 'string' && typeof r.grade === 'string'
    && [r.signed, r.freshmen, r.released, r.lineup, r.games].every(Array.isArray)
}

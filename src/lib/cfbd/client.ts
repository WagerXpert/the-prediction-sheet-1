const BASE_URL = 'https://api.collegefootballdata.com'

function getHeaders(): HeadersInit {
  const key = process.env.CFBD_API_KEY
  if (!key) throw new Error('CFBD_API_KEY is not configured in .env.local')
  return { Authorization: `Bearer ${key}` }
}

async function cfbdFetch<T>(path: string, opts?: { revalidateSeconds?: number }): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: getHeaders(),
    ...(opts?.revalidateSeconds
      ? { next: { revalidate: opts.revalidateSeconds } }
      : { cache: 'no-store' }),
  })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`CFBD ${path} → ${res.status}: ${body}`)
  }
  return res.json() as Promise<T>
}

export interface CfbdConference {
  id: number
  name: string
  short_name: string
  abbreviation: string
  classification: 'fbs' | 'fcs' | 'ii' | 'iii' | null
}

export interface CfbdTeam {
  id: number
  school: string
  mascot: string | null
  abbreviation: string | null
  conference: string | null
  classification: 'fbs' | 'fcs' | 'ii' | 'iii' | null
  color: string | null
  alt_color: string | null
  logos: string[] | null
}

export interface CfbdGame {
  id: number
  season: number
  week: number
  seasonType: string
  startDate: string | null
  homeTeam: string
  awayTeam: string
  homePoints: number | null
  awayPoints: number | null
  completed: boolean
  neutralSite: boolean
  conferenceGame: boolean | null
  notes: string | null
  /** Present on College Football Playoff games (seeds + bracket slot). */
  playoff?: {
    competition: string
    format?: string
    round?: string
    roundName?: string
    bracketSlot?: string
    homeSeed?: number | null
    awaySeed?: number | null
    bowlName?: string
  } | null
}

export interface CfbdRecord {
  year: number
  teamId: number
  team: string
  conference: string
  division?: string
  total: { games: number; wins: number; losses: number }
  conferenceGames: { games: number; wins: number; losses: number }
}

export interface CfbdRankEntry {
  rank: number
  school: string
  conference: string
  firstPlaceVotes: number
  points: number
}

export interface CfbdRankingWeek {
  season: number
  seasonType: string
  week: number
  polls: { poll: string; ranks: CfbdRankEntry[] }[]
}

export interface CfbdPortalEntry {
  season: number
  firstName: string
  lastName: string
  position: string | null
  origin: string
  destination: string | null
  rating: number | null
  stars: number | null
}

export const cfbd = {
  portal: (year: number, opts?: { revalidateSeconds?: number }) =>
    cfbdFetch<CfbdPortalEntry[]>(`/player/portal?year=${year}`, opts),

  conferences: () =>
    cfbdFetch<CfbdConference[]>('/conferences'),

  teams: (year: number) =>
    cfbdFetch<CfbdTeam[]>(`/teams?year=${year}`),

  games: (year: number, seasonType: 'regular' | 'postseason' = 'regular', opts?: { revalidateSeconds?: number }) =>
    cfbdFetch<CfbdGame[]>(`/games?year=${year}&seasonType=${seasonType}`, opts),

  weekGames: (year: number, week: number, seasonType = 'regular') =>
    cfbdFetch<CfbdGame[]>(`/games?year=${year}&week=${week}&seasonType=${seasonType}`),

  // Cached for 12h — final prior-season records never change mid-cache-window,
  // and fetching the whole season in one call (rather than one call per team)
  // keeps this well under CFBD's monthly quota even with heavy page traffic.
  records: (year: number, team?: string) => {
    let path = `/records?year=${year}`
    if (team) path += `&team=${encodeURIComponent(team)}`
    return cfbdFetch<CfbdRecord[]>(path, { revalidateSeconds: 60 * 60 * 12 })
  },

  rankings: (year: number, week?: number, seasonType = 'regular', opts?: { revalidateSeconds?: number }) => {
    let path = `/rankings?year=${year}&seasonType=${seasonType}`
    if (week !== undefined) path += `&week=${week}`
    return cfbdFetch<CfbdRankingWeek[]>(path, opts)
  },
}

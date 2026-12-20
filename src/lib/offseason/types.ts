export type PosGroup = 'QB' | 'RB' | 'WR' | 'TE' | 'OL' | 'DL' | 'LB' | 'DB' | 'ST'

/** 'sr' = out of eligibility, 'portal' = entered the portal, 'draft' = declared for the NFL draft, 'ret' = returning. */
export type RosterStatus = 'ret' | 'sr' | 'portal' | 'draft'

export interface OffseasonPlayer {
  id: string
  n: string            // name
  pos: string          // listed position
  grp: PosGroup
  cls: number          // class year NEXT season (1=Fr … 4=Sr, 5=5th yr); for current-roster rows, class year THIS season
  r: number            // rating 0–1 (recruiting rating; ~0.72 default for unrated walk-ons)
  s: number | null     // stars
  v: number            // placeholder market value in dollars
  st?: RosterStatus    // only on current-roster rows
  draft?: 'declared' | 'likely' | 'projected' | 'undecided' // draft board status
  rank?: number | null // draft big-board rank
  att?: boolean        // projected attrition: assumed to leave (cut / transfer) unless the user keeps them
  fx?: boolean         // fixed market value (On3) — not scaled by the conference price level
  pr?: number          // 2026 passer rating, for QBs (used to adjust the market value)
  est?: boolean        // class year is an estimate (no recruiting record)
  from?: string        // transfers / pool: previous school
  want?: number        // portal pool: level of program the player expects, added server-side
  pid?: string         // CFBD/ESPN athlete id, added server-side for headshots and stats
  photo?: string       // manual photo override (src/data/offseason/photos.json)
  kind?: 'hs' | 'transfer'
  ht?: number | null
  wt?: number | null
}

export interface OffseasonGame {
  opp: string
  oppId: string | null  // null = non-FBS opponent
  home: boolean
}

export interface OffseasonTeam {
  id: string
  name: string
  abbr: string | null
  mascot: string | null
  conf: string
  color: string | null
  logo: string | null
  budget: number
  overage: number             // how far over budget this program may go (0 for small programs)
  valueMult: number           // conference price level — multiply every player's value by this
  strength: number            // baseline projected 2027 rating (30–99) with no changes by the user
  roster: OffseasonPlayer[]   // CURRENT (2026) roster, every player, with status flags
  incoming: OffseasonPlayer[] // 2027 HS signees + portal transfers committed to this team
  schedule: OffseasonGame[]
}

export interface OffseasonDataset {
  generatedAt: string
  season: number
  scheduleSeason: number      // season the schedule was taken from (placeholder until 2027 is released)
  norm: { mean: number; sd: number }
  teams: Record<string, OffseasonTeam>
  pool: OffseasonPlayer[]     // uncommitted portal players
}

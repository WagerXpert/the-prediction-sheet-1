import data from '@/data/offseason/data.json'
import type { OffseasonDataset, OffseasonTeam } from './types'

const dataset = data as unknown as OffseasonDataset

export function getOffseasonDataset(): OffseasonDataset {
  return dataset
}

export function getOffseasonTeam(id: string): OffseasonTeam | null {
  return dataset.teams[id] ?? null
}

export interface OffseasonTeamSummary {
  id: string
  name: string
  abbr: string | null
  conf: string
  color: string | null
  logo: string | null
  budget: number
  strength: number
}

export function getOffseasonTeamSummaries(): OffseasonTeamSummary[] {
  return Object.values(dataset.teams)
    .map(t => ({ id: t.id, name: t.name, abbr: t.abbr, conf: t.conf, color: t.color, logo: t.logo, budget: t.budget, strength: t.strength }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export function formatMoney(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `$${(n / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M`
  return `$${Math.round(n / 1000)}K`
}

'use client'

import { useEffect, useRef, useState } from 'react'
import { buildChart, movePlayer, unitOf, lineOf, groupsFor, TEMPLATE, type Chart, type DepthSlot, type Unit } from '@/lib/offseason/depth'
import type { OffseasonPlayer } from '@/lib/offseason/types'
import PlayerPhoto from './PlayerPhoto'
import PlayerStats from './PlayerStats'

// Offense formation, as percentages of the field.
const SPOTS: Record<string, [number, number]> = {
  'WR-X': [7, 4], LT: [26, 4], LG: [38, 4], C: [50, 4], RG: [62, 4], RT: [74, 4], 'WR-Z': [93, 4],
  'WR-SL': [16, 30], 'WR-H': [16, 56], TE: [84, 30], QB: [50, 37], RB: [50, 70],
}
const EXTRA_SPOTS: [number, number][] = [[32, 70], [68, 70], [84, 60], [16, 74], [84, 78]]
const LABELS: Record<string, string> = { 'WR-X': 'WR1', 'WR-Z': 'WR2', 'WR-SL': 'WR3' }
const DB_ORDER = ['LCB', 'FCB', 'SS', 'SPUR', 'FS', 'BS', 'NB', 'STAR', 'RCB', 'BCB']
const CLASS = ['', 'FR', 'SO', 'JR', 'SR', '5TH']
const ordinal = (i: number) => ['1st', '2nd', '3rd'][i] ?? `${i + 1}th`

// Ring colors: how a player arrived, or that he was already a starter last season.
const KEY = {
  starter: { ring: 'ring-green-500', dot: 'bg-green-500', label: 'Started last season' },
  portal: { ring: 'ring-blue-500', dot: 'bg-blue-500', label: 'Added from the portal' },
  freshman: { ring: 'ring-red-500', dot: 'bg-red-500', label: 'Freshman' },
  other: { ring: 'ring-white/60', dot: 'bg-zinc-300', label: 'Returning backup' },
}

export default function DepthChart({ title, players, base, saved, editable, inline, onChange, onClose, onConfirm }: {
  title: string
  players: OffseasonPlayer[]
  base: DepthSlot[] | null
  saved: Chart | null
  editable: boolean
  inline?: boolean // part of the page instead of a popup
  onChange: (c: Chart | null) => void
  onClose?: () => void
  onConfirm?: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [unit, setUnit] = useState<Unit>('offense')
  const [selected, setSelected] = useState<string | null>(null)
  const [stats, setStats] = useState<OffseasonPlayer | null>(null)

  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal()
  }, [])

  const slots = base ?? TEMPLATE
  const lastStarters = new Set(slots.filter(s => unitOf(s.slot) !== 'special').map(s => s.ids[0]))
  const keyFor = (p: OffseasonPlayer) => KEY[p.kind === 'hs' ? 'freshman' : p.kind === 'transfer' ? 'portal' : lastStarters.has(p.id) ? 'starter' : 'other']
  const chart = buildChart(slots, players, saved)
  const byId = new Map(players.map(p => [p.id, p]))
  const unitSlots = Object.keys(chart).filter(s => unitOf(s) === unit)
  // Keep the published left-to-right order rather than the order slots were filled in.
  unitSlots.sort((a, b) => slots.findIndex(s => s.slot === a) - slots.findIndex(s => s.slot === b))

  const move = (id: string, slot: string, index: number) => onChange(movePlayer(chart, id, slot, index))
  const dragStart = (id: string) => (e: React.DragEvent) => e.dataTransfer.setData('text/plain', id)
  const drop = (slot: string, index: number) => (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const id = e.dataTransfer.getData('text/plain')
    if (editable && byId.has(id)) { move(id, slot, index); setSelected(slot) }
  }
  const allow = (e: React.DragEvent) => { if (editable) e.preventDefault() }

  function spot(slot: string) {
    const p = byId.get(chart[slot]?.[0] ?? '')
    return (
      <button
        type="button"
        onClick={() => setSelected(slot)}
        draggable={editable && !!p}
        onDragStart={p ? dragStart(p.id) : undefined}
        onDragOver={allow}
        onDrop={drop(slot, 0)}
        className="flex flex-col items-center w-24 text-white"
      >
        <span className="text-[10px] font-bold mb-1">{LABELS[slot] ?? slot}</span>
        <span className={`rounded-full ring-2 ${selected === slot ? 'ring-yellow-300 ring-4' : p ? keyFor(p).ring : 'ring-white/30'}`}>
          {p ? <PlayerPhoto key={p.id} p={p} className="h-14 w-14" /> : <span className="h-14 w-14 rounded-full border border-dashed border-white/50 flex items-center justify-center">+</span>}
        </span>
        <span className="text-[11px] font-semibold leading-tight mt-1 text-center">{p?.n ?? 'Open'}</span>
      </button>
    )
  }

  function row(p: OffseasonPlayer, note: string, actions: React.ReactNode, index?: number) {
    return (
      <div
        key={p.id}
        draggable={editable}
        onDragStart={dragStart(p.id)}
        onDragOver={index === undefined ? undefined : allow}
        onDrop={index === undefined ? undefined : drop(selected!, index)}
        className={`flex items-center gap-2 px-3 py-2 border-b border-zinc-100 last:border-0 ${editable ? 'cursor-grab' : ''}`}
      >
        <span className="w-10 text-[10px] font-bold text-zinc-400 shrink-0">{note}</span>
        <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${keyFor(p).dot}`} title={keyFor(p).label} />
        <PlayerPhoto p={p} />
        <div className="flex-1 min-w-0">
          <button type="button" onClick={() => setStats(p)} className="block max-w-full truncate text-sm font-semibold hover:underline">{p.n}</button>
          <p className="text-[11px] text-zinc-400 truncate">{p.pos} · {CLASS[p.cls]} · {(p.r * 100).toFixed(1)}{p.kind === 'hs' ? ' · signee' : p.from ? ` · from ${p.from}` : ''}</p>
        </div>
        {actions}
      </div>
    )
  }

  const button = 'text-xs font-bold px-2 py-1 rounded-lg border border-zinc-300 text-zinc-600 hover:border-black disabled:opacity-30'
  const listed = selected ? (chart[selected] ?? []) : []
  const starterAt = new Map(Object.entries(chart).filter(([s]) => unitOf(s) !== 'special' && s !== selected).map(([s, ids]) => [ids[0], LABELS[s] ?? s]))
  const others = selected
    ? players.filter(p => groupsFor(selected).includes(p.grp) && !listed.includes(p.id)).sort((a, b) => b.r - a.r)
    : []

  const body = (
    <>
      <div className="p-4">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <h2 className="text-xl font-black mr-auto">{title}</h2>
          {(['offense', 'defense', 'special'] as const).map(u => (
            <button key={u} onClick={() => { setUnit(u); setSelected(null) }} className={`text-xs font-bold px-3 py-1.5 rounded-lg capitalize ${unit === u ? 'bg-black text-white' : 'text-zinc-500 hover:bg-zinc-100'}`}>
              {u === 'special' ? 'Special teams' : u}
            </button>
          ))}
          {editable && saved && <button onClick={() => onChange(null)} className="text-xs font-semibold text-zinc-400 hover:text-red-600">Reset chart</button>}
          {!inline && <button onClick={() => ref.current?.close()} aria-label="Close" className="text-zinc-400 hover:text-black text-lg px-2">✕</button>}
        </div>

        <p className="text-xs text-zinc-500 mb-2">
          {editable ? 'Click a position to see its depth. Drag a player onto a spot, or use the Start button.' : 'Click a position to see its depth.'}
          {!base && ' No published chart for this team, so it is ordered by rating.'}
        </p>
        <div className="flex flex-wrap gap-x-4 gap-y-1 mb-2 text-xs font-semibold text-zinc-600">
          {Object.values(KEY).map(k => <span key={k.label} className="flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-full ${k.dot}`} />{k.label}</span>)}
        </div>

        <div className="overflow-x-auto rounded-xl bg-[#123d26]">
          {unit === 'offense' ? (
            <div className="relative min-w-[900px] h-[450px]">
              {unitSlots.map(slot => {
                const extras = unitSlots.filter(s => !SPOTS[s])
                const [x, y] = SPOTS[slot] ?? EXTRA_SPOTS[extras.indexOf(slot) % EXTRA_SPOTS.length]
                return <div key={slot} className="absolute -translate-x-1/2" style={{ left: `${x}%`, top: `${y}%` }}>{spot(slot)}</div>
              })}
            </div>
          ) : (
            <div className="min-w-[640px] py-4 space-y-6">
              {(unit === 'defense' ? (['DL', 'LB', 'DB'] as const) : (['all'] as const)).map(line => (
                <div key={line} className="flex justify-around">
                  {unitSlots
                    .filter(s => line === 'all' || lineOf(s) === line)
                    .sort((a, b) => (line === 'DB' ? DB_ORDER.indexOf(a) - DB_ORDER.indexOf(b) : 0))
                    .map(s => <div key={s}>{spot(s)}</div>)}
                </div>
              ))}
            </div>
          )}
        </div>

        {selected && (
          <div className="grid sm:grid-cols-2 gap-3 mt-3">
            <div className="rounded-xl border border-zinc-200 overflow-hidden" onDragOver={allow} onDrop={drop(selected, listed.length)}>
              <p className="px-3 py-2 text-xs font-bold uppercase tracking-wide bg-zinc-50">{LABELS[selected] ?? selected} depth</p>
              <div className="max-h-72 overflow-y-auto">
                {listed.map((id, i) => {
                  const p = byId.get(id)
                  return p && row(p, ordinal(i), editable && (
                    <span className="flex gap-1">
                      <button className={button} disabled={i === 0} onClick={() => move(id, selected, i - 1)} aria-label="Move up">▲</button>
                      <button className={button} disabled={i === listed.length - 1} onClick={() => move(id, selected, i + 1)} aria-label="Move down">▼</button>
                    </span>
                  ), i)
                })}
                {listed.length === 0 && <p className="p-4 text-sm text-zinc-400">Nobody here yet.</p>}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-200 overflow-hidden">
              <p className="px-3 py-2 text-xs font-bold uppercase tracking-wide bg-zinc-50">Other {groupsFor(selected).join(' / ')} players</p>
              <div className="max-h-72 overflow-y-auto">
                {others.map(p => row(p, starterAt.get(p.id) ?? '', editable && (
                  <button className={button} onClick={() => move(p.id, selected, 0)}>Start</button>
                )))}
                {others.length === 0 && <p className="p-4 text-sm text-zinc-400">No one else at this position.</p>}
              </div>
            </div>
          </div>
        )}

        {onConfirm && (
          <div className="flex justify-end mt-3">
            <button onClick={onConfirm} className="px-5 py-2.5 bg-[#84cc16] text-black font-bold text-sm rounded-xl hover:bg-[#65a30d]">
              Confirm starters and go to the season →
            </button>
          </div>
        )}
      </div>
      {stats && <PlayerStats p={stats} onClose={() => setStats(null)} />}
    </>
  )

  if (inline) return <div className="rounded-2xl border border-zinc-200">{body}</div>
  return (
    <dialog
      ref={ref}
      onClose={e => { if (e.target === e.currentTarget) onClose?.() }}
      className="m-auto w-[min(72rem,calc(100vw-1rem))] max-h-[94vh] rounded-2xl border border-zinc-200 p-0 text-black backdrop:bg-black/60"
    >
      {body}
    </dialog>
  )
}

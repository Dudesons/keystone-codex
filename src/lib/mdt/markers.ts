// ABOUTME: Reads the raid target markers an MDT preset sets on enemy clones, and writes them back.
// ABOUTME: Patches the preset's own table, so a marker nobody touched leaves exactly as it came in.

/**
 * MDT stores a marker per enemy clone, never per pull:
 *
 *     preset.value.enemyAssignments[enemyIdx][cloneIdx] = 1..8
 *
 * `Modules/DungeonEnemies.lua:368-403` sets it and `:819-834` draws it. It is a planning note: MDT
 * never marks a unit in game. The table appears only once MDT's marker menu has been opened, and
 * *None* leaves an emptied clone table behind rather than removing it.
 *
 * A marker's identity is its clone, so unlike a drawn object it needs no provenance: comparing
 * what the app holds with what the preset said is enough to know what changed. See
 * `docs/plans/2026-12-14-raid-markers-design.md`, decisions 1 and 2.
 */

import { cloneKey, parseCloneKey } from '../data'
import type { LuaTable, LuaValue } from './cbor'

export type RaidMarker = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8

export type MarkerName = 'star' | 'circle' | 'diamond' | 'triangle' | 'moon' | 'square' | 'cross' | 'skull'

/** Every clone that carries a marker, by `cloneKey`. A clone with none has no entry. */
export type Markers = Readonly<Record<string, RaidMarker>>

/**
 * The eight markers, in MDT's order. `name` is MDT's own (`MARKER_NAMES`,
 * `Modules/PresetTextIcons.lua:29`). `color` is the one MDT's menu writes each marker's name in
 * (`iconColors`, `Modules/DungeonEnemies.lua:357-366`), each float times 255 and rounded.
 */
export const RAID_MARKERS: readonly { marker: RaidMarker; name: MarkerName; color: string }[] = [
  { marker: 1, name: 'star', color: '#ffeb00' },
  { marker: 2, name: 'circle', color: '#fa9100' },
  { marker: 3, name: 'diamond', color: '#d438e6' },
  { marker: 4, name: 'triangle', color: '#0af200' },
  { marker: 5, name: 'moon', color: '#b3d1df' },
  { marker: 6, name: 'square', color: '#00b5ff' },
  { marker: 7, name: 'cross', color: '#ff3d2b' },
  { marker: 8, name: 'skull', color: '#fafafa' },
]

const asTable = (v: LuaValue | undefined): LuaTable | undefined => (v instanceof Map ? v : undefined)

const isIndex = (k: number | string): k is number => typeof k === 'number' && Number.isInteger(k)

/**
 * One of the eight. MDT's own code reserves later values for other icons (`:829`) and draws none
 * of them, so neither do we: such a value stays in the preset, unread.
 */
const isMarker = (v: LuaValue | undefined): v is RaidMarker =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 8

/** Whatever the preset holds as `value.enemyAssignments`, table or not. */
const assignmentsOf = (preset: LuaTable | undefined): LuaValue | undefined =>
  asTable(preset?.get('value'))?.get('enemyAssignments')

export function luaToMarkers(preset: LuaTable): Markers {
  const markers: Record<string, RaidMarker> = {}
  const table = asTable(assignmentsOf(preset))
  if (!table) return markers
  for (const [enemyIdx, clones] of table) {
    const byClone = asTable(clones)
    if (!isIndex(enemyIdx) || !byClone) continue
    for (const [cloneIdx, marker] of byClone) {
      if (isIndex(cloneIdx) && isMarker(marker)) markers[cloneKey(enemyIdx, cloneIdx)] = marker
    }
  }
  return markers
}

/**
 * A copy of `table` with its integer keys first, ascending, then its other keys as they were.
 *
 * The CBOR layer writes a table whose keys run 1..n *in that order* as an array, which is how MDT
 * writes a Lua sequence. A table this module changed must not keep its keys in the order the
 * edits happened to add them, or a sequence would go out as a map.
 */
function sorted(table: LuaTable): LuaTable {
  const keys = [...table.keys()]
  const ints = keys.filter((k): k is number => typeof k === 'number').sort((a, b) => a - b)
  const others = keys.filter((k) => typeof k !== 'number')
  return new Map([...ints, ...others].map((k) => [k, table.get(k)!]))
}

/**
 * The `enemyAssignments` to export: the source's own value, patched where `markers` differs from
 * what `luaToMarkers` read out of it.
 *
 * - No difference hands the source's value back itself, whatever it is: an imported route whose
 *   markers nobody touched re-exports them byte for byte. With no source value either, the empty
 *   table `routeToLua` has always written.
 * - A difference is applied to copies, never to the source, which `Route.source` shares with
 *   every reader of it. An enemy left with no clone is dropped. An emptied table already in the
 *   source stays: we did not make it.
 * - What `luaToMarkers` never read — a value outside 1–8, a key that is no index — is never
 *   touched, because the patch only visits clones whose marker changed.
 */
export function markersToLua(source: LuaTable | undefined, markers: Markers): LuaValue {
  const original = assignmentsOf(source)
  const before = source ? luaToMarkers(source) : {}
  const changed = [...new Set([...Object.keys(before), ...Object.keys(markers)])].filter(
    (key) => before[key] !== markers[key],
  )
  if (changed.length === 0) return original ?? new Map()

  const out: LuaTable = new Map(asTable(original) ?? [])
  for (const key of changed) {
    const { enemyIdx, cloneIdx } = parseCloneKey(key)
    const clones: LuaTable = new Map(asTable(out.get(enemyIdx)) ?? [])
    const marker = markers[key]
    if (marker) clones.set(cloneIdx, marker)
    else clones.delete(cloneIdx)
    if (clones.size > 0) out.set(enemyIdx, sorted(clones))
    else out.delete(enemyIdx)
  }
  return sorted(out)
}

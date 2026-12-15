// ABOUTME: Which pulls the route panel has selected: what a click, the menu or a shorter route does to them.
// ABOUTME: Pure functions over pull indices in click order, as MDT keeps them: the last one is the current pull.

/** What a click on a pull asks for, beyond selecting it alone. */
export interface ClickKeys {
  /** Add the pull to the selection, or take it off. Ctrl, or Cmd on a Mac. */
  toggle: boolean
  /** Add every pull from the current one to this one. Shift. */
  range: boolean
}

/** The pull a click on the map feeds: the last one selected, as in MDT (`Modules/Pulls.lua:78-81`). */
export const currentOf = (selection: number[]): number => selection[selection.length - 1]

/**
 * The selection after a click on pull `index`, as MDT's `Selection.Click` works it out
 * (`MythicDungeonTools_UI/Kit/Pure/Selection.lua:37-63`).
 *
 * Toggling the only selected pull keeps it, so a selection always names a current pull. MDT empties
 * it and then fills it again with the same pull (`Modules/Pulls.lua:406-407`).
 */
export function clickPull(selection: number[], index: number, { toggle, range }: ClickKeys): number[] {
  if (toggle) {
    if (!selection.includes(index)) return [...selection, index]
    const left = selection.filter((i) => i !== index)
    return left.length > 0 ? left : selection
  }
  if (range) {
    const anchor = currentOf(selection)
    const step = index < anchor ? -1 : 1
    const next = [...selection]
    for (let i = anchor; i !== index + step; i += step) {
      if (!next.includes(i)) next.push(i)
    }
    return next
  }
  return [index]
}

/**
 * The selection once the menu opens on pull `index`. A menu acts on the pull it opens on, so that
 * pull joins a selection of several, and replaces a selection of one (`Selection.lua:38-44`).
 */
export function openMenuOn(selection: number[], index: number): number[] {
  if (selection.includes(index)) return selection
  return selection.length === 1 ? [index] : [...selection, index]
}

/** The selection over a route of `count` pulls: a peer can delete pulls it names. */
export function withinRoute(selection: number[], count: number): number[] {
  if (selection.every((i) => i < count)) return selection
  const left = selection.filter((i) => i < count)
  return left.length > 0 ? left : [count - 1]
}

/** How far a pull moves up the list once the selected pulls above it are gone. */
const selectedAbove = (selection: number[], index: number) => selection.filter((i) => i < index).length

/** Where the pull merged into `into` ends up (`Modules/Pulls.lua:263-269`). */
export const pullAfterMerge = (selection: number[], into: number): number => into - selectedAbove(selection, into)

/**
 * The pull to select once `selection` is deleted from the menu of pull `anchor`: the nearest one left
 * above it, or else below it (`Modules/SidebarModel.lua:331-352`).
 */
export function pullAfterDelete(selection: number[], anchor: number, count: number): number {
  const left = (i: number) => !selection.includes(i)
  let nearest = anchor
  while (nearest >= 0 && !left(nearest)) nearest--
  if (nearest < 0) {
    nearest = anchor
    while (nearest < count && !left(nearest)) nearest++
  }
  // Every pull was selected, so one is kept, and it is the whole route.
  if (nearest === count) return 0
  return nearest - selectedAbove(selection, nearest)
}

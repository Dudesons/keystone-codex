// ABOUTME: Which spell chips a reader's pick of tags puts forward: what a chip counts as, and whether it dims.
// ABOUTME: Pure and free of React; also the buttons a page offers and the form the pick takes in storage.

import type { SpellTag } from './content'
import type { HighlightSpell } from './highlights'

/**
 * The tags a reader can pick, in the order of their buttons: the order a mob's card sorts its
 * spells in. `ignore` is left out — a spell nobody handles is nobody's to put forward — and so is
 * `todo`, which never reaches a chip.
 */
export const PICKABLE = ['kick', 'frontal', 'dispel', 'tank', 'dodge', 'soak'] as const satisfies readonly SpellTag[]

export type PickableTag = (typeof PICKABLE)[number]

/** The tags a reader picked. Empty, it dims nothing: the pages read as they do with no pick at all. */
export type TagPick = ReadonlySet<PickableTag>

/** What of a chip the pick reads. */
export type Chip = Pick<HighlightSpell, 'tags' | 'interruptible' | 'dispel'>

/**
 * The tags a chip answers to, in the order of the buttons.
 *
 * It follows what the chip prints. A chip names its dispel type beside whatever tag its card wrote,
 * so a healer who picked `dispel` has to see a dispellable spell tagged `dodge`. A chip with no
 * written tag prints `kick` when MDT flags it interruptible, so it counts as one.
 */
export function countsAs(spell: Chip): PickableTag[] {
  const tags = new Set<SpellTag>(spell.tags)
  if (spell.dispel.length) tags.add('dispel')
  if (!spell.tags.length && spell.interruptible) tags.add('kick')
  return PICKABLE.filter((tag) => tags.has(tag))
}

/** Whether a pick leaves a chip aside. A chip that counts as nothing dims with any pick. */
export const isDimmed = (spell: Chip, pick: TagPick): boolean =>
  pick.size > 0 && !countsAs(spell).some((tag) => pick.has(tag))

/**
 * The buttons a page draws: a tag one of its chips counts as, or a tag in the pick.
 *
 * The second half is what lets a reader take a pick back: a tag picked on one dungeon and absent
 * from the next dims that whole page, and with no button for it nothing there would undo it.
 *
 * A page with no chip draws none, whatever is picked: nothing there dims, so nothing there needs
 * taking back, and a pressed button would stand alone above an empty page.
 */
export function tagsToOffer(spells: Chip[], pick: TagPick): PickableTag[] {
  if (!spells.length) return []
  const onPage = new Set(spells.flatMap(countsAs))
  return PICKABLE.filter((tag) => onPage.has(tag) || pick.has(tag))
}

/**
 * A pick as the browser's storage holds it: its tags, comma-separated.
 *
 * Anything that is no pickable tag is dropped, so a value written by hand or by another version
 * of the site reads as a smaller pick, never as an error.
 */
export function parsePick(stored: string | null): TagPick {
  const held = new Set((stored ?? '').split(','))
  return new Set(PICKABLE.filter((tag) => held.has(tag)))
}

export const formatPick = (pick: TagPick): string => PICKABLE.filter((tag) => pick.has(tag)).join(',')

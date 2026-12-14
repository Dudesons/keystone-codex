// ABOUTME: Whether a card carries a human's writing: the one rule the codex and mdt:report share.
// ABOUTME: Plain node loads it for scripts/card-audit.mjs, so its relative imports name their .ts file.

/**
 * The codex shows a card that fails `isWritten` as a stub, and `mdt:report` grades a card by it:
 * a written card whose mob left is writing lost, an unwritten one is only clutter. Two copies of
 * the rule drifted apart twice, so both now call this module.
 *
 * `npm run mdt:report` runs under plain node, which strips the types from a `.ts` file but
 * resolves no import that leaves out its extension. Everything this module imports from
 * `src/lib/` has to obey that too; `card-audit.test.mjs` runs the report's path in a child
 * process to prove it.
 */

import { holdsWriting } from './markdown.ts'

/** A spell's annotation as a card gives it: an empty YAML field parses to null. */
export interface SpellAnnotation {
  note?: string | null
  tag?: string | null
}

/** A spell carries writing when it has a note, or a tag that is not the scaffold's placeholder. */
export const isAnnotated = (spell: SpellAnnotation): boolean =>
  Boolean(spell.note || (spell.tag && spell.tag !== 'todo'))

/**
 * The prose a card's body holds, or `''` when it holds none.
 *
 * The scaffold's templates hold only HTML help comments, and the plan's puts headings over them.
 * Neither is writing, so a body holding nothing else is no prose.
 */
export function proseOf(body: string): string {
  const stripped = body.replace(/<!--[\s\S]*?-->/g, '').trim()
  return holdsWriting(stripped) ? stripped : ''
}

/** What a card's judgement is made of, its body already read through `proseOf`. */
export interface Judgement {
  prose: string
  trap?: string | null
  threat?: string | null
  /** As `parseTips` returns them: a malformed entry is dropped, and is no tip. */
  tips?: readonly unknown[]
  spells?: readonly SpellAnnotation[]
}

/**
 * A card counts as written as soon as a human has put a judgement in it: prose, a trap, a threat,
 * a tip, or at least one annotated spell.
 */
export const isWritten = ({ prose, trap, threat, tips, spells }: Judgement): boolean =>
  Boolean(prose || trap || threat || tips?.length || spells?.some(isAnnotated))

// ABOUTME: Types for spell-ids.mjs, so the codexData plugin's TypeScript shares the extraction's spell rule.
// ABOUTME: Only the shape collectSpellIds reads: a mob's spell list and a point of interest's spellId.

export function collectSpellIds(
  dungeons: Iterable<{
    enemies?: { spells?: { id: number }[] }[]
    pois?: { info?: { spellId?: number } }[]
  }>,
): number[]

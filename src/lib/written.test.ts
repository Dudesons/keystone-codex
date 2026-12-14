// ABOUTME: Tests the rule that decides whether a card carries writing, shared by the codex and mdt:report.
// ABOUTME: Each judgement is tried alone, so a rule that dropped one would fail that one's test.

import { describe, expect, it } from 'vitest'
import { isAnnotated, isWritten, proseOf } from './written'

describe('proseOf', () => {
  it('keeps the prose a body holds', () => {
    expect(proseOf('\nPull it into the corner.\n')).toBe('Pull it into the corner.')
  })

  it('reads the help comment the scaffold writes as no prose', () => {
    expect(proseOf('\n<!-- Free prose: positioning, focus order, cooldowns. -->\n')).toBe('')
  })

  it('reads headings over help comments as no prose', () => {
    expect(proseOf('## Route plan\n\n<!-- Pack order. -->\n\n## Affixes\n\n<!-- Week to week. -->\n')).toBe('')
  })

  it('keeps the whole body once one section holds writing', () => {
    // Which empty heading to leave out is the renderer's call, not this one's.
    expect(proseOf('## Route plan\n\nSkip the first pack.\n\n## Affixes\n')).toBe(
      '## Route plan\n\nSkip the first pack.\n\n## Affixes',
    )
  })
})

describe('isAnnotated', () => {
  it('counts a note, or a tag other than the placeholder the scaffold writes', () => {
    expect(isAnnotated({ note: 'Interrupt it.', tag: null })).toBe(true)
    expect(isAnnotated({ note: null, tag: 'kick' })).toBe(true)
    expect(isAnnotated({ note: null, tag: 'todo' })).toBe(false)
    expect(isAnnotated({})).toBe(false)
  })
})

describe('isWritten', () => {
  it('is false for a card the scaffold wrote and nobody touched', () => {
    expect(isWritten({ prose: '', trap: null, threat: null, spells: [{ tag: 'todo', note: null }] })).toBe(false)
  })

  it.each([
    ['prose', { prose: 'Pull it into the corner.' }],
    ['a trap', { prose: '', trap: 'The second cast kills.' }],
    ['a threat', { prose: '', threat: 'high' }],
    ['a tip', { prose: '', tips: [{ kind: 'text', text: 'Line it up behind the pillar.' }] }],
    ['one annotated spell', { prose: '', spells: [{ tag: 'todo' }, { tag: 'kick' }] }],
  ])('counts %s alone as writing', (_, card) => {
    expect(isWritten(card)).toBe(true)
  })
})

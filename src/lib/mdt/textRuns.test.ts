// ABOUTME: Tests the inline colours of an MDT text object, against the rules of MDT's own parser.
// ABOUTME: `Modules/PresetText.lua:91-125` in MDT, read at ptr-12.2.

import { describe, expect, it } from 'vitest'
import { hasVisibleText, parseTextRuns } from './textRuns'

describe('parseTextRuns', () => {
  it('gives plain text as one run with no colour of its own', () => {
    expect(parseTextRuns('pull this pack')).toEqual([{ text: 'pull this pack' }])
    expect(parseTextRuns('')).toEqual([])
  })

  it('colours what stands between a code and its end, and ignores the alpha', () => {
    expect(parseTextRuns('Kick |cff1EFF00Bolt|r first')).toEqual([
      { text: 'Kick ' },
      { text: 'Bolt', color: '1eff00' },
      { text: ' first' },
    ])
    expect(parseTextRuns('|c00ff8000lust|r')).toEqual([{ text: 'lust', color: 'ff8000' }])
  })

  it('colours to the end when nothing closes the code', () => {
    expect(parseTextRuns('then |cffff8000lust')).toEqual([{ text: 'then ' }, { text: 'lust', color: 'ff8000' }])
  })

  it('replaces a colour by one inside it, and goes back to none at the first end', () => {
    // MDT holds one current colour, not a stack: `|r` clears it.
    expect(parseTextRuns('|cffff0000a|cff00ff00b|rc')).toEqual([
      { text: 'a', color: 'ff0000' },
      { text: 'b', color: '00ff00' },
      { text: 'c' },
    ])
  })

  it('keeps line breaks in the run that holds them', () => {
    expect(parseTextRuns('one\n|cffff0000two\nthree|r')).toEqual([
      { text: 'one\n' },
      { text: 'two\nthree', color: 'ff0000' },
    ])
  })

  it('shows a doubled pipe, the way the game stores a typed one, as one', () => {
    expect(parseTextRuns('left || right')).toEqual([{ text: 'left | right' }])
    // The first pipe escapes the second, so what follows is no colour code.
    expect(parseTextRuns('||cffff0000red')).toEqual([{ text: '|cffff0000red' }])
  })

  it('leaves what is no code as it is written', () => {
    expect(parseTextRuns('a | b')).toEqual([{ text: 'a | b' }])
    expect(parseTextRuns('|cffxyz000no')).toEqual([{ text: '|cffxyz000no' }])
    expect(parseTextRuns('ends on |')).toEqual([{ text: 'ends on |' }])
  })

  it('makes each icon tag a run of its own, which keeps the tag as it is written', () => {
    expect(parseTextRuns('{skull} first {spell:1234}')).toEqual([
      { text: '{skull}', tag: 'skull' },
      { text: ' first ' },
      { text: '{spell:1234}', tag: 'spell:1234' },
    ])
    expect(parseTextRuns('|cffff0000on {Death Knight}|r{x}')).toEqual([
      { text: 'on ', color: 'ff0000' },
      { text: '{Death Knight}', color: 'ff0000', tag: 'Death Knight' },
      { text: '{x}', tag: 'x' },
    ])
  })

  it('leaves as text what MDT does not take for a tag', () => {
    expect(parseTextRuns('a { b } c {}')).toEqual([{ text: 'a ' }, { text: '{ b }', tag: ' b ' }, { text: ' c {}' }])
    expect(parseTextRuns('{skull and }')).toEqual([{ text: '{skull and }', tag: 'skull and ' }])
    expect(parseTextRuns('{{skull}}')).toEqual([{ text: '{' }, { text: '{skull}', tag: 'skull' }, { text: '}' }])
    expect(parseTextRuns('{skull')).toEqual([{ text: '{skull' }])
    expect(parseTextRuns('{sk|cffff0000ull|r}')).toEqual([{ text: '{sk' }, { text: 'ull', color: 'ff0000' }, { text: '}' }])
  })
})

describe('hasVisibleText', () => {
  it('is true as soon as one character shows', () => {
    expect(hasVisibleText('a')).toBe(true)
    expect(hasVisibleText('  |cffff0000x|r  ')).toBe(true)
    expect(hasVisibleText('{skull}')).toBe(true)
  })

  it('is false for nothing, for spaces and for colour codes alone', () => {
    expect(hasVisibleText('')).toBe(false)
    expect(hasVisibleText(' \n\t ')).toBe(false)
    expect(hasVisibleText('|cffff0000 |r')).toBe(false)
  })
})

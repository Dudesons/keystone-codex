// ABOUTME: Tests what an icon tag finds in the committed table, in both languages.
// ABOUTME: scripts/text-icons.test.mjs checks that the table itself is complete.

import { beforeAll, describe, expect, it } from 'vitest'
import { findTextIcon, loadTextIcons, type TextIconTable } from './textIcons'

let table: TextIconTable
beforeAll(async () => {
  table = (await loadTextIcons())!
})

describe('findTextIcon', () => {
  it('finds a spell of the picker, named in the reader’s language', () => {
    const { icon, text } = table.spells['2825']!
    expect(findTextIcon(table, { kind: 'spell', id: 2825 }, 'en')).toEqual({ icon, name: 'Bloodlust' })
    expect(findTextIcon(table, { kind: 'spell', id: 2825 }, 'fr')).toEqual({ icon, name: text.fr!.name })
    expect(text.fr!.name).not.toBe('Bloodlust')
  })

  it('finds a class by its name in either language, whichever the reader chose', () => {
    const warlock = { icon: 'classicon_warlock', name: 'Warlock' }
    expect(findTextIcon(table, { kind: 'name', name: 'warlock' }, 'en')).toEqual(warlock)
    expect(findTextIcon(table, { kind: 'name', name: 'démoniste' }, 'en')).toEqual(warlock)
    expect(findTextIcon(table, { kind: 'name', name: 'warlock' }, 'fr')).toEqual({ ...warlock, name: 'Démoniste' })
  })

  it('names a specialization with its class, as MDT’s picker does', () => {
    expect(findTextIcon(table, { kind: 'spec', id: 253 }, 'en')?.name).toBe('Beast Mastery Hunter')
    expect(findTextIcon(table, { kind: 'spec', id: 253 }, 'fr')?.name).toBe('Maîtrise des bêtes Chasseur')
  })

  it('finds nothing for what the table does not hold', () => {
    expect(findTextIcon(table, { kind: 'spell', id: 1 }, 'en')).toBeNull()
    expect(findTextIcon(table, { kind: 'spec', id: 1 }, 'en')).toBeNull()
    expect(findTextIcon(table, { kind: 'name', name: 'left' }, 'en')).toBeNull()
  })
})

// ABOUTME: Tests which Wowhead page a label is read from: the live game's, or the test realm's.
// ABOUTME: Only the network is replaced: every answer is a captured Wowhead response, served by its address.

import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { fetchLabel } from './wowhead-fetch.mjs'
import { buildNpcText, buildSpellText, parseNpcTooltip, parseTooltip } from './wowhead-tooltip.mjs'

const live = (kind, id, locale) => `https://nether.wowhead.com/tooltip/${kind}/${id}?dataEnv=1&locale=${locale}`
const testRealm = (kind, id) => `https://nether.wowhead.com/ptr-2/tooltip/${kind}/${id}?locale=0`

/** Wowhead holding these captures alone, and the addresses it was asked for. Null is `fetchRetry`'s 404. */
function wowhead(captures) {
  const asked = []
  const get = async (url) => {
    asked.push(url)
    if (!captures[url]) return null
    const file = new URL(`./__fixtures__/wowhead/${captures[url]}.json`, import.meta.url)
    return new Response(fs.readFileSync(fileURLToPath(file)))
  }
  return { asked, get }
}

const spellLabel = (id, get) => fetchLabel('spell', id, parseTooltip, (entries) => buildSpellText(id, entries), get)

describe('fetchLabel', () => {
  it('reads a spell the live game has in every language, and never asks the test realm', async () => {
    const { asked, get } = wowhead({
      [live('spell', 1_306_911, 0)]: 'dismember.en',
      [live('spell', 1_306_911, 2)]: 'dismember.fr',
    })
    const label = await spellLabel(1_306_911, get)
    expect(Object.keys(label.text)).toEqual(['en', 'fr'])
    expect(label.ptr).toBeUndefined()
    expect(asked).toEqual([live('spell', 1_306_911, 0), live('spell', 1_306_911, 2)])
  })

  it('reads from the test realm a spell the live game lacks, and marks it', async () => {
    const { get } = wowhead({ [testRealm('spell', 1_325_286)]: 'frost-bolt.ptr' })
    expect(await spellLabel(1_325_286, get)).toEqual({
      id: 1_325_286,
      ptr: true,
      icon: 'spell_frost_frostbolt02',
      text: {
        en: {
          name: 'Frost Bolt',
          range: '40 yd range',
          castTime: '2.5 sec cast',
          description: 'Inflicts 12 Frost damage to an enemy.',
        },
      },
      warnings: [],
    })
  })

  it('asks the test realm for English alone, since it answers in English whatever the language', async () => {
    const { asked, get } = wowhead({ [testRealm('spell', 1_325_286)]: 'frost-bolt.ptr' })
    await spellLabel(1_325_286, get)
    expect(asked).toEqual([live('spell', 1_325_286, 0), testRealm('spell', 1_325_286)])
  })

  it('does the same for a creature', async () => {
    const { get } = wowhead({ [testRealm('npc', 276_004)]: 'npc-sadistic-mindbender.ptr' })
    const label = await fetchLabel(
      'npc',
      276_004,
      parseNpcTooltip,
      (entries) => buildNpcText(276_004, 'Sadistic Mindbender', entries),
      get,
    )
    expect(label).toEqual({
      id: 276_004,
      ptr: true,
      text: { en: { name: 'Sadistic Mindbender', type: 'Humanoid' } },
      warnings: [],
    })
  })

  it('reports an id neither game has', async () => {
    const { get } = wowhead({})
    expect(await spellLabel(1_300_666, get)).toEqual({ id: 1_300_666, missing: true })
  })
})

// ABOUTME: Tests the narrow-screen view switch: what it offers, what it marks as in front, and
// ABOUTME: what a press reports, in both languages.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { View } from '../lib/docking'
import { renderEn, renderFr } from '../test/render'
import ViewSwitch from './ViewSwitch'

afterEach(cleanup)

const labels = (group: HTMLElement) => within(group).getAllByRole('button').map((b) => b.textContent)
const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed')

describe('ViewSwitch', () => {
  it('offers the views it is given, in order, the right panel named after its page', () => {
    renderEn(<ViewSwitch mode="route" views={['tools', 'map', 'panel']} front="panel" onChoose={() => {}} />)
    expect(labels(screen.getByRole('group', { name: 'Show' }))).toEqual(['Mob & tools', 'Map', 'Route'])
  })

  it('names the codex page’s panel after its tab', () => {
    renderEn(<ViewSwitch mode="codex" views={['map', 'panel']} front="panel" onChoose={() => {}} />)
    expect(labels(screen.getByRole('group', { name: 'Show' }))).toEqual(['Map', 'Codex'])
  })

  it('names the middle view after the briefing on a route’s briefing', () => {
    renderEn(<ViewSwitch mode="route" view="briefing" views={['map', 'panel']} front="map" onChoose={() => {}} />)
    expect(labels(screen.getByRole('group', { name: 'Show' }))).toEqual(['Briefing', 'Route'])
    expect(pressed('Briefing')).toBe('true')
  })

  it('reports the briefing pressed as the middle view', () => {
    const chosen: View[] = []
    renderEn(
      <ViewSwitch mode="route" view="briefing" views={['map', 'panel']} front="panel" onChoose={(v) => chosen.push(v)} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Briefing' }))
    expect(chosen).toEqual(['map'])
  })

  it('marks what is in front as pressed, and nothing else', () => {
    renderEn(<ViewSwitch mode="codex" views={['map', 'panel']} front="map" onChoose={() => {}} />)
    expect(pressed('Map')).toBe('true')
    expect(pressed('Codex')).toBe('false')
  })

  it('reports each view pressed', () => {
    const chosen: View[] = []
    renderEn(
      <ViewSwitch mode="route" views={['tools', 'map', 'panel']} front="panel" onChoose={(v) => chosen.push(v)} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Mob & tools' }))
    fireEvent.click(screen.getByRole('button', { name: 'Map' }))
    expect(chosen).toEqual(['tools', 'map'])
  })

  it('renders nothing when there is nothing to switch between', () => {
    const { container } = renderEn(<ViewSwitch mode="codex" views={[]} front="map" onChoose={() => {}} />)
    expect(container.innerHTML).toBe('')
  })

  it('speaks French', () => {
    renderFr(<ViewSwitch mode="route" views={['tools', 'map', 'panel']} front="map" onChoose={() => {}} />)
    expect(labels(screen.getByRole('group', { name: 'Afficher' }))).toEqual(['Fiche & outils', 'Carte', 'Route'])
  })

  it('names the briefing in French', () => {
    renderFr(<ViewSwitch mode="route" view="briefing" views={['map', 'panel']} front="map" onChoose={() => {}} />)
    expect(labels(screen.getByRole('group', { name: 'Afficher' }))).toEqual(['Briefing', 'Route'])
  })
})

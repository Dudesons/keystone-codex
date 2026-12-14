// ABOUTME: Tests the hooks that say whether the window is at least so wide, or so tall.
// ABOUTME: Sizes go through the test viewport's `matchMedia`; the hooks through a real render.

// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { installMatchMedia, layOutAt } from '../test/viewport'
import { useMinHeight, useMinWidth } from './media'

afterEach(cleanup)
beforeAll(installMatchMedia)
beforeEach(() => layOutAt(1280))

describe('useMinHeight', () => {
  it.each([
    [499, false],
    [500, true],
  ])('at %i px tall says %s for 500', (height, tall) => {
    layOutAt(1280, height)
    expect(renderHook(() => useMinHeight(500)).result.current).toBe(tall)
  })

  it('follows the window as it shortens', () => {
    const { result } = renderHook(() => useMinHeight(500))
    expect(result.current).toBe(true)
    act(() => layOutAt(1280, 375))
    expect(result.current).toBe(false)
  })

  it('answers to the height alone', () => {
    layOutAt(375, 812)
    expect(renderHook(() => useMinHeight(500)).result.current).toBe(true)
  })
})

describe('useMinWidth', () => {
  it('answers to the width alone', () => {
    layOutAt(812, 375)
    expect(renderHook(() => useMinWidth(640)).result.current).toBe(true)
  })
})

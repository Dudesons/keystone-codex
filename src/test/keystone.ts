// ABOUTME: A key at a level, in a Fortified week unless a test says otherwise.
// ABOUTME: The week only matters from +7 to +9: below, no affix is active, and above, both are.

import type { Keystone, WeeklyAffix } from '../lib/keyRules'

export const keyAt = (level: number, affix: WeeklyAffix = 'fortified'): Keystone => ({ level, affix })

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { duelist_token, duel_token } from '@underware/pistols-sdk/pistols/tokens'
import { renderDuelToken, renderDuelistToken } from '@/pistols/tokens'
import { expectValidSvg } from '../helpers'

// wrap the SDK renderers so each test can make them fail
const failures = vi.hoisted(() => ({ duelist: 0, duel: 0 }))
vi.mock('@underware/pistols-sdk/pistols/tokens', async (importOriginal) => {
  const original = await importOriginal<typeof import('@underware/pistols-sdk/pistols/tokens')>()
  const wrap = <F extends (...args: any[]) => Promise<string>>(key: 'duelist' | 'duel', fn: F) =>
    vi.fn(async (...args: Parameters<F>) => {
      if (failures[key] > 0) {
        failures[key]--
        throw new TypeError('SDK exploded')
      }
      return fn(...args)
    })
  return {
    ...original,
    duelist_token: { ...original.duelist_token, renderSvg: wrap('duelist', original.duelist_token.renderSvg) },
    duel_token: { ...original.duel_token, renderSvg: wrap('duel', original.duel_token.renderSvg) },
  }
})
vi.mock('@cartridge/controller', () => ({ lookupAddresses: vi.fn(async () => new Map()) }))

beforeEach(() => {
  failures.duelist = 0
  failures.duel = 0
  vi.mocked(duelist_token.renderSvg).mockClear()
  vi.mocked(duel_token.renderSvg).mockClear()
})

describe('duelist token render fallback', () => {
  it('retries with safe props (keeping id and username) when the renderer throws', async () => {
    failures.duelist = 1
    const { svg, degraded } = await renderDuelistToken(42n, new URLSearchParams({ username: 'kept', archetype: 'Villainous', fame: '2000' }))
    expect(degraded).toBe(true)
    expectValidSvg(svg)
    const calls = vi.mocked(duelist_token.renderSvg).mock.calls
    expect(calls).toHaveLength(2)
    expect(calls[1][0]).toMatchObject({ duelist_id: 42n, username: 'kept', archetype: 'Undefined', fame: 0 })
    expect(console.error).toHaveBeenCalled()
  })

  it('returns a static placeholder when even the safe render throws', async () => {
    failures.duelist = 2
    const { svg, degraded } = await renderDuelistToken(42n, new URLSearchParams())
    expect(degraded).toBe(true)
    expectValidSvg(svg)
    expect(svg.includes('Duelist #42')).toBe(true)
  })
})

describe('duel token render fallback', () => {
  it('retries with safe props when the renderer throws', async () => {
    failures.duel = 1
    const { svg } = await renderDuelToken(9n, new URLSearchParams({ username_a: 'a', state: 'Resolved' }))
    expectValidSvg(svg)
    expect(vi.mocked(duel_token.renderSvg).mock.calls[1][0]).toMatchObject({ duel_id: 9n, username_a: 'a', state: 'Null' })
  })

  it('returns a static placeholder when even the safe render throws', async () => {
    failures.duel = 2
    const { svg } = await renderDuelToken(9n, new URLSearchParams())
    expectValidSvg(svg)
    expect(svg.includes('Duel #9')).toBe(true)
  })
})

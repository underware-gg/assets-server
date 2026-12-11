import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NAMESPACE } from '@underware/pistols-sdk/pistols/config'
import { makeDojoProvider } from '@/pistols/config'
import { emit_player_social_link, get_duel_deck, make_bot_salt, reveal_moves } from '@/pistols/contractCalls'

const fake = vi.hoisted(() => ({
  execute: vi.fn(),
  waitForTransaction: vi.fn(),
  getDuelDeck: vi.fn(),
  makeSalt: vi.fn(),
  buildRevealMovesCalldata: vi.fn((...args: unknown[]) => ({ call: 'reveal_moves', args })),
  buildEmitPlayerSocialLinkCalldata: vi.fn((...args: unknown[]) => ({ call: 'emit_player_social_link', args })),
}))
vi.mock('@/pistols/config', () => ({
  makeDojoProvider: vi.fn(() => ({
    dojoProvider: { execute: fake.execute, provider: { waitForTransaction: fake.waitForTransaction } },
    account: {},
    world: {
      game: { getDuelDeck: fake.getDuelDeck, buildRevealMovesCalldata: fake.buildRevealMovesCalldata },
      bot_player: { makeSalt: fake.makeSalt },
      community: { buildEmitPlayerSocialLinkCalldata: fake.buildEmitPlayerSocialLinkCalldata },
    },
  })),
}))

beforeEach(() => {
  fake.execute.mockReset().mockResolvedValue({ transaction_hash: '0xtx' })
  fake.waitForTransaction.mockReset().mockResolvedValue({})
})

describe('read calls', () => {
  it('get_duel_deck', async () => {
    fake.getDuelDeck.mockResolvedValue([[1, 2], [3]])
    expect(await get_duel_deck('SN_SEPOLIA' as any, 5n)).toEqual([[1, 2], [3]])
    expect(makeDojoProvider).toHaveBeenCalledWith('SN_SEPOLIA')
    expect(fake.getDuelDeck).toHaveBeenCalledWith(5n)
  })

  it('make_bot_salt', async () => {
    fake.makeSalt.mockResolvedValue(99n)
    expect(await make_bot_salt('SN_MAIN' as any, 5n)).toBe(99n)
    expect(fake.makeSalt).toHaveBeenCalledWith(5n)
  })
})

describe('write calls', () => {
  it('reveal_moves executes one call per reveal and waits for the tx', async () => {
    const reveals = [
      { revealed: true, duelistId: 1n, salt: 11n, moves: [1, 2] },
      { revealed: true, duelistId: 2n, salt: 22n, moves: [3, 4] },
    ]
    expect(await reveal_moves('SN_MAIN' as any, 7n, reveals)).toBe(true)
    expect(fake.buildRevealMovesCalldata).toHaveBeenNthCalledWith(1, 1n, 7n, 11n, [1, 2])
    expect(fake.buildRevealMovesCalldata).toHaveBeenNthCalledWith(2, 2n, 7n, 22n, [3, 4])
    const [, calls, namespace, details] = fake.execute.mock.calls[0]
    expect(calls).toHaveLength(2)
    expect(namespace).toBe(NAMESPACE)
    expect(details).toEqual({ version: 3 })
    expect(fake.waitForTransaction).toHaveBeenCalledWith('0xtx', { retryInterval: 200 })
  })

  it('emit_player_social_link', async () => {
    expect(await emit_player_social_link('SN_MAIN' as any, 'Discord' as any, '0xabc', 'user', '123', 'av')).toBe(true)
    const args = fake.buildEmitPlayerSocialLinkCalldata.mock.calls[0]
    expect(args.slice(1)).toEqual(['0xabc', 'user', '123', 'av'])
    expect(fake.execute).toHaveBeenCalledTimes(1)
  })

  it('propagates tx failures', async () => {
    fake.execute.mockRejectedValue(new Error('out of gas'))
    await expect(reveal_moves('SN_MAIN' as any, 7n, [])).rejects.toThrow('out of gas')
  })
})

import { describe, expect, it, vi } from 'vitest'
import { ChainId } from '@underware/pistols-sdk/pistols/config'

const loadModule = async (env: Record<string, string> = {}) => {
  vi.resetModules()
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v)
  return import('@/pistols/config')
}

describe('getConfig', () => {
  it('returns mainnet and sepolia configs', async () => {
    const { getConfig } = await loadModule()
    const main = getConfig(ChainId.SN_MAIN)
    const sepolia = getConfig(ChainId.SN_SEPOLIA)
    expect(main.chainId).toBe('SN_MAIN')
    expect(sepolia.chainId).toBe('SN_SEPOLIA')
    expect(main.sqlUrl).toMatch(/^https?:\/\//)
    expect(sepolia.sqlUrl).toMatch(/^https?:\/\//)
    expect(main.sqlUrl).not.toBe(sepolia.sqlUrl)
  })

  it('applies RPC_URL / SLOT_NAME env overrides to mainnet', async () => {
    const { getConfig } = await loadModule({ RPC_URL: 'https://override.rpc', SLOT_NAME: 'my-slot' })
    const main = getConfig(ChainId.SN_MAIN)
    expect(JSON.stringify(main)).toContain('https://override.rpc')
    expect(JSON.stringify(main)).toContain('my-slot')
    expect(JSON.stringify(getConfig(ChainId.SN_SEPOLIA))).not.toContain('https://override.rpc')
  })
})

describe('makeDojoProvider', () => {
  it('builds provider, server account and world (no network)', async () => {
    const { makeDojoProvider } = await loadModule({ STARKNET_ACCOUNT: '0xabc', STARKNET_KEY: '0x1' })
    const { dojoProvider, account, world } = makeDojoProvider(ChainId.SN_SEPOLIA)
    expect(dojoProvider).toBeDefined()
    expect(BigInt(account.address)).toBe(0xabcn)
    expect(typeof world.game.getDuelDeck).toBe('function')
    expect(typeof world.game.buildRevealMovesCalldata).toBe('function')
    expect(typeof world.bot_player.makeSalt).toBe('function')
    expect(typeof world.community.buildEmitPlayerSocialLinkCalldata).toBe('function')
  })

  it('fails without server account env', async () => {
    const { makeDojoProvider } = await loadModule({ STARKNET_ACCOUNT: '', STARKNET_KEY: '' })
    expect(() => makeDojoProvider(ChainId.SN_SEPOLIA)).toThrow('Missing STARKNET_ACCOUNT')
  })
})

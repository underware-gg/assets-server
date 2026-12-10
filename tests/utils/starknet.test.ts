import { describe, expect, it, vi } from 'vitest'
import { Account, RpcProvider } from 'starknet'

const loadModule = async (env: Record<string, string> = {}) => {
  vi.resetModules()
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v)
  return import('@/utils/starknet')
}

describe('getCartridgeRpcUrl', () => {
  it('returns the Cartridge RPC per chain', async () => {
    const { getCartridgeRpcUrl } = await loadModule()
    expect(getCartridgeRpcUrl('SN_MAIN')).toMatch(/^https:\/\/api\.cartridge\.gg\/x\/starknet\/mainnet\/rpc\//)
    expect(getCartridgeRpcUrl('SN_SEPOLIA')).toMatch(/^https:\/\/api\.cartridge\.gg\/x\/starknet\/sepolia\/rpc\//)
    expect(getCartridgeRpcUrl('KATANA_LOCAL')).toBe('http://127.0.0.1:5050')
  })

  it('lets RPC_URL override mainnet only', async () => {
    const { getCartridgeRpcUrl } = await loadModule({ RPC_URL: 'https://my.rpc' })
    expect(getCartridgeRpcUrl('SN_MAIN')).toBe('https://my.rpc')
    expect(getCartridgeRpcUrl('SN_SEPOLIA')).not.toBe('https://my.rpc')
  })

  it('throws on unknown chains', async () => {
    const { getCartridgeRpcUrl, makeRpcProvider } = await loadModule()
    expect(() => getCartridgeRpcUrl('SN_GOERLI')).toThrow('Invalid chainId')
    expect(() => makeRpcProvider('')).toThrow('Invalid chainId')
  })
})

describe('makeRpcProvider', () => {
  it('builds a provider', async () => {
    const { makeRpcProvider } = await loadModule()
    expect(makeRpcProvider('SN_SEPOLIA')).toBeInstanceOf(RpcProvider)
  })
})

describe('makeStarknetAccount', () => {
  it('requires STARKNET_ACCOUNT and STARKNET_KEY', async () => {
    const { makeStarknetAccount, makeRpcProvider } = await loadModule({ STARKNET_ACCOUNT: '', STARKNET_KEY: '' })
    const provider = makeRpcProvider('SN_SEPOLIA')
    expect(() => makeStarknetAccount(provider)).toThrow('Missing STARKNET_ACCOUNT')
    vi.stubEnv('STARKNET_ACCOUNT', '0x123')
    expect(() => makeStarknetAccount(provider)).toThrow('Missing STARKNET_KEY')
  })

  it('builds the server account', async () => {
    const { makeStarknetAccount, makeRpcProvider } = await loadModule({ STARKNET_ACCOUNT: '0x123', STARKNET_KEY: '0x1' })
    const account = makeStarknetAccount(makeRpcProvider('SN_SEPOLIA'))
    expect(account).toBeInstanceOf(Account)
    expect(BigInt(account.address)).toBe(0x123n)
  })
})

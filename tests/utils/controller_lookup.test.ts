import { beforeEach, describe, expect, it, vi } from 'vitest'
import { lookupAddresses } from '@cartridge/controller'
import { CHARACTER_NAMES } from '@underware/pistols-sdk/pistols/constants'
import { getControllerUsername, lookupControllerUsername } from '@/utils/controller_lookup'
import { ADDRESS_B } from '../helpers'

vi.mock('@cartridge/controller', () => ({
  lookupAddresses: vi.fn(),
}))
const mockLookup = vi.mocked(lookupAddresses)

describe('getControllerUsername', () => {
  beforeEach(() => {
    mockLookup.mockReset()
  })

  it('resolves a Cartridge username', async () => {
    mockLookup.mockResolvedValue(new Map([[ADDRESS_B, 'mataleone']]))
    await expect(getControllerUsername(ADDRESS_B)).resolves.toBe('mataleone')
    expect(mockLookup).toHaveBeenCalledWith([ADDRESS_B])
  })

  it('normalizes the address before lookup (bigint and zero-padded hex)', async () => {
    mockLookup.mockResolvedValue(new Map([[ADDRESS_B, 'mataleone']]))
    await expect(getControllerUsername(BigInt(ADDRESS_B))).resolves.toBe('mataleone')
    await expect(getControllerUsername('0x0' + ADDRESS_B.slice(2))).resolves.toBe('mataleone')
    expect(mockLookup).toHaveBeenLastCalledWith([ADDRESS_B])
  })

  it('returns the character name without calling Cartridge', async () => {
    const [address, name] = Object.entries(CHARACTER_NAMES)[1]
    await expect(getControllerUsername(address)).resolves.toBe(name)
    await expect(getControllerUsername(address.toLowerCase())).resolves.toBe(name)
    expect(mockLookup).not.toHaveBeenCalled()
  })

  it('returns empty when the address has no username', async () => {
    mockLookup.mockResolvedValue(new Map())
    await expect(getControllerUsername(ADDRESS_B)).resolves.toBe('')
  })

  it('never throws when Cartridge is down (the production 500 bug)', async () => {
    mockLookup.mockRejectedValue(new Error('HTTP error! status: 502'))
    await expect(getControllerUsername(ADDRESS_B)).resolves.toBe('')
    expect(console.warn).toHaveBeenCalled()
  })

  it('gives up after the timeout when Cartridge hangs', async () => {
    mockLookup.mockReturnValue(new Promise(() => {}))
    const start = Date.now()
    await expect(getControllerUsername(ADDRESS_B, 50)).resolves.toBe('')
    expect(Date.now() - start).toBeLessThan(1000)
  })

  it('never throws on an invalid address', async () => {
    await expect(getControllerUsername('not-an-address')).resolves.toBe('')
    expect(mockLookup).not.toHaveBeenCalled()
  })
})

describe('lookupControllerUsername', () => {
  beforeEach(() => {
    mockLookup.mockReset()
  })

  it('reports success, including when there is no username', async () => {
    mockLookup.mockResolvedValue(new Map([[ADDRESS_B, 'p']]))
    await expect(lookupControllerUsername(ADDRESS_B)).resolves.toEqual({ username: 'p', failed: false })
    mockLookup.mockResolvedValue(new Map())
    await expect(lookupControllerUsername(ADDRESS_B)).resolves.toEqual({ username: '', failed: false })
  })

  it('reports characters as success', async () => {
    const [address, name] = Object.entries(CHARACTER_NAMES)[1]
    await expect(lookupControllerUsername(address)).resolves.toEqual({ username: name, failed: false })
  })

  it.each([
    ['HTTP error', () => mockLookup.mockRejectedValue(new Error('502'))],
    ['timeout', () => mockLookup.mockReturnValue(new Promise(() => {}))],
  ])('reports failure on %s', async (_, setup) => {
    setup()
    await expect(lookupControllerUsername(ADDRESS_B, 50)).resolves.toEqual({ username: '', failed: true })
  })

  it('reports failure on invalid address', async () => {
    await expect(lookupControllerUsername('nope')).resolves.toEqual({ username: '', failed: true })
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { shortString } from 'starknet'
import { verify_message } from '@/utils/controller'
import { ADDRESS_B } from '../helpers'

const contract = vi.hoisted(() => ({ is_valid_signature: vi.fn(), options: [] as unknown[] }))
vi.mock('starknet', async (importOriginal) => {
  const original = await importOriginal<typeof import('starknet')>()
  return {
    ...original,
    Contract: vi.fn(function (this: unknown, options: unknown) {
      contract.options.push(options)
      return { is_valid_signature: contract.is_valid_signature }
    }),
  }
})

const params = { address: ADDRESS_B, chainId: 'SN_MAIN', messageHash: '0x1234', signature: ['0x1', '0x2'] }

beforeEach(() => {
  contract.is_valid_signature.mockReset()
  contract.options = []
})

describe('verify_message', () => {
  it('calls is_valid_signature on the account contract', async () => {
    contract.is_valid_signature.mockResolvedValue(BigInt(shortString.encodeShortString('VALID')))
    await expect(verify_message(params)).resolves.toBe(true)
    expect(contract.is_valid_signature).toHaveBeenCalledWith('0x1234', ['0x1', '0x2'])
    expect(contract.options[0]).toMatchObject({ address: ADDRESS_B })
  })

  it.each([0n, 1n, BigInt(shortString.encodeShortString('INVALID'))])('rejects result %s', async (result) => {
    contract.is_valid_signature.mockResolvedValue(result)
    await expect(verify_message(params)).resolves.toBe(false)
  })

  it('propagates contract errors (routes handle them)', async () => {
    contract.is_valid_signature.mockRejectedValue(new Error('not deployed'))
    await expect(verify_message(params)).rejects.toThrow('not deployed')
  })

  it('throws on unknown chain', async () => {
    await expect(verify_message({ ...params, chainId: 'NOPE' })).rejects.toThrow('Invalid chainId')
  })
})

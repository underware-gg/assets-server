import { beforeEach, describe, expect, it, vi } from 'vitest'
import { poseidon } from '@underware/pistols-sdk/starknet'
import { verify_message } from '@/utils/controller'
import { generate_salt } from '@/app/api/controller/salt'
import { POST as postSalt, OPTIONS as optionsSalt } from '@/app/api/controller/salt/route'
import { POST as postVerify, OPTIONS as optionsVerify } from '@/app/api/controller/verify/route'
import { ADDRESS_B, makeRequest } from '../helpers'

vi.mock('@/utils/controller', () => ({ verify_message: vi.fn() }))
const mockVerify = vi.mocked(verify_message)

const params = { address: ADDRESS_B, chainId: 'SN_MAIN', messageHash: '0x1234', signature: ['0x1', '0x2'] }
const post = (body: unknown) => new Request('https://x/api', { method: 'POST', body: JSON.stringify(body) })

beforeEach(() => {
  mockVerify.mockReset()
})

describe('generate_salt', () => {
  it('is poseidon(address, messageHash, SALT_PRIVATE_KEY)', () => {
    expect(generate_salt(ADDRESS_B, '0x1234')).toBe(poseidon([ADDRESS_B, '0x1234', '0x123456789abcdef']))
  })

  it('is deterministic and depends on every input', () => {
    const salt = generate_salt(ADDRESS_B, 0x1234n)
    expect(generate_salt(BigInt(ADDRESS_B), '0x1234')).toBe(salt)
    expect(generate_salt(ADDRESS_B, 0x1235n)).not.toBe(salt)
    expect(generate_salt('0x1', 0x1234n)).not.toBe(salt)
    vi.stubEnv('SALT_PRIVATE_KEY', '0x999')
    expect(generate_salt(ADDRESS_B, 0x1234n)).not.toBe(salt)
  })

  it.each([
    ['zero address', 0, '0x1234'],
    ['zero hash', ADDRESS_B, 0],
    ['invalid address', 'abc', '0x1234'],
  ])('returns null for %s', (_, address, hash) => {
    expect(generate_salt(address as string, hash as string)).toBeNull()
  })

  it('returns null without SALT_PRIVATE_KEY', () => {
    vi.stubEnv('SALT_PRIVATE_KEY', '')
    expect(generate_salt(ADDRESS_B, '0x1234')).toBeNull()
  })
})

describe('POST /api/controller/salt', () => {
  it('returns the salt for a valid signature', async () => {
    mockVerify.mockResolvedValue(true)
    const body = await (await postSalt(post(params))).json()
    expect(BigInt(body.salt)).toBe(generate_salt(ADDRESS_B, '0x1234'))
    expect(mockVerify).toHaveBeenCalledWith(params)
  })

  it('refuses an invalid signature', async () => {
    mockVerify.mockResolvedValue(false)
    expect(await (await postSalt(post(params))).json()).toEqual({ error: 'Invalid signature' })
  })

  it('reports verification errors', async () => {
    mockVerify.mockRejectedValue(new Error('rpc down'))
    expect(await (await postSalt(post(params))).json()).toEqual({ error: 'Error verifying signature', message: 'rpc down' })
  })

  it('reports salt generation failure (missing key)', async () => {
    vi.stubEnv('SALT_PRIVATE_KEY', '')
    mockVerify.mockResolvedValue(true)
    expect(await (await postSalt(post(params))).json()).toEqual({ error: 'Error generating salt' })
  })

  it('answers CORS preflight', async () => {
    const response = await optionsSalt(makeRequest('/x', { method: 'OPTIONS' }))
    expect(response.status).toBe(204)
    expect(response.headers.get('Access-Control-Allow-Methods')).toContain('POST')
  })
})

describe('POST /api/controller/verify', () => {
  it.each([true, false])('returns verified=%s', async (verified) => {
    mockVerify.mockResolvedValue(verified)
    const response = await postVerify(post(params))
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*')
    expect(await response.json()).toEqual({ verified })
  })

  it('returns the error on failure', async () => {
    mockVerify.mockRejectedValue(new Error('bad'))
    expect(await (await postVerify(post(params))).json()).toEqual({ verified: false, error: 'bad' })
  })

  it('answers CORS preflight', async () => {
    expect((await optionsVerify(makeRequest('/x', { method: 'OPTIONS' }))).status).toBe(204)
  })
})

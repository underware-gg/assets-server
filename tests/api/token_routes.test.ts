import { beforeEach, describe, expect, it, vi } from 'vitest'
import { lookupAddresses } from '@cartridge/controller'
import { GET as getDuelistImage } from '@/app/api/pistols/duelist_token/[duelist_id]/image/route'
import { GET as getDuelImage } from '@/app/api/pistols/duel_token/[duel_id]/image/route'
import { ADDRESS_B, PROD_DUELIST_URL, PROD_DUEL_URL, expectValidSvg, makeParams, makeRequest } from '../helpers'

vi.mock('@cartridge/controller', () => ({ lookupAddresses: vi.fn() }))
const mockLookup = vi.mocked(lookupAddresses)

const cartridgeDown = () => mockLookup.mockRejectedValue(new Error('HTTP error! status: 502'))
const cartridgeUp = () => mockLookup.mockImplementation(async ([a]) => new Map([[a, 'player']]))

async function expectSvgResponse(response: Response) {
  expect(response.status).toBe(200)
  expect(response.headers.get('Content-Type')).toBe('image/svg+xml')
  expect(response.headers.get('Cache-Control')).toMatch(/^public, max-age=\d+/)
  expect(response.headers.get('CDN-Cache-Control')).toMatch(/^public, max-age=\d+/)
  const svg = await response.text()
  expectValidSvg(svg)
  return svg
}

beforeEach(() => {
  mockLookup.mockReset()
})

describe('GET /api/pistols/duelist_token/[duelist_id]/image', () => {
  it.each([
    ['Cartridge up', cartridgeUp, '~ player ~'],
    ['Cartridge down', cartridgeDown, '~ Unknown ~'],
  ])('renders the production URL (%s)', async (_, setup, expectedName) => {
    setup()
    const svg = await expectSvgResponse(await getDuelistImage(makeRequest(PROD_DUELIST_URL), makeParams({ duelist_id: '5857' })))
    expect(svg.includes(expectedName)).toBe(true)
  })

  it('renders with no query params', async () => {
    await expectSvgResponse(await getDuelistImage(makeRequest('/api/pistols/duelist_token/1/image'), makeParams({ duelist_id: '1' })))
    expect(mockLookup).not.toHaveBeenCalled()
  })

  it('accepts a hex id', async () => {
    const svg = await expectSvgResponse(await getDuelistImage(makeRequest('/x'), makeParams({ duelist_id: '0x10' })))
    expect(svg.includes('#16')).toBe(true)
  })

  it.each(['abc', '', '-1', '1.5'])('returns 400 for invalid id %j', async (duelist_id) => {
    const response = await getDuelistImage(makeRequest('/x'), makeParams({ duelist_id }))
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ error: expect.stringContaining('Invalid duelist_id') })
  })

  it('renders with garbage params', async () => {
    cartridgeDown()
    await expectSvgResponse(await getDuelistImage(
      makeRequest(`/x?owner=%%%&archetype=%3Cscript%3E&profile_type=x&fame=-&username=%3C%26%3E&lives=1e9`),
      makeParams({ duelist_id: '1' }),
    ))
  })
})

describe('GET /api/pistols/duel_token/[duel_id]/image', () => {
  it.each([['Cartridge up', cartridgeUp], ['Cartridge down', cartridgeDown]])('renders the production URL (%s)', async (_, setup) => {
    setup()
    const svg = await expectSvgResponse(await getDuelImage(makeRequest(PROD_DUEL_URL), makeParams({ duel_id: '9415' })))
    expect(svg.includes('RANKED DUEL')).toBe(true)
  })

  it('renders with no query params', async () => {
    await expectSvgResponse(await getDuelImage(makeRequest('/x'), makeParams({ duel_id: '1' })))
  })

  it('renders when only one address is given', async () => {
    cartridgeDown()
    await expectSvgResponse(await getDuelImage(makeRequest(`/x?address_b=${ADDRESS_B}`), makeParams({ duel_id: '1' })))
    expect(mockLookup).toHaveBeenCalledTimes(1)
  })

  it.each(['abc', '', '0x', 'NaN'])('returns 400 for invalid id %j', async (duel_id) => {
    const response = await getDuelImage(makeRequest('/x'), makeParams({ duel_id }))
    expect(response.status).toBe(400)
  })
})

describe('token cache headers', () => {
  it('caches resolved tokens long', async () => {
    cartridgeUp()
    const response = await getDuelistImage(makeRequest(PROD_DUELIST_URL), makeParams({ duelist_id: '5857' }))
    expect(response.headers.get('Cache-Control')).toContain('max-age=86400')
    expect(response.headers.get('CDN-Cache-Control')).toContain('max-age=2592000')
  })

  it('caches tokens briefly while Cartridge is down', async () => {
    cartridgeDown()
    for (const response of [
      await getDuelistImage(makeRequest(PROD_DUELIST_URL), makeParams({ duelist_id: '5857' })),
      await getDuelImage(makeRequest(PROD_DUEL_URL), makeParams({ duel_id: '9415' })),
    ]) {
      expect(response.headers.get('Cache-Control')).toBe('public, max-age=60')
      expect(response.headers.get('CDN-Cache-Control')).toBe('public, max-age=300')
    }
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { lookupAddresses } from '@cartridge/controller'
import { constants } from '@underware/pistols-sdk/pistols/gen'
import {
  UNKNOWN_USERNAME,
  buildDuelProps,
  buildDuelistProps,
  escapeXml,
  isZeroAddress,
  renderDuelToken,
  renderDuelistToken,
  renderFallbackSvg,
  sanitizeAddress,
  sanitizeEnum,
  tokenHeaders,
} from '@/pistols/tokens'
import { ADDRESS_A, ADDRESS_B, expectValidSvg } from '../helpers'

vi.mock('@cartridge/controller', () => ({
  lookupAddresses: vi.fn(),
}))
const mockLookup = vi.mocked(lookupAddresses)

const qs = (params: Record<string, string | number | boolean>) =>
  new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))

const usernameOf = (svg: string) => svg.match(/~ ([^~]*) ~/)?.[1]

beforeEach(() => {
  mockLookup.mockReset()
  mockLookup.mockResolvedValue(new Map())
})

//--------------------------------
// sanitizers
//
describe('sanitizeEnum', () => {
  it('accepts bare and Enum:: prefixed values', () => {
    expect(sanitizeEnum(constants.DuelType, 'Ranked', constants.DuelType.Undefined)).toBe('Ranked')
    expect(sanitizeEnum(constants.DuelType, 'DuelType::Ranked', constants.DuelType.Undefined)).toBe('Ranked')
  })
  it.each([null, undefined, '', 'ranked', 'Nope', '<script>', 'DuelType::', '::'])('falls back on %j', (value) => {
    expect(sanitizeEnum(constants.DuelType, value as string, constants.DuelType.Undefined)).toBe('Undefined')
  })
})

describe('sanitizeAddress', () => {
  it.each([
    [ADDRESS_B, ADDRESS_B],
    ['0x0', '0x0'],
    ['255', '0xff'],
    [null, '0x0'],
    ['', '0x0'],
    ['garbage', '0x0'],
    ['0x' + 'f'.repeat(65), '0x0'],
    ['0xg1', '0x0'],
    ['-1', '0x0'],
  ])('%j -> %j', (input, expected) => {
    expect(sanitizeAddress(input as string)).toBe(expected)
  })
})

describe('isZeroAddress', () => {
  it.each(['0x0', '0x000', '0', '', 0, 0n])('%j is zero', (v) => expect(isZeroAddress(v)).toBe(true))
  it.each([ADDRESS_B, '0x1', 1, 1n])('%j is not zero', (v) => expect(isZeroAddress(v)).toBe(false))
})

describe('escapeXml', () => {
  it('escapes all XML special characters', () => {
    expect(escapeXml(`<a href="x">Tom & Jerry's</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;Tom &amp; Jerry&apos;s&lt;/a&gt;')
  })
})

describe('renderFallbackSvg', () => {
  it('is a valid SVG and escapes the title', () => {
    const svg = renderFallbackSvg('Duel #1 <&>')
    expectValidSvg(svg)
    expect(svg.includes('Duel #1 &lt;&amp;&gt;')).toBe(true)
  })
})

//--------------------------------
// duelist token
//
describe('buildDuelistProps', () => {
  it('parses the production query', () => {
    const props = buildDuelistProps(5857n, qs({
      owner: ADDRESS_B, honour: '2.7', archetype: 'Villainous', profile_type: 'Genesis', profile_id: 61,
      total_duels: 4, total_wins: 1, total_losses: 0, total_draws: 3, fame: 0, lives: 0,
      duel_id: '0x0', pass_id: '0x0', timestamp_registered: 1759182232, timestamp_active: 1762680095, level: 0,
    }))
    expect(props).toMatchObject({
      duelist_id: 5857n, owner: ADDRESS_B, username: '', honour: 2, archetype: 'Villainous',
      profile_type: 'Genesis', profile_id: 61, total_duels: 4, total_wins: 1, total_draws: 3,
      duel_id: 0, pass_id: 0, is_memorized: false, timestamp_registered: 1759182232,
    })
  })

  it('defaults everything when there are no params', () => {
    expect(buildDuelistProps(1n, new URLSearchParams())).toMatchObject({
      owner: '0x0', username: '', honour: 0, archetype: 'Undefined', profile_type: 'Undefined',
      profile_id: 0, total_duels: 0, fame: 0, lives: 0, duel_id: 0, is_memorized: false,
    })
  })

  it('sanitizes garbage', () => {
    expect(buildDuelistProps(1n, qs({ owner: 'x', archetype: '<x>', profile_type: 'Nope', fame: 'abc', is_memorized: 'yes' })))
      .toMatchObject({ owner: '0x0', archetype: 'Undefined', profile_type: 'Undefined', fame: 0, is_memorized: false })
  })
})

describe('renderDuelistToken', () => {
  it('renders the production token when Cartridge is down, as Unknown', async () => {
    mockLookup.mockRejectedValue(new Error('HTTP error! status: 502'))
    const { svg } = await renderDuelistToken(5857n, qs({ owner: ADDRESS_B, archetype: 'Villainous', profile_type: 'Genesis', profile_id: 61 }))
    expectValidSvg(svg)
    expect(usernameOf(svg)).toBe(UNKNOWN_USERNAME)
    expect(svg.includes('#5857')).toBe(true)
  })

  it('shows the resolved Cartridge username', async () => {
    mockLookup.mockResolvedValue(new Map([[ADDRESS_B, 'mataleone']]))
    const { svg } = await renderDuelistToken(1n, qs({ owner: ADDRESS_B }))
    expect(usernameOf(svg)).toBe('mataleone')
  })

  it('uses Unknown without an owner, and does not look it up', async () => {
    const { svg } = await renderDuelistToken(1n, new URLSearchParams())
    expectValidSvg(svg)
    expect(usernameOf(svg)).toBe(UNKNOWN_USERNAME)
    expect(mockLookup).not.toHaveBeenCalled()
  })

  it('uses Unknown when the owner has no username', async () => {
    const { svg } = await renderDuelistToken(1n, qs({ owner: ADDRESS_B }))
    expect(usernameOf(svg)).toBe(UNKNOWN_USERNAME)
  })

  it('prefers the username param over lookup', async () => {
    const { svg } = await renderDuelistToken(1n, qs({ owner: ADDRESS_B, username: 'Given' }))
    expect(usernameOf(svg)).toBe('Given')
    expect(mockLookup).not.toHaveBeenCalled()
  })

  it('escapes usernames so the SVG stays valid', async () => {
    const { svg } = await renderDuelistToken(1n, qs({ username: `<b>Tom & "Jerry"</b>` }))
    expectValidSvg(svg)
    expect(usernameOf(svg)).toBe('&lt;b&gt;Tom &amp; &quot;Jerry&quot;&lt;/b&gt;')
  })

  it('escapes looked-up usernames too', async () => {
    mockLookup.mockResolvedValue(new Map([[ADDRESS_B, 'a&b']]))
    const { svg } = await renderDuelistToken(1n, qs({ owner: ADDRESS_B }))
    expectValidSvg(svg)
    expect(usernameOf(svg)).toBe('a&amp;b')
  })

  it('survives every kind of garbage param', async () => {
    const { svg } = await renderDuelistToken(1n, qs({
      owner: 'garbage', archetype: '<script>', profile_type: 'Nope', profile_id: -5,
      total_duels: 0, total_wins: 3, fame: 'NaN', lives: 'x', duel_id: 'abc', honour: '-1',
    }))
    expectValidSvg(svg)
  })

  it('renders a huge duelist id', async () => {
    expectValidSvg((await renderDuelistToken(2n ** 128n, new URLSearchParams())).svg)
  })

  describe('every archetype x profile type', () => {
    const archetypes = Object.values(constants.Archetype)
    const profileTypes = Object.values(constants.DuelistProfile)
    it.each(archetypes.flatMap((a) => profileTypes.map((p) => [a, p])))('%s / %s', async (archetype, profile_type) => {
      for (const profile_id of [0, 1, 999]) {
        for (const lives of [0, 1]) {
          const { svg } = await renderDuelistToken(7n, qs({
            owner: ADDRESS_A, username: 'x', archetype, profile_type, profile_id, lives, fame: 1500,
            duel_id: lives, is_memorized: lives === 0, total_duels: 3, total_wins: 1, total_losses: 1, total_draws: 1, honour: 75,
          }))
          expectValidSvg(svg)
        }
      }
    })
  })
})

//--------------------------------
// duel token
//
describe('buildDuelProps', () => {
  it('parses the production query (with DuelType:: prefix)', () => {
    const props = buildDuelProps(9415n, qs({
      duel_type: 'DuelType::Ranked', premise: 'Honour', state: 'Resolved', winner: 2, season_id: 12,
      profile_type_a: 'Genesis', profile_id_a: 41, profile_type_b: 'Genesis', profile_id_b: 65,
      address_a: ADDRESS_A, address_b: ADDRESS_B, message: '',
    }))
    expect(props).toMatchObject({
      duel_id: 9415n, duel_type: 'Ranked', premise: 'Honour', state: 'Resolved', winner: 2, season_id: 12,
      profile_id_a: 41, profile_id_b: 65, address_a: ADDRESS_A, address_b: ADDRESS_B, message: '',
      username_a: '', username_b: '',
    })
  })

  it('defaults everything when there are no params', () => {
    expect(buildDuelProps(1n, new URLSearchParams())).toMatchObject({
      duel_type: 'Undefined', premise: 'Undefined', state: 'Null', winner: 0,
      profile_type_a: 'Undefined', profile_type_b: 'Undefined', address_a: '0x0', address_b: '0x0',
    })
  })
})

describe('renderDuelToken', () => {
  const PROD = {
    duel_type: 'DuelType::Ranked', premise: 'Honour', state: 'Resolved', winner: 2, season_id: 12,
    profile_type_a: 'Genesis', profile_id_a: 41, profile_type_b: 'Genesis', profile_id_b: 65,
    address_a: ADDRESS_A, address_b: ADDRESS_B, message: '',
  }

  it('renders the production token when Cartridge is down, as Unknown', async () => {
    mockLookup.mockRejectedValue(new Error('HTTP error! status: 502'))
    const { svg } = await renderDuelToken(9415n, qs(PROD))
    expectValidSvg(svg)
    expect(svg.includes('RANKED DUEL')).toBe(true)
    expect(svg.includes('SEASON 12')).toBe(true)
    expect(svg.includes(`Defeated ${UNKNOWN_USERNAME} in mortal combat`)).toBe(true)
  })

  it('shows resolved usernames, looked up in parallel', async () => {
    mockLookup.mockImplementation(async ([address]) => new Map([[address, address === ADDRESS_A ? 'alice' : 'bob']]))
    const { svg } = await renderDuelToken(9415n, qs(PROD))
    expect(svg.includes('BOB')).toBe(true)
    expect(svg.includes('Defeated alice in mortal combat')).toBe(true)
    expect(mockLookup).toHaveBeenCalledTimes(2)
  })

  it('without addresses (open challenge), keeps the SDK profile-name fallback', async () => {
    const { svg } = await renderDuelToken(1n, qs({ state: 'Awaiting', profile_type_a: 'Genesis', profile_id_a: 1 }))
    expectValidSvg(svg)
    expect(svg.includes('AWAITING DUEL')).toBe(true)
    expect(mockLookup).not.toHaveBeenCalled()
  })

  it('escapes message and usernames', async () => {
    const { svg } = await renderDuelToken(1n, qs({ message: '</text><script>alert(1)</script> & co', username_a: '<a>', username_b: 'b&b', state: 'Resolved', winner: 1 }))
    expectValidSvg(svg)
    expect(svg.includes('<script>')).toBe(false)
  })

  it('survives every kind of garbage param', async () => {
    const { svg } = await renderDuelToken(1n, qs({
      duel_type: '<x>', premise: '"&', state: 'zzz', winner: 'abc', season_id: '-1',
      profile_type_a: 'Nope', profile_id_a: -1, address_a: 'nope', address_b: '0xZZ',
    }))
    expectValidSvg(svg)
  })

  describe('every state x winner x duel type x premise', () => {
    const states = Object.values(constants.ChallengeState)
    it.each(states)('state %s', async (state) => {
      for (const winner of [0, 1, 2, 3]) {
        for (const duel_type of Object.values(constants.DuelType)) {
          const premise = Object.values(constants.Premise)[(winner + duel_type.length) % Object.values(constants.Premise).length]
          const { svg } = await renderDuelToken(3n, qs({ state, winner, duel_type, premise, username_a: 'a', username_b: 'b', message: 'hi' }))
          expectValidSvg(svg)
        }
      }
    })
    it.each(Object.values(constants.Premise))('premise %s', async (premise) => {
      expectValidSvg((await renderDuelToken(3n, qs({ premise, state: 'InProgress' }))).svg)
    })
    it.each(Object.values(constants.DuelistProfile))('profile type %s', async (profile_type_a) => {
      expectValidSvg((await renderDuelToken(3n, qs({ profile_type_a, profile_type_b: profile_type_a, profile_id_a: 1, profile_id_b: 999 }))).svg)
    })
  })
})

//--------------------------------
// caching
//
describe('degraded flag (drives cache headers)', () => {
  it('duelist: ok when the username resolves, or there is no owner, or it is given', async () => {
    mockLookup.mockResolvedValue(new Map([[ADDRESS_B, 'player']]))
    expect((await renderDuelistToken(1n, qs({ owner: ADDRESS_B }))).degraded).toBe(false)
    expect((await renderDuelistToken(1n, new URLSearchParams())).degraded).toBe(false)
    mockLookup.mockRejectedValue(new Error('502'))
    expect((await renderDuelistToken(1n, qs({ owner: ADDRESS_B, username: 'given' }))).degraded).toBe(false)
  })

  it('duelist: ok when the owner simply has no username', async () => {
    mockLookup.mockResolvedValue(new Map())
    expect((await renderDuelistToken(1n, qs({ owner: ADDRESS_B }))).degraded).toBe(false)
  })

  it('duelist: degraded when the lookup fails', async () => {
    mockLookup.mockRejectedValue(new Error('502'))
    expect((await renderDuelistToken(1n, qs({ owner: ADDRESS_B }))).degraded).toBe(true)
  })

  it('duel: degraded if either lookup fails', async () => {
    mockLookup.mockImplementation(async ([a]) => {
      if (a === ADDRESS_B) throw new Error('502')
      return new Map([[a, 'alice']])
    })
    expect((await renderDuelToken(1n, qs({ address_a: ADDRESS_A }))).degraded).toBe(false)
    expect((await renderDuelToken(1n, qs({ address_a: ADDRESS_A, address_b: ADDRESS_B }))).degraded).toBe(true)
  })
})

describe('tokenHeaders', () => {
  it('caches successful renders long, in browser and CDN', () => {
    const headers = tokenHeaders(false)
    expect(headers['Content-Type']).toBe('image/svg+xml')
    expect(headers['Cache-Control']).toMatch(/max-age=86400/)
    expect(headers['CDN-Cache-Control']).toMatch(/max-age=2592000/)
  })

  it('caches degraded renders briefly', () => {
    const headers = tokenHeaders(true)
    expect(headers['Cache-Control']).toBe('public, max-age=60')
    expect(headers['CDN-Cache-Control']).toBe('public, max-age=300')
  })

  it('never disables caching', () => {
    for (const degraded of [true, false]) {
      for (const value of Object.values(tokenHeaders(degraded))) {
        expect(value).not.toMatch(/max-age=0\b|no-store|no-cache|private/)
      }
    }
  })
})

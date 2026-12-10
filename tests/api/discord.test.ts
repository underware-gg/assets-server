import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ChainId, GeneralPurposeMessage, makeStarknetDomain } from '@underware/pistols-sdk/pistols/config'
import { createTypedMessage, getMessageHash } from '@underware/pistols-sdk/starknet'
import { constants } from '@underware/pistols-sdk/pistols/gen'
import { bigintToHex } from '@underware/pistols-sdk/utils'
import { emit_player_social_link } from '@/pistols/contractCalls'
import { generate_salt } from '@/app/api/controller/salt'
import { GET as oauth } from '@/app/api/discord/oauth/route'
import { GET as avatar } from '@/app/api/discord/avatar/[user_id]/route'
import { GET as user, OPTIONS as userOptions } from '@/app/api/discord/user/[user_id]/route'
import { ADDRESS_B, makeParams, makeRequest } from '../helpers'

vi.mock('@/pistols/contractCalls', () => ({ emit_player_social_link: vi.fn() }))
const mockEmit = vi.mocked(emit_player_social_link)

const USER_ID = '80351110224678912'

// the salt a player gets after signing the "Link to Discord" message
const linkSalt = (chainId: ChainId, address: string) => {
  const messages: GeneralPurposeMessage = { purpose: `Link to ${constants.SocialPlatform.Discord}` }
  const typedMessage = createTypedMessage({ starknetDomain: makeStarknetDomain({ chainId }), messages })
  return bigintToHex(generate_salt(address, getMessageHash(typedMessage, address))!)
}

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })

let fetchMock: ReturnType<typeof vi.fn>
const discordApi = (handlers: { token?: unknown, me?: unknown, user?: unknown }) => {
  fetchMock = vi.fn(async (url: string) => {
    if (url.endsWith('/oauth2/token')) return json(handlers.token)
    if (url.endsWith('/users/@me')) return json(handlers.me)
    if (url.includes('/users/')) return json(handlers.user)
    throw new Error(`unexpected ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
}

beforeEach(() => {
  mockEmit.mockReset().mockResolvedValue(true)
  vi.stubEnv('DISCORD_CLIENT_ID', 'client-id')
  vi.stubEnv('DISCORD_CLIENT_SECRET', 'client-secret')
  vi.stubEnv('DISCORD_REDIRECT_URL', 'https://assets.underware.gg/api/discord/oauth')
  vi.stubEnv('DISCORD_BOT_TOKEN', 'bot-token')
})

describe('GET /api/discord/oauth', () => {
  const state = (overrides: object = {}) => encodeURIComponent(JSON.stringify({
    chainId: 'SN_MAIN', playerAddress: ADDRESS_B, salt: linkSalt(ChainId.SN_MAIN, ADDRESS_B), ...overrides,
  }))
  const call = (query: string) => oauth(makeRequest(`/api/discord/oauth?${query}`))
  const happyDiscord = () => discordApi({
    token: { access_token: 'token-123' },
    me: { username: 'duelist', id: USER_ID, avatar: 'abc' },
  })

  it('links the Discord account on-chain', async () => {
    happyDiscord()
    const response = await call(`code=the-code&state=${state()}`)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ result: 'success' })
    expect(mockEmit).toHaveBeenCalledWith('SN_MAIN', constants.SocialPlatform.Discord, ADDRESS_B, 'duelist', USER_ID, 'abc')
    // code exchange
    const [tokenUrl, tokenInit] = fetchMock.mock.calls[0]
    expect(tokenUrl).toBe('https://discord.com/api/v10/oauth2/token')
    const body = new URLSearchParams(tokenInit.body)
    expect(body.get('code')).toBe('the-code')
    expect(body.get('client_secret')).toBe('client-secret')
    expect(body.get('grant_type')).toBe('authorization_code')
    // @me with the user token
    expect(fetchMock.mock.calls[1][1].headers).toEqual({ Authorization: 'Bearer token-123' })
  })

  it('redirects to state.redirectUrl after linking', async () => {
    happyDiscord()
    await expect(call(`code=c&state=${state({ redirectUrl: 'https://pistols.gg/profile' })}`))
      .rejects.toMatchObject({ digest: expect.stringContaining('https://pistols.gg/profile') })
    expect(mockEmit).toHaveBeenCalled()
  })

  describe('rejects', () => {
    it.each([
      ['missing code', `state=${'x'}`, 'Missing code'],
      ['malformed state JSON', `code=c&state=%7Bnope`, 'Invalid state'],
      ['non-object state', `code=c&state=42`, 'Invalid state'],
      ['missing state', `code=c`, 'Invalid state'],
    ])('%s', async (_, query, error) => {
      const response = await call(query)
      expect(response.status).toBe(400)
      expect((await response.json()).error).toBe(error)
    })

    it.each(['chainId', 'playerAddress', 'salt'])('state without %s', async (key) => {
      const response = await call(`code=c&state=${state({ [key]: undefined })}`)
      expect((await response.json()).error).toBe(`Missing state.${key}`)
    })

    it('a forged salt', async () => {
      const response = await call(`code=c&state=${state({ salt: '0x1234' })}`)
      expect((await response.json()).error).toBe('Invalid salt')
      expect(mockEmit).not.toHaveBeenCalled()
    })

    it('another player salt', async () => {
      const response = await call(`code=c&state=${state({ salt: linkSalt(ChainId.SN_MAIN, '0x123') })}`)
      expect((await response.json()).error).toBe('Invalid salt')
    })

    it('a salt from another chain', async () => {
      const response = await call(`code=c&state=${state({ salt: linkSalt(ChainId.SN_SEPOLIA, ADDRESS_B) })}`)
      expect((await response.json()).error).toBe('Invalid salt')
    })

    it.each(['DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET', 'DISCORD_REDIRECT_URL'])('missing %s', async (key) => {
      vi.stubEnv(key, '')
      expect((await (await call(`code=c&state=${state()}`)).json()).error).toBe(`Missing ${key}`)
    })

    it('Discord token error', async () => {
      discordApi({ token: { error: 'invalid_grant', error_description: 'bad code' } })
      expect(await (await call(`code=c&state=${state()}`)).json()).toEqual({ error: 'invalid_grant', error_description: 'bad code' })
    })

    it('Discord token without access_token', async () => {
      discordApi({ token: {} })
      expect((await (await call(`code=c&state=${state()}`)).json()).error).toBe('Invalid access token')
    })

    it('Discord network error', async () => {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNRESET')))
      expect(await (await call(`code=c&state=${state()}`)).json()).toEqual({ error: 'Code exchange error', exception: 'ECONNRESET' })
    })

    it('@me error', async () => {
      discordApi({ token: { access_token: 't' }, me: { error: 'unauthorized' } })
      expect(await (await call(`code=c&state=${state()}`)).json()).toEqual({ error: 'unauthorized' })
      expect(mockEmit).not.toHaveBeenCalled()
    })

    it('on-chain transaction failure', async () => {
      happyDiscord()
      mockEmit.mockRejectedValue(new Error('reverted'))
      const response = await call(`code=c&state=${state()}`)
      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ error: 'Social link transaction error', exception: 'reverted' })
    })
  })
})

describe('GET /api/discord/avatar/[user_id]', () => {
  const call = (user_id: string) => avatar(makeRequest(`/api/discord/avatar/${user_id}`), makeParams({ user_id }))

  it('redirects to the Discord CDN avatar', async () => {
    discordApi({ user: { username: 'duelist', avatar: 'hash1' } })
    const response = await call(USER_ID)
    expect(response.status).toBe(307)
    expect(response.headers.get('Location')).toBe(`https://cdn.discordapp.com/avatars/${USER_ID}/hash1.png`)
    expect(fetchMock).toHaveBeenCalledWith(`https://discord.com/api/users/${USER_ID}`, expect.objectContaining({
      headers: { Authorization: 'Bot bot-token' },
    }))
  })

  it('redirects to the default portrait without an avatar', async () => {
    discordApi({ user: { username: 'duelist', avatar: null } })
    expect((await call(USER_ID)).headers.get('Location')).toBe('https://play.pistols.gg/profiles/genesis/00.jpg')
  })

  it('returns Discord errors', async () => {
    discordApi({ user: { error: 'not found' } })
    expect((await call(USER_ID)).status).toBe(400)
  })

  it('handles network errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')))
    expect(await (await call(USER_ID)).json()).toEqual({ error: '/users error', exception: 'down' })
  })

  it.each(['abc', '../guilds/1', '..%2Fguilds', '', '1'.repeat(21)])('rejects non-snowflake id %j without calling Discord', async (user_id) => {
    const response = await call(user_id)
    expect(response.status).toBe(400)
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('GET /api/discord/user/[user_id]', () => {
  const call = (user_id: string) => user(makeRequest(`/api/discord/user/${user_id}`), makeParams({ user_id }))

  it('returns user data and avatar url', async () => {
    discordApi({ user: { username: 'duelist', avatar: 'hash1' } })
    const body = await (await call(USER_ID)).json()
    expect(body).toEqual({
      result: 'success',
      user_data: { username: 'duelist', avatar: 'hash1' },
      avatar_url: `https://cdn.discordapp.com/avatars/${USER_ID}/hash1.png`,
    })
  })

  it('rejects non-snowflake ids without calling Discord', async () => {
    expect((await call('../guilds/1')).status).toBe(400)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('answers CORS preflight', async () => {
    expect((await userOptions(makeRequest('/x', { method: 'OPTIONS' }))).status).toBe(204)
  })
})

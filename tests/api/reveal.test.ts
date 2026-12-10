import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TypedData } from 'starknet'
import { ChainId, CommitMoveMessage, NetworkId, getBotPlayerAddress, makeStarknetDomain } from '@underware/pistols-sdk/pistols/config'
import { createTypedMessage, getMessageHash } from '@underware/pistols-sdk/starknet'
import { make_moves_hash } from '@underware/pistols-sdk/pistols'
import { ChallengeRevealResponse, getChallengeReveal } from '@/pistols/queries/getChallengeReveal'
import { get_duel_deck, make_bot_salt, reveal_moves } from '@/pistols/contractCalls'
import { generate_salt } from '@/app/api/controller/salt'
import { GET, OPTIONS } from '@/app/api/pistols/reveal/[duel_id]/route'
import { ADDRESS_A, ADDRESS_B, makeParams, makeRequest } from '../helpers'

vi.mock('@/pistols/queries/getChallengeReveal', () => ({ getChallengeReveal: vi.fn() }))
vi.mock('@/pistols/contractCalls', () => ({ get_duel_deck: vi.fn(), make_bot_salt: vi.fn(), reveal_moves: vi.fn() }))
const mockChallenge = vi.mocked(getChallengeReveal)
const mockDeck = vi.mocked(get_duel_deck)
const mockBotSalt = vi.mocked(make_bot_salt)
const mockReveal = vi.mocked(reveal_moves)

const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1)
const DECK = [range(10), range(10), range(4), range(4)]
const DUEL_ID = 1313n
const MOVES_A = [5, 3, 2, 1]
const MOVES_B = [10, 1, 4, 4]
const BOT_SALT = 0xb07n

// the salt a player gets from /api/controller/salt after signing CommitMoveMessage
const playerSalt = (chainId: ChainId, address: string, duelistId: bigint): bigint => {
  const messages: CommitMoveMessage = { duelId: DUEL_ID, duelistId }
  const typedMessage: TypedData = createTypedMessage({ starknetDomain: makeStarknetDomain({ chainId }), messages })
  return generate_salt(address, getMessageHash(typedMessage, address))!
}

const challenge = (chainId: ChainId, overrides: Partial<ChallengeRevealResponse> = {}): ChallengeRevealResponse => ({
  duelId: DUEL_ID,
  duelType: 'Ranked' as any,
  challengeState: 'InProgress' as any,
  roundState: 'Reveal' as any,
  addressA: BigInt(ADDRESS_A),
  addressB: BigInt(ADDRESS_B),
  duelistIdA: 11n,
  duelistIdB: 22n,
  hashedA: make_moves_hash(playerSalt(chainId, ADDRESS_A, 11n), MOVES_A),
  hashedB: make_moves_hash(playerSalt(chainId, ADDRESS_B, 22n), MOVES_B),
  saltA: 0n,
  saltB: 0n,
  ...overrides,
})

const reveal = (query = '', duel_id = String(DUEL_ID)) =>
  GET(makeRequest(`/api/pistols/reveal/${duel_id}${query}`), makeParams({ duel_id }))

beforeEach(() => {
  mockChallenge.mockReset()
  mockDeck.mockReset().mockResolvedValue(DECK)
  mockBotSalt.mockReset().mockResolvedValue(BOT_SALT)
  mockReveal.mockReset().mockResolvedValue(true)
  vi.stubEnv('REVEAL_DUELS_ONCHAIN', 'false')
})

describe('GET /api/pistols/reveal/[duel_id]', () => {
  it('restores both players moves from their committed hashes (mainnet default)', async () => {
    mockChallenge.mockResolvedValue(challenge(ChainId.SN_MAIN))
    const response = await reveal()
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.reveal_a).toMatchObject({ revealed: false, moves: MOVES_A })
    expect(body.reveal_b).toMatchObject({ revealed: false, moves: MOVES_B })
    expect(mockChallenge.mock.calls[0][0]).toMatchObject({ chainId: 'SN_MAIN' })
    expect(mockDeck).toHaveBeenCalledWith('SN_MAIN', DUEL_ID)
    expect(mockReveal).not.toHaveBeenCalled()
  })

  it('uses the chain_id param (salt is domain-bound)', async () => {
    mockChallenge.mockResolvedValue(challenge(ChainId.SN_SEPOLIA))
    const body = await (await reveal('?chain_id=SN_SEPOLIA')).json()
    expect(body.reveal_a.moves).toEqual(MOVES_A)
    expect(mockDeck).toHaveBeenCalledWith('SN_SEPOLIA', DUEL_ID)
  })

  it('a hash committed on another chain cannot be restored', async () => {
    mockChallenge.mockResolvedValue(challenge(ChainId.SN_SEPOLIA))
    const response = await reveal()
    expect(response.status).toBe(400)
    expect((await response.json()).error).toContain('unable to restore moves')
  })

  it('a different SALT_PRIVATE_KEY cannot restore moves', async () => {
    mockChallenge.mockResolvedValue(challenge(ChainId.SN_MAIN))
    vi.stubEnv('SALT_PRIVATE_KEY', '0x999')
    expect((await reveal()).status).toBe(400)
  })

  it('only restores players that have not revealed yet', async () => {
    mockChallenge.mockResolvedValue(challenge(ChainId.SN_MAIN, { saltA: 0x123n }))
    const body = await (await reveal()).json()
    expect(body.reveal_a).toBe(false)
    expect(body.reveal_b.moves).toEqual(MOVES_B)
  })

  it('reveals the bot player with the on-chain bot salt', async () => {
    const bot = getBotPlayerAddress(NetworkId.MAINNET)
    mockChallenge.mockResolvedValue(challenge(ChainId.SN_MAIN, {
      addressB: BigInt(bot),
      hashedB: make_moves_hash(BOT_SALT, MOVES_B),
    }))
    const body = await (await reveal()).json()
    expect(mockBotSalt).toHaveBeenCalledWith('SN_MAIN', DUEL_ID)
    expect(body.reveal_b.moves).toEqual(MOVES_B)
    expect(BigInt(body.reveal_b.salt)).toBe(BOT_SALT)
  })

  it('submits reveals on-chain when REVEAL_DUELS_ONCHAIN=true', async () => {
    vi.stubEnv('REVEAL_DUELS_ONCHAIN', 'true')
    mockChallenge.mockResolvedValue(challenge(ChainId.SN_MAIN))
    const body = await (await reveal()).json()
    expect(body.reveal_a.revealed).toBe(true)
    const [chainId, duelId, reveals] = mockReveal.mock.calls[0]
    expect(chainId).toBe('SN_MAIN')
    expect(duelId).toBe(DUEL_ID)
    expect(reveals.map((r) => r.moves)).toEqual([MOVES_A, MOVES_B])
    expect(reveals.map((r) => r.duelistId)).toEqual([11n, 22n])
  })

  it('reports on-chain reveal failures', async () => {
    vi.stubEnv('REVEAL_DUELS_ONCHAIN', 'true')
    mockChallenge.mockResolvedValue(challenge(ChainId.SN_MAIN))
    mockReveal.mockRejectedValue(new Error('tx reverted'))
    const response = await reveal()
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ exception: 'tx reverted' })
  })

  describe('errors', () => {
    it.each(['abc', '-1', '1.5'])('invalid duel id %j', async (duel_id) => {
      const response = await reveal('', duel_id)
      expect(response.status).toBe(400)
      expect(mockChallenge).not.toHaveBeenCalled()
    })

    it('duel not found', async () => {
      mockChallenge.mockResolvedValue(null)
      expect((await (await reveal()).json()).error).toBe('Duel [1313] not found')
    })

    it('Torii query failure', async () => {
      mockChallenge.mockRejectedValue(new Error('torii down'))
      const response = await reveal()
      expect(response.status).toBe(400)
      expect(await response.json()).toMatchObject({ error: 'Duel [1313] query error', exception: 'torii down' })
    })

    it.each(['Awaiting', 'Resolved', 'Draw'])('challenge state %s', async (challengeState) => {
      mockChallenge.mockResolvedValue(challenge(ChainId.SN_MAIN, { challengeState: challengeState as any }))
      expect((await (await reveal()).json()).error).toContain('not [InProgress]')
    })

    it.each(['Commit', 'Finished'])('round state %s', async (roundState) => {
      mockChallenge.mockResolvedValue(challenge(ChainId.SN_MAIN, { roundState: roundState as any }))
      expect((await (await reveal()).json()).error).toContain('not [Reveal]')
    })

    it('deck read failure', async () => {
      mockChallenge.mockResolvedValue(challenge(ChainId.SN_MAIN))
      mockDeck.mockRejectedValue(new Error('rpc down'))
      expect(await (await reveal()).json()).toMatchObject({ exception: 'rpc down' })
    })

    it('missing SALT_PRIVATE_KEY', async () => {
      mockChallenge.mockResolvedValue(challenge(ChainId.SN_MAIN))
      vi.stubEnv('SALT_PRIVATE_KEY', '')
      expect((await (await reveal()).json()).error).toContain('salt generation error')
    })
  })

  it('answers CORS preflight', async () => {
    expect((await OPTIONS(makeRequest('/x', { method: 'OPTIONS' }))).status).toBe(204)
  })
})

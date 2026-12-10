import { beforeEach, describe, expect, it, vi } from 'vitest'
import { queryToriiSql } from '@underware/pistols-sdk/utils'
import { getChallengeReveal } from '@/pistols/queries/getChallengeReveal'

vi.mock('@underware/pistols-sdk/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@underware/pistols-sdk/utils')>()),
  queryToriiSql: vi.fn(),
}))
const mockQuery = vi.mocked(queryToriiSql)
const config = { sqlUrl: 'https://torii.test/sql' } as any

const ROW = {
  duel_id: '0x00000000000000000000000000000539',
  duel_type: 'Ranked',
  challenge_state: 'InProgress',
  address_a: '0xa',
  address_b: '0xb',
  duelist_id_a: '0x10',
  duelist_id_b: '0x20',
  round_state: 'Reveal',
  hashed_a: '0x111',
  hashed_b: '0x222',
  salt_a: '0x0',
  salt_b: '0x333',
}

beforeEach(() => {
  mockQuery.mockReset()
  mockQuery.mockImplementation(async (_url, _query, formatFn: any) => formatFn([ROW]))
})

describe('getChallengeReveal', () => {
  it('queries Challenge + Round by 128-bit hex duel id', async () => {
    await getChallengeReveal(config, 1337n)
    const [url, query] = mockQuery.mock.calls[0]
    expect(url).toBe('https://torii.test/sql')
    expect(query).toContain('"pistols-Challenge" C, "pistols-Round" R')
    expect(query).toContain('C.duel_id = "0x00000000000000000000000000000539"')
  })

  it('formats the row into bigints', async () => {
    expect(await getChallengeReveal(config, 1337n)).toEqual({
      duelId: 1337n,
      duelType: 'Ranked',
      challengeState: 'InProgress',
      addressA: 0xan,
      addressB: 0xbn,
      duelistIdA: 0x10n,
      duelistIdB: 0x20n,
      roundState: 'Reveal',
      hashedA: 0x111n,
      hashedB: 0x222n,
      saltA: 0n,
      saltB: 0x333n,
    })
  })

  it('returns null when the duel does not exist', async () => {
    mockQuery.mockImplementation(async (_url, _query, formatFn: any) => formatFn([]))
    expect(await getChallengeReveal(config, 1n)).toBeNull()
  })
})

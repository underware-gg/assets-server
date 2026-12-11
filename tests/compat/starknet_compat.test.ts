//
// Compatibility snapshots.
// Values here are computed by game clients too (salts, typed-message hashes, move hashes)
// or sent on-chain (transaction calls, RPC requests). They must not change across
// dependency upgrades (starknet, @dojoengine/core, pistols-sdk), or reveals and
// social links break for players. Snapshots were recorded on starknet 8.5.4 +
// @dojoengine/core 1.8.0 + pistols-sdk 1.3.12, and hold on starknet 10.8.0 +
// @dojoengine/core 2.0.0 + pistols-sdk 1.4.1 (calldata compared as felt values).
// Never update these snapshots casually: a diff means on-chain/client incompatibility.
//
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TypedData } from 'starknet'
import {
  ChainId, CommitMoveMessage, GeneralPurposeMessage, NetworkId, getBotPlayerAddress, makeStarknetDomain,
} from '@underware/pistols-sdk/pistols/config'
import { createTypedMessage, getMessageHash, poseidon } from '@underware/pistols-sdk/starknet'
import { make_moves_hash, restore_moves_from_hash } from '@underware/pistols-sdk/pistols'
import { constants } from '@underware/pistols-sdk/pistols/gen'
import { generate_salt } from '@/app/api/controller/salt'
import { ADDRESS_A, ADDRESS_B } from '../helpers'

const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1)
const DECK = [range(10), range(10), range(4), range(4)]

const commitHash = (chainId: ChainId, address: string, duelId: bigint, duelistId: bigint) => {
  const messages: CommitMoveMessage = { duelId, duelistId }
  const typedMessage: TypedData = createTypedMessage({ starknetDomain: makeStarknetDomain({ chainId }), messages })
  return getMessageHash(typedMessage, address)
}
const linkHash = (chainId: ChainId, address: string) => {
  const messages: GeneralPurposeMessage = { purpose: `Link to ${constants.SocialPlatform.Discord}` }
  return getMessageHash(createTypedMessage({ starknetDomain: makeStarknetDomain({ chainId }), messages }), address)
}

describe('hashes and salts (must match game clients)', () => {
  it('starknet domains', () => {
    expect({
      main: makeStarknetDomain({ chainId: ChainId.SN_MAIN }),
      sepolia: makeStarknetDomain({ chainId: ChainId.SN_SEPOLIA }),
    }).toMatchSnapshot()
  })

  it('CommitMoveMessage typed data and hash', () => {
    const messages: CommitMoveMessage = { duelId: 1313n, duelistId: 22n }
    expect(createTypedMessage({ starknetDomain: makeStarknetDomain({ chainId: ChainId.SN_MAIN }), messages })).toMatchSnapshot()
    expect({
      main_a: commitHash(ChainId.SN_MAIN, ADDRESS_A, 1313n, 11n),
      main_b: commitHash(ChainId.SN_MAIN, ADDRESS_B, 1313n, 22n),
      sepolia_b: commitHash(ChainId.SN_SEPOLIA, ADDRESS_B, 1313n, 22n),
      big_ids: commitHash(ChainId.SN_MAIN, ADDRESS_B, 2n ** 127n, 2n ** 120n),
    }).toMatchSnapshot()
  })

  it('Discord link message hash', () => {
    expect({ main: linkHash(ChainId.SN_MAIN, ADDRESS_B), sepolia: linkHash(ChainId.SN_SEPOLIA, ADDRESS_B) }).toMatchSnapshot()
  })

  it('poseidon and server salts', () => {
    expect(poseidon([1n, 2n, 3n])).toMatchSnapshot()
    const hash = commitHash(ChainId.SN_MAIN, ADDRESS_B, 1313n, 22n)
    expect({
      salt_commit: generate_salt(ADDRESS_B, hash),
      salt_link: generate_salt(ADDRESS_B, linkHash(ChainId.SN_MAIN, ADDRESS_B)),
    }).toMatchSnapshot()
  })

  it('moves hash and restore', () => {
    const salt = generate_salt(ADDRESS_B, commitHash(ChainId.SN_MAIN, ADDRESS_B, 1313n, 22n))!
    const hashes = {
      a: make_moves_hash(salt, [5, 3, 2, 1]),
      b: make_moves_hash(salt, [10, 1, 4, 4]),
      short: make_moves_hash(salt, [1, 2]),
      bot: make_moves_hash(0xb07n, [3, 3, 1, 2]),
    }
    expect(hashes).toMatchSnapshot()
    expect(restore_moves_from_hash(salt, hashes.a, DECK)).toEqual([5, 3, 2, 1])
  })

  it('bot player addresses', () => {
    expect({ main: getBotPlayerAddress(NetworkId.MAINNET), sepolia: getBotPlayerAddress(NetworkId.SEPOLIA) }).toMatchSnapshot()
  })
})

describe('on-chain calls (real DojoProvider, network stubbed)', () => {
  type RpcRequest = { method: string, params: unknown }
  let rpcRequests: RpcRequest[]

  // answers JSON-RPC like a node, recording requests
  const stubRpc = (results: Record<string, unknown>) => {
    rpcRequests = []
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body))
      const requests = Array.isArray(body) ? body : [body]
      const responses = requests.map((r: { id: number, method: string, params: unknown }) => {
        rpcRequests.push({ method: r.method, params: r.params })
        if (!(r.method in results)) return { jsonrpc: '2.0', id: r.id, error: { code: -1, message: `unstubbed ${r.method}` } }
        return { jsonrpc: '2.0', id: r.id, result: results[r.method] }
      })
      return new Response(JSON.stringify(Array.isArray(body) ? responses : responses[0]), { headers: { 'Content-Type': 'application/json' } })
    }))
  }

  beforeEach(() => {
    vi.stubEnv('STARKNET_ACCOUNT', '0x123')
    vi.stubEnv('STARKNET_KEY', '0x1')
  })

  it('read: get_duel_deck sends starknet_call and parses the deck', async () => {
    // a deck of 4 spans: [1,2,3], [4,5], [], [6]
    stubRpc({ starknet_call: ['0x4', '0x3', '0x1', '0x2', '0x3', '0x2', '0x4', '0x5', '0x0', '0x1', '0x6'] })
    const { get_duel_deck } = await import('@/pistols/contractCalls')
    const deck = await get_duel_deck(ChainId.SN_MAIN, 1313n)
    expect(deck.map((cards) => cards.map(Number))).toEqual([[1, 2, 3], [4, 5], [], [6]])
    const call = rpcRequests.find((r) => r.method === 'starknet_call')!
    expect(call.params).toMatchSnapshot()
  })

  it('write: reveal_moves and emit_player_social_link produce the same calls', async () => {
    const { makeDojoProvider } = await import('@/pistols/config')
    const { dojoProvider, world } = makeDojoProvider(ChainId.SN_MAIN)
    const executed: unknown[] = []
    const fakeAccount = { execute: vi.fn(async (calls: unknown, details?: unknown) => { executed.push({ calls, details }); return { transaction_hash: '0x1' } }) }
    await dojoProvider.execute(fakeAccount as any, [
      world.game.buildRevealMovesCalldata(22n, 1313n, 0x123n, [5, 3, 2, 1]),
    ], 'pistols', { version: 3 } as any)
    await dojoProvider.execute(fakeAccount as any, [
      world.community.buildEmitPlayerSocialLinkCalldata(
        new (await import('starknet')).CairoCustomEnum({ Discord: {} }) as any, ADDRESS_B, 'duelist', '80351110224678912', 'abc',
      ),
    ], 'pistols', { version: 3 } as any)
    // compare felt values, not their formatting: starknet 10 serializes felts as decimal
    // strings where starknet 8 used hex (same values on-chain, verified when re-recorded)
    const normalized = (executed as { calls: { calldata: string[] }[] }[]).map((tx) => ({
      ...tx,
      calls: tx.calls.map((call) => ({ ...call, calldata: call.calldata.map((felt) => BigInt(felt).toString()) })),
    }))
    expect(normalized).toMatchSnapshot()
  })
})

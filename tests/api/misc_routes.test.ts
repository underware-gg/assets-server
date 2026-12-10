import { describe, expect, it } from 'vitest'
import { _returnError } from '@/app/api/_error'
import { GET as hello } from '@/app/api/hello/route'
import { GET as getConfigRoute, OPTIONS as optionsConfigRoute } from '@/app/api/config/route'
import { makeRequest } from '../helpers'

describe('_returnError', () => {
  it('returns a 400 JSON error with CORS', async () => {
    const response = _returnError('Bad thing')
    expect(response.status).toBe(400)
    expect(response.headers.get('Content-Type')).toBe('application/json')
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*')
    expect(await response.json()).toEqual({ error: 'Bad thing' })
  })

  it('includes the exception message (Error or string)', async () => {
    expect(await _returnError('x', new Error('boom')).json()).toEqual({ error: 'x', exception: 'boom' })
    expect(await _returnError('x', 'str').json()).toEqual({ error: 'x', exception: 'str' })
  })

  it('passes objects through as-is', async () => {
    expect(await _returnError({ error: 'invalid_grant', code: 1 }).json()).toEqual({ error: 'invalid_grant', code: 1 })
  })
})

describe('GET /api/hello', () => {
  it('responds', async () => {
    const response = await hello(new Request('https://x/api/hello'))
    expect(response.status).toBe(200)
    expect(await response.text()).toBe('Hello, Underworld!')
  })
})

describe('/api/config', () => {
  it('defaults to mainnet', async () => {
    const response = await getConfigRoute(makeRequest('/api/config'))
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.chainId).toBe('SN_MAIN')
    expect(body.networkId).toBe('MAINNET')
    expect(body.DojoNetworkConfig).toMatchObject({ chainId: 'SN_MAIN' })
  })

  it('serves sepolia', async () => {
    const body = await (await getConfigRoute(makeRequest('/api/config?chain_id=SN_SEPOLIA'))).json()
    expect(body.chainId).toBe('SN_SEPOLIA')
    expect(body.networkId).toBe('SEPOLIA')
    expect(body.DojoNetworkConfig).toMatchObject({ chainId: 'SN_SEPOLIA' })
  })

  it('answers CORS preflight', async () => {
    const response = await optionsConfigRoute(makeRequest('/api/config', { method: 'OPTIONS', headers: { origin: 'https://pistols.gg' } }))
    expect(response.status).toBe(204)
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('https://pistols.gg')
  })
})

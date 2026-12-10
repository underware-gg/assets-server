import { beforeEach, vi } from 'vitest'

beforeEach(() => {
  // no test may touch the network unless it stubs fetch explicitly
  vi.stubGlobal('fetch', vi.fn(async (url: unknown) => {
    throw new Error(`Unexpected network call in test: ${String(url)}`)
  }))
  // deterministic test secret (never a real key)
  vi.stubEnv('SALT_PRIVATE_KEY', '0x123456789abcdef')
  // keep test output readable; individual tests may assert on these
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

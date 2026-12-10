import { expect } from 'vitest'
import { NextRequest } from 'next/server'
import { XMLValidator } from 'fast-xml-parser'

export const BASE_URL = 'https://assets.underware.gg'

export function makeRequest(path: string, init?: ConstructorParameters<typeof NextRequest>[1]): NextRequest {
  return new NextRequest(new URL(path, BASE_URL), init)
}

export function makeParams<T>(params: T): { params: Promise<T> } {
  return { params: Promise.resolve(params) }
}

// asserts the string is a well-formed SVG document
export function expectValidSvg(svg: string) {
  expect(svg.trimStart().startsWith('<svg')).toBe(true)
  const result = XMLValidator.validate(svg)
  if (result !== true) {
    throw new Error(`Invalid SVG XML: ${JSON.stringify(result.err)}`)
  }
  expect(svg.trimEnd().endsWith('</svg>')).toBe(true)
}

// the two token URLs that were failing in production
export const PROD_DUELIST_URL = '/api/pistols/duelist_token/5857/image?owner=0x76a3565794db7894484718be7f51ad5b2e76605e22722887c1260e2451ad945&honour=2.7&archetype=Villainous&profile_type=Genesis&profile_id=61&total_duels=4&total_wins=1&total_losses=0&total_draws=3&fame=0&lives=0&duel_id=0x0&pass_id=0x0&timestamp_registered=1759182232&timestamp_active=1762680095&level=0'
export const PROD_DUEL_URL = '/api/pistols/duel_token/9415/image?duel_type=DuelType%3A%3ARanked&premise=Honour&state=Resolved&winner=2&season_id=12&profile_type_a=Genesis&profile_id_a=41&profile_type_b=Genesis&profile_id_b=65&address_a=0x2d06499b3c2bbd7b40a2431bd90ca640ac3fdad6d919bf4d4f5417fedd0c458&address_b=0x76a3565794db7894484718be7f51ad5b2e76605e22722887c1260e2451ad945&message='
export const ADDRESS_A = '0x2d06499b3c2bbd7b40a2431bd90ca640ac3fdad6d919bf4d4f5417fedd0c458'
export const ADDRESS_B = '0x76a3565794db7894484718be7f51ad5b2e76605e22722887c1260e2451ad945'

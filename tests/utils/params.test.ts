import { describe, expect, it } from 'vitest'
import { isDiscordSnowflake, parseBigIntId, parseIntParam, parseJsonParam } from '@/utils/params'

describe('parseBigIntId', () => {
  it.each([
    ['5857', 5857n],
    ['0', 0n],
    ['0x16e1', 0x16e1n],
    ['0XABC', null], // uppercase X prefix is not accepted
    [' 42 ', 42n],
    ['115792089237316195423570985008687907853269984665640564039457584007913129639935', 2n ** 256n - 1n],
  ])('parses %j', (input, expected) => {
    expect(parseBigIntId(input)).toBe(expected)
  })

  it.each([null, undefined, '', 'abc', '-1', '1.5', '0x', '0xZZ', '1e3', '12abc', 'null'])('rejects %j', (input) => {
    expect(parseBigIntId(input as string)).toBeNull()
  })
})

describe('parseIntParam', () => {
  it.each([
    ['4', 4],
    ['0', 0],
    ['-3', -3],
    ['2.7', 2],
    ['0x0', 0],
    ['0x1a', 26],
    ['1759182232', 1759182232],
  ])('parses %j as %d', (input, expected) => {
    expect(parseIntParam(input)).toBe(expected)
  })

  it.each([null, undefined, '', 'abc', 'NaN', 'Infinity'])('defaults %j to 0', (input) => {
    expect(parseIntParam(input as string)).toBe(0)
  })

  it('uses the given default', () => {
    expect(parseIntParam('nope', 7)).toBe(7)
    expect(parseIntParam(null, 7)).toBe(7)
  })
})

describe('isDiscordSnowflake', () => {
  it.each(['80351110224678912', '1', '18446744073709551615'])('%j is valid', (v) => expect(isDiscordSnowflake(v)).toBe(true))
  it.each([null, undefined, '', 'abc', '-1', '1.0', '../x', '1'.repeat(21), ' 1'])('%j is invalid', (v) => expect(isDiscordSnowflake(v as string)).toBe(false))
})

describe('parseJsonParam', () => {
  it('parses objects', () => expect(parseJsonParam('{"a":1}')).toEqual({ a: 1 }))
  it.each([null, '', '{nope', '42', '"str"', 'null', '[1]'])('rejects %j', (v) => expect(parseJsonParam(v as string)).toBeNull())
})

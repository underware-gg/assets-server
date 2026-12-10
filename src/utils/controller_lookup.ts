import { BigNumberish } from 'starknet'
import { lookupAddresses } from '@cartridge/controller'
import { CHARACTER_NAMES } from '@underware/pistols-sdk/pistols/constants'
import { bigintEquals, bigintToHex } from '@underware/pistols-sdk/utils'

// max time to wait for the Cartridge lookup API before giving up
export const LOOKUP_TIMEOUT_MS = 3000;

//
// Resolve an owner address to a display name.
// Never throws: token images must render even if the Cartridge API is down,
// so any failure (network, HTTP error, timeout, bad address) returns ''.
//
export async function getControllerUsername(owner: BigNumberish, timeoutMs: number = LOOKUP_TIMEOUT_MS): Promise<string> {
  try {
    // check if owner is a character
    const characterKey = Object.keys(CHARACTER_NAMES).find(key => bigintEquals(owner, key));
    if (characterKey) {
      return CHARACTER_NAMES[characterKey];
    }
    // if not, lookup address
    const _owner = bigintToHex(owner);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`lookup timeout (${timeoutMs}ms)`)), timeoutMs);
    });
    try {
      const addresses = await Promise.race([lookupAddresses([_owner]), timeout]);
      return addresses.get(_owner) || '';
    } finally {
      clearTimeout(timer);
    }
  } catch (error) {
    console.warn(`[getControllerUsername] lookup failed:`, String(owner), error instanceof Error ? error.message : error);
    return '';
  }
}

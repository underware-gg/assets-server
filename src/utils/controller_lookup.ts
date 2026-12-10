import { BigNumberish } from 'starknet'
import { lookupAddresses } from '@cartridge/controller'
import { CHARACTER_NAMES } from '@underware/pistols-sdk/pistols/constants'
import { bigintEquals, bigintToHex } from '@underware/pistols-sdk/utils'

// max time to wait for the Cartridge lookup API before giving up
export const LOOKUP_TIMEOUT_MS = 3000;

export type UsernameLookup = {
  username: string,
  // true if the lookup could not complete (network, HTTP error, timeout, bad address)
  // the result should not be cached for long
  failed: boolean,
}

//
// Resolve an owner address to a display name. Never throws.
// Token images must render even if the Cartridge API is down.
//
export async function lookupControllerUsername(owner: BigNumberish, timeoutMs: number = LOOKUP_TIMEOUT_MS): Promise<UsernameLookup> {
  try {
    // check if owner is a character
    const characterKey = Object.keys(CHARACTER_NAMES).find(key => bigintEquals(owner, key));
    if (characterKey) {
      return { username: CHARACTER_NAMES[characterKey], failed: false };
    }
    // if not, lookup address
    const _owner = bigintToHex(owner);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`lookup timeout (${timeoutMs}ms)`)), timeoutMs);
    });
    try {
      const addresses = await Promise.race([lookupAddresses([_owner]), timeout]);
      return { username: addresses.get(_owner) || '', failed: false };
    } finally {
      clearTimeout(timer);
    }
  } catch (error) {
    console.warn(`[lookupControllerUsername] lookup failed:`, String(owner), error instanceof Error ? error.message : error);
    return { username: '', failed: true };
  }
}

// returns '' if not found or failed
export async function getControllerUsername(owner: BigNumberish, timeoutMs: number = LOOKUP_TIMEOUT_MS): Promise<string> {
  return (await lookupControllerUsername(owner, timeoutMs)).username;
}

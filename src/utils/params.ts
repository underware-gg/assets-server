//
// Query/slug parsing helpers that never throw and never produce NaN
//

// parses a base-10 or 0x-prefixed hex id; returns null if invalid
export function parseBigIntId(value: string | null | undefined): bigint | null {
  if (!value) return null;
  const v = value.trim();
  if (!/^(0x[0-9a-fA-F]+|[0-9]+)$/.test(v)) return null;
  try {
    return BigInt(v);
  } catch {
    return null;
  }
}

// parses an integer (decimal or 0x hex); falls back to defaultValue on missing/invalid
export function parseIntParam(value: string | null | undefined, defaultValue: number = 0): number {
  if (!value) return defaultValue;
  const n = parseInt(value);
  return Number.isFinite(n) ? n : defaultValue;
}

// Discord ids are snowflakes (unsigned 64-bit integers as decimal strings)
export function isDiscordSnowflake(value: string | null | undefined): boolean {
  return !!value && /^[0-9]{1,20}$/.test(value);
}

// parses a JSON object param; returns null if missing or invalid
export function parseJsonParam<T extends object>(value: string | null | undefined): T | null {
  if (!value) return null;
  try {
    const result = JSON.parse(value);
    return (result && typeof result === 'object' && !Array.isArray(result)) ? result as T : null;
  } catch {
    return null;
  }
}

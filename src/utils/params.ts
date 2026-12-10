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

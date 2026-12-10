import { BigNumberish } from 'starknet'
import { duelist_token, duel_token } from '@underware/pistols-sdk/pistols/tokens'
import { constants } from '@underware/pistols-sdk/pistols/gen'
import { lookupControllerUsername } from '@/utils/controller_lookup'
import { parseIntParam } from '@/utils/params'

//
// Token image rendering, shielded so that a token request always produces an image:
// - every query param is sanitized (enums validated, addresses validated, text escaped)
// - username lookup never throws (falls back to UNKNOWN_USERNAME)
// - if the SDK renderer throws, retry with safe defaults, then a static placeholder
//
// Caching: token URLs carry all the token state in the query string, so a URL's
// image only changes if the username changes (rare) or a deploy updates the art
// (Vercel's CDN cache is per deployment). Successful renders are cached long;
// degraded renders (username lookup failed, renderer fallback) are cached briefly
// so they recover soon after the upstream issue is fixed.
//

export const UNKNOWN_USERNAME = 'Unknown';

export type TokenRender = {
  svg: string,
  // true if the image is not the final one (lookup failed or renderer fallback)
  degraded: boolean,
}

export const CACHE_CONTROL = {
  // browser: 1 day, then serve stale up to 7 days while revalidating
  ok: 'public, max-age=86400, stale-while-revalidate=604800',
  // Vercel CDN: 30 days (purged by each new deployment)
  ok_cdn: 'public, max-age=2592000, stale-while-revalidate=86400',
  degraded: 'public, max-age=60',
  degraded_cdn: 'public, max-age=300',
} as const;

export function tokenHeaders(degraded: boolean): Record<string, string> {
  return {
    'Content-Type': 'image/svg+xml',
    'Cache-Control': degraded ? CACHE_CONTROL.degraded : CACHE_CONTROL.ok,
    'CDN-Cache-Control': degraded ? CACHE_CONTROL.degraded_cdn : CACHE_CONTROL.ok_cdn,
  };
}

//--------------------------------
// sanitizers
//

// accepts 'Value' or 'Enum::Value' (as sent by some clients), returns the bare value or the fallback
export function sanitizeEnum<T extends string>(enumObject: Record<string, T>, value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  const bare = value.includes('::') ? value.split('::').at(-1)! : value;
  const values = Object.values(enumObject) as string[];
  return values.includes(bare) ? (bare as T) : fallback;
}

// a felt address (0x hex or decimal), otherwise '0x0'
export function sanitizeAddress(value: string | null | undefined): string {
  if (!value) return '0x0';
  const v = value.trim();
  if (/^0x[0-9a-fA-F]{1,64}$/.test(v)) return v;
  if (/^[0-9]{1,78}$/.test(v)) return `0x${BigInt(v).toString(16)}`;
  return '0x0';
}

export function isZeroAddress(address: unknown): boolean {
  return /^(0x)?0*$/.test(String(address));
}

export function escapeXml(unsafe: string): string {
  return unsafe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

//--------------------------------
// fallback placeholder (when the SDK renderer fails completely)
//
export function renderFallbackSvg(title: string): string {
  return `<svg xmlns='http://www.w3.org/2000/svg' preserveAspectRatio='xMinYMin meet' viewBox='0 0 771 1080'>`
    + `<rect width='771' height='1080' fill='#2a1a0e'/>`
    + `<text x='385' y='500' fill='#efe1d7' font-family='Garamond, serif' font-size='56' text-anchor='middle'>${escapeXml(title)}</text>`
    + `<text x='385' y='1020' fill='#efe1d7' font-family='Garamond, serif' font-size='24' text-anchor='middle'>pistols.gg</text>`
    + `</svg>`;
}

async function _renderShielded<P>(
  label: string,
  render: (props: P) => Promise<string>,
  props: P,
  safeProps: P,
  fallbackTitle: string,
): Promise<TokenRender> {
  try {
    return { svg: await render(props), degraded: false };
  } catch (error) {
    console.error(`[${label}] render failed, retrying with safe props:`, error);
  }
  try {
    return { svg: await render(safeProps), degraded: true };
  } catch (error) {
    console.error(`[${label}] safe render failed, using fallback:`, error);
  }
  return { svg: renderFallbackSvg(fallbackTitle), degraded: true };
}

//--------------------------------
// Duelist token
//
export function buildDuelistProps(duelistId: bigint, searchParams: URLSearchParams): duelist_token.DuelistSvgProps {
  return {
    duelist_id: duelistId,
    owner: sanitizeAddress(searchParams.get('owner')),
    username: searchParams.get('username') || '',
    honour: parseIntParam(searchParams.get('honour')),
    archetype: sanitizeEnum(constants.Archetype, searchParams.get('archetype'), constants.Archetype.Undefined),
    profile_type: sanitizeEnum(constants.DuelistProfile, searchParams.get('profile_type'), constants.DuelistProfile.Undefined),
    profile_id: parseIntParam(searchParams.get('profile_id')),
    total_duels: parseIntParam(searchParams.get('total_duels')),
    total_wins: parseIntParam(searchParams.get('total_wins')),
    total_losses: parseIntParam(searchParams.get('total_losses')),
    total_draws: parseIntParam(searchParams.get('total_draws')),
    fame: parseIntParam(searchParams.get('fame')),
    lives: parseIntParam(searchParams.get('lives')),
    is_memorized: searchParams.get('is_memorized') === 'true',
    duel_id: parseIntParam(searchParams.get('duel_id')),
    pass_id: parseIntParam(searchParams.get('pass_id')),
    timestamp_registered: parseIntParam(searchParams.get('timestamp_registered')),
    timestamp_active: parseIntParam(searchParams.get('timestamp_active')),
    level: parseIntParam(searchParams.get('level')),
  };
}

export async function resolveDuelistUsername(props: duelist_token.DuelistSvgProps): Promise<{ username: string, failed: boolean }> {
  let username = props.username;
  let failed = false;
  if (!username && !isZeroAddress(props.owner)) {
    ({ username, failed } = await lookupControllerUsername(props.owner));
  }
  // the SDK does not escape the duelist username
  return { username: escapeXml(username || UNKNOWN_USERNAME), failed };
}

export async function renderDuelistToken(duelistId: bigint, searchParams: URLSearchParams): Promise<TokenRender> {
  const props = buildDuelistProps(duelistId, searchParams);
  const { username, failed } = await resolveDuelistUsername(props);
  props.username = username;
  const safeProps: duelist_token.DuelistSvgProps = {
    ...buildDuelistProps(duelistId, new URLSearchParams()),
    username,
  };
  const result = await _renderShielded('duelist_token', duelist_token.renderSvg, props, safeProps, `Duelist #${duelistId}`);
  return { svg: result.svg, degraded: result.degraded || failed };
}

//--------------------------------
// Duel token
//
export function buildDuelProps(duelId: bigint, searchParams: URLSearchParams): duel_token.DuelSvgProps {
  return {
    duel_id: duelId,
    duel_type: sanitizeEnum(constants.DuelType, searchParams.get('duel_type'), constants.DuelType.Undefined),
    premise: sanitizeEnum(constants.Premise, searchParams.get('premise'), constants.Premise.Undefined),
    message: searchParams.get('message') || '',
    state: sanitizeEnum(constants.ChallengeState, searchParams.get('state'), constants.ChallengeState.Null),
    winner: parseIntParam(searchParams.get('winner')),
    profile_type_a: sanitizeEnum(constants.DuelistProfile, searchParams.get('profile_type_a'), constants.DuelistProfile.Undefined),
    profile_type_b: sanitizeEnum(constants.DuelistProfile, searchParams.get('profile_type_b'), constants.DuelistProfile.Undefined),
    profile_id_a: parseIntParam(searchParams.get('profile_id_a')),
    profile_id_b: parseIntParam(searchParams.get('profile_id_b')),
    username_a: searchParams.get('username_a') || '',
    username_b: searchParams.get('username_b') || '',
    address_a: sanitizeAddress(searchParams.get('address_a')),
    address_b: sanitizeAddress(searchParams.get('address_b')),
    season_id: parseIntParam(searchParams.get('season_id')),
  };
}

// duel usernames are escaped by the SDK.
// with no address (e.g. open challenge), leave empty so the SDK shows the profile name;
// with an address that can't be resolved, show UNKNOWN_USERNAME.
async function _resolveDuelUsername(username: string, address: BigNumberish): Promise<{ username: string, failed: boolean }> {
  if (username || isZeroAddress(address)) return { username, failed: false };
  const lookup = await lookupControllerUsername(address);
  return { username: lookup.username || UNKNOWN_USERNAME, failed: lookup.failed };
}

export async function renderDuelToken(duelId: bigint, searchParams: URLSearchParams): Promise<TokenRender> {
  const props = buildDuelProps(duelId, searchParams);
  const [a, b] = await Promise.all([
    _resolveDuelUsername(props.username_a, props.address_a),
    _resolveDuelUsername(props.username_b, props.address_b),
  ]);
  const username_a = a.username;
  const username_b = b.username;
  props.username_a = username_a;
  props.username_b = username_b;
  const safeProps: duel_token.DuelSvgProps = {
    ...buildDuelProps(duelId, new URLSearchParams()),
    username_a,
    username_b,
  };
  const result = await _renderShielded('duel_token', duel_token.renderSvg, props, safeProps, `Duel #${duelId}`);
  return { svg: result.svg, degraded: result.degraded || a.failed || b.failed };
}

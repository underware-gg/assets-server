# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Underware Assets Server: a Next.js 15 (App Router) app deployed on Vercel at `assets.underware.gg`. It does two jobs:

1. **Static asset host**: everything under `public/` (Pistols at Dawn token art, card packs, splash images, misc event images) is served as-is. Most commits only add images here or bump dependencies.
2. **Backend API for Pistols at Dawn** (a Dojo/Starknet game): route handlers under `src/app/api/` that sign transactions with a server-held Starknet account, verify Cartridge Controller signatures, render token SVGs, and handle Discord linking.

## Commands

Package manager is **pnpm**. `pnpm-workspace.yaml` sets `minimumReleaseAge: 10080`: pnpm refuses package versions published less than 7 days ago, and fails a frozen install if the lockfile contains one. Pick versions at least 7 days old when upgrading. Our own `@underware/*` packages are exempt (`minimumReleaseAgeExclude`).

```bash
pnpm dev     # next dev (Turbopack is the default in Next 16)
pnpm build
pnpm lint    # eslint . (flat config in eslint.config.mjs; `next lint` no longer exists)
pnpm test                                   # vitest run (all tests)
pnpm test tests/api/reveal.test.ts          # one file
pnpm test -t "production URL"               # tests matching a name
pnpm test:coverage
```

Tests live in `tests/` (mirroring `src/`) and call route handlers directly with `NextRequest` (helpers in `tests/helpers.ts`). `tests/setup.ts` stubs `fetch` to throw, so any test touching the network must stub it, and sets a fake `SALT_PRIVATE_KEY`. External services (Cartridge, Discord, Torii, Starknet txs) are mocked with `vi.mock`; the pistols-sdk renderers and hashing run for real. Gotcha: `beforeEach(() => mock.mockReset())` returns the mock, which Vitest runs as a teardown. Use a block body.

## Architecture

### Game logic lives in `@underware/pistols-sdk`
Nearly all game types, constants, network configs, manifests, typed-message helpers, token SVG renderers and Torii SQL helpers come from `@underware/pistols-sdk` (subpaths: `/pistols/config`, `/pistols/gen`, `/pistols/tokens`, `/pistols`, `/starknet`, `/utils`). This repo is mostly glue around it. Bumping the SDK version (`up: pistols-sdk x.y.z` commits) is the usual way game changes reach this server. The SDK's peer dependencies pin the chain stack: `starknet` 10.8.0 (forced over `@dojoengine/core` 2.0's exact 10.0.2 pin by `overrides:` in `pnpm-workspace.yaml`), `@dojoengine/core` 2.0.0 and `@cartridge/controller` 0.14.2. Its other peers (`@starknet-start/*`, React, …) are installed by pnpm automatically. In starknet 10, `Account` no longer extends `Provider`: read receipts with `dojoProvider.provider.waitForTransaction`. `tests/compat/` snapshots salts, typed-message hashes, move hashes and exact on-chain calldata (compared as felt values: starknet 10 serializes decimal, 8 serialized hex); a snapshot diff after an upgrade means client or on-chain incompatibility, so never update those snapshots casually. TypeScript stays on 6.x: `eslint-config-next` needs the TypeScript 6 compiler API.

### Server-side salt (the central secret)
`src/app/api/controller/salt.ts` derives a salt as `poseidon(address, messageHash, SALT_PRIVATE_KEY)`. Several flows depend on it being deterministic:
- `POST /api/controller/salt`: the client sends a Controller-signed message; the server verifies the signature on-chain (`src/utils/controller.ts` calls the account contract's `is_valid_signature`) and returns the salt. Players use it to hash/commit their moves.
- `GET /api/pistols/reveal/[duel_id]`: reads the Challenge and Round state from Torii SQL (`src/pistols/queries/getChallengeReveal.ts`), regenerates each unrevealed player's salt from a `CommitMoveMessage` typed message, restores their moves from the committed hash and the duel deck (`restore_moves_from_hash`), and, if `REVEAL_DUELS_ONCHAIN=true`, submits `reveal_moves` on-chain. Bot players use `bot_player.make_salt` on-chain instead.
- `GET /api/discord/oauth`: checks the salt in the OAuth `state` against a "Link to Discord" typed message, exchanges the code with Discord, then emits a `player_social_link` event on-chain.

Changing `SALT_PRIVATE_KEY` or the typed-message shapes breaks the reveal of every in-flight duel.

### Chain access
- `src/utils/starknet.ts`: `getRpcUrl(chainId)` from the SDK network config (`SN_MAIN` takes `RPC_URL` from env; `SN_SEPOLIA`; `KATANA_LOCAL`), and the signer account from `STARKNET_ACCOUNT`/`STARKNET_KEY`.
- `src/pistols/config.ts`: `getConfig(chainId)` gives the `DojoNetworkConfig` (mainnet takes overrides from `src/pistols/env.ts`: `RPC_URL`, `TORII_URL`; Torii's `/sql` and `/graphql` derive from `TORII_URL`), and `makeDojoProvider(chainId)` builds a `DojoProvider` and `world` from the SDK manifest.
- `src/pistols/contractCalls.ts`: all on-chain reads and writes (`world.game.*`, `world.bot_player.*`, `world.community.*`), executed through `dojoProvider.execute(..., NAMESPACE, { version: 3 })`.
- Routes pick the chain from the `chain_id` query param, which defaults to `SN_MAIN`.

### Route conventions
- Dynamic route params are `Promise`s (`{ params }: { params: Promise<...> }`, then `await params`).
- Errors go through `_returnError()` in `src/app/api/_error.ts`, which returns a 400 JSON response with CORS. Success responses set `Access-Control-Allow-Origin: *` themselves, and JSON routes export an `OPTIONS` handler. `vercel.json` also adds CORS headers to `/api/*`.
- Token image routes (`/api/pistols/duel_token/[id]/image`, `/api/pistols/duelist_token/[id]/image`) are thin wrappers over `src/pistols/tokens.ts`, which must always return an SVG: params are sanitized (enums validated against SDK `constants`, accepting `Enum::Value`; addresses validated; the duelist username escaped because the SDK does not), the username lookup (`src/utils/controller_lookup.ts`: SDK `CHARACTER_NAMES`, then Cartridge `lookupAddresses` with a timeout) never throws and falls back to `"Unknown"`, and a renderer failure retries with safe props, then a static placeholder. Only a non-numeric id returns 400. Responses set `Cache-Control` (browser) and `CDN-Cache-Control` (Vercel CDN) via `tokenHeaders()`: long when the render is final, short when `degraded` (lookup failed or fallback render), so cached "Unknown" names recover quickly. On-chain `token_uri` builds `.../image/?params` (trailing slash), so `next.config.ts` sets `skipTrailingSlashRedirect` to serve those without a 308.
- Parse slugs and query params with `src/utils/params.ts` (`parseBigIntId`, `parseIntParam`, `isDiscordSnowflake`, `parseJsonParam`) rather than raw `BigInt` or `JSON.parse`, so bad input returns 400 instead of 500.
- Asset paths that moved stay reachable through permanent redirects in `next.config.ts`. Add one there when relocating a file in `public/` that is already referenced on-chain or by clients.

### Environment variables
See `.env.example`. The SDK's RPC/Torii defaults are public illustrative URLs, so deployments must set `RPC_URL` and `TORII_URL`. Our own RPC and Torii URLs are private: env and Vercel settings only, never in committed files. `SLOT_NAME` is deprecated (Cartridge slots are no longer used).
Set in `.env` (gitignored) or on Vercel: `SALT_PRIVATE_KEY`, `REVEAL_DUELS_ONCHAIN`, `RPC_URL`, `TORII_URL`, `STARKNET_ACCOUNT`, `STARKNET_KEY`, `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_REDIRECT_URL`, `DISCORD_BOT_TOKEN`.

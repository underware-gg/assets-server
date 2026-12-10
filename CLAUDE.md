# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Underware Assets Server: a Next.js 15 (App Router) app deployed on Vercel at `assets.underware.gg`. It does two jobs:

1. **Static asset host**: everything under `public/` (Pistols at Dawn token art, card packs, splash images, misc event images) is served as-is. Most commits only add images here or bump dependencies.
2. **Backend API for Pistols at Dawn** (a Dojo/Starknet game): route handlers under `src/app/api/` that sign transactions with a server-held Starknet account, verify Cartridge Controller signatures, render token SVGs, and handle Discord linking.

## Commands

Package manager is **pnpm**.

```bash
pnpm dev     # next dev --turbopack
pnpm build
pnpm lint    # next lint
```

There is no test suite.

## Architecture

### Game logic lives in `@underware/pistols-sdk`
Nearly all game types, constants, network configs, manifests, typed-message helpers, token SVG renderers and Torii SQL helpers come from `@underware/pistols-sdk` (subpaths: `/pistols/config`, `/pistols/gen`, `/pistols/tokens`, `/pistols`, `/starknet`, `/utils`). This repo is mostly glue around it. Bumping the SDK version (`up: pistols-sdk x.y.z` commits) is the usual way game changes reach this server, and the `@dojoengine/core`, `starknet` and `@cartridge/controller` versions must stay compatible with it.

### Server-side salt (the central secret)
`src/app/api/controller/salt.ts` derives a salt as `poseidon(address, messageHash, SALT_PRIVATE_KEY)`. Several flows depend on it being deterministic:
- `POST /api/controller/salt`: the client sends a Controller-signed message; the server verifies the signature on-chain (`src/utils/controller.ts` calls the account contract's `is_valid_signature`) and returns the salt. Players use it to hash/commit their moves.
- `GET /api/pistols/reveal/[duel_id]`: reads the Challenge and Round state from Torii SQL (`src/pistols/queries/getChallengeReveal.ts`), regenerates each unrevealed player's salt from a `CommitMoveMessage` typed message, restores their moves from the committed hash and the duel deck (`restore_moves_from_hash`), and, if `REVEAL_DUELS_ONCHAIN=true`, submits `reveal_moves` on-chain. Bot players use `bot_player.make_salt` on-chain instead.
- `GET /api/discord/oauth`: checks the salt in the OAuth `state` against a "Link to Discord" typed message, exchanges the code with Discord, then emits a `player_social_link` event on-chain.

Changing `SALT_PRIVATE_KEY` or the typed-message shapes breaks the reveal of every in-flight duel.

### Chain access
- `src/utils/starknet.ts`: RPC URL per `chainId` (`SN_MAIN`, which `RPC_URL` can override; `SN_SEPOLIA`; `KATANA_LOCAL`), and the signer account from `STARKNET_ACCOUNT`/`STARKNET_KEY`.
- `src/pistols/config.ts`: `getConfig(chainId)` gives the `DojoNetworkConfig` (mainnet takes overrides from `src/pistols/env.ts`: `SLOT_NAME`, `RPC_URL`), and `makeDojoProvider(chainId)` builds a `DojoProvider` and `world` from the SDK manifest.
- `src/pistols/contractCalls.ts`: all on-chain reads and writes (`world.game.*`, `world.bot_player.*`, `world.community.*`), executed through `dojoProvider.execute(..., NAMESPACE, { version: 3 })`.
- Routes pick the chain from the `chain_id` query param, which defaults to `SN_MAIN`.

### Route conventions
- Dynamic route params are `Promise`s (`{ params }: { params: Promise<...> }`, then `await params`).
- Errors go through `_returnError()` in `src/app/api/_error.ts`, which returns a 400 JSON response with CORS. Success responses set `Access-Control-Allow-Origin: *` themselves, and JSON routes export an `OPTIONS` handler. `vercel.json` also adds CORS headers to `/api/*`.
- Token image routes (`/api/pistols/duel_token/[id]/image`, `/api/pistols/duelist_token/[id]/image`) take every render prop as a query param and return SVG from the SDK's `renderSvg`. Missing usernames are resolved through `src/utils/controller_lookup.ts` (SDK `CHARACTER_NAMES` first, then Cartridge `lookupAddresses`).
- Asset paths that moved stay reachable through permanent redirects in `next.config.ts`. Add one there when relocating a file in `public/` that is already referenced on-chain or by clients.

### Environment variables
Set in `.env` (gitignored) or on Vercel: `SALT_PRIVATE_KEY`, `REVEAL_DUELS_ONCHAIN`, `SLOT_NAME`, `RPC_URL`, `STARKNET_ACCOUNT`, `STARKNET_KEY`, `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_REDIRECT_URL`, `DISCORD_BOT_TOKEN`.

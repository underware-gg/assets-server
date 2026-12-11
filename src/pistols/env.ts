//
// dojo config overrides (mainnet), see .env.example
// Code defaults in pistols-sdk are public, illustrative URLs: deployments must set these.
//
export const RPC_URL = process.env.RPC_URL || undefined;
export const TORII_URL = process.env.TORII_URL || undefined;
// optional: derived from TORII_URL (/sql, /graphql) unless set
export const TORII_SQL_URL = process.env.TORII_SQL_URL || undefined;
export const TORII_GRAPHQL_URL = process.env.TORII_GRAPHQL_URL || undefined;
// deprecated: Cartridge slot instances are no longer used
// export const SLOT_NAME = process.env.SLOT_NAME || undefined;

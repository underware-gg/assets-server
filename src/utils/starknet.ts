import { Account, RpcProvider, Signer } from 'starknet';
import { NetworkId, getNetworkConfig } from '@underware/pistols-sdk/pistols/config';
import * as ENV from '@/pistols/env';

//
// RPC url per chain: RPC_URL from env on mainnet, otherwise the pistols-sdk default
//
export function getRpcUrl(chainId: string): string {
  if (chainId === 'SN_MAIN') {
    return getNetworkConfig(NetworkId.MAINNET, ENV).rpcUrl;
  } else if (chainId === 'SN_SEPOLIA') {
    return getNetworkConfig(NetworkId.SEPOLIA).rpcUrl;
  } else if (chainId === 'KATANA_LOCAL') {
    return 'http://127.0.0.1:5050';
  }
  throw new Error('Invalid chainId');
}

export function makeRpcProvider(chainId: string): RpcProvider {
  const nodeUrl = getRpcUrl(chainId);
  return new RpcProvider({ nodeUrl });
}

export function makeStarknetAccount(provider: RpcProvider): Account {
  if (!process.env.STARKNET_ACCOUNT) throw new Error('Missing STARKNET_ACCOUNT');
  if (!process.env.STARKNET_KEY) throw new Error('Missing STARKNET_KEY');
  return new Account({
    provider,
    address: process.env.STARKNET_ACCOUNT!,
    signer: new Signer(process.env.STARKNET_KEY!),
  });
}

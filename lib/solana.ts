/**
 * Solana read-only integration via @solana/web3.js.
 *
 * Reads mint account data directly from a public RPC endpoint and parses
 * the SPL Mint layout (82 bytes) by hand — no extra dependencies:
 *
 *   offset 0   u32  mintAuthorityOption (0 = none, 1 = some)
 *   offset 4   32B  mintAuthority
 *   offset 36  u64  supply
 *   offset 44  u8   decimals
 *   offset 45  u8   isInitialized
 *   offset 46  u32  freezeAuthorityOption
 *   offset 50  32B  freezeAuthority
 *
 * Token-2022 mints share the same base layout; extensions follow byte 82.
 */

import { Connection, PublicKey } from "@solana/web3.js";

const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

/** Well-known Solana DEX program ids → display names. */
const KNOWN_PROGRAMS: Record<string, string> = {
  "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8": "Raydium AMM v4",
  CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK: "Raydium CLMM",
  whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc: "Orca Whirlpools",
  LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo: "Meteora DLMM",
  Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB: "Meteora Pools",
  pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA: "PumpSwap",
  [TOKEN_PROGRAM_ID]: "SPL Token",
  [TOKEN_2022_PROGRAM_ID]: "Token-2022",
};

let connection: Connection | null = null;

function rpc(): Connection {
  if (!connection) {
    const url =
      process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";
    connection = new Connection(url, "confirmed");
  }
  return connection;
}

export interface MintInfo {
  address: string;
  decimals: number;
  /** Raw supply in base units, as a decimal string (u64). */
  supplyRaw: string;
  /** Human supply = supplyRaw / 10^decimals (may lose precision for display). */
  supplyUi: number;
  /** null = mint authority renounced (fixed supply). */
  mintAuthority: string | null;
  /** null = no freeze authority. */
  freezeAuthority: string | null;
  programId: string;
  programName: string;
  isToken2022: boolean;
}

export async function getMintInfo(address: string): Promise<MintInfo> {
  const pubkey = new PublicKey(address);
  const info = await rpc().getAccountInfo(pubkey);
  if (!info) throw new Error(`Mint account not found: ${address}`);
  const data = info.data;
  if (data.length < 82) {
    throw new Error(`Account ${address} is not an SPL mint (data too short)`);
  }
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const mintAuthOption = view.getUint32(0, true);
  const freezeAuthOption = view.getUint32(46, true);
  const supplyRaw = view.getBigUint64(36, true);
  const decimals = view.getUint8(44);
  const programId = info.owner.toBase58();

  return {
    address,
    decimals,
    supplyRaw: supplyRaw.toString(),
    supplyUi: Number(supplyRaw) / 10 ** decimals,
    mintAuthority:
      mintAuthOption === 1
        ? new PublicKey(data.subarray(4, 36)).toBase58()
        : null,
    freezeAuthority:
      freezeAuthOption === 1
        ? new PublicKey(data.subarray(50, 82)).toBase58()
        : null,
    programId,
    programName: KNOWN_PROGRAMS[programId] ?? programId,
    isToken2022: programId === TOKEN_2022_PROGRAM_ID,
  };
}

export interface AccountInfo {
  address: string;
  exists: boolean;
  owner: string | null;
  ownerName: string | null;
  lamports: number;
  dataLength: number;
  executable: boolean;
}

/** Basic account inspection — used to identify which DEX program owns a pool. */
export async function getAccountInfo(address: string): Promise<AccountInfo> {
  const pubkey = new PublicKey(address);
  const info = await rpc().getAccountInfo(pubkey);
  if (!info) {
    return {
      address,
      exists: false,
      owner: null,
      ownerName: null,
      lamports: 0,
      dataLength: 0,
      executable: false,
    };
  }
  const owner = info.owner.toBase58();
  return {
    address,
    exists: true,
    owner,
    ownerName: KNOWN_PROGRAMS[owner] ?? null,
    lamports: Number(info.lamports),
    dataLength: info.data.length,
    executable: info.executable,
  };
}

export function solscanAccountUrl(address: string): string {
  return `https://solscan.io/account/${address}`;
}

export function solscanTokenUrl(mint: string): string {
  return `https://solscan.io/token/${mint}`;
}

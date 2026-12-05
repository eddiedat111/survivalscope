import { NextRequest } from "next/server";
import { fail, isSolanaAddress, ok } from "@/lib/api-helpers";
import { getAccountInfo, solscanAccountUrl } from "@/lib/solana";
import type { AccountInfo } from "@/lib/solana";

export const dynamic = "force-dynamic";

/**
 * Verify a pool account on-chain: which Solana program owns it.
 * This ties the CoinGecko-indexed pool back to the actual DEX program
 * account on Solana mainnet (read-only RPC).
 */
export async function GET(req: NextRequest) {
  const address = req.nextUrl.searchParams.get("address") ?? "";
  if (!isSolanaAddress(address)) {
    return fail<null>(new Error("Invalid Solana address"), null);
  }
  try {
    const info = await getAccountInfo(address);
    return ok<AccountInfo & { solscanUrl: string }>(
      { ...info, solscanUrl: solscanAccountUrl(address) },
      "live",
    );
  } catch (err) {
    return fail<null>(err, null);
  }
}

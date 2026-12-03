import { errorResponse, isSolanaAddress, json, parseShocks } from "@/lib/http";
import { getWalletRisk, stressWallet } from "@/lib/risk/wallet";

export async function GET(_req: Request, ctx: { params: Promise<{ address: string }> }) {
  const { address } = await ctx.params;
  if (!isSolanaAddress(address)) return json({ error: "invalid wallet address" }, { status: 400 });
  try {
    return json(await getWalletRisk(address));
  } catch (e) {
    return errorResponse(e);
  }
}

/** What-if: POST {shocks: {SOL: -10}} returns this wallet's risk at those prices. */
export async function POST(req: Request, ctx: { params: Promise<{ address: string }> }) {
  const { address } = await ctx.params;
  if (!isSolanaAddress(address)) return json({ error: "invalid wallet address" }, { status: 400 });
  const shocks = parseShocks(await req.json().catch(() => null));
  if (!shocks) return json({ error: "body must be {shocks: {SYMBOL: percent}}" }, { status: 400 });
  try {
    return json({ subaccounts: await stressWallet(address, shocks) });
  } catch (e) {
    return errorResponse(e);
  }
}

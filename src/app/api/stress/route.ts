import { errorResponse, json, parseShocks } from "@/lib/http";
import { stressTest } from "@/lib/risk/market";

export async function POST(req: Request) {
  const shocks = parseShocks(await req.json().catch(() => null));
  if (!shocks) return json({ error: "body must be {shocks: {SYMBOL: percent}}" }, { status: 400 });
  try {
    return json(await stressTest(shocks));
  } catch (e) {
    return errorResponse(e);
  }
}

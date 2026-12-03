import { connection } from "next/server";
import { errorResponse, json } from "@/lib/http";
import { getExchangeRisk } from "@/lib/risk/market";

export async function GET() {
  await connection(); // live data: never prerender
  try {
    const risk = await getExchangeRisk();
    const riskiest = [...risk.accounts]
      .filter((a) => a.positions.length > 0)
      .sort((a, b) => b.riskScore - a.riskScore)
      .slice(0, 20);
    return json({ ...risk, accounts: riskiest });
  } catch (e) {
    return errorResponse(e);
  }
}

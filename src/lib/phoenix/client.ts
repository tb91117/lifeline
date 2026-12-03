import { createPhoenixClient } from "@ellipsis-labs/rise";
import { PHOENIX_API_URL, SOLANA_RPC_URL } from "./config";

type PhoenixClient = ReturnType<typeof createPhoenixClient>;

let client: PhoenixClient | null = null;

/** One process-wide Phoenix client (REST + RPC only; no WebSocket on the server). */
export function phoenix(): PhoenixClient {
  if (!client) {
    client = createPhoenixClient({ apiUrl: PHOENIX_API_URL, rpcUrl: SOLANA_RPC_URL });
  }
  return client;
}

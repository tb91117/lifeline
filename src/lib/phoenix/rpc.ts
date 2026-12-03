import { SOLANA_RPC_URL } from "./config";

type RpcResponse<T> = { result?: T; error?: { code: number; message: string } };

async function rpcCall<T>(method: string, params: unknown[]): Promise<T> {
  const res = await fetch(SOLANA_RPC_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`RPC ${method} HTTP ${res.status}`);
  const body = (await res.json()) as RpcResponse<T>;
  if (body.error) throw new Error(`RPC ${method}: ${body.error.message}`);
  return body.result as T;
}

type AccountValue = { data: [string, string] } | null;

const decodeB64 = (s: string) => new Uint8Array(Buffer.from(s, "base64"));

export async function getAccountData(address: string): Promise<Uint8Array> {
  const r = await rpcCall<{ value: AccountValue }>("getAccountInfo", [
    address,
    { encoding: "base64" },
  ]);
  if (!r.value) throw new Error(`account not found: ${address}`);
  return decodeB64(r.value.data[0]);
}

/** Fetch up to 100 accounts in one request (one consistent slot). Throws if any is missing. */
export async function getAccountsAtSlot(addresses: string[]): Promise<{ slot: number; datas: Uint8Array[] }> {
  const r = await rpcCall<{ context: { slot: number }; value: AccountValue[] }>("getMultipleAccounts", [
    addresses,
    { encoding: "base64" },
  ]);
  const datas = r.value.map((v, i) => {
    if (!v) throw new Error(`account not found: ${addresses[i]}`);
    return decodeB64(v.data[0]);
  });
  return { slot: r.context.slot, datas };
}

/** Fetch many accounts, 100 per request (RPC limit). Missing accounts are null. */
export async function getMultipleAccountsData(
  addresses: string[],
): Promise<(Uint8Array | null)[]> {
  const out: (Uint8Array | null)[] = [];
  for (let i = 0; i < addresses.length; i += 100) {
    const chunk = addresses.slice(i, i + 100);
    const r = await rpcCall<{ value: AccountValue[] }>("getMultipleAccounts", [
      chunk,
      { encoding: "base64" },
    ]);
    for (const v of r.value) out.push(v ? decodeB64(v.data[0]) : null);
  }
  return out;
}

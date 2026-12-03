/**
 * Tiny key-value store for alert subscriptions.
 * Production: Upstash Redis over REST (Vercel Marketplace "Upstash for Redis"
 * sets KV_REST_API_URL / KV_REST_API_TOKEN). Local dev without those: in-memory.
 */

export interface Subscription {
  chatId: number;
  wallet: string;
  thresholdPct: number;
  createdAt: number;
  /** Alert keys currently firing, so each condition alerts once until it clears. */
  firing: string[];
}

const HASH = "lifeline:subs";
const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

export const storeIsPersistent = Boolean(url && token);

const memory = new Map<string, string>();

async function redis(cmd: (string | number)[]): Promise<unknown> {
  const res = await fetch(url!, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(cmd),
    cache: "no-store",
  });
  const body = (await res.json()) as { result?: unknown; error?: string };
  if (!res.ok || body.error) throw new Error(`redis ${cmd[0]}: ${body.error ?? res.status}`);
  return body.result;
}

const field = (chatId: number, wallet: string) => `${chatId}:${wallet}`;

export async function putSubscription(s: Subscription): Promise<void> {
  const k = field(s.chatId, s.wallet);
  const v = JSON.stringify(s);
  if (storeIsPersistent) await redis(["HSET", HASH, k, v]);
  else memory.set(k, v);
}

export async function deleteSubscription(chatId: number, wallet: string): Promise<boolean> {
  const k = field(chatId, wallet);
  if (storeIsPersistent) return Number(await redis(["HDEL", HASH, k])) > 0;
  return memory.delete(k);
}

export async function listSubscriptions(): Promise<Subscription[]> {
  let entries: [string, string][];
  if (storeIsPersistent) {
    const flat = (await redis(["HGETALL", HASH])) as string[];
    entries = [];
    for (let i = 0; i + 1 < flat.length; i += 2) entries.push([flat[i], flat[i + 1]]);
  } else {
    entries = [...memory.entries()];
  }
  const out: Subscription[] = [];
  for (const [, v] of entries) {
    try {
      out.push(JSON.parse(v) as Subscription);
    } catch {}
  }
  return out;
}

export async function subscriptionsForChat(chatId: number): Promise<Subscription[]> {
  return (await listSubscriptions()).filter((s) => s.chatId === chatId);
}

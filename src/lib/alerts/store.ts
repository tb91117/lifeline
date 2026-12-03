/**
 * Tiny key-value store for alert subscriptions.
 * - Hosted: Upstash Redis over REST (Vercel Marketplace "Upstash for Redis"
 *   sets KV_REST_API_URL / KV_REST_API_TOKEN).
 * - Local service: a JSON file (LIFELINE_STORE_FILE), written only by the
 *   single local alert worker process.
 * - Otherwise: in-memory (dev only).
 */

import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export interface Subscription {
  chatId: number;
  wallet: string;
  thresholdPct: number;
  createdAt: number;
  /** Alert keys currently firing, so each condition alerts once until it clears. */
  firing: string[];
}

const HASH = "lifeline:subs";
/** Find Upstash REST credentials under the default names or a custom Vercel prefix (e.g. STORAGE_KV_REST_API_URL). */
function envBySuffix(suffixes: string[]): string | undefined {
  for (const suffix of suffixes) {
    if (process.env[suffix]) return process.env[suffix];
    const key = Object.keys(process.env).find((k) => k.endsWith(`_${suffix}`) && process.env[k]);
    if (key) return process.env[key];
  }
  return undefined;
}
const url = envBySuffix(["KV_REST_API_URL", "UPSTASH_REDIS_REST_URL"]);
const token = envBySuffix(["KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_TOKEN"]);

const useRedis = Boolean(url && token);
const file = useRedis ? undefined : process.env.LIFELINE_STORE_FILE;

export const storeIsPersistent = useRedis || Boolean(file);

const memory = new Map<string, string>();

if (file) {
  try {
    const saved = JSON.parse(readFileSync(file, "utf8")) as Record<string, string>;
    for (const [k, v] of Object.entries(saved)) memory.set(k, v);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
}

/** Persist the in-memory map to the store file (atomic replace). */
function flush() {
  if (!file) return;
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, JSON.stringify(Object.fromEntries(memory), null, 2));
  renameSync(tmp, file);
}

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
  if (useRedis) await redis(["HSET", HASH, k, v]);
  else {
    memory.set(k, v);
    flush();
  }
}

export async function deleteSubscription(chatId: number, wallet: string): Promise<boolean> {
  const k = field(chatId, wallet);
  if (useRedis) return Number(await redis(["HDEL", HASH, k])) > 0;
  const had = memory.delete(k);
  if (had) flush();
  return had;
}

export async function listSubscriptions(): Promise<Subscription[]> {
  let entries: [string, string][];
  if (useRedis) {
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

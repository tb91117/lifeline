const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export const isSolanaAddress = (s: string) => BASE58.test(s);

/** JSON response that serialises bigint as string. */
export function json(data: unknown, init?: ResponseInit): Response {
  return new Response(
    JSON.stringify(data, (_k, v) => (typeof v === "bigint" ? v.toString() : v)),
    {
      ...init,
      headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
    },
  );
}

export function errorResponse(e: unknown, status = 500): Response {
  const message = e instanceof Error ? e.message : String(e);
  console.error("[lifeline]", message);
  return json({ error: message }, { status });
}

/** Parse {"SOL": -10, ...} bodies, clamping each move to [-90, +300] percent. */
export function parseShocks(body: unknown): Record<string, number> | null {
  if (!body || typeof body !== "object") return null;
  const raw = (body as { shocks?: unknown }).shocks;
  if (!raw || typeof raw !== "object") return null;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v !== "number" || !Number.isFinite(v) || !/^[A-Za-z0-9]{1,16}$/.test(k)) continue;
    out[k] = Math.max(-90, Math.min(300, v));
  }
  return out;
}

import { timingSafeEqual } from "node:crypto";

export function safeEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Bearer CRON_SECRET check for job/admin routes. */
export function isAuthorizedJob(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const header = req.headers.get("authorization");
  return safeEqual(header, secret ? `Bearer ${secret}` : null);
}

/** Public base URL used in links: APP_URL, else the request's own origin. */
export function appUrlFrom(req: Request): string {
  return (process.env.APP_URL || new URL(req.url).origin).replace(/\/$/, "");
}

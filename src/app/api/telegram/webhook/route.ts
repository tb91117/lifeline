import { appUrlFrom, safeEqual } from "@/lib/alerts/auth";
import { handleUpdate, type TelegramUpdate } from "@/lib/alerts/bot";

/** Telegram bot webhook. Telegram sends our secret in a header on every call. */
export async function POST(req: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret) return new Response("telegram not configured", { status: 503 });
  if (!safeEqual(req.headers.get("x-telegram-bot-api-secret-token"), secret)) {
    return new Response("forbidden", { status: 403 });
  }
  const update = (await req.json().catch(() => null)) as TelegramUpdate | null;
  if (update) {
    try {
      await handleUpdate(update, appUrlFrom(req));
    } catch (e) {
      // Reply 200 anyway so Telegram doesn't retry the same update forever.
      console.error("[lifeline] telegram update failed", e);
    }
  }
  return new Response("ok");
}

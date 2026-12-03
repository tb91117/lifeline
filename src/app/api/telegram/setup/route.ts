import { appUrlFrom, isAuthorizedJob } from "@/lib/alerts/auth";
import { setWebhook, telegramEnabled } from "@/lib/alerts/telegram";
import { storeIsPersistent } from "@/lib/alerts/store";
import { errorResponse, json } from "@/lib/http";

/**
 * One-time setup after deploy: points the bot's webhook at this deployment.
 * curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://<app>/api/telegram/setup
 */
export async function POST(req: Request) {
  if (!isAuthorizedJob(req)) return json({ error: "unauthorized" }, { status: 401 });
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!telegramEnabled || !secret) {
    return json({ error: "set TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET first" }, { status: 400 });
  }
  try {
    const webhook = `${appUrlFrom(req)}/api/telegram/webhook`;
    await setWebhook(webhook, secret);
    return json({ ok: true, webhook, persistentStore: storeIsPersistent });
  } catch (e) {
    return errorResponse(e);
  }
}

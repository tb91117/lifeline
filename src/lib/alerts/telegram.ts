const TOKEN = process.env.TELEGRAM_BOT_TOKEN;

export const telegramEnabled = Boolean(TOKEN);

async function call<T>(method: string, body: Record<string, unknown>): Promise<T> {
  if (!TOKEN) throw new Error("TELEGRAM_BOT_TOKEN not set");
  const res = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const data = (await res.json()) as { ok: boolean; result?: T; description?: string };
  if (!data.ok) throw new Error(`telegram ${method}: ${data.description ?? res.status}`);
  return data.result as T;
}

/** Send an HTML-formatted message. Without a bot token, logs instead (local dev). */
export async function sendMessage(chatId: number, html: string): Promise<void> {
  if (!TOKEN) {
    console.log(`[lifeline][telegram dry-run] -> ${chatId}\n${html}`);
    return;
  }
  await call("sendMessage", {
    chat_id: chatId,
    text: html,
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
  });
}

let botUsername: Promise<string> | null = null;

export function getBotUsername(): Promise<string> {
  if (!botUsername) {
    botUsername = call<{ username: string }>("getMe", {}).then((r) => r.username);
    botUsername.catch(() => (botUsername = null));
  }
  return botUsername;
}

export async function setWebhook(webhookUrl: string, secret: string): Promise<void> {
  await call("setWebhook", {
    url: webhookUrl,
    secret_token: secret,
    allowed_updates: ["message"],
    drop_pending_updates: true,
  });
  await setCommands();
}

export async function setCommands(): Promise<void> {
  await call("setMyCommands", {
    commands: [
      { command: "list", description: "Wallets you're watching" },
      { command: "check", description: "Current risk for your wallets" },
      { command: "stop", description: "Stop all alerts" },
      { command: "help", description: "How Lifeline alerts work" },
    ],
  });
}

/** Webhook currently registered for the bot ("" if none). */
export async function getWebhookUrl(): Promise<string> {
  return (await call<{ url: string }>("getWebhookInfo", {})).url;
}

export async function deleteWebhook(): Promise<void> {
  await call("deleteWebhook", { drop_pending_updates: false });
}

/** Long-poll for updates (local mode, no public URL needed). */
export async function getUpdates<T extends { update_id: number }>(offset: number, timeoutSec: number): Promise<T[]> {
  return call<T[]>("getUpdates", { offset, timeout: timeoutSec, allowed_updates: ["message"] });
}

export const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

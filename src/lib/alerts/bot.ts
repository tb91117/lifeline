import { isSolanaAddress } from "../http";
import { shortAddr } from "../format";
import { getWalletRisk } from "../risk/wallet";
import { conditionsFor, summaryFor } from "./engine";
import { deleteSubscription, putSubscription, subscriptionsForChat } from "./store";
import { escapeHtml, sendMessage } from "./telegram";

const MAX_WALLETS_PER_CHAT = 10;
const DEFAULT_THRESHOLD = 5;
const ALLOWED_THRESHOLDS = new Set([2, 3, 5, 10, 15]);

export interface TelegramUpdate {
  update_id?: number;
  message?: { chat: { id: number; type: string }; text?: string };
}

const HELP =
  "Lifeline watches your Phoenix perp positions and messages you before liquidation.\n\n" +
  "• Send a wallet address to watch it (alerts at 5% from liquidation).\n" +
  "• Or use the Telegram button on your wallet page in Lifeline to pick a threshold.\n" +
  "/list – wallets you're watching\n/check – current risk\n/stop – stop all alerts\n/unwatch &lt;address&gt; – stop one wallet\n\n" +
  "Lifeline is read-only: it never asks for keys or signatures.";

/** Deep-link payload: s_<threshold>_<wallet> (fits Telegram's 64-char start param). */
export function startPayload(wallet: string, thresholdPct: number): string {
  return `s_${thresholdPct}_${wallet}`;
}

function parsePayload(p: string): { wallet: string; threshold: number } | null {
  const m = /^s_(\d{1,2})_([1-9A-HJ-NP-Za-km-z]{32,44})$/.exec(p);
  if (!m) return null;
  const threshold = Number(m[1]);
  if (!ALLOWED_THRESHOLDS.has(threshold)) return null;
  return { wallet: m[2], threshold };
}

async function watch(chatId: number, wallet: string, threshold: number, appUrl: string) {
  const existing = await subscriptionsForChat(chatId);
  if (!existing.some((s) => s.wallet === wallet) && existing.length >= MAX_WALLETS_PER_CHAT) {
    await sendMessage(chatId, `You're already watching ${MAX_WALLETS_PER_CHAT} wallets. /unwatch one first.`);
    return;
  }
  const risk = await getWalletRisk(wallet);
  // Start with current conditions marked as firing so we don't spam on subscribe;
  // they are reported in the summary below instead.
  const firing = [...conditionsFor(risk, threshold, appUrl).keys()].sort();
  await putSubscription({ chatId, wallet, thresholdPct: threshold, createdAt: Date.now(), firing });
  await sendMessage(
    chatId,
    `👀 Watching <b>${escapeHtml(shortAddr(wallet))}</b>. I'll message you when any position gets within ${threshold}% of liquidation or the account leaves "Safe".\n\n` +
      summaryFor(risk, appUrl),
  );
}

export async function handleUpdate(update: TelegramUpdate, appUrl: string): Promise<void> {
  const msg = update.message;
  if (!msg?.text || msg.chat.type !== "private") return;
  try {
    await handleMessage(msg.chat.id, msg.text, appUrl);
  } catch (e) {
    await sendMessage(msg.chat.id, "Couldn't load Phoenix data right now. Please try again in a minute.").catch(() => {});
    throw e;
  }
}

async function handleMessage(chatId: number, rawText: string, appUrl: string): Promise<void> {
  const text = rawText.trim();
  const [cmdRaw, ...args] = text.split(/\s+/);
  const cmd = cmdRaw.split("@")[0].toLowerCase();

  if (cmd === "/start") {
    const parsed = args[0] ? parsePayload(args[0]) : null;
    if (parsed) return watch(chatId, parsed.wallet, parsed.threshold, appUrl);
    return sendMessage(chatId, HELP);
  }
  if (cmd === "/help") return sendMessage(chatId, HELP);
  if (cmd === "/list") {
    const subs = await subscriptionsForChat(chatId);
    if (!subs.length) return sendMessage(chatId, "You're not watching any wallets. Send an address to start.");
    return sendMessage(
      chatId,
      "Watching:\n" + subs.map((s) => `• <code>${s.wallet}</code> (alert at ${s.thresholdPct}%)`).join("\n"),
    );
  }
  if (cmd === "/check") {
    const subs = await subscriptionsForChat(chatId);
    if (!subs.length) return sendMessage(chatId, "You're not watching any wallets. Send an address to start.");
    for (const s of subs) await sendMessage(chatId, summaryFor(await getWalletRisk(s.wallet), appUrl));
    return;
  }
  if (cmd === "/stop") {
    const subs = await subscriptionsForChat(chatId);
    for (const s of subs) await deleteSubscription(chatId, s.wallet);
    return sendMessage(chatId, subs.length ? "Stopped all alerts." : "Nothing to stop.");
  }
  if (cmd === "/unwatch") {
    const w = args[0];
    if (!w || !isSolanaAddress(w)) return sendMessage(chatId, "Usage: /unwatch &lt;wallet address&gt;");
    const removed = await deleteSubscription(chatId, w);
    return sendMessage(chatId, removed ? `Stopped watching ${escapeHtml(shortAddr(w))}.` : "You weren't watching that wallet.");
  }
  if (isSolanaAddress(text)) return watch(chatId, text, DEFAULT_THRESHOLD, appUrl);
  return sendMessage(chatId, "Send a Solana wallet address to watch it, or /help.");
}

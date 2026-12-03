import { connection } from "next/server";
import { json } from "@/lib/http";
import { getBotUsername, telegramEnabled } from "@/lib/alerts/telegram";

/** Lets the UI show the Telegram button only when a bot is configured. */
export async function GET() {
  await connection();
  if (!telegramEnabled) return json({ enabled: false });
  try {
    return json({ enabled: true, username: await getBotUsername() });
  } catch {
    return json({ enabled: false });
  }
}

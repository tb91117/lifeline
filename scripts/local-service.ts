/**
 * Lifeline local service: runs the web app and the Telegram alert bot on this
 * machine, no hosting needed.
 *
 *   npx tsx scripts/local-service.ts
 *
 * - Web app: `next start` on http://localhost:3100 (LIFELINE_PORT), restarted if it exits.
 *   Needs a production build first (`npm run build`).
 * - Telegram: long-polls the bot (no public URL or webhook needed) and checks
 *   every subscribed wallet every 60 s (LIFELINE_SWEEP_SECONDS).
 * - Subscriptions: .local/subscriptions.json. Logs: .local/service.log.
 *
 * Settings come from .env.local (TELEGRAM_BOT_TOKEN, SOLANA_RPC_URL).
 * Installed as a Windows logon task by scripts/windows/install-service.ps1.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadEnvConfig } from "@next/env";

const root = process.cwd();
const localDir = path.join(root, ".local");
mkdirSync(localDir, { recursive: true });
const logFile = path.join(localDir, "service.log");

function log(...parts: unknown[]) {
  const line = `${new Date().toISOString()} ${parts
    .map((p) => (p instanceof Error ? (p.stack ?? p.message) : String(p)))
    .join(" ")}\n`;
  process.stdout.write(line);
  try {
    if (existsSync(logFile) && statSync(logFile).size > 5_000_000) renameSync(logFile, `${logFile}.1`);
    appendFileSync(logFile, line);
  } catch {}
}

// Env must be loaded before importing modules that read it at load time.
loadEnvConfig(root, false, { info: () => {}, error: (...a: unknown[]) => log("[env]", ...a) });
const PORT = process.env.LIFELINE_PORT || "3100";
const SWEEP_MS = Math.max(30, Number(process.env.LIFELINE_SWEEP_SECONDS) || 60) * 1000;
process.env.LIFELINE_STORE_FILE ||= path.join(localDir, "subscriptions.json");
process.env.APP_URL ||= `http://localhost:${PORT}`;
const APP_URL = process.env.APP_URL;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let stopping = false;

// ---------- web app ----------
let web: ChildProcess | null = null;

function startWeb(attempt = 0) {
  if (stopping) return;
  const nextBin = path.join(root, "node_modules", "next", "dist", "bin", "next");
  if (!existsSync(path.join(root, ".next", "BUILD_ID"))) {
    log("[web] no production build found; run `npm run build`. Retrying in 60s.");
    setTimeout(() => startWeb(attempt), 60_000);
    return;
  }
  const started = Date.now();
  web = spawn(process.execPath, [nextBin, "start", "-p", PORT, "-H", "127.0.0.1"], {
    cwd: root,
    env: { ...process.env, LIFELINE_STORE_FILE: "" },
    windowsHide: true,
  });
  web.stdout?.on("data", (d: Buffer) => log("[web]", d.toString().trimEnd()));
  web.stderr?.on("data", (d: Buffer) => log("[web:err]", d.toString().trimEnd()));
  web.on("exit", (code) => {
    web = null;
    if (stopping) return;
    // Back off if it keeps crashing right away (e.g. port in use).
    const next = Date.now() - started > 60_000 ? 0 : attempt + 1;
    const delay = Math.min(60_000, 2_000 * 2 ** next);
    log(`[web] exited (code ${code}); restarting in ${delay / 1000}s`);
    setTimeout(() => startWeb(next), delay);
  });
}

// ---------- telegram ----------
async function botLoop() {
  const tg = await import("../src/lib/alerts/telegram");
  const { handleUpdate } = await import("../src/lib/alerts/bot");
  type Update = { update_id: number } & Parameters<typeof handleUpdate>[0];

  // Polling and a webhook can't both be active for one bot.
  for (;;) {
    try {
      const hook = await tg.getWebhookUrl();
      if (!hook) break;
      if (process.env.TELEGRAM_TAKE_OVER_WEBHOOK === "1") {
        log(`[bot] removing webhook ${hook} (TELEGRAM_TAKE_OVER_WEBHOOK=1)`);
        await tg.deleteWebhook();
        break;
      }
      log(
        `[bot] this bot has a webhook (${hook}), so local polling can't run. ` +
          "Use a separate bot token for local mode, or set TELEGRAM_TAKE_OVER_WEBHOOK=1. Retrying in 5 min.",
      );
    } catch (e) {
      log("[bot] getWebhookInfo failed:", e);
    }
    await sleep(300_000);
  }
  try {
    await tg.setCommands();
    log(`[bot] polling as @${await tg.getBotUsername()}`);
  } catch (e) {
    log("[bot] setup failed:", e);
  }

  let offset = 0;
  while (!stopping) {
    try {
      const updates = await tg.getUpdates<Update>(offset, 50);
      for (const u of updates) {
        offset = u.update_id + 1;
        try {
          await handleUpdate(u, APP_URL);
        } catch (e) {
          log("[bot] update failed:", e);
        }
      }
    } catch (e) {
      log("[bot] getUpdates failed:", e);
      await sleep(5_000);
    }
  }
}

async function sweepLoop() {
  const { runAlerts } = await import("../src/lib/alerts/engine");
  let lastSummary = "";
  while (!stopping) {
    try {
      const stats = await runAlerts(APP_URL);
      const summary = JSON.stringify(stats);
      // Log when something happened, or the shape changed; stay quiet otherwise.
      if (stats.sent || stats.errors || summary !== lastSummary) log("[sweep]", summary);
      lastSummary = JSON.stringify({ ...stats, sent: 0, errors: 0 });
    } catch (e) {
      log("[sweep] failed:", e);
    }
    await sleep(SWEEP_MS);
  }
}

// ---------- main ----------
function shutdown() {
  if (stopping) return;
  stopping = true;
  log("[service] stopping");
  web?.kill();
  setTimeout(() => process.exit(0), 1_000);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
process.on("unhandledRejection", (e) => log("[service] unhandled rejection:", e));

writeFileSync(path.join(localDir, "service.pid"), String(process.pid));
log(`[service] starting (pid ${process.pid}) web=${APP_URL} (this machine only) sweep=${SWEEP_MS / 1000}s`);
startWeb();
if (process.env.TELEGRAM_BOT_TOKEN) {
  // These loops only end by crashing; exit non-zero so Task Scheduler restarts us.
  const crash = (what: string) => (e: unknown) => {
    log(`[${what}] crashed:`, e);
    web?.kill();
    process.exit(1);
  };
  botLoop().catch(crash("bot"));
  sweepLoop().catch(crash("sweep"));
} else {
  log("[service] TELEGRAM_BOT_TOKEN not set in .env.local: web app only, no Telegram alerts.");
}

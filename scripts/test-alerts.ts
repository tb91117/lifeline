// Dry-run test of the alert engine (no bot token => messages are logged).
// npx tsx scripts/test-alerts.ts <wallet>
import { putSubscription, listSubscriptions } from "../src/lib/alerts/store";
import { runAlerts } from "../src/lib/alerts/engine";

async function main() {
  const wallet = process.argv[2];
  if (!wallet) throw new Error("usage: test-alerts.ts <wallet>");
  // Fresh subscription with nothing marked as firing: first run should alert.
  await putSubscription({ chatId: 1, wallet, thresholdPct: 15, createdAt: Date.now(), firing: ["dist:fake:BTC"] });
  console.log("run 1", await runAlerts("http://localhost:3000"));
  console.log("firing", (await listSubscriptions())[0].firing);
  console.log("run 2 (should send nothing)", await runAlerts("http://localhost:3000"));
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});

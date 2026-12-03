import { appUrlFrom, isAuthorizedJob } from "@/lib/alerts/auth";
import { runAlerts } from "@/lib/alerts/engine";
import { errorResponse, json } from "@/lib/http";

export const maxDuration = 60;

/**
 * Alert sweep, called on a schedule (GitHub Actions, see .github/workflows/alerts.yml).
 * Requires Authorization: Bearer $CRON_SECRET.
 */
async function handle(req: Request) {
  if (!isAuthorizedJob(req)) return json({ error: "unauthorized" }, { status: 401 });
  try {
    return json(await runAlerts(appUrlFrom(req)));
  } catch (e) {
    return errorResponse(e);
  }
}

export const GET = handle;
export const POST = handle;

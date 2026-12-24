import { cacheGet, cacheSet } from "@/lib/cache";
import {
  getActionQueue,
  getDashboardKpis,
  getHourlyCallbacks,
  getPlatformBreakdown,
} from "@/lib/db/queries/dashboard";
import { listPlatformHealth } from "@/lib/db/queries/platforms";
import { startOfTodayWibIso } from "@/lib/time";

export async function loadDashboard() {
  const cached = cacheGet<Awaited<ReturnType<typeof loadDashboardUncached>>>("dashboard");
  if (cached) return cached;
  const data = await loadDashboardUncached();
  cacheSet("dashboard", data, 20_000);
  return data;
}

async function loadDashboardUncached() {
  const from = startOfTodayWibIso();
  const [kpis, breakdown, hourly, health, queue] = await Promise.all([
    getDashboardKpis(from),
    getPlatformBreakdown(from),
    getHourlyCallbacks(from),
    listPlatformHealth(),
    getActionQueue(),
  ]);
  const successRate =
    kpis.jobs_today === 0 ? 100 : Math.round((kpis.jobs_delivered_today / kpis.jobs_today) * 1000) / 10;
  return { kpis, breakdown, hourly, health, queue, successRate, from };
}

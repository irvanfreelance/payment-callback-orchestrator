import { isDatabaseConfigured } from "@/lib/db/client";

export { isDatabaseConfigured };
import { getDashboardKpis, getHourlyCallbacks, getNavCounts, getPlatformBreakdown } from "@/lib/db/queries/dashboard";
import { listRetryCenterJobs, getDeliveryJobById } from "@/lib/db/queries/delivery-jobs";
import { listAttemptsForJob, listAttemptsForTransaction } from "@/lib/db/queries/delivery-attempts";
import { listInboundCallbacks, listUnroutedCallbacks } from "@/lib/db/queries/inbound-callbacks";
import { getPaymentTransactionById, listPaymentTransactions } from "@/lib/db/queries/payment-transactions";
import { getInboundCallbackById } from "@/lib/db/queries/inbound-callbacks";
import { listPlatforms } from "@/lib/db/queries/platforms";
import { listRoutingRules } from "@/lib/db/queries/routing-rules";
import { listPaymentVendors } from "@/lib/db/queries/payment-vendors";
import { listVendorCredentials } from "@/lib/db/queries/vendor-credentials";
import { listAuditLogs } from "@/lib/db/queries/replay-audit-logs";
import { getAdminNote, listAlertSettings } from "@/lib/db/queries/admin-settings";
import { isSecretConfigured } from "@/lib/security/secrets";
import { cacheGet, cacheSet } from "@/lib/cache";

export async function loadDashboard() {
  if (!isDatabaseConfigured()) return null;
  const cached = cacheGet<Awaited<ReturnType<typeof loadDashboardUncached>>>("dashboard");
  if (cached) return cached;
  const data = await loadDashboardUncached();
  cacheSet("dashboard", data, 15_000);
  return data;
}

async function loadDashboardUncached() {
  try {
    const [kpis, breakdown, hourly, platforms] = await Promise.all([
      getDashboardKpis(),
      getPlatformBreakdown(),
      getHourlyCallbacks(),
      listPlatforms(),
    ]);
    return { kpis, breakdown, hourly, platforms };
  } catch {
    return null;
  }
}

export async function loadNavCounts() {
  if (!isDatabaseConfigured()) return { dlq: 0, retrying: 0, unrouted: 0 };
  try {
    return await getNavCounts();
  } catch {
    return { dlq: 0, retrying: 0, unrouted: 0 };
  }
}

export async function loadRetryCenter() {
  if (!isDatabaseConfigured()) return [];
  try {
    return await listRetryCenterJobs();
  } catch {
    return [];
  }
}

export async function loadJobDetail(id: string) {
  const job = await getDeliveryJobById(id);
  if (!job) return null;
  const attempts = await listAttemptsForJob(id);
  return { job, attempts };
}

export async function loadUnrouted() {
  if (!isDatabaseConfigured()) return [];
  try {
    return await listUnroutedCallbacks();
  } catch {
    return [];
  }
}

export async function loadInboundCallbackList() {
  if (!isDatabaseConfigured()) return [];
  try {
    return await listInboundCallbacks({
      orderId: null,
      platformCode: null,
      limit: 50,
      cursorCreatedAt: null,
      cursorId: null,
    });
  } catch {
    return [];
  }
}

export async function loadTransactions(params: {
  orderId?: string | null;
  platform?: string | null;
  status?: string | null;
}) {
  if (!isDatabaseConfigured()) return [];
  try {
    return await listPaymentTransactions({
      orderId: params.orderId ?? null,
      platformCode: params.platform ?? null,
      status: params.status ?? null,
      limit: 50,
      cursorCreatedAt: null,
      cursorId: null,
    });
  } catch {
    return [];
  }
}

export async function loadTransactionDetail(id: string) {
  const tx = await getPaymentTransactionById(id);
  if (!tx) return null;
  const callback = tx.last_inbound_callback_id ? await getInboundCallbackById(tx.last_inbound_callback_id) : null;
  const attempts = await listAttemptsForTransaction(id);
  return { tx, callback, attempts };
}

export async function loadPlatformsPage() {
  if (!isDatabaseConfigured()) return { platforms: [], rules: [] };
  try {
    const [platforms, rules] = await Promise.all([listPlatforms(), listRoutingRules()]);
    return { platforms, rules };
  } catch {
    return { platforms: [], rules: [] };
  }
}

export async function loadVendorsPage() {
  if (!isDatabaseConfigured()) return { vendors: [], credentials: [] };
  try {
    const [vendors, credentials] = await Promise.all([listPaymentVendors(), listVendorCredentials()]);
    return {
      vendors,
      credentials: credentials.map((item) => ({
        ...item,
        secret_configured: isSecretConfigured(item.secret_ref),
      })),
    };
  } catch {
    return { vendors: [], credentials: [] };
  }
}

export async function loadAuditLogs() {
  if (!isDatabaseConfigured()) return [];
  try {
    return await listAuditLogs({ action: null, limit: 100, cursorCreatedAt: null, cursorId: null });
  } catch {
    return [];
  }
}

export async function loadSettings() {
  if (!isDatabaseConfigured()) {
    return { alerts: [], note: null };
  }
  try {
    const [alerts, note] = await Promise.all([listAlertSettings(), getAdminNote("dlq-sop")]);
    return { alerts, note };
  } catch {
    return { alerts: [], note: null };
  }
}

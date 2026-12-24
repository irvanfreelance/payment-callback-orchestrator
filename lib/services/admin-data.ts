import { listPaymentVendors } from "@/lib/db/queries/payment-vendors";
import { listVendorCredentials } from "@/lib/db/queries/vendor-credentials";
import { listPlatformHealth, listPlatforms } from "@/lib/db/queries/platforms";
import { listRoutingRules } from "@/lib/db/queries/routing-rules";
import { listInboundCallbacks, listUnroutedCallbacks, countUnrouted } from "@/lib/db/queries/inbound-callbacks";
import { listPaymentTransactions } from "@/lib/db/queries/payment-transactions";
import { countJobsByStatus, listDeliveryJobs } from "@/lib/db/queries/delivery-jobs";
import { listAuditLogs } from "@/lib/db/queries/replay-audit-logs";
import { getAdminNote, listAlertSettings, getAdminAccount } from "@/lib/db/queries/admin-settings";
import { secretStatus } from "@/lib/security/secrets";
import { loadDashboard } from "@/lib/services/dashboard";
import type { TimeIdCursor } from "@/lib/pagination/cursor";

export async function getNavCounts() {
  const [dlq, unrouted] = await Promise.all([countJobsByStatus("dead"), countUnrouted()]);
  return { dlq, unrouted };
}

export async function getDashboardPage() {
  return loadDashboard();
}

export async function getRetryCenterPage(cursor: TimeIdCursor | null) {
  return listDeliveryJobs({
    status: null,
    statuses: null,
    platform: null,
    q: null,
    from: null,
    to: null,
    retryCenter: true,
    limit: 50,
    cursor,
  });
}

export async function getUnroutedPage(cursor: TimeIdCursor | null) {
  const [items, platforms] = await Promise.all([
    listUnroutedCallbacks(50, cursor),
    listPlatforms(),
  ]);
  return { items, platforms };
}

export async function getTransactionsPage() {
  const [transactions, callbacks] = await Promise.all([
    listPaymentTransactions({
      platform: null,
      vendor: null,
      status: null,
      delivery_status: null,
      q: null,
      from: null,
      to: null,
      limit: 50,
      cursor: null,
    }),
    listInboundCallbacks({
      platform: null,
      vendor: null,
      status: null,
      q: null,
      from: null,
      to: null,
      routing_status: null,
      limit: 50,
      cursor: null,
    }),
  ]);
  return { transactions, callbacks };
}

export async function getPlatformsPage() {
  const [platforms, rules, health] = await Promise.all([
    listPlatforms(),
    listRoutingRules(),
    listPlatformHealth().catch(() => []),
  ]);
  return { platforms, rules, health };
}

export async function getVendorsPage(baseUrl: string) {
  const [vendors, credentials] = await Promise.all([listPaymentVendors(), listVendorCredentials()]);
  return {
    vendors: vendors.map((vendor) => ({
      ...vendor,
      callback_url: `${baseUrl.replace(/\/$/, "")}/v1/callbacks/${vendor.code}`,
    })),
    credentials: credentials.map((row) => ({
      ...row,
      secret_status: secretStatus(row.secret_ref),
    })),
  };
}

export async function getAuditPage() {
  return listAuditLogs({
    action: null,
    platform: null,
    batch_id: null,
    from: null,
    to: null,
    limit: 50,
    cursor: null,
  });
}

export async function getSettingsPage() {
  const [account, alerts, sop, escalation] = await Promise.all([
    getAdminAccount().catch(() => null),
    listAlertSettings().catch(() => []),
    getAdminNote("dlq_sop").catch(() => null),
    getAdminNote("fallback_escalation").catch(() => null),
  ]);
  return { account, alerts, sop, escalation };
}

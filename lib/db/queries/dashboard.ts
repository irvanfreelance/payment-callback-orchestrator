import { query, queryOne } from "@/lib/db/client";

export type DashboardKpis = {
  callbacks_today: number;
  callbacks_valid: number;
  callbacks_duplicate: number;
  callbacks_invalid: number;
  jobs_today: number;
  jobs_delivered_today: number;
  retrying: number;
  dlq: number;
  unrouted: number;
};

export type PlatformBreakdown = {
  code: string;
  name: string;
  callbacks: number;
  paid: number;
  delivered: number;
  retrying: number;
  dlq: number;
};

export type HourlyPoint = {
  hour: string;
  platform_code: string;
  callbacks: number;
};

export async function getDashboardKpis(fromIso: string): Promise<DashboardKpis> {
  const row = await queryOne<DashboardKpis>(
    `SELECT
        (SELECT COUNT(*) FROM inbound_callbacks WHERE received_at >= $1)::int AS callbacks_today,
        (SELECT COUNT(*) FROM inbound_callbacks WHERE received_at >= $1 AND signature_valid AND NOT is_duplicate)::int AS callbacks_valid,
        (SELECT COUNT(*) FROM inbound_callbacks WHERE received_at >= $1 AND is_duplicate)::int AS callbacks_duplicate,
        (SELECT COUNT(*) FROM inbound_callbacks WHERE received_at >= $1 AND NOT signature_valid)::int AS callbacks_invalid,
        (SELECT COUNT(*) FROM delivery_jobs WHERE created_at >= $1)::int AS jobs_today,
        (SELECT COUNT(*) FROM delivery_jobs WHERE created_at >= $1 AND status = 'delivered')::int AS jobs_delivered_today,
        (SELECT COUNT(*) FROM delivery_jobs WHERE status = 'retrying')::int AS retrying,
        (SELECT COUNT(*) FROM delivery_jobs WHERE status = 'dead')::int AS dlq,
        (SELECT COUNT(*) FROM inbound_callbacks WHERE routing_status = 'unrouted')::int AS unrouted`,
    [fromIso],
  );
  return (
    row ?? {
      callbacks_today: 0,
      callbacks_valid: 0,
      callbacks_duplicate: 0,
      callbacks_invalid: 0,
      jobs_today: 0,
      jobs_delivered_today: 0,
      retrying: 0,
      dlq: 0,
      unrouted: 0,
    }
  );
}

export async function getPlatformBreakdown(fromIso: string): Promise<PlatformBreakdown[]> {
  return query<PlatformBreakdown>(
    `SELECT p.code, p.name,
            (SELECT COUNT(*) FROM inbound_callbacks ic WHERE ic.platform_id = p.id AND ic.received_at >= $1)::int AS callbacks,
            (SELECT COUNT(*) FROM payment_transactions pt WHERE pt.platform_id = p.id AND pt.normalized_status = 'PAID' AND pt.paid_at >= $1)::int AS paid,
            (SELECT COUNT(*) FROM delivery_jobs dj WHERE dj.platform_id = p.id AND dj.status = 'delivered' AND dj.created_at >= $1)::int AS delivered,
            (SELECT COUNT(*) FROM delivery_jobs dj WHERE dj.platform_id = p.id AND dj.status = 'retrying')::int AS retrying,
            (SELECT COUNT(*) FROM delivery_jobs dj WHERE dj.platform_id = p.id AND dj.status = 'dead')::int AS dlq
     FROM platforms p
     WHERE p.is_active = TRUE
     ORDER BY p.code`,
    [fromIso],
  );
}

export async function getHourlyCallbacks(fromIso: string): Promise<HourlyPoint[]> {
  return query<HourlyPoint>(
    `SELECT to_char(date_trunc('hour', ic.received_at AT TIME ZONE 'Asia/Jakarta'), 'HH24:00') AS hour,
            COALESCE(p.code, 'UNROUTED') AS platform_code,
            COUNT(*)::int AS callbacks
     FROM inbound_callbacks ic
     LEFT JOIN platforms p ON p.id = ic.platform_id
     WHERE ic.received_at >= $1
     GROUP BY 1, 2
     ORDER BY 1, 2`,
    [fromIso],
  );
}

export async function getActionQueue(): Promise<{
  dlq: Array<{ id: string; order_id: string; platform_code: string; last_error: string | null }>;
  unrouted: Array<{ id: string; order_id: string | null; received_at: string }>;
}> {
  const dlq = await query<{ id: string; order_id: string; platform_code: string; last_error: string | null }>(
    `SELECT dj.id, pt.order_id, p.code AS platform_code, dj.last_error
     FROM delivery_jobs dj
     JOIN payment_transactions pt ON pt.id = dj.payment_transaction_id
     JOIN platforms p ON p.id = dj.platform_id
     WHERE dj.status = 'dead'
     ORDER BY dj.dead_lettered_at DESC NULLS LAST
     LIMIT 5`,
  );
  const unrouted = await query<{ id: string; order_id: string | null; received_at: string }>(
    `SELECT id, order_id, received_at
     FROM inbound_callbacks
     WHERE routing_status = 'unrouted'
     ORDER BY received_at DESC
     LIMIT 5`,
  );
  return { dlq, unrouted };
}

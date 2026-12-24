import { query, queryOne } from "@/lib/db/client";

export type DashboardKpis = {
  callbacks_today: number;
  valid_today: number;
  duplicate_today: number;
  invalid_today: number;
  jobs_today: number;
  delivered_today: number;
  retrying_count: number;
  dlq_count: number;
  unrouted_count: number;
};

export type PlatformBreakdown = {
  platform_code: string;
  domain: string;
  callbacks: number;
  paid: number;
  delivered: number;
  retrying: number;
  dlq: number;
};

export type HourlyPoint = {
  hour: string;
  tk: number;
  blu: number;
};

export async function getDashboardKpis(): Promise<DashboardKpis> {
  const row = await queryOne<DashboardKpis>(
    `SELECT
        (SELECT count(*)::int FROM inbound_callbacks
          WHERE received_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta') AS callbacks_today,
        (SELECT count(*)::int FROM inbound_callbacks
          WHERE received_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta'
            AND signature_valid = TRUE AND is_duplicate = FALSE) AS valid_today,
        (SELECT count(*)::int FROM inbound_callbacks
          WHERE received_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta'
            AND is_duplicate = TRUE) AS duplicate_today,
        (SELECT count(*)::int FROM inbound_callbacks
          WHERE received_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta'
            AND signature_valid = FALSE) AS invalid_today,
        (SELECT count(*)::int FROM delivery_jobs
          WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta') AS jobs_today,
        (SELECT count(*)::int FROM delivery_jobs
          WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta'
            AND status = 'delivered') AS delivered_today,
        (SELECT count(*)::int FROM delivery_jobs WHERE status = 'retrying') AS retrying_count,
        (SELECT count(*)::int FROM delivery_jobs WHERE status = 'dead') AS dlq_count,
        (SELECT count(*)::int FROM inbound_callbacks WHERE routing_status = 'unrouted') AS unrouted_count`,
  );
  return (
    row ?? {
      callbacks_today: 0,
      valid_today: 0,
      duplicate_today: 0,
      invalid_today: 0,
      jobs_today: 0,
      delivered_today: 0,
      retrying_count: 0,
      dlq_count: 0,
      unrouted_count: 0,
    }
  );
}

export async function getPlatformBreakdown(): Promise<PlatformBreakdown[]> {
  return query<PlatformBreakdown>(
    `SELECT p.code AS platform_code,
            p.domain,
            (SELECT count(*)::int FROM inbound_callbacks ic WHERE ic.platform_id = p.id
               AND ic.received_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta') AS callbacks,
            (SELECT count(*)::int FROM payment_transactions pt WHERE pt.platform_id = p.id AND pt.normalized_status = 'PAID') AS paid,
            (SELECT count(*)::int FROM delivery_jobs dj WHERE dj.platform_id = p.id AND dj.status = 'delivered') AS delivered,
            (SELECT count(*)::int FROM delivery_jobs dj WHERE dj.platform_id = p.id AND dj.status = 'retrying') AS retrying,
            (SELECT count(*)::int FROM delivery_jobs dj WHERE dj.platform_id = p.id AND dj.status = 'dead') AS dlq
     FROM platforms p
     WHERE p.is_active = TRUE
     ORDER BY p.code`,
  );
}

export async function getHourlyCallbacks(): Promise<HourlyPoint[]> {
  return query<HourlyPoint>(
    `SELECT to_char(date_trunc('hour', ic.received_at AT TIME ZONE 'Asia/Jakarta'), 'HH24:00') AS hour,
            count(*) FILTER (WHERE p.code = 'TK')::int AS tk,
            count(*) FILTER (WHERE p.code = 'BLU')::int AS blu
     FROM inbound_callbacks ic
     LEFT JOIN platforms p ON p.id = ic.platform_id
     WHERE ic.received_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta'
     GROUP BY 1
     ORDER BY 1`,
  );
}

export async function getNavCounts(): Promise<{ dlq: number; retrying: number; unrouted: number }> {
  const row = await queryOne<{ dlq: number; retrying: number; unrouted: number }>(
    `SELECT
        (SELECT count(*)::int FROM delivery_jobs WHERE status = 'dead') AS dlq,
        (SELECT count(*)::int FROM delivery_jobs WHERE status IN ('retrying', 'dead')) AS retrying,
        (SELECT count(*)::int FROM inbound_callbacks WHERE routing_status = 'unrouted') AS unrouted`,
  );
  return row ?? { dlq: 0, retrying: 0, unrouted: 0 };
}

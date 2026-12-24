import { clientQuery, query, queryOne } from "@/lib/db/client";
import type { PoolClient } from "@/lib/db/client";

export type RoutingRuleRow = {
  id: string;
  platform_id: string;
  platform_code: string;
  platform_domain: string;
  vendor_id: string | null;
  match_type: "exact" | "prefix" | "regex";
  pattern: string;
  match_rank: number;
  priority: number;
  is_active: boolean;
  description: string | null;
  created_at: string;
};

export async function listRoutingRules(): Promise<RoutingRuleRow[]> {
  return query<RoutingRuleRow>(
    `SELECT r.id, r.platform_id, p.code AS platform_code, p.domain AS platform_domain, r.vendor_id,
            r.match_type, r.pattern, r.match_rank, r.priority, r.is_active, r.description, r.created_at
     FROM routing_rules r
     JOIN platforms p ON p.id = r.platform_id
     ORDER BY r.match_rank, r.priority, length(r.pattern) DESC`,
  );
}

export async function listActiveRoutingRules(vendorId: string | null): Promise<RoutingRuleRow[]> {
  return query<RoutingRuleRow>(
    `SELECT r.id, r.platform_id, p.code AS platform_code, p.domain AS platform_domain, r.vendor_id,
            r.match_type, r.pattern, r.match_rank, r.priority, r.is_active, r.description, r.created_at
     FROM routing_rules r
     JOIN platforms p ON p.id = r.platform_id AND p.is_active = TRUE
     WHERE r.is_active = TRUE
       AND r.valid_from <= now()
       AND (r.valid_until IS NULL OR r.valid_until > now())
       AND (r.vendor_id IS NULL OR r.vendor_id = $1)
     ORDER BY r.match_rank, r.priority, length(r.pattern) DESC`,
    [vendorId],
  );
}

export async function resolveRoutingRule(
  orderId: string,
  vendorId: string,
): Promise<RoutingRuleRow | null> {
  return queryOne<RoutingRuleRow>(
    `SELECT r.id, r.platform_id, p.code AS platform_code, p.domain AS platform_domain, r.vendor_id,
            r.match_type, r.pattern, r.match_rank, r.priority, r.is_active, r.description, r.created_at
     FROM routing_rules r
     JOIN platforms p ON p.id = r.platform_id AND p.is_active = TRUE
     WHERE r.is_active = TRUE
       AND r.valid_from <= now()
       AND (r.valid_until IS NULL OR r.valid_until > now())
       AND (r.vendor_id IS NULL OR r.vendor_id = $2)
       AND (
            (r.match_type = 'exact'  AND $1 = r.pattern)
         OR (r.match_type = 'prefix' AND $1 LIKE r.pattern || '%')
         OR (r.match_type = 'regex'  AND $1 ~ r.pattern)
       )
     ORDER BY r.match_rank, r.priority, length(r.pattern) DESC
     LIMIT 1`,
    [orderId, vendorId],
  );
}

export async function insertRoutingRule(
  input: {
    platform_id: string;
    vendor_id?: string | null;
    match_type: string;
    pattern: string;
    priority: number;
    description?: string | null;
  },
  client?: PoolClient,
): Promise<RoutingRuleRow | null> {
  const sql = `INSERT INTO routing_rules (platform_id, vendor_id, match_type, pattern, priority, description)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT DO NOTHING
     RETURNING id, platform_id, '' AS platform_code, '' AS platform_domain, vendor_id, match_type, pattern,
               match_rank, priority, is_active, description, created_at`;
  const params = [
    input.platform_id,
    input.vendor_id ?? null,
    input.match_type,
    input.pattern,
    input.priority,
    input.description ?? null,
  ];
  if (client) {
    const rows = await clientQuery<RoutingRuleRow>(client, sql, params);
    return rows[0] ?? null;
  }
  return queryOne<RoutingRuleRow>(sql, params);
}

export async function updateRoutingRule(
  id: string,
  patch: { priority?: number; is_active?: boolean; pattern?: string; description?: string | null },
): Promise<void> {
  await query(
    `UPDATE routing_rules
     SET priority = COALESCE($2, priority),
         is_active = COALESCE($3, is_active),
         pattern = COALESCE($4, pattern),
         description = COALESCE($5, description)
     WHERE id = $1`,
    [id, patch.priority ?? null, patch.is_active ?? null, patch.pattern ?? null, patch.description ?? null],
  );
}

export async function updateRoutingPriorities(items: Array<{ id: string; priority: number }>): Promise<void> {
  for (const item of items) {
    await query(`UPDATE routing_rules SET priority = $2 WHERE id = $1`, [item.id, item.priority]);
  }
}

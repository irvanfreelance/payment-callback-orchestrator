import { query, queryOne } from "@/lib/db/client";

export type RoutingRuleRow = {
  id: string;
  platform_id: string;
  platform_code: string;
  platform_name: string;
  vendor_id: string | null;
  match_type: string;
  pattern: string;
  match_rank: number;
  priority: number;
  is_active: boolean;
  valid_from: string;
  valid_until: string | null;
  description: string | null;
  created_at: string;
  updated_at: string;
};

const SELECT = `
  SELECT r.id, r.platform_id, p.code AS platform_code, p.name AS platform_name, r.vendor_id,
         r.match_type, r.pattern, r.match_rank, r.priority, r.is_active, r.valid_from, r.valid_until,
         r.description, r.created_at, r.updated_at
  FROM routing_rules r
  JOIN platforms p ON p.id = r.platform_id
`;

export async function listRoutingRules(): Promise<RoutingRuleRow[]> {
  return query<RoutingRuleRow>(`${SELECT} ORDER BY r.match_rank, r.priority, length(r.pattern) DESC`);
}

export async function listActiveRoutingRules(vendorId: string | null): Promise<RoutingRuleRow[]> {
  return query<RoutingRuleRow>(
    `${SELECT}
     WHERE r.is_active = TRUE
       AND p.is_active = TRUE
       AND r.valid_from <= now()
       AND (r.valid_until IS NULL OR r.valid_until > now())
       AND ($1::uuid IS NULL OR r.vendor_id IS NULL OR r.vendor_id = $1)
     ORDER BY r.match_rank, r.priority, length(r.pattern) DESC`,
    [vendorId],
  );
}

export async function resolveRoutingRule(
  orderId: string,
  vendorId: string,
): Promise<RoutingRuleRow | null> {
  return queryOne<RoutingRuleRow>(
    `${SELECT}
     WHERE r.is_active = TRUE
       AND p.is_active = TRUE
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

export async function insertRoutingRule(input: {
  platform_id: string;
  vendor_id: string | null;
  match_type: string;
  pattern: string;
  priority: number;
  is_active: boolean;
  description: string | null;
}): Promise<RoutingRuleRow> {
  const inserted = await queryOne<{ id: string }>(
    `INSERT INTO routing_rules (platform_id, vendor_id, match_type, pattern, priority, is_active, description)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id`,
    [
      input.platform_id,
      input.vendor_id,
      input.match_type,
      input.pattern,
      input.priority,
      input.is_active,
      input.description,
    ],
  );
  if (!inserted) throw new Error("insert_rule_failed");
  const row = await queryOne<RoutingRuleRow>(`${SELECT} WHERE r.id = $1`, [inserted.id]);
  if (!row) throw new Error("insert_rule_failed");
  return row;
}

export async function updateRoutingRule(
  id: string,
  input: Partial<{
    platform_id: string;
    match_type: string;
    pattern: string;
    priority: number;
    is_active: boolean;
    description: string | null;
  }>,
): Promise<RoutingRuleRow | null> {
  await query(
    `UPDATE routing_rules
     SET platform_id = COALESCE($2, platform_id),
         match_type = COALESCE($3, match_type),
         pattern = COALESCE($4, pattern),
         priority = COALESCE($5, priority),
         is_active = COALESCE($6, is_active),
         description = COALESCE($7, description)
     WHERE id = $1`,
    [
      id,
      input.platform_id ?? null,
      input.match_type ?? null,
      input.pattern ?? null,
      input.priority ?? null,
      input.is_active ?? null,
      input.description ?? null,
    ],
  );
  return queryOne<RoutingRuleRow>(`${SELECT} WHERE r.id = $1`, [id]);
}

export async function updateRoutingPriorities(
  items: Array<{ id: string; priority: number }>,
): Promise<void> {
  for (const item of items) {
    await query(`UPDATE routing_rules SET priority = $2 WHERE id = $1`, [item.id, item.priority]);
  }
}

export type MatchableRule = {
  match_type: "exact" | "prefix" | "regex" | string;
  pattern: string;
  priority: number;
};

export function matchRank(matchType: string): number {
  if (matchType === "exact") return 1;
  if (matchType === "prefix") return 2;
  if (matchType === "regex") return 3;
  return 99;
}

export function ruleMatches(orderId: string, rule: MatchableRule): boolean {
  if (rule.match_type === "exact") return orderId === rule.pattern;
  if (rule.match_type === "prefix") return orderId.startsWith(rule.pattern);
  if (rule.match_type === "regex") {
    try {
      return new RegExp(rule.pattern).test(orderId);
    } catch {
      return false;
    }
  }
  return false;
}

export function pickRoutingRule<T extends MatchableRule>(orderId: string, rules: T[]): T | null {
  const matched = rules.filter((rule) => ruleMatches(orderId, rule));
  matched.sort((a, b) => {
    const rank = matchRank(a.match_type) - matchRank(b.match_type);
    if (rank !== 0) return rank;
    if (a.priority !== b.priority) return a.priority - b.priority;
    return b.pattern.length - a.pattern.length;
  });
  return matched[0] ?? null;
}

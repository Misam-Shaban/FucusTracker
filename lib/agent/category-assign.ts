import type { CategoryMatchType } from '@/lib/db/schema/activities';

/**
 * Category auto-assignment on ingest (modules/reports-computer-activities.md §3, §9).
 * Pure: the caller loads the org's rules once per sync batch.
 *
 * Priority: domain rule > app rule > title keyword; ties → oldest rule first.
 * - domain: case-insensitive exact match, or a subdomain of the rule
 *   (`github.com` matches `gist.github.com`).
 * - app: case-insensitive exact match on the process name.
 * - title_keyword: case-insensitive substring of the window title.
 * Rule changes only affect future samples (historical rows keep their category).
 */

export type CategoryRuleLike = {
  categoryId: string;
  matchType: CategoryMatchType;
  matchValue: string;
  createdAt: Date;
};

export type SampleSignature = { app: string; domain?: string | null; title: string };

const PRIORITY: Record<CategoryMatchType, number> = { domain: 0, app: 1, title_keyword: 2 };

type PreparedRule = { categoryId: string; matchType: CategoryMatchType; value: string };

export function sortCategoryRules<R extends CategoryRuleLike>(rules: readonly R[]): R[] {
  return [...rules].sort(
    (a, b) =>
      PRIORITY[a.matchType] - PRIORITY[b.matchType] || a.createdAt.getTime() - b.createdAt.getTime(),
  );
}

/** Build a matcher once per batch; returns `categoryId` or null (uncategorized). */
export function createCategoryMatcher(rules: readonly CategoryRuleLike[]) {
  const prepared: PreparedRule[] = sortCategoryRules(rules)
    .map((r) => ({ categoryId: r.categoryId, matchType: r.matchType, value: r.matchValue.trim().toLowerCase() }))
    .filter((r) => r.value.length > 0);

  return function assignCategory(sample: SampleSignature): string | null {
    const app = sample.app.trim().toLowerCase();
    const domain = sample.domain?.trim().toLowerCase() || null;
    const title = sample.title.toLowerCase();
    for (const r of prepared) {
      if (r.matchType === 'domain') {
        if (domain && (domain === r.value || domain.endsWith(`.${r.value}`))) return r.categoryId;
      } else if (r.matchType === 'app') {
        if (app === r.value) return r.categoryId;
      } else if (title.includes(r.value)) {
        return r.categoryId;
      }
    }
    return null;
  };
}

/** One-off convenience wrapper. */
export function assignCategory(rules: readonly CategoryRuleLike[], sample: SampleSignature): string | null {
  return createCategoryMatcher(rules)(sample);
}

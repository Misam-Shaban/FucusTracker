import type { CategoryMatchType, ProductivityType } from '@/lib/db/schema';

/** Settings DTOs (modules/settings.md). Times are `HH:MM`, dates ISO strings. */

export type OrgSettings = {
  id: string;
  name: string;
  timezone: string;
  weekStartDay: number;
  officeStartTime: string;
  officeEndTime: string;
  gracePeriodMinutes: number;
  lunchStartTime: string;
  lunchEndTime: string;
  defaultWorkingDays: number[];
  defaultWeeklyCapacityHours: number;
  screenshotEnabled: boolean;
  screenshotIntervalMinutes: number;
  screenshotRetentionDays: number;
  sensitivePatterns: string[];
  updatedAt: string;
};

export type CategoryRuleItem = {
  id: string;
  categoryId: string;
  matchType: CategoryMatchType;
  matchValue: string;
  createdAt: string;
};

export type CategoryItem = {
  id: string;
  name: string;
  color: string;
  productivityType: ProductivityType;
  isDefault: boolean;
  createdAt: string;
  rules: CategoryRuleItem[];
};

export type AgentKeyItem = {
  id: string;
  keyPrefix: string;
  deviceName: string | null;
  lastUsedAt: string | null;
  createdAt: string;
};

/** Returned once by generateAgentKey — the plaintext is never retrievable again. */
export type GeneratedAgentKey = AgentKeyItem & { key: string };

/** `agent-releases/metadata.json` — the Desktop Agent build offered for download. */
export type AgentReleaseInfo = { version: string; size: number; uploadedAt: string };

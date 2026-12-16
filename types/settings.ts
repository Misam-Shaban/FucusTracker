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

/** A device connected through browser login. */
export type AgentDeviceItem = {
  id: string;
  userId: string;
  userName: string;
  /** False only for other people's devices in an admin's list. */
  isOwn: boolean;
  deviceName: string;
  osInfo: string | null;
  /** `expired`: unused for 30 days, so the user has to log in again. */
  status: 'active' | 'expired' | 'revoked';
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
};

/** `agent-releases/metadata.json` — the Desktop Agent build offered for download. */
export type AgentReleaseInfo = { version: string; size: number; uploadedAt: string };

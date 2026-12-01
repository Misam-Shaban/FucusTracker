import { describe, expect, it } from 'vitest';

import { AVATAR_PUBLIC_URL_FRAGMENT, isUploadedAvatarUrl } from '@/lib/avatar';

import {
  categoryRuleSchema,
  categorySchema,
  generateAgentKeySchema,
  hhmmSchema,
  orgSettingsSchema,
  updateCategorySchema,
} from './settings';

const catId = '6f1c2d3e-4b5a-4c6d-8e7f-0a1b2c3d4e5f';

describe('orgSettingsSchema', () => {
  it('accepts a partial patch', () => {
    expect(orgSettingsSchema.parse({ gracePeriodMinutes: 10 })).toEqual({ gracePeriodMinutes: 10 });
  });
  it('rejects invalid times and reversed ranges', () => {
    expect(orgSettingsSchema.safeParse({ officeStartTime: '9:00' }).success).toBe(false);
    expect(orgSettingsSchema.safeParse({ officeStartTime: '25:00' }).success).toBe(false);
    expect(orgSettingsSchema.safeParse({ officeStartTime: '18:00', officeEndTime: '09:00' }).success).toBe(false);
    expect(orgSettingsSchema.safeParse({ lunchStartTime: '14:00', lunchEndTime: '13:00' }).success).toBe(false);
  });
  it('enforces numeric bounds', () => {
    expect(orgSettingsSchema.safeParse({ gracePeriodMinutes: 61 }).success).toBe(false);
    expect(orgSettingsSchema.safeParse({ screenshotIntervalMinutes: 4 }).success).toBe(false);
    expect(orgSettingsSchema.safeParse({ screenshotIntervalMinutes: 31 }).success).toBe(false);
    expect(orgSettingsSchema.safeParse({ screenshotRetentionDays: 6 }).success).toBe(false);
    expect(orgSettingsSchema.safeParse({ screenshotRetentionDays: 91 }).success).toBe(false);
    expect(orgSettingsSchema.safeParse({ weekStartDay: 7 }).success).toBe(false);
  });
  it('caps sensitive patterns at 50', () => {
    expect(orgSettingsSchema.safeParse({ sensitivePatterns: Array(50).fill('x') }).success).toBe(true);
    expect(orgSettingsSchema.safeParse({ sensitivePatterns: Array(51).fill('x') }).success).toBe(false);
  });
  it('validates timezone and working days, rejects unknown keys', () => {
    expect(orgSettingsSchema.safeParse({ timezone: 'Mars/Base' }).success).toBe(false);
    expect(orgSettingsSchema.safeParse({ defaultWorkingDays: [1, 1] }).success).toBe(false);
    expect(orgSettingsSchema.safeParse({ name: 'Acme' }).success).toBe(false);
  });
});

describe('category schemas', () => {
  it('validates color + productivity', () => {
    expect(categorySchema.safeParse({ name: 'Docs', color: '#AABBCC', productivityType: 'productive' }).success).toBe(true);
    expect(categorySchema.safeParse({ name: 'Docs', color: 'red', productivityType: 'productive' }).success).toBe(false);
    expect(categorySchema.safeParse({ name: ' ', color: '#aabbcc', productivityType: 'neutral' }).success).toBe(false);
  });
  it('normalizes domain rules to a bare host', () => {
    const r = categoryRuleSchema.parse({ categoryId: catId, matchType: 'domain', matchValue: 'https://www.GitHub.com/org' });
    expect(r.matchValue).toBe('github.com');
    const app = categoryRuleSchema.parse({ categoryId: catId, matchType: 'app', matchValue: ' Code.exe ' });
    expect(app.matchValue).toBe('Code.exe');
  });
});

describe('generateAgentKeySchema', () => {
  it('treats blank device names as absent', () => {
    expect(generateAgentKeySchema.parse({ deviceName: '   ' }).deviceName).toBeUndefined();
    expect(generateAgentKeySchema.parse({}).deviceName).toBeUndefined();
  });
});

describe('orgSettingsSchema boundaries', () => {
  it('accepts inclusive min/max values', () => {
    const ok = {
      gracePeriodMinutes: 0,
      screenshotIntervalMinutes: 5,
      screenshotRetentionDays: 90,
      defaultWeeklyCapacityHours: 80,
      weekStartDay: 6,
    };
    expect(orgSettingsSchema.safeParse(ok).success).toBe(true);
    expect(orgSettingsSchema.safeParse({ defaultWeeklyCapacityHours: 0 }).success).toBe(false);
    expect(orgSettingsSchema.safeParse({ gracePeriodMinutes: 1.5 }).success).toBe(false);
  });
  it('rejects equal start/end times and reports the error on the end field', () => {
    const r = orgSettingsSchema.safeParse({ officeStartTime: '09:00', officeEndTime: '09:00' });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(['officeEndTime']);
  });
  it('allows a lone start or end time (paired check happens in the action)', () => {
    expect(orgSettingsSchema.safeParse({ officeEndTime: '08:00' }).success).toBe(true);
  });
  it('rejects blank or overlong sensitive patterns', () => {
    expect(orgSettingsSchema.safeParse({ sensitivePatterns: ['  '] }).success).toBe(false);
    expect(orgSettingsSchema.safeParse({ sensitivePatterns: ['x'.repeat(101)] }).success).toBe(false);
  });
});

describe('hhmmSchema', () => {
  it('accepts 00:00 and 23:59 only in HH:MM form', () => {
    expect(hhmmSchema.safeParse('00:00').success).toBe(true);
    expect(hhmmSchema.safeParse('23:59').success).toBe(true);
    expect(hhmmSchema.safeParse('24:00').success).toBe(false);
    expect(hhmmSchema.safeParse('12:60').success).toBe(false);
    expect(hhmmSchema.safeParse('09:00:00').success).toBe(false);
  });
});

describe('updateCategorySchema', () => {
  it('allows partial updates but still validates provided fields', () => {
    expect(updateCategorySchema.safeParse({}).success).toBe(true);
    expect(updateCategorySchema.safeParse({ color: '#123abc' }).success).toBe(true);
    expect(updateCategorySchema.safeParse({ color: '#123' }).success).toBe(false);
    expect(updateCategorySchema.safeParse({ productivityType: 'meh' }).success).toBe(false);
  });
});

describe('categoryRuleSchema edge cases', () => {
  it('rejects a domain that normalizes to empty and a non-uuid category', () => {
    expect(categoryRuleSchema.safeParse({ categoryId: catId, matchType: 'domain', matchValue: 'https://' }).success).toBe(false);
    expect(categoryRuleSchema.safeParse({ categoryId: 'nope', matchType: 'app', matchValue: 'x' }).success).toBe(false);
  });
  it('strips query/hash from domains', () => {
    const r = categoryRuleSchema.parse({ categoryId: catId, matchType: 'domain', matchValue: 'docs.google.com?x=1#y' });
    expect(r.matchValue).toBe('docs.google.com');
  });
});

describe('isUploadedAvatarUrl', () => {
  it('detects avatars stored in our bucket only', () => {
    expect(isUploadedAvatarUrl(`https://x.supabase.co${AVATAR_PUBLIC_URL_FRAGMENT}u1.webp`)).toBe(true);
    expect(isUploadedAvatarUrl('https://img.clerk.com/abc')).toBe(false);
    expect(isUploadedAvatarUrl(null)).toBe(false);
    expect(isUploadedAvatarUrl(undefined)).toBe(false);
  });
});

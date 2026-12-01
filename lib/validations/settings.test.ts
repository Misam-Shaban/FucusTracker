import { describe, expect, it } from 'vitest';

import {
  categoryRuleSchema,
  categorySchema,
  generateAgentKeySchema,
  orgSettingsSchema,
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

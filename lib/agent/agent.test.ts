import { beforeAll, describe, expect, it } from 'vitest';

import { assignCategory, createCategoryMatcher, type CategoryRuleLike } from '@/lib/agent/category-assign';
import { hashDeviceToken, hashesEqual, mintDeviceTokens } from '@/lib/agent/device-tokens';
import {
  agentSyncSchema,
  screenshotsQuerySchema,
  sitesAppsQuerySchema,
} from '@/lib/validations/activities';

const t = (n: number) => new Date(Date.UTC(2026, 0, 1, 0, n));
const rule = (categoryId: string, matchType: CategoryRuleLike['matchType'], matchValue: string, n = 0): CategoryRuleLike => ({
  categoryId,
  matchType,
  matchValue,
  createdAt: t(n),
});

describe('category assignment', () => {
  const rules = [
    rule('keyword', 'title_keyword', 'github', 0),
    rule('app', 'app', 'chrome.exe', 1),
    rule('domain', 'domain', 'github.com', 2),
    rule('older-app', 'app', 'Code.exe', 3),
    rule('newer-app', 'app', 'code.exe', 4),
  ];

  it('prefers domain > app > title keyword regardless of creation order', () => {
    expect(assignCategory(rules, { app: 'chrome.exe', domain: 'github.com', title: 'GitHub' })).toBe('domain');
    expect(assignCategory(rules, { app: 'chrome.exe', domain: 'example.com', title: 'GitHub' })).toBe('app');
    expect(assignCategory(rules, { app: 'firefox.exe', title: 'my github notes' })).toBe('keyword');
  });
  it('matches case-insensitively, oldest rule first on ties', () => {
    expect(assignCategory(rules, { app: 'CODE.EXE', title: '' })).toBe('older-app');
  });
  it('matches subdomains but not look-alike domains', () => {
    const m = createCategoryMatcher([rule('d', 'domain', 'github.com')]);
    expect(m({ app: 'x', domain: 'gist.github.com', title: '' })).toBe('d');
    expect(m({ app: 'x', domain: 'notgithub.com', title: '' })).toBeNull();
  });
  it('returns null when nothing matches', () => {
    expect(assignCategory(rules, { app: 'notepad.exe', title: 'todo' })).toBeNull();
  });
});

describe('device token hashing', () => {
  beforeAll(() => {
    process.env.AGENT_API_KEY_SECRET ??= 'test-secret-test-secret-test-secret';
  });
  it('mints prefixed tokens whose HMAC hash verifies', () => {
    const { tokens, columns } = mintDeviceTokens(new Date());
    expect(tokens.accessToken.startsWith('ftat_')).toBe(true);
    expect(hashesEqual(hashDeviceToken(tokens.accessToken), columns.accessTokenHash)).toBe(true);
    expect(hashesEqual(hashDeviceToken(`${tokens.accessToken}x`), columns.accessTokenHash)).toBe(false);
  });
});

describe('agent sync schema', () => {
  const sample = {
    sampleAt: '2026-12-01T09:00:00Z',
    activeApp: 'Code.exe',
    activeWindowTitle: 'index.ts',
    activeDomain: 'GitHub.com',
    isIdle: false,
    idleSeconds: 0,
  };
  it('accepts a valid batch and lowercases domains', () => {
    const r = agentSyncSchema.parse({ samples: [sample] });
    expect(r.samples[0]?.activeDomain).toBe('github.com');
  });
  it('accepts nulls the desktop agent sends for absent values', () => {
    const r = agentSyncSchema.parse({
      samples: [{ ...sample, activeDomain: null, activeWindowTitle: null }],
      screenshots: null,
    });
    expect(r.samples[0]?.activeDomain).toBeUndefined();
    expect(r.samples[0]?.activeWindowTitle).toBe('');
  });
  it('stores a null activeApp as "unknown" without failing the batch', () => {
    const r = agentSyncSchema.parse({ samples: [sample, { ...sample, activeApp: null }] });
    expect(r.samples.map((s) => s.activeApp)).toEqual(['Code.exe', 'unknown']);
    expect(agentSyncSchema.safeParse({ samples: [{ ...sample, activeApp: '' }] }).success).toBe(false);
  });
  it('defaults null or missing idleSeconds to 0 and accepts 0-60', () => {
    const { idleSeconds: _omitted, ...withoutIdle } = sample;
    const r = agentSyncSchema.parse({
      samples: [{ ...sample, idleSeconds: null }, withoutIdle, { ...sample, idleSeconds: 60 }],
    });
    expect(r.samples.map((s) => s.idleSeconds)).toEqual([0, 0, 60]);
    expect(agentSyncSchema.safeParse({ samples: [{ ...sample, idleSeconds: -1 }] }).success).toBe(false);
  });
  it.each(Object.keys(sample))('does not fail the batch when %s is null', (field) => {
    expect(agentSyncSchema.safeParse({ samples: [sample, { ...sample, [field]: null }] }).success).toBe(true);
  });
  it('caps batch sizes and idle seconds', () => {
    expect(agentSyncSchema.safeParse({ samples: Array(101).fill(sample) }).success).toBe(false);
    expect(agentSyncSchema.safeParse({ samples: [{ ...sample, idleSeconds: 61 }] }).success).toBe(false);
    const shot = { capturedAt: sample.sampleAt, base64: 'aGk=', width: 1, height: 1 };
    expect(agentSyncSchema.safeParse({ samples: [], screenshots: Array(21).fill(shot) }).success).toBe(false);
    // An oversized screenshot must not fail the whole batch: size is checked per item at ingest.
    const big = { ...shot, base64: 'A'.repeat(1_400_000) }; // ≈ 1MB decoded
    expect(agentSyncSchema.safeParse({ samples: [sample], screenshots: [big] }).success).toBe(true);
  });
});

describe('activity report filters', () => {
  it('validates category + kind', () => {
    expect(sitesAppsQuerySchema.parse({ from: '2026-12-01', to: '2026-12-02' }).kind).toBe('both');
    expect(sitesAppsQuerySchema.safeParse({ from: '2026-12-01', to: '2026-12-02', category: 'uncategorized' }).success).toBe(true);
    expect(sitesAppsQuerySchema.safeParse({ from: '2026-12-01', to: '2026-12-02', category: 'nope' }).success).toBe(false);
  });
  it('rejects reversed ranges', () => {
    expect(screenshotsQuerySchema.safeParse({ from: '2026-12-03', to: '2026-12-02' }).success).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';

import {
  markNotificationReadSchema,
  NOTIFICATIONS_PAGE_SIZE,
  notificationsQuerySchema,
} from './notification';

describe('notificationsQuerySchema', () => {
  it('applies defaults', () => {
    expect(notificationsQuerySchema.parse({})).toEqual({
      page: 1,
      pageSize: NOTIFICATIONS_PAGE_SIZE,
      unreadOnly: false,
    });
  });

  it('coerces string params', () => {
    expect(notificationsQuerySchema.parse({ page: '3', pageSize: '10', unreadOnly: 'true' })).toEqual({
      page: 3,
      pageSize: 10,
      unreadOnly: true,
    });
    expect(notificationsQuerySchema.parse({ unreadOnly: '1' }).unreadOnly).toBe(true);
    expect(notificationsQuerySchema.parse({ unreadOnly: 'false' }).unreadOnly).toBe(false);
  });

  it('rejects out-of-range values', () => {
    expect(() => notificationsQuerySchema.parse({ page: '0' })).toThrow();
    expect(() => notificationsQuerySchema.parse({ pageSize: '500' })).toThrow();
    expect(() => notificationsQuerySchema.parse({ unreadOnly: 'yes' })).toThrow();
  });
});

describe('markNotificationReadSchema', () => {
  it('requires a uuid', () => {
    expect(() => markNotificationReadSchema.parse({ id: 'nope' })).toThrow();
    expect(
      markNotificationReadSchema.parse({ id: '3f1c2a4e-8b7d-4c1e-9f0a-1b2c3d4e5f60' }).id,
    ).toBeTruthy();
  });
});

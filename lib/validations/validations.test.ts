import { describe, expect, it } from 'vitest';

import { projectSchema, updateProjectSchema } from './project';
import { inviteUserSchema, updateSelfSchema, updateUserAdminSchema } from './user';

describe('inviteUserSchema', () => {
  it('defaults capacity to 40 and normalizes email', () => {
    const r = inviteUserSchema.parse({ email: ' Ali@Company.com ', fullName: 'Ali', role: 'employee' });
    expect(r.email).toBe('ali@company.com');
    expect(r.weeklyCapacityHours).toBe(40);
  });

  it('rejects bad role and capacity out of range', () => {
    expect(inviteUserSchema.safeParse({ email: 'a@b.co', fullName: 'Ali', role: 'owner' }).success).toBe(false);
    expect(
      inviteUserSchema.safeParse({ email: 'a@b.co', fullName: 'Ali', role: 'employee', weeklyCapacityHours: 81 })
        .success,
    ).toBe(false);
  });
});

describe('updateUserAdminSchema / updateSelfSchema', () => {
  it('accepts null to clear and validates timezone', () => {
    expect(updateUserAdminSchema.parse({ managerId: null, phone: null })).toEqual({ managerId: null, phone: null });
    expect(updateUserAdminSchema.safeParse({ timezone: 'Mars/Base' }).success).toBe(false);
    expect(updateSelfSchema.safeParse({ timezone: 'Asia/Karachi' }).success).toBe(true);
  });

  it('rejects duplicate working days', () => {
    expect(updateUserAdminSchema.safeParse({ workingDays: [1, 1] }).success).toBe(false);
  });

  it('self schema strips admin-only fields', () => {
    expect(updateSelfSchema.parse({ fullName: 'Ali Raza', role: 'admin' })).toEqual({ fullName: 'Ali Raza' });
  });
});

describe('projectSchema', () => {
  it('applies defaults', () => {
    const r = projectSchema.parse({ name: 'Mobile App' });
    expect(r.color).toBe('#3b82f6');
    expect(r.isBillableDefault).toBe(false);
  });

  it('enforces uppercase code and positive budget', () => {
    expect(projectSchema.safeParse({ name: 'Mobile', code: 'mob' }).success).toBe(false);
    expect(projectSchema.safeParse({ name: 'Mobile', code: 'MOB' }).success).toBe(true);
    expect(projectSchema.safeParse({ name: 'Mobile', budgetHours: 0 }).success).toBe(false);
  });

  it('update schema does not inject defaults', () => {
    expect(updateProjectSchema.parse({ name: 'Renamed' })).toEqual({ name: 'Renamed' });
    expect(updateProjectSchema.parse({ code: null, budgetHours: null })).toEqual({ code: null, budgetHours: null });
  });
});

import { describe, expect, it } from 'vitest';

import { projectSchema, updateProjectSchema } from './project';
import { startTimerSchema, stopTimerSchema, timeEntrySchema } from './time-entry';
import {
  bulkApproveSchema,
  formatRejectionReason,
  rejectTimesheetSchema,
  weekStartSchema,
} from './timesheet';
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

describe('timeEntrySchema', () => {
  const base = { entryDate: '2026-12-01', description: 'Work', isBillable: false };

  it('accepts start/end or duration', () => {
    expect(
      timeEntrySchema.safeParse({
        ...base,
        startTime: '2026-12-01T09:00:00Z',
        endTime: '2026-12-01T10:00:00Z',
      }).success,
    ).toBe(true);
    expect(timeEntrySchema.safeParse({ ...base, durationSeconds: 3600 }).success).toBe(true);
  });

  it('requires either times or duration', () => {
    const r = timeEntrySchema.safeParse(base);
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toMatch(/start\/end time or duration/);
  });

  it('rejects partial times, end ≤ start and > 24h', () => {
    expect(timeEntrySchema.safeParse({ ...base, startTime: '2026-12-01T09:00:00Z' }).success).toBe(false);
    expect(
      timeEntrySchema.safeParse({ ...base, startTime: '2026-12-01T10:00:00Z', endTime: '2026-12-01T10:00:00Z' })
        .success,
    ).toBe(false);
    expect(
      timeEntrySchema.safeParse({ ...base, startTime: '2026-12-01T09:00:00Z', endTime: '2026-12-02T09:00:01Z' })
        .success,
    ).toBe(false);
  });

  it('rejects a zero-length range that wrapped to the next day (TS-04: 09:00 → 09:00)', () => {
    const r = timeEntrySchema.safeParse({
      ...base,
      startTime: '2026-12-01T09:00:00Z',
      endTime: '2026-12-02T09:00:00Z',
    });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe('End time must be after start time');
  });

  it('rejects bad dates, long descriptions and out-of-range durations', () => {
    expect(timeEntrySchema.safeParse({ ...base, entryDate: '2026-02-30', durationSeconds: 60 }).success).toBe(false);
    expect(timeEntrySchema.safeParse({ ...base, description: 'x'.repeat(501), durationSeconds: 60 }).success).toBe(
      false,
    );
    expect(timeEntrySchema.safeParse({ ...base, durationSeconds: 0 }).success).toBe(false);
    expect(timeEntrySchema.safeParse({ ...base, durationSeconds: 86401 }).success).toBe(false);
  });

  it('never accepts client-supplied source / user / org', () => {
    const r = timeEntrySchema.parse({
      ...base,
      durationSeconds: 60,
      source: 'desktop_agent',
      userId: 'u_x',
      organizationId: 'org_x',
    } as never);
    expect(r).not.toHaveProperty('source');
    expect(r).not.toHaveProperty('userId');
    expect(r).not.toHaveProperty('organizationId');
  });
});

describe('timer + timesheet schemas', () => {
  it('startTimer needs a project uuid', () => {
    expect(startTimerSchema.safeParse({}).success).toBe(false);
    expect(startTimerSchema.safeParse({ projectId: '6f1c1a52-6a3e-4a39-9a8b-1f7c4d2f0a11' }).success).toBe(true);
  });

  it('stopTimer defaults to asking on short timers', () => {
    expect(stopTimerSchema.parse({}).short).toBe('ask');
  });

  it('weekStart must be a Monday', () => {
    expect(weekStartSchema.safeParse('2026-11-30').success).toBe(true);
    expect(weekStartSchema.safeParse('2026-12-01').success).toBe(false);
  });

  it('reject requires a known reason, and a note for "other"', () => {
    const id = '6f1c1a52-6a3e-4a39-9a8b-1f7c4d2f0a11';
    expect(rejectTimesheetSchema.safeParse({ timesheetId: id, reason: 'nope' }).success).toBe(false);
    expect(rejectTimesheetSchema.safeParse({ timesheetId: id, reason: 'incorrect_hours' }).success).toBe(true);
    expect(rejectTimesheetSchema.safeParse({ timesheetId: id, reason: 'other' }).success).toBe(false);
    expect(rejectTimesheetSchema.safeParse({ timesheetId: id, reason: 'other', note: '  ' }).success).toBe(false);
    expect(rejectTimesheetSchema.safeParse({ timesheetId: id, reason: 'other', note: 'See chat' }).success).toBe(true);
    expect(
      rejectTimesheetSchema.safeParse({ timesheetId: id, reason: 'missing_project', note: 'x'.repeat(301) }).success,
    ).toBe(false);
  });

  it('bulk approve takes 1–50 uuids', () => {
    const id = '6f1c1a52-6a3e-4a39-9a8b-1f7c4d2f0a11';
    expect(bulkApproveSchema.safeParse({ timesheetIds: [] }).success).toBe(false);
    expect(bulkApproveSchema.safeParse({ timesheetIds: [id] }).success).toBe(true);
    expect(bulkApproveSchema.safeParse({ timesheetIds: Array(51).fill(id) }).success).toBe(false);
    expect(bulkApproveSchema.safeParse({ timesheetIds: ['not-a-uuid'] }).success).toBe(false);
  });

  it('formats the stored rejection reason', () => {
    expect(formatRejectionReason('incorrect_hours')).toBe('Incorrect hours');
    expect(formatRejectionReason('other', ' Wrong client ')).toBe('Other — Wrong client');
  });
});

/**
 * Dedicated e2e accounts in the Clerk *development* instance. `+clerk_test`
 * addresses never receive real email (verification code is always 424242).
 */
export const ROLES = ['admin', 'manager', 'employee'] as const;
export type TestRole = (typeof ROLES)[number];

export const TEST_USERS: Record<TestRole, { email: string; firstName: string; lastName: string }> = {
  admin: { email: 'focustracker-e2e-admin+clerk_test@example.com', firstName: 'E2E', lastName: 'Admin' },
  manager: { email: 'focustracker-e2e-manager+clerk_test@example.com', firstName: 'E2E', lastName: 'Manager' },
  employee: { email: 'focustracker-e2e-employee+clerk_test@example.com', firstName: 'E2E', lastName: 'Employee' },
};

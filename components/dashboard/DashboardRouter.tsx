'use client';

import type { Role } from '@/lib/db/schema';

import { AdminDashboard } from './AdminDashboard';
import { EmployeeDashboard } from './EmployeeDashboard';
import { ManagerDashboard } from './ManagerDashboard';

/** Picks the dashboard for the viewer's DB role (each makes exactly one API call). */
export function DashboardRouter({ role }: { role: Role }) {
  if (role === 'admin') return <AdminDashboard />;
  if (role === 'manager') return <ManagerDashboard />;
  return <EmployeeDashboard />;
}

import { DashboardRouter } from '@/components/dashboard/DashboardRouter';
import { getCurrentUser } from '@/lib/auth';

export const metadata = { title: 'Dashboard' };

/** Role-based home (modules/dashboard.md). Role comes from the DB row, never the client. */
export default async function DashboardPage() {
  const user = await getCurrentUser();
  return <DashboardRouter role={user.role} />;
}

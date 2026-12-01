import { redirect } from 'next/navigation';

import { UsersTable } from '@/components/team/UsersTable';
import { getCurrentUser } from '@/lib/auth';

export const metadata = { title: 'Users' };

export default async function UsersPage() {
  const user = await getCurrentUser();
  // Employees can only see their own profile.
  if (user.role === 'employee') redirect(`/team/users/${user.id}`);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Users</h1>
        <p className="text-sm text-muted-foreground">
          {user.role === 'admin'
            ? 'Everyone in your organization.'
            : 'People who report to you. You can invite new employees to your team.'}
        </p>
      </div>
      <UsersTable actor={{ id: user.id, role: user.role }} />
    </div>
  );
}

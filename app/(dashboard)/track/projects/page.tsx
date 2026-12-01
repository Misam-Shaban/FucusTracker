import { ProjectsTable } from '@/components/projects/ProjectsTable';
import { getCurrentUser } from '@/lib/auth';

export const metadata = { title: 'Projects' };

export default async function ProjectsPage() {
  const user = await getCurrentUser();
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
        <p className="text-sm text-muted-foreground">
          {user.role === 'employee'
            ? 'Projects you are assigned to.'
            : 'All projects in your organization.'}
        </p>
      </div>
      <ProjectsTable actor={{ id: user.id, role: user.role }} />
    </div>
  );
}

import { ProjectDetailView } from '@/components/projects/ProjectDetailView';
import { getCurrentUser } from '@/lib/auth';

export const metadata = { title: 'Project' };

/** Access is enforced by GET /api/projects/:id (employees: members only). */
export default async function ProjectDetailPage({ params }: { params: { id: string } }) {
  const user = await getCurrentUser();
  return <ProjectDetailView projectId={params.id} actorId={user.id} />;
}

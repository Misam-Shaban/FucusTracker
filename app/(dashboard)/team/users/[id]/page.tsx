import { UserDetailView } from '@/components/team/UserDetailView';
import { getCurrentUser } from '@/lib/auth';

export const metadata = { title: 'User' };

/** Access is enforced by GET /api/users/:id (self / manager of / admin). */
export default async function UserDetailPage({ params }: { params: { id: string } }) {
  const user = await getCurrentUser();
  return <UserDetailView userId={params.id} actorId={user.id} />;
}

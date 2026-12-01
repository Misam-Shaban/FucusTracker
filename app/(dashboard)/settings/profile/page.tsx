import { ProfileSettingsForm } from '@/components/settings/ProfileSettingsForm';
import { ROLE_LABELS } from '@/components/team/UserBadges';
import { getCurrentUser } from '@/lib/auth';

export const metadata = { title: 'Profile' };

export default async function ProfilePage() {
  const user = await getCurrentUser();
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Profile</h1>
        <p className="text-sm text-muted-foreground">
          {ROLE_LABELS[user.role]}. Role, manager, department and capacity are set by an admin.
        </p>
      </div>
      <ProfileSettingsForm
        user={{
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          phone: user.phone,
          avatarUrl: user.avatarUrl,
          timezone: user.timezone,
          weeklyCapacityHours: user.weeklyCapacityHours,
        }}
      />
    </div>
  );
}

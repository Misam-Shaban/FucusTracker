import { NotificationsList } from '@/components/notifications/NotificationsList';

export const metadata = { title: 'Notifications' };

export default function NotificationsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Notifications</h1>
        <p className="text-sm text-muted-foreground">
          Approvals, submissions and changes that involve you. Click one to open it.
        </p>
      </div>
      <NotificationsList />
    </div>
  );
}

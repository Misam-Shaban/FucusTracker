import { MonitorSmartphone } from 'lucide-react';
import type { ReactNode } from 'react';

import { ApproveDeviceCard } from '@/components/agent/ApproveDeviceCard';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getPendingDeviceAuth } from '@/lib/agent/device-auth';
import { getCurrentUser, type CurrentUser } from '@/lib/auth';
import { ForbiddenError } from '@/lib/errors';

export const metadata = { title: 'Connect Desktop Agent' };

/**
 * Opened by the Desktop Agent as /desktop-login?code=ABCD-1234. Middleware sends
 * signed-out users to sign-in and back here. Approving always needs a click.
 */
export default async function DesktopLoginPage({
  searchParams,
}: {
  searchParams: { code?: string | string[] };
}) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-muted/40 p-4">
      <div className="text-xl font-semibold tracking-tight">FocusTracker</div>
      {await renderCard(searchParams.code)}
    </main>
  );
}

async function renderCard(code: string | string[] | undefined): Promise<ReactNode> {
  let user: CurrentUser;
  try {
    user = await getCurrentUser();
  } catch (error) {
    if (!(error instanceof ForbiddenError)) throw error;
    return (
      <MessageCard title="Your account isn't active">
        This account can&apos;t connect devices right now. Please contact your administrator.
      </MessageCard>
    );
  }

  if (typeof code !== 'string' || !code.trim()) {
    return (
      <MessageCard title="No code found">
        Open the FocusTracker Desktop Agent, right-click its tray icon and choose Login. It will bring you back here.
      </MessageCard>
    );
  }
  const request = await getPendingDeviceAuth(code);
  if (!request) {
    return (
      <MessageCard title="This code can't be used">
        It is invalid, has expired or was already used. Codes last 10 minutes. Choose Login in the Desktop Agent to get a
        new one.
      </MessageCard>
    );
  }
  return <ApproveDeviceCard {...request} accountLabel={user.email} />;
}

function MessageCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="w-full max-w-md">
      <CardHeader className="items-center text-center">
        <MonitorSmartphone className="size-8 text-muted-foreground" aria-hidden />
        <CardTitle className="text-lg">{title}</CardTitle>
        <CardDescription>{children}</CardDescription>
      </CardHeader>
    </Card>
  );
}

import Link from 'next/link';

import { Button } from '@/components/ui/button';

export const metadata = { title: 'Access denied' };

export default function ForbiddenPage() {
  return (
    <div className="mx-auto max-w-md space-y-4 py-16 text-center">
      <p className="text-sm font-medium text-muted-foreground">403</p>
      <h1 className="text-2xl font-semibold tracking-tight">You don&apos;t have access to this page</h1>
      <p className="text-sm text-muted-foreground">
        This area is for managers and admins. Ask your admin if you think you should have access.
      </p>
      <Button asChild>
        <Link href="/">Back to dashboard</Link>
      </Button>
    </div>
  );
}

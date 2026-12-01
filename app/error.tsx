'use client';

import { ErrorState } from '@/components/layout/error-state';

/** Fallback for errors outside the dashboard shell (auth pages, dashboard layout). */
export default function RootError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <ErrorState {...props} />
    </main>
  );
}

import { OrganizationList } from '@clerk/nextjs';
import { Building2 } from 'lucide-react';

export const metadata = { title: 'Select organization' };

/**
 * Shown by middleware when a signed-in user has no active organization
 * (e.g. right after accepting an invitation in another browser).
 * Personal accounts are hidden — FocusTracker is org-only.
 */
export default function SelectOrgPage({ searchParams }: { searchParams: { next?: string | string[] } }) {
  // Only the one destination middleware sends, so this can't become an open redirect.
  const { next } = searchParams;
  const afterUrl = typeof next === 'string' && next.startsWith('/desktop-login?') ? next : '/';
  return (
    <div className="flex w-full max-w-md flex-col items-center gap-6">
      <div className="space-y-2 text-center">
        <div className="mx-auto flex size-10 items-center justify-center rounded-full bg-background shadow-sm ring-1 ring-border">
          <Building2 className="size-5 text-muted-foreground" aria-hidden />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">Choose an organization</h1>
        <p className="text-sm text-muted-foreground">
          Select the workspace you want to open. If you were invited, accept the invitation below.
        </p>
      </div>
      <OrganizationList
        hidePersonal
        afterSelectOrganizationUrl={afterUrl}
        afterCreateOrganizationUrl={afterUrl}
        appearance={{
          elements: {
            rootBox: 'w-full',
            cardBox: 'w-full shadow-sm border border-border',
            card: 'w-full shadow-none border-0',
            header: 'hidden',
          },
        }}
      />
    </div>
  );
}

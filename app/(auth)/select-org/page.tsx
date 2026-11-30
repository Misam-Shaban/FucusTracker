import { OrganizationList } from '@clerk/nextjs';

export const metadata = { title: 'Select organization' };

/**
 * Shown by middleware when a signed-in user has no active organization
 * (e.g. right after accepting an invitation in another browser).
 * Personal accounts are hidden — FocusTracker is org-only.
 */
export default function SelectOrgPage() {
  return (
    <OrganizationList
      hidePersonal
      afterSelectOrganizationUrl="/"
      afterCreateOrganizationUrl="/"
    />
  );
}

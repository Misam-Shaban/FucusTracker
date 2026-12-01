import { TablePageSkeleton } from '@/components/layout/page-skeletons';

export default function Loading() {
  return <TablePageSkeleton label="Loading approvals…" tabs={2} cols={7} />;
}

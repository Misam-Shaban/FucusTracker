import { TablePageSkeleton } from '@/components/layout/page-skeletons';

export default function Loading() {
  return <TablePageSkeleton label="Loading projects…" cols={6} />;
}

import { TablePageSkeleton } from '@/components/layout/page-skeletons';

export default function Loading() {
  return <TablePageSkeleton label="Loading users…" cols={6} />;
}

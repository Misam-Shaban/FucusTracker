import { FormPageSkeleton } from '@/components/layout/page-skeletons';

export default function Loading() {
  return <FormPageSkeleton label="Loading desktop agent…" cards={3} />;
}

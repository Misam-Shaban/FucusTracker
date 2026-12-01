'use client';

import { useQuery } from '@tanstack/react-query';

import { fetchData } from '@/lib/fetcher';
import { qk } from '@/lib/query-keys';
import type { ProjectDetail, ProjectListItem } from '@/types/team';

/** Role-scoped project list (all statuses; filter client-side). */
export function useProjects() {
  return useQuery({
    queryKey: qk.projects(),
    queryFn: () => fetchData<ProjectListItem[]>('/api/projects?status=all'),
  });
}

export function useProject(id: string) {
  return useQuery({
    queryKey: qk.project(id),
    queryFn: () => fetchData<ProjectDetail>(`/api/projects/${encodeURIComponent(id)}`),
  });
}

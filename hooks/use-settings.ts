'use client';

import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';

import { ActionError } from '@/hooks/use-timesheet';
import { fetchData } from '@/lib/fetcher';
import { qk } from '@/lib/query-keys';
import type { ActionResult } from '@/types';
import type { AgentKeyItem, AgentReleaseInfo, CategoryItem, OrgSettings } from '@/types/settings';

/** Settings server state (modules/settings.md). */

export function useOrgSettings(initialData?: OrgSettings) {
  return useQuery({
    queryKey: qk.settings.org(),
    queryFn: () => fetchData<OrgSettings>('/api/settings/org'),
    initialData,
  });
}

export function useCategories() {
  return useQuery({
    queryKey: qk.settings.categories(),
    queryFn: () => fetchData<CategoryItem[]>('/api/settings/categories'),
  });
}

export function useAgentKeys() {
  return useQuery({
    queryKey: qk.settings.agentKeys(),
    queryFn: () => fetchData<AgentKeyItem[]>('/api/agent/keys'),
  });
}

/** The Desktop Agent build available for download; null if none is published yet. */
export function useAgentRelease() {
  return useQuery({
    queryKey: qk.settings.agentRelease(),
    queryFn: () => fetchData<AgentReleaseInfo | null>('/api/agent/release-info'),
  });
}

/**
 * Wrap a settings Server Action: throws `ActionError` on failure and
 * invalidates `invalidate` (query-key prefixes) on success.
 */
export function useSettingsAction<TVars, TData>(
  action: (vars: TVars) => Promise<ActionResult<TData>>,
  invalidate: readonly QueryKey[],
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (vars: TVars) => {
      const result = await action(vars);
      if (!result.success) throw new ActionError(result.error, result.code, result.details);
      return result.data;
    },
    onSuccess: () => Promise.all(invalidate.map((queryKey) => queryClient.invalidateQueries({ queryKey }))),
  });
}

/** Best message for a failed mutation (first Zod issue if present). */
export function settingsErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ActionError) {
    const issues = error.details as Array<{ message?: string }> | undefined;
    if (error.code === 'VALIDATION' && Array.isArray(issues) && issues[0]?.message) return issues[0].message;
    return error.message;
  }
  return error instanceof Error ? error.message : fallback;
}

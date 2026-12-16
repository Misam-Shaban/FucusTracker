import 'server-only';

import { z } from 'zod';

import { AGENT_EXE_NAME, buildAgentZip } from '@/lib/agent/zip';
import { downloadAgentRelease } from '@/lib/storage';
import type { AgentReleaseInfo } from '@/types/settings';

/** Desktop Agent release + download ZIP (modules/settings.md §3.3). */

const releaseSchema = z.object({
  // Substituted into .bat files, so keep it to harmless characters.
  version: z.string().regex(/^[\w.+-]{1,32}$/),
  size: z.number().int().nonnegative(),
  uploadedAt: z.iso.datetime({ offset: true }),
});

/** The exe hasn't been uploaded to the `agent-releases` bucket. */
export class AgentReleaseMissingError extends Error {
  constructor() {
    super('The Desktop Agent is not available for download yet. Please contact your administrator.');
    this.name = 'AgentReleaseMissingError';
  }
}

/** Parsed `metadata.json`; null if it's missing. Throws if it's malformed or Storage fails. */
export async function getAgentRelease(): Promise<AgentReleaseInfo | null> {
  const raw = await downloadAgentRelease('metadata.json');
  if (!raw) return null;
  const parsed = releaseSchema.safeParse(JSON.parse(raw.toString('utf8').replace(/^﻿/, '')));
  if (!parsed.success) throw new Error(`agent-releases/metadata.json is invalid: ${parsed.error.message}`);
  return parsed.data;
}

/** Build the Desktop Agent ZIP. Identical for every user; it contains no credentials. */
export async function createAgentDownload(apiUrl: string): Promise<Buffer> {
  const [exe, release] = await Promise.all([
    downloadAgentRelease(AGENT_EXE_NAME),
    // The version is cosmetic here; bad metadata shouldn't block the download.
    getAgentRelease().catch((error: unknown) => {
      console.error('[agent] release metadata unavailable:', error);
      return null;
    }),
  ]);
  if (!exe) throw new AgentReleaseMissingError();
  return buildAgentZip({ exe, apiUrl, version: release?.version ?? 'unknown' });
}

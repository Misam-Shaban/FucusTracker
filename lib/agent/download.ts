import 'server-only';

import { z } from 'zod';

import { AgentKeyLimitError, insertAgentKey } from '@/lib/agent/insert-key';
import { generateAgentKey } from '@/lib/agent/keys';
import { AGENT_EXE_NAME, buildAgentZip } from '@/lib/agent/zip';
import { ConflictError } from '@/lib/errors';
import type { Actor } from '@/lib/permissions';
import { countActiveAgentKeys } from '@/lib/queries/settings.queries';
import { downloadAgentRelease } from '@/lib/storage';
import { MAX_ACTIVE_AGENT_KEYS } from '@/lib/validations/settings';
import type { AgentReleaseInfo } from '@/types/settings';

/** Desktop Agent release + per-user ZIP (modules/settings.md §3.3). */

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

const keyLimitConflict = () =>
  new ConflictError(
    `You already have ${MAX_ACTIVE_AGENT_KEYS} active API keys. Revoke one below, then download again.`,
  );

/**
 * Build `actor`'s ZIP. Always creates a key: only hashes of existing keys are
 * stored, so their plaintext can't be put in config.json. The key is saved last,
 * so a missing release or failed build doesn't use up one of the user's keys.
 */
export async function createAgentDownload(actor: Actor, apiUrl: string): Promise<Buffer> {
  // Cheap early exit; insertAgentKey() re-checks under a lock.
  if ((await countActiveAgentKeys(actor.organizationId, actor.id)) >= MAX_ACTIVE_AGENT_KEYS) {
    throw keyLimitConflict();
  }
  const [exe, release] = await Promise.all([
    downloadAgentRelease(AGENT_EXE_NAME),
    // The version is cosmetic here; bad metadata shouldn't block the download.
    getAgentRelease().catch((error: unknown) => {
      console.error('[agent] release metadata unavailable:', error);
      return null;
    }),
  ]);
  if (!exe) throw new AgentReleaseMissingError();

  const minted = generateAgentKey();
  const zip = await buildAgentZip({
    exe,
    apiUrl: apiUrl.replace(/\/+$/, ''),
    apiKey: minted.key,
    version: release?.version ?? 'unknown',
  });
  try {
    await insertAgentKey(actor, minted, 'Agent download');
  } catch (error) {
    if (error instanceof AgentKeyLimitError) throw keyLimitConflict();
    throw error;
  }
  return zip;
}

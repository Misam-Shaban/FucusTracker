'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Download, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { useUserTimeZone } from '@/components/providers/timezone-provider';
import { Button } from '@/components/ui/button';
import { useAgentRelease } from '@/hooks/use-settings';
import { qk } from '@/lib/query-keys';
import { formatIsoInTZ } from '@/lib/week';

import { SettingsSection } from './settings-shared';

/** Download the pre-configured Desktop Agent ZIP, with install steps. */
export function AgentInstallInstructions() {
  const queryClient = useQueryClient();
  const timeZone = useUserTimeZone();
  const { data: release, isLoading, isError } = useAgentRelease();
  const [busy, setBusy] = useState(false);

  // Fetch first so an error (e.g. too many keys) shows as a toast, not a broken download.
  async function onDownload() {
    setBusy(true);
    try {
      const res = await fetch('/api/agent/download');
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        toast.error(body?.error ?? `Download failed (${res.status})`);
        return;
      }
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = 'FocusTrackerAgent.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      if (res.headers.get('X-Key-Auto-Created')) {
        toast.success('A new API key was created and included in the ZIP');
      }
    } catch {
      toast.error('Download failed. Check your connection and try again.');
    } finally {
      setBusy(false);
      // Also after a failure: the key may exist even if the transfer was cut off.
      void queryClient.invalidateQueries({ queryKey: qk.settings.agentKeys() });
    }
  }

  const releaseText = isLoading
    ? 'Checking for the latest version…'
    : isError
      ? 'Could not load version info'
      : release
        ? `Version ${release.version} · ${Math.max(1, Math.round(release.size / 1_000_000))} MB · Updated ${formatIsoInTZ(release.uploadedAt, timeZone, 'MMM d, yyyy')}`
        : 'Not yet available';

  return (
    <SettingsSection
      title="Install FocusTracker Desktop Agent"
      description="The agent records active app / site (domain only) and optional screenshots, then syncs to FocusTracker."
    >
      <div className="space-y-4">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Click &ldquo;Download Windows Agent&rdquo; below.</li>
          <li>Unzip and run Install.bat.</li>
          <li>Agent starts automatically and connects.</li>
        </ol>
        <div className="space-y-2">
          <Button type="button" onClick={onDownload} disabled={busy || isLoading || release === null}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Download aria-hidden />}
            {busy ? 'Preparing download…' : 'Download Windows Agent'}
          </Button>
          <p className="text-xs text-muted-foreground">{releaseText}</p>
          <p className="text-xs text-muted-foreground">
            Each download includes a new API key for your account. Don&apos;t share the ZIP.
          </p>
        </div>
      </div>
    </SettingsSection>
  );
}

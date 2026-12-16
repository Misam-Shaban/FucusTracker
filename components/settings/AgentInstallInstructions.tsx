'use client';

import { Download, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { useUserTimeZone } from '@/components/providers/timezone-provider';
import { Button } from '@/components/ui/button';
import { useAgentRelease } from '@/hooks/use-settings';
import { formatIsoInTZ } from '@/lib/week';

import { SettingsSection } from './settings-shared';

/** Download the Desktop Agent ZIP, with install steps. */
export function AgentInstallInstructions() {
  const timeZone = useUserTimeZone();
  const { data: release, isLoading, isError } = useAgentRelease();
  const [busy, setBusy] = useState(false);

  // Fetch first so an error shows as a toast, not a broken download.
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
    } catch {
      toast.error('Download failed. Check your connection and try again.');
    } finally {
      setBusy(false);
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
          <li>Download the Windows agent below and unzip it.</li>
          <li>Run Install.bat.</li>
          <li>Click Login in the tray icon and approve in your browser.</li>
        </ol>
        <div className="space-y-2">
          <Button type="button" onClick={onDownload} disabled={busy || isLoading || release === null}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Download aria-hidden />}
            {busy ? 'Preparing download…' : 'Download Windows Agent'}
          </Button>
          <p className="text-xs text-muted-foreground">{releaseText}</p>
        </div>
      </div>
    </SettingsSection>
  );
}

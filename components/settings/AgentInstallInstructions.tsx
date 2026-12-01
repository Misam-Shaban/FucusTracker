import { Download, MonitorSmartphone } from 'lucide-react';

import { Button } from '@/components/ui/button';

import { SettingsSection } from './settings-shared';

/** Placeholder until the Desktop Agent build ships. */
export function AgentInstallInstructions() {
  return (
    <SettingsSection
      title="Install FocusTracker Desktop Agent"
      description="The agent records active app / site (domain only) and optional screenshots, then syncs to FocusTracker."
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Download and install the agent.</li>
          <li>Generate an API key below.</li>
          <li>Paste the key into the agent when it asks.</li>
        </ol>
        <Button type="button" variant="outline" disabled className="gap-2">
          <MonitorSmartphone className="size-4" aria-hidden />
          <Download className="size-4" aria-hidden />
          Download — coming soon
        </Button>
      </div>
    </SettingsSection>
  );
}

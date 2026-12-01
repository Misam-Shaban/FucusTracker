import { AgentInstallInstructions } from '@/components/settings/AgentInstallInstructions';
import { AgentKeyList } from '@/components/settings/AgentKeyList';
import { getCurrentUser } from '@/lib/auth';

export const metadata = { title: 'Desktop Agent' };

/** Desktop Agent — install info + the user's own API keys (modules/settings.md §3.3). */
export default async function DesktopAgentPage() {
  await getCurrentUser();
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Desktop Agent</h1>
        <p className="text-sm text-muted-foreground">Connect the desktop app to track computer activity.</p>
      </div>
      <div className="grid max-w-3xl gap-6">
        <AgentInstallInstructions />
        <AgentKeyList />
      </div>
    </div>
  );
}

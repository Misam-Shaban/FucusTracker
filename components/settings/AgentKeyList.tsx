'use client';

import { formatDistanceToNow, parseISO } from 'date-fns';
import { useState } from 'react';
import { toast } from 'sonner';

import { useUserTimeZone } from '@/components/providers/timezone-provider';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { settingsErrorMessage, useAgentKeys, useSettingsAction } from '@/hooks/use-settings';
import { revokeAgentKey } from '@/lib/actions/settings.actions';
import { qk } from '@/lib/query-keys';
import { DATE_TIME_FULL_FORMAT } from '@/lib/time';
import { MAX_ACTIVE_AGENT_KEYS } from '@/lib/validations/settings';
import { formatIsoInTZ } from '@/lib/week';
import type { AgentKeyItem } from '@/types/settings';

import { GenerateKeyDialog } from './GenerateKeyDialog';
import { SettingsSection } from './settings-shared';

/** The caller's active Desktop Agent keys + revoke. */
export function AgentKeyList() {
  const timeZone = useUserTimeZone();
  const { data: keys, isLoading, error } = useAgentKeys();
  const [revoking, setRevoking] = useState<AgentKeyItem | null>(null);
  const revoke = useSettingsAction(revokeAgentKey, [qk.settings.agentKeys()]);
  const count = keys?.length ?? 0;

  async function confirmRevoke() {
    if (!revoking) return;
    try {
      await revoke.mutateAsync(revoking.id);
      toast.success(`Revoked ${revoking.keyPrefix}…`);
      setRevoking(null);
    } catch (e) {
      toast.error(settingsErrorMessage(e, 'Could not revoke key'));
    }
  }

  return (
    <SettingsSection
      title="API keys"
      description={
        <>
          Keys let a script or kiosk sync activity as you. <strong>Never share your API key.</strong> {count}/
          {MAX_ACTIVE_AGENT_KEYS} active.
        </>
      }
    >
      <div className="space-y-4">
        <GenerateKeyDialog activeCount={count} />
        {isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : error ? (
          <p className="text-sm text-destructive">{error.message}</p>
        ) : count === 0 ? (
          <p className="text-sm text-muted-foreground">No active keys. The Desktop Agent doesn&apos;t need one.</p>
        ) : (
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Key</TableHead>
                  <TableHead>Device</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead>Last used</TableHead>
                  <TableHead className="w-24" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {keys?.map((k) => (
                  <TableRow key={k.id}>
                    <TableCell className="font-mono text-xs">{k.keyPrefix}…</TableCell>
                    <TableCell>{k.deviceName ?? <span className="text-muted-foreground">—</span>}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatIsoInTZ(k.createdAt, timeZone, 'MMM d, yyyy')}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {k.lastUsedAt ? (
                        <span title={formatIsoInTZ(k.lastUsedAt, timeZone, DATE_TIME_FULL_FORMAT)}>
                          {formatDistanceToNow(parseISO(k.lastUsedAt), { addSuffix: true })}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">Never</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button type="button" variant="ghost" size="sm" onClick={() => setRevoking(k)}>
                        Revoke
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      <AlertDialog open={revoking !== null} onOpenChange={(o) => !o && setRevoking(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke key {revoking?.keyPrefix}…?</AlertDialogTitle>
            <AlertDialogDescription>
              {revoking?.deviceName ? `The agent on "${revoking.deviceName}"` : 'Any agent using this key'} will stop
              syncing immediately. You can generate a new key afterwards.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={revoke.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={revoke.isPending}
              onClick={(e) => {
                e.preventDefault();
                void confirmRevoke();
              }}
            >
              {revoke.isPending ? 'Revoking…' : 'Revoke'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsSection>
  );
}

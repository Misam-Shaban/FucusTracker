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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAgentDevices, useRevokeAgentDevice } from '@/hooks/use-settings';
import { DATE_TIME_FULL_FORMAT } from '@/lib/time';
import { cn } from '@/lib/utils';
import { formatIsoInTZ } from '@/lib/week';
import type { AgentDeviceItem } from '@/types/settings';

import { SettingsSection } from './settings-shared';

const muted = (text: string) => <span className="text-muted-foreground">{text}</span>;

/** Devices connected through browser login + revoke. Admins see the whole org's. */
export function ConnectedDevices({ showUser }: { showUser: boolean }) {
  const timeZone = useUserTimeZone();
  const { data: devices, isLoading, error } = useAgentDevices();
  const [revoking, setRevoking] = useState<AgentDeviceItem | null>(null);
  const revoke = useRevokeAgentDevice();

  async function confirmRevoke() {
    if (!revoking) return;
    try {
      await revoke.mutateAsync(revoking.id);
      toast.success(`Revoked ${revoking.deviceName}`);
      setRevoking(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not revoke device');
    }
  }

  return (
    <SettingsSection
      title="Connected Devices"
      description={
        showUser
          ? 'Everyone’s devices in your organization. Revoke any you don’t recognize.'
          : 'Devices that sync activity to your account. Revoke any you don’t recognize.'
      }
    >
      {isLoading ? (
        <Skeleton className="h-24 w-full" />
      ) : error ? (
        <p className="text-sm text-destructive">{error.message}</p>
      ) : !devices?.length ? (
        <p className="text-sm text-muted-foreground">
          No devices yet. Install the agent, then choose Login from its tray icon.
        </p>
      ) : (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Device</TableHead>
                {showUser ? <TableHead>User</TableHead> : null}
                <TableHead>System</TableHead>
                <TableHead>Connected</TableHead>
                <TableHead>Last used</TableHead>
                <TableHead className="w-24" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {devices.map((d) => (
                <TableRow key={d.id} className={cn(d.status === 'revoked' && 'opacity-60')}>
                  <TableCell className="font-medium">{d.deviceName}</TableCell>
                  {showUser ? <TableCell>{d.isOwn ? `${d.userName} (you)` : d.userName}</TableCell> : null}
                  <TableCell>{d.osInfo ?? muted('—')}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    {formatIsoInTZ(d.createdAt, timeZone, 'MMM d, yyyy')}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {d.lastUsedAt ? (
                      <span title={formatIsoInTZ(d.lastUsedAt, timeZone, DATE_TIME_FULL_FORMAT)}>
                        {formatDistanceToNow(parseISO(d.lastUsedAt), { addSuffix: true })}
                      </span>
                    ) : (
                      muted('Never')
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    {d.status === 'active' ? (
                      <Button type="button" variant="ghost" size="sm" onClick={() => setRevoking(d)}>
                        Revoke
                      </Button>
                    ) : (
                      <Badge variant="outline">{d.status === 'revoked' ? 'Revoked' : 'Expired'}</Badge>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <AlertDialog open={revoking !== null} onOpenChange={(o) => !o && setRevoking(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke {revoking?.deviceName}?</AlertDialogTitle>
            <AlertDialogDescription>
              The agent on this device will stop syncing immediately. To reconnect it, choose Login in the agent.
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

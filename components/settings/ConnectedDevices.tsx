'use client';

import { formatDistanceToNow, parseISO } from 'date-fns';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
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

const time = (iso: string | null) => (iso ? Date.parse(iso) : 0);

/** Active (incl. expired) by last used, then connected; revoked by most recently revoked. */
function splitDevices(devices: AgentDeviceItem[] | undefined) {
  const active: AgentDeviceItem[] = [];
  const revoked: AgentDeviceItem[] = [];
  for (const d of devices ?? []) (d.revokedAt ? revoked : active).push(d);
  active.sort((a, b) => time(b.lastUsedAt) - time(a.lastUsedAt) || time(b.createdAt) - time(a.createdAt));
  revoked.sort((a, b) => time(b.revokedAt) - time(a.revokedAt));
  return { active, revoked };
}

function DeviceTable({
  devices,
  showUser,
  timeZone,
  onRevoke,
  revokedView = false,
}: {
  devices: AgentDeviceItem[];
  showUser: boolean;
  timeZone: string;
  onRevoke?: (d: AgentDeviceItem) => void;
  revokedView?: boolean;
}) {
  return (
    <div className={cn('rounded-md border', revokedView && 'bg-muted/30 text-muted-foreground')}>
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
            <TableRow key={d.id} className={cn(revokedView && 'opacity-60')}>
              <TableCell className="font-medium">{d.deviceName}</TableCell>
              {showUser ? <TableCell>{d.isOwn ? `${d.userName} (you)` : d.userName}</TableCell> : null}
              <TableCell>{d.osInfo ?? muted('—')}</TableCell>
              <TableCell className="whitespace-nowrap">{formatIsoInTZ(d.createdAt, timeZone, 'MMM d, yyyy')}</TableCell>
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
                {d.status === 'active' && !revokedView && onRevoke ? (
                  <Button type="button" variant="ghost" size="sm" onClick={() => onRevoke(d)}>
                    Revoke
                  </Button>
                ) : (
                  <Badge variant="outline">{revokedView ? 'Revoked' : 'Expired'}</Badge>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Devices connected through browser login + revoke. Admins see the whole org's. */
export function ConnectedDevices({ showUser }: { showUser: boolean }) {
  const timeZone = useUserTimeZone();
  const { data: devices, isLoading, error } = useAgentDevices();
  const [revoking, setRevoking] = useState<AgentDeviceItem | null>(null);
  const revoke = useRevokeAgentDevice();
  const [revokedOpen, setRevokedOpen] = useState(false);
  const { active, revoked } = useMemo(() => splitDevices(devices), [devices]);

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
        <div className="space-y-6">
          {active.length ? (
            <DeviceTable devices={active} showUser={showUser} timeZone={timeZone} onRevoke={setRevoking} />
          ) : (
            <p className="text-sm text-muted-foreground">No active devices connected yet.</p>
          )}

          {revoked.length ? (
            <div className="space-y-3">
              <button
                type="button"
                className="flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground"
                aria-expanded={revokedOpen}
                aria-controls="revoked-devices"
                onClick={() => setRevokedOpen((o) => !o)}
              >
                {revokedOpen ? (
                  <ChevronDown className="size-4" aria-hidden />
                ) : (
                  <ChevronRight className="size-4" aria-hidden />
                )}
                Revoked Devices ({revoked.length})
              </button>
              {revokedOpen ? (
                <div id="revoked-devices">
                  <DeviceTable devices={revoked} showUser={showUser} timeZone={timeZone} revokedView />
                </div>
              ) : null}
            </div>
          ) : null}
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

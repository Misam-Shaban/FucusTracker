'use client';

import { CheckCircle2, Loader2, MonitorSmartphone } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

type Props = { userCode: string; deviceName: string | null; osInfo: string | null; accountLabel: string };

/** Confirm connecting the device that shows `userCode` to the signed-in account. */
export function ApproveDeviceCard({ userCode, deviceName, osInfo, accountLabel }: Props) {
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);

  async function approve() {
    setState('busy');
    setError(null);
    try {
      const res = await fetch('/api/agent/auth/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userCode }),
      });
      if (res.ok) {
        setState('done');
        return;
      }
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? `Something went wrong (${res.status})`);
    } catch {
      setError('Could not reach FocusTracker. Check your connection and try again.');
    }
    setState('idle');
  }

  if (state === 'done') {
    return (
      <Card className="w-full max-w-md" role="status">
        <CardHeader className="items-center text-center">
          <CheckCircle2 className="size-8 text-emerald-600 dark:text-emerald-400" aria-hidden />
          <CardTitle className="text-lg">Device connected!</CardTitle>
          <CardDescription>You can return to the FocusTracker Desktop Agent.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader className="items-center text-center">
        <MonitorSmartphone className="size-8 text-muted-foreground" aria-hidden />
        <CardTitle className="text-lg">Connect Desktop Agent</CardTitle>
        <CardDescription>Check that this code matches the one shown in the Desktop Agent.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <p className="rounded-md border bg-muted/50 py-4 text-center font-mono text-3xl font-semibold tracking-widest">
          {userCode}
        </p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Device</dt>
          <dd className="break-words text-right">{deviceName ?? 'Unnamed device'}</dd>
          {osInfo ? (
            <>
              <dt className="text-muted-foreground">System</dt>
              <dd className="break-words text-right">{osInfo}</dd>
            </>
          ) : null}
          <dt className="text-muted-foreground">Account</dt>
          <dd className="break-all text-right">{accountLabel}</dd>
        </dl>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <Button type="button" className="w-full" onClick={approve} disabled={state === 'busy'}>
          {state === 'busy' ? <Loader2 className="animate-spin" aria-hidden /> : null}
          {state === 'busy' ? 'Connecting…' : 'Approve & Connect'}
        </Button>
        <p className="text-center text-xs text-muted-foreground">
          This device will record activity to your account. Only approve if you just chose Login in the agent yourself.
        </p>
      </CardContent>
    </Card>
  );
}

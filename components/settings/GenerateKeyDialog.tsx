'use client';

import { AlertTriangle, Check, Copy, KeyRound } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { settingsErrorMessage, useSettingsAction } from '@/hooks/use-settings';
import { generateAgentKey } from '@/lib/actions/settings.actions';
import { qk } from '@/lib/query-keys';
import { MAX_ACTIVE_AGENT_KEYS } from '@/lib/validations/settings';

/**
 * Generate a Desktop Agent key. The plaintext is shown ONCE here — it is not
 * stored and cannot be retrieved later. Closing the dialog discards it.
 */
export function GenerateKeyDialog({ activeCount }: { activeCount: number }) {
  const [open, setOpen] = useState(false);
  const [deviceName, setDeviceName] = useState('');
  const [plaintext, setPlaintext] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const generate = useSettingsAction(generateAgentKey, [qk.settings.agentKeys()]);
  const atLimit = activeCount >= MAX_ACTIVE_AGENT_KEYS;

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      // Drop the secret from memory as soon as the dialog closes.
      setPlaintext(null);
      setDeviceName('');
      setCopied(false);
      generate.reset();
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    try {
      const created = await generate.mutateAsync({ deviceName: deviceName.trim() || undefined });
      setPlaintext(created.key);
    } catch (error) {
      toast.error(settingsErrorMessage(error, 'Could not generate key'));
    }
  }

  async function copy() {
    if (!plaintext) return;
    try {
      await navigator.clipboard.writeText(plaintext);
      setCopied(true);
      toast.success('Key copied');
    } catch {
      toast.error('Copy failed — select the key and copy it manually');
    }
  }

  return (
    <>
      <Button
        type="button"
        onClick={() => onOpenChange(true)}
        disabled={atLimit}
        title={atLimit ? `Max ${MAX_ACTIVE_AGENT_KEYS} active keys — revoke one first` : undefined}
      >
        <KeyRound className="size-4" aria-hidden /> Generate new key
      </Button>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          className="sm:max-w-lg"
          // Don't let a stray outside click throw away a key the user hasn't copied yet.
          onInteractOutside={(e) => plaintext && e.preventDefault()}
        >
          {plaintext ? (
            <div className="space-y-4">
              <DialogHeader>
                <DialogTitle>Copy your API key now</DialogTitle>
                <DialogDescription>
                  This is the only time the key is shown. Paste it into your script or kiosk configuration.
                </DialogDescription>
              </DialogHeader>
              <div className="flex gap-2">
                <Input
                  readOnly
                  value={plaintext}
                  aria-label="API key"
                  className="font-mono text-xs"
                  onFocus={(e) => e.currentTarget.select()}
                />
                <Button type="button" variant="outline" onClick={copy} aria-label="Copy key">
                  {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
                </Button>
              </div>
              <p className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
                Never share your API key. Anyone with it can submit activity as you. If it leaks, revoke it.
              </p>
              <DialogFooter>
                <Button type="button" onClick={() => onOpenChange(false)}>
                  {copied ? 'Done' : "I've saved it"}
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <form onSubmit={onSubmit} className="space-y-4" noValidate>
              <DialogHeader>
                <DialogTitle>Generate API key</DialogTitle>
                <DialogDescription>
                  One key per device is recommended. You can have up to {MAX_ACTIVE_AGENT_KEYS} active keys.
                </DialogDescription>
              </DialogHeader>
              <FormField label="Device name (optional)" htmlFor="key-device" hint="e.g. Work laptop">
                <Input
                  id="key-device"
                  value={deviceName}
                  maxLength={100}
                  onChange={(e) => setDeviceName(e.target.value)}
                  autoFocus
                />
              </FormField>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={generate.isPending}>
                  Cancel
                </Button>
                <Button type="submit" disabled={generate.isPending}>
                  {generate.isPending ? 'Generating…' : 'Generate'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

'use client';

import { Download, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { filterParams, type ReportUrlState } from '@/hooks/use-report-url-state';

/**
 * Downloads the current filters (plus Details search) as CSV. Fetches first so
 * a 400 (e.g. > 10,000 rows) shows as a toast instead of a broken download.
 */
export function ExportButton({ state, timeZone }: { state: ReportUrlState; timeZone: string }) {
  const [busy, setBusy] = useState(false);

  const onExport = async () => {
    setBusy(true);
    try {
      const params = filterParams(state);
      if (state.search) params.set('search', state.search);
      params.set('format', 'csv');
      const res = await fetch(`/api/reports/time/export?${params}`, {
        headers: { 'X-User-Timezone': timeZone },
      });
      if (!res.ok) {
        const body: unknown = await res.json().catch(() => null);
        const message =
          body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
            ? body.error
            : `Export failed (${res.status})`;
        toast.error(message);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `time-report_${state.from}_${state.to}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Export failed. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button variant="outline" onClick={onExport} disabled={busy}>
      {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Download aria-hidden />}
      Export CSV
    </Button>
  );
}

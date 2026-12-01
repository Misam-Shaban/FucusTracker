'use client';

import { X } from 'lucide-react';
import { useState, type FormEvent, type KeyboardEvent } from 'react';

import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { MAX_SENSITIVE_PATTERNS } from '@/lib/validations/settings';
import type { OrgSettings } from '@/types/settings';

import { SaveButton, SettingsSection, diffPatch, useSaveOrgSettings } from './settings-shared';

const SUGGESTIONS = ['password', 'bank', 'login', '1password', 'private'];

/** Tag input for window-title patterns the Desktop Agent masks (sent via /api/agent/config). */
export function SensitivePatternsEditor({ settings }: { settings: OrgSettings }) {
  const [patterns, setPatterns] = useState<string[]>(settings.sensitivePatterns);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { save, pending } = useSaveOrgSettings();

  const dirty = Object.keys(diffPatch(settings, { sensitivePatterns: patterns })).length > 0;
  const full = patterns.length >= MAX_SENSITIVE_PATTERNS;

  function add(raw: string) {
    const values = raw
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean);
    if (values.length === 0) return;
    let nextError: string | null = null;
    const next = [...patterns];
    for (const v of values) {
      if (v.length > 100) {
        nextError = 'Patterns can be at most 100 characters';
        continue;
      }
      if (next.some((p) => p.toLowerCase() === v.toLowerCase())) continue;
      if (next.length >= MAX_SENSITIVE_PATTERNS) {
        nextError = `At most ${MAX_SENSITIVE_PATTERNS} patterns`;
        break;
      }
      next.push(v);
    }
    setPatterns(next);
    setError(nextError);
    setDraft('');
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      add(draft);
    } else if (e.key === 'Backspace' && draft === '' && patterns.length > 0) {
      setPatterns((cur) => cur.slice(0, -1));
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    await save({ sensitivePatterns: patterns }, 'Sensitive patterns saved');
  }

  const unused = SUGGESTIONS.filter((s) => !patterns.some((p) => p.toLowerCase() === s));

  return (
    <form onSubmit={onSubmit} noValidate>
      <SettingsSection
        title="Sensitive window titles"
        description="If a window title contains any of these (case-insensitive), the Desktop Agent hides the title. Agents refresh within 5 minutes."
      >
        <div className="grid max-w-xl gap-3">
          <div className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-md border p-2">
            {patterns.map((p) => (
              <Badge key={p} variant="secondary" className="gap-1 pr-1 font-normal">
                {p}
                <button
                  type="button"
                  aria-label={`Remove ${p}`}
                  className="rounded-sm p-0.5 hover:bg-muted-foreground/20"
                  onClick={() => setPatterns((cur) => cur.filter((x) => x !== p))}
                >
                  <X className="size-3" aria-hidden />
                </button>
              </Badge>
            ))}
            <Input
              aria-label="Add pattern"
              placeholder={full ? 'Limit reached' : 'Type a pattern and press Enter'}
              disabled={full}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onKeyDown}
              onBlur={() => add(draft)}
              className="h-7 min-w-40 flex-1 border-0 px-1 shadow-none focus-visible:ring-0"
            />
          </div>
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            {error ? (
              <span className="text-destructive" role="alert">
                {error}
              </span>
            ) : (
              <span>Press Enter or comma to add. Paste a comma-separated list to add several.</span>
            )}
            <span className="tabular-nums">
              {patterns.length}/{MAX_SENSITIVE_PATTERNS}
            </span>
          </div>
          {unused.length > 0 && !full ? (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-muted-foreground">Suggestions:</span>
              {unused.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => add(s)}
                  className="rounded-full border px-2 py-0.5 hover:bg-accent"
                >
                  + {s}
                </button>
              ))}
            </div>
          ) : null}
          <div>
            <SaveButton dirty={dirty} pending={pending} />
          </div>
        </div>
      </SettingsSection>
    </form>
  );
}

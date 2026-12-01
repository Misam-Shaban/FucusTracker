'use client';

import { Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { settingsErrorMessage, useSettingsAction } from '@/hooks/use-settings';
import { createCategoryRule, deleteCategoryRule } from '@/lib/actions/settings.actions';
import type { CategoryMatchType } from '@/lib/db/schema';
import { qk } from '@/lib/query-keys';
import { MATCH_TYPE_LABELS, MATCH_TYPE_VALUES } from '@/lib/validations/settings';
import type { CategoryItem } from '@/types/settings';

const PLACEHOLDERS: Record<CategoryMatchType, string> = {
  app: 'e.g. Code.exe',
  domain: 'e.g. github.com',
  title_keyword: 'e.g. jira',
};

/**
 * Rules mapping app / domain / title keyword → this category. Priority on
 * ingest: domain > app > title keyword. Only affects newly synced activity.
 */
export function CategoryRulesManager({ category }: { category: CategoryItem }) {
  const [matchType, setMatchType] = useState<CategoryMatchType>('domain');
  const [matchValue, setMatchValue] = useState('');
  const invalidate = [qk.settings.categories()];
  const create = useSettingsAction(createCategoryRule, invalidate);
  const remove = useSettingsAction(deleteCategoryRule, invalidate);

  async function onAdd(e: FormEvent) {
    e.preventDefault();
    if (!matchValue.trim()) return;
    try {
      await create.mutateAsync({ categoryId: category.id, matchType, matchValue });
      setMatchValue('');
      toast.success('Rule added');
    } catch (error) {
      toast.error(settingsErrorMessage(error, 'Could not add rule'));
    }
  }

  async function onDelete(id: string) {
    try {
      await remove.mutateAsync(id);
      toast.success('Rule removed');
    } catch (error) {
      toast.error(settingsErrorMessage(error, 'Could not remove rule'));
    }
  }

  return (
    <div className="space-y-3">
      {category.rules.length === 0 ? (
        <p className="text-sm text-muted-foreground">No rules yet — activity won&apos;t be assigned to this category.</p>
      ) : (
        <ul className="divide-y rounded-md border">
          {category.rules.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-3 py-1.5 text-sm">
              <Badge variant="outline" className="w-28 justify-center font-normal">
                {MATCH_TYPE_LABELS[r.matchType]}
              </Badge>
              <span className="flex-1 truncate font-mono text-xs">{r.matchValue}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7"
                aria-label={`Delete rule ${r.matchValue}`}
                disabled={remove.isPending}
                onClick={() => onDelete(r.id)}
              >
                <Trash2 className="size-3.5" aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={onAdd} className="flex flex-wrap gap-2" noValidate>
        <Select value={matchType} onValueChange={(v) => setMatchType(v as CategoryMatchType)}>
          <SelectTrigger className="w-36" aria-label="Match type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {MATCH_TYPE_VALUES.map((t) => (
              <SelectItem key={t} value={t}>
                {MATCH_TYPE_LABELS[t]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          aria-label="Match value"
          placeholder={PLACEHOLDERS[matchType]}
          value={matchValue}
          maxLength={200}
          onChange={(e) => setMatchValue(e.target.value)}
          className="min-w-48 flex-1"
        />
        <Button type="submit" variant="secondary" disabled={!matchValue.trim() || create.isPending}>
          {create.isPending ? 'Adding…' : 'Add rule'}
        </Button>
      </form>
    </div>
  );
}

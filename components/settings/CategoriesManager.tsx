'use client';

import { ChevronDown, ChevronRight, Lock, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';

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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { settingsErrorMessage, useCategories, useSettingsAction } from '@/hooks/use-settings';
import { createCategory, deleteCategory, updateCategory } from '@/lib/actions/settings.actions';
import { PRODUCTIVITY_LABELS } from '@/lib/agent/constants';
import type { ProductivityType } from '@/lib/db/schema';
import { qk } from '@/lib/query-keys';
import { PRODUCTIVITY_VALUES } from '@/lib/validations/settings';
import type { CategoryItem } from '@/types/settings';

import { CategoryRulesManager } from './CategoryRulesManager';
import { SettingsSection } from './settings-shared';

const PRODUCTIVITY_BADGE: Record<ProductivityType, 'default' | 'secondary' | 'destructive'> = {
  productive: 'default',
  neutral: 'secondary',
  unproductive: 'destructive',
};

/** Activity categories: list + CRUD; default (seeded) categories cannot be deleted. */
export function CategoriesManager() {
  const { data, isLoading, error } = useCategories();
  const [expanded, setExpanded] = useState<string | null>(null);
  const [editing, setEditing] = useState<CategoryItem | 'new' | null>(null);
  const [deleting, setDeleting] = useState<CategoryItem | null>(null);
  const invalidate = [qk.settings.categories(), ['reports-categories'], ['reports-act-summary'], ['reports-sites-apps']];
  const remove = useSettingsAction(deleteCategory, invalidate);

  async function confirmDelete() {
    if (!deleting) return;
    try {
      await remove.mutateAsync(deleting.id);
      toast.success(`Deleted ${deleting.name}`);
      setDeleting(null);
    } catch (e) {
      toast.error(settingsErrorMessage(e, 'Could not delete category'));
    }
  }

  return (
    <SettingsSection
      title="Activity categories"
      description="Desktop Agent activity is auto-assigned to a category by its rules (domain > app > title keyword). Rule changes apply to newly synced activity only."
    >
      <div className="space-y-3">
        <div className="flex justify-end">
          <Button type="button" size="sm" onClick={() => setEditing('new')}>
            <Plus className="size-4" aria-hidden /> Add category
          </Button>
        </div>

        {isLoading ? (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : error ? (
          <p className="text-sm text-destructive">{error.message}</p>
        ) : !data?.length ? (
          <p className="text-sm text-muted-foreground">No categories yet.</p>
        ) : (
          <ul className="divide-y rounded-md border">
            {data.map((c) => {
              const open = expanded === c.id;
              return (
                <li key={c.id}>
                  <div className="flex items-center gap-3 px-3 py-2">
                    <button
                      type="button"
                      className="flex flex-1 items-center gap-2 text-left"
                      aria-expanded={open}
                      onClick={() => setExpanded(open ? null : c.id)}
                    >
                      {open ? (
                        <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
                      ) : (
                        <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                      )}
                      <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: c.color }} aria-hidden />
                      <span className="font-medium">{c.name}</span>
                      {c.isDefault ? (
                        <Badge variant="outline" className="gap-1 font-normal">
                          <Lock className="size-3" aria-hidden /> Default
                        </Badge>
                      ) : null}
                      <span className="text-xs text-muted-foreground">
                        {c.rules.length} rule{c.rules.length === 1 ? '' : 's'}
                      </span>
                    </button>
                    <Badge variant={PRODUCTIVITY_BADGE[c.productivityType]} className="font-normal">
                      {PRODUCTIVITY_LABELS[c.productivityType]}
                    </Badge>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      aria-label={`Edit ${c.name}`}
                      onClick={() => setEditing(c)}
                    >
                      <Pencil className="size-4" aria-hidden />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      aria-label={c.isDefault ? `${c.name} is a default category and cannot be deleted` : `Delete ${c.name}`}
                      title={c.isDefault ? 'Default categories cannot be deleted' : undefined}
                      disabled={c.isDefault}
                      onClick={() => setDeleting(c)}
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </Button>
                  </div>
                  {open ? (
                    <div className="border-t bg-muted/30 px-3 py-3 pl-9">
                      <CategoryRulesManager category={c} />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <CategoryDialog
        key={editing === 'new' ? 'new' : (editing?.id ?? 'closed')}
        category={editing}
        onClose={() => setEditing(null)}
        invalidate={invalidate}
      />

      <AlertDialog open={deleting !== null} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Its {deleting?.rules.length ?? 0} rule(s) are deleted too, and past activity in this category becomes
              Uncategorized. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={remove.isPending}
              onClick={(e) => {
                e.preventDefault();
                void confirmDelete();
              }}
            >
              {remove.isPending ? 'Deleting…' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsSection>
  );
}

function CategoryDialog({
  category,
  onClose,
  invalidate,
}: {
  category: CategoryItem | 'new' | null;
  onClose: () => void;
  invalidate: readonly (readonly unknown[])[];
}) {
  const existing = category && category !== 'new' ? category : null;
  const [name, setName] = useState(existing?.name ?? '');
  const [color, setColor] = useState(existing?.color ?? '#3b82f6');
  const [productivityType, setProductivityType] = useState<ProductivityType>(existing?.productivityType ?? 'neutral');
  const create = useSettingsAction(createCategory, invalidate);
  const update = useSettingsAction(
    (vars: Parameters<typeof updateCategory>[1]) => updateCategory(existing?.id ?? '', vars),
    invalidate,
  );
  const pending = create.isPending || update.isPending;
  const nameError = name.trim().length === 0 ? 'Name is required' : name.trim().length > 50 ? 'Max 50 characters' : undefined;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (nameError) return;
    const values = { name: name.trim(), color, productivityType };
    try {
      if (existing) await update.mutateAsync(values);
      else await create.mutateAsync(values);
      toast.success(existing ? 'Category updated' : 'Category created');
      onClose();
    } catch (error) {
      toast.error(settingsErrorMessage(error, 'Could not save category'));
    }
  }

  return (
    <Dialog open={category !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <DialogHeader>
            <DialogTitle>{existing ? 'Edit category' : 'New category'}</DialogTitle>
            <DialogDescription>
              {existing?.isDefault ? 'Default category — can be edited but not deleted.' : 'Group apps and sites for reports.'}
            </DialogDescription>
          </DialogHeader>
          <FormField label="Name" htmlFor="cat-name" error={name ? nameError : undefined}>
            <Input id="cat-name" value={name} maxLength={50} onChange={(e) => setName(e.target.value)} autoFocus />
          </FormField>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Color" htmlFor="cat-color">
              <div className="flex items-center gap-2">
                <input
                  id="cat-color"
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="h-9 w-12 cursor-pointer rounded-md border bg-transparent p-1"
                />
                <span className="font-mono text-xs text-muted-foreground">{color}</span>
              </div>
            </FormField>
            <FormField label="Productivity" htmlFor="cat-productivity">
              <Select value={productivityType} onValueChange={(v) => setProductivityType(v as ProductivityType)}>
                <SelectTrigger id="cat-productivity">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PRODUCTIVITY_VALUES.map((p) => (
                    <SelectItem key={p} value={p}>
                      {PRODUCTIVITY_LABELS[p]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending || Boolean(nameError)}>
              {pending ? 'Saving…' : existing ? 'Save' : 'Create'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

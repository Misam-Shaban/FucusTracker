'use client';

import { ChevronDown } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export type MultiSelectOption = { id: string; label: string; color?: string; muted?: boolean };

/**
 * Checkbox dropdown. Empty selection = "All" (no filter). Used for projects
 * (MultiSelectProjects) and users (MultiSelectUsers).
 */
export function MultiSelectFilter({
  label,
  allLabel,
  options,
  selected,
  onChange,
}: {
  label: string;
  allLabel: string;
  options: MultiSelectOption[];
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const chosen = new Set(selected);
  const first = options.find((o) => chosen.has(o.id));
  const summary =
    selected.length === 0
      ? allLabel
      : selected.length === 1 && first
        ? first.label
        : `${selected.length} ${label.toLowerCase()}`;

  const toggle = (id: string, on: boolean) => {
    const next = new Set(chosen);
    if (on) next.add(id);
    else next.delete(id);
    onChange(options.filter((o) => next.has(o.id)).map((o) => o.id));
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="w-48 justify-between font-normal" aria-label={`${label}: ${summary}`}>
          <span className="truncate">{summary}</span>
          <ChevronDown className="opacity-50" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-64 overflow-y-auto">
        <DropdownMenuLabel>{label}</DropdownMenuLabel>
        <DropdownMenuItem disabled={selected.length === 0} onSelect={() => onChange([])}>
          {allLabel}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {options.length === 0 ? (
          <p className="px-2 py-1.5 text-sm text-muted-foreground">Nothing to choose from.</p>
        ) : (
          options.map((o) => (
            <DropdownMenuCheckboxItem
              key={o.id}
              checked={chosen.has(o.id)}
              onCheckedChange={(on) => toggle(o.id, on === true)}
              onSelect={(e) => e.preventDefault()}
            >
              {o.color ? (
                <span className="mr-2 size-2.5 shrink-0 rounded-full" style={{ backgroundColor: o.color }} aria-hidden />
              ) : null}
              <span className={o.muted ? 'truncate text-muted-foreground' : 'truncate'}>{o.label}</span>
            </DropdownMenuCheckboxItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

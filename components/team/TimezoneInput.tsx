'use client';

import { forwardRef, useMemo, type ComponentPropsWithoutRef } from 'react';

import { Input } from '@/components/ui/input';

/** Free-text IANA timezone with browser-provided suggestions (validated server-side). */
export const TimezoneInput = forwardRef<HTMLInputElement, ComponentPropsWithoutRef<typeof Input>>(
  function TimezoneInput({ id, ...props }, ref) {
    const zones = useMemo(() => {
      try {
        return Intl.supportedValuesOf('timeZone');
      } catch {
        return [] as string[];
      }
    }, []);
    const listId = `${id ?? 'tz'}-options`;
    return (
      <>
        <Input ref={ref} id={id} list={listId} autoComplete="off" {...props} />
        <datalist id={listId}>
          {zones.map((z) => (
            <option key={z} value={z} />
          ))}
        </datalist>
      </>
    );
  },
);

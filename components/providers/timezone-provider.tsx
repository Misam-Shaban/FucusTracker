'use client';

import { createContext, useContext, type ReactNode } from 'react';

import { DEFAULT_TIME_ZONE } from '@/lib/week';

const TimeZoneContext = createContext<string>(DEFAULT_TIME_ZONE);

/** Makes the signed-in user's `users.timezone` available to client components. */
export function TimeZoneProvider({ timeZone, children }: { timeZone: string; children: ReactNode }) {
  return <TimeZoneContext.Provider value={timeZone}>{children}</TimeZoneContext.Provider>;
}

/** The signed-in user's IANA timezone. Use it for every displayed timestamp. */
export function useUserTimeZone(): string {
  return useContext(TimeZoneContext);
}

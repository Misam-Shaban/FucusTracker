'use client';

import { ThemeProvider as NextThemesProvider } from 'next-themes';
import type { ComponentProps } from 'react';

/**
 * Light / Dark / System theme via next-themes. Toggles the `dark` class on <html>
 * (Tailwind `darkMode: ['class']`), persists the choice in localStorage and sets
 * it before first paint through an inline script, so there is no flash.
 */
export function ThemeProvider({ children, ...props }: ComponentProps<typeof NextThemesProvider>) {
  return (
    <NextThemesProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange {...props}>
      {children}
    </NextThemesProvider>
  );
}

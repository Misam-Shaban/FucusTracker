/**
 * Clerk component theme matching the shadcn/ui zinc palette (app/globals.css).
 * The colors reference the theme's CSS variables, so Clerk's sign-in, sign-up,
 * org picker and UserButton follow light/dark mode with the rest of the app.
 * Clerk derives its shades from these with color-mix().
 */
export const clerkAppearance = {
  variables: {
    colorPrimary: 'hsl(var(--primary))',
    colorPrimaryForeground: 'hsl(var(--primary-foreground))',
    colorForeground: 'hsl(var(--foreground))',
    colorMutedForeground: 'hsl(var(--muted-foreground))',
    colorMuted: 'hsl(var(--muted))',
    colorBackground: 'hsl(var(--card))',
    colorInput: 'hsl(var(--background))',
    colorInputForeground: 'hsl(var(--foreground))',
    colorBorder: 'hsl(var(--border))',
    colorRing: 'hsl(var(--ring))',
    colorNeutral: 'hsl(var(--foreground))',
    borderRadius: '0.5rem', // --radius
    fontFamily: 'inherit',
  },
  elements: {
    card: 'shadow-sm border border-border',
    formButtonPrimary: 'shadow-none',
  },
} as const;

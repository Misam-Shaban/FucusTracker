/**
 * Clerk component theme matching the shadcn/ui zinc palette (app/globals.css).
 * Clerk derives shades from these, so they must be concrete colors, not CSS vars.
 */
export const clerkAppearance = {
  variables: {
    colorPrimary: '#18181b', // zinc-900 — --primary
    colorPrimaryForeground: '#fafafa',
    colorForeground: '#09090b', // --foreground
    colorMutedForeground: '#71717a', // --muted-foreground
    colorBackground: '#ffffff',
    colorInput: '#ffffff',
    colorBorder: '#e4e4e7', // --border
    colorNeutral: '#18181b',
    borderRadius: '0.5rem', // --radius
    fontFamily: 'inherit',
  },
  elements: {
    card: 'shadow-sm border border-border',
    formButtonPrimary: 'shadow-none',
  },
} as const;

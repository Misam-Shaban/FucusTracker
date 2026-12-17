'use client';

/** Last resort when the root layout itself fails — must render its own <html>/<body>. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    // Renders outside the theme provider: follow the OS theme via color-scheme.
    <html lang="en" style={{ colorScheme: 'light dark' }}>
      <body style={{ background: 'Canvas', color: 'CanvasText', fontFamily: 'system-ui, sans-serif', display: 'grid', placeItems: 'center', minHeight: '100vh', margin: 0 }}>
        <div style={{ textAlign: 'center' }}>
          <h1 style={{ fontSize: 24, fontWeight: 600 }}>Something went wrong</h1>
          <p style={{ color: 'GrayText' }}>FocusTracker failed to load.</p>
          <button
            type="button"
            onClick={reset}
            style={{ marginTop: 16, padding: '8px 16px', borderRadius: 6, background: 'CanvasText', color: 'Canvas', border: 0, cursor: 'pointer' }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}

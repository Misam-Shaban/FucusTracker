'use client';

import { Copy, Download, Info, Loader2, Terminal } from 'lucide-react';
import { type ComponentType, type KeyboardEvent, type SVGProps, useEffect, useId, useRef, useState } from 'react';
import { toast } from 'sonner';

import { useUserTimeZone } from '@/components/providers/timezone-provider';
import { Button } from '@/components/ui/button';
import { useAgentRelease } from '@/hooks/use-settings';
import { cn } from '@/lib/utils';
import { formatIsoInTZ } from '@/lib/week';

import { SettingsSection } from './settings-shared';

// ─── Brand icons (inline so no icon package is needed) ──────────────────────

type IconProps = SVGProps<SVGSVGElement>;

function WindowsIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden {...props}>
      <path d="M3 5.1 10.4 4v7.1H3V5.1Zm8.4-1.24L21 2.5v8.6h-9.6V3.86ZM3 12.9h7.4V20L3 18.9v-6Zm8.4 0H21v8.6l-9.6-1.36V12.9Z" />
    </svg>
  );
}

function UbuntuIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden {...props}>
      <circle cx="12" cy="12" r="6.2" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="20" cy="12" r="2.6" fill="currentColor" />
      <circle cx="8" cy="18.93" r="2.6" fill="currentColor" />
      <circle cx="8" cy="5.07" r="2.6" fill="currentColor" />
    </svg>
  );
}

function AppleIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden {...props}>
      <path d="M16.6 1.5c.1 1.13-.33 2.25-1 3.05-.7.82-1.8 1.46-2.9 1.37-.14-1.1.4-2.24 1.06-2.96.73-.8 1.95-1.4 2.84-1.46ZM20.4 17.3c-.5 1.15-.75 1.66-1.4 2.68-.9 1.42-2.17 3.18-3.75 3.2-1.4.01-1.76-.91-3.66-.9-1.9.01-2.3.92-3.7.9-1.57-.01-2.78-1.6-3.68-3.02-2.52-3.97-2.78-8.63-1.23-11.1 1.1-1.76 2.85-2.8 4.5-2.8 1.67 0 2.73.92 4.12.92 1.35 0 2.17-.92 4.11-.92 1.47 0 3.03.8 4.13 2.18-3.63 1.99-3.04 7.17.54 8.86Z" />
    </svg>
  );
}

// ─── Platform configuration ─────────────────────────────────────────────────

type PlatformId = 'windows' | 'ubuntu' | 'macos';
type PlatformStatus = 'available' | 'planned';

type PlatformConfig = {
  name: string;
  status: PlatformStatus;
  icon: ComponentType<IconProps>;
  /** Classes for the square container around the icon in the panel heading. */
  iconContainerClass: string;
  heading: string;
  description?: string;
  steps: string[];
  /** Shell install command; null hides it (or shows a placeholder while planned). */
  command: string | null;
  /** Shown in the command box while there is no command. */
  commandPlaceholder?: string;
  /** Download source. Windows uses the authenticated /api/agent/download fetch flow. */
  downloadUrl: string | null;
  downloadLabel: string;
  /** Static release metadata; null means "use the live release info" (Windows) or unknown. */
  version: string | null;
  fileSize: string | null;
  releaseDate: string | null;
};

/**
 * Enable a future Linux/macOS release by setting `status: 'available'` and
 * filling `command` / `downloadUrl` / release metadata — the UI adapts.
 */
const PLATFORMS: Record<PlatformId, PlatformConfig> = {
  windows: {
    name: 'Windows',
    status: 'available',
    icon: WindowsIcon,
    iconContainerClass: 'bg-sky-600 text-white',
    heading: 'Windows Installation',
    steps: [
      'Download the Windows Agent and unzip it.',
      'Run Install.bat.',
      'Click Login in the system tray and approve the device in your browser.',
    ],
    command: null,
    downloadUrl: '/api/agent/download',
    downloadLabel: 'Download Windows Agent',
    version: null,
    fileSize: null,
    releaseDate: null,
  },
  ubuntu: {
    name: 'Ubuntu',
    status: 'planned',
    icon: UbuntuIcon,
    iconContainerClass: 'bg-orange-600 text-white',
    heading: 'Ubuntu Installation (Planned)',
    description: 'The Ubuntu package is under development and will be available in a future release.',
    steps: [
      'Open a terminal on your Ubuntu system.',
      'Run the installation command below.',
      'Open FocusTracker and sign in using your browser.',
    ],
    command: null,
    commandPlaceholder: 'Installation command will appear here',
    downloadUrl: null,
    downloadLabel: 'Download Ubuntu Agent',
    version: null,
    fileSize: null,
    releaseDate: null,
  },
  macos: {
    name: 'macOS',
    status: 'planned',
    icon: AppleIcon,
    iconContainerClass: 'bg-foreground text-background',
    heading: 'macOS Installation (Planned)',
    description: 'The macOS package is under development and will be available in a future release.',
    steps: [
      'Open Terminal on your Mac.',
      'Run the installation command below.',
      'Open FocusTracker and sign in using your browser.',
    ],
    command: null,
    commandPlaceholder: 'Installation command will appear here',
    downloadUrl: null,
    downloadLabel: 'Download macOS Agent',
    version: null,
    fileSize: null,
    releaseDate: null,
  },
};

const PLATFORM_ORDER: PlatformId[] = ['windows', 'ubuntu', 'macos'];
const FALLBACK_WINDOWS_VERSION = '1.2.0';

/** Best guess of the visitor's OS; client only. */
function detectPlatform(): PlatformId {
  const ua = `${navigator.userAgent} ${navigator.platform}`.toLowerCase();
  if (/ubuntu|linux/.test(ua) && !/android/.test(ua)) return 'ubuntu';
  if (/mac/.test(ua) && !/iphone|ipad|ipod/.test(ua)) return 'macos';
  return 'windows';
}

// ─── Small pieces ───────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: PlatformStatus }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium leading-none',
        status === 'available'
          ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400'
          : 'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-400',
      )}
    >
      {status === 'available' ? 'Available' : 'Planned'}
    </span>
  );
}

function Steps({ steps }: { steps: string[] }) {
  return (
    <ol className="space-y-3">
      {steps.map((step, i) => (
        <li key={step} className="flex items-start gap-3 text-sm">
          <span
            className="flex size-6 shrink-0 items-center justify-center rounded-full border bg-muted text-xs font-medium text-foreground"
            aria-hidden
          >
            {i + 1}
          </span>
          <span className="pt-0.5 text-muted-foreground">
            <span className="sr-only">Step {i + 1}: </span>
            {step}
          </span>
        </li>
      ))}
    </ol>
  );
}

function CommandBox({ platform }: { platform: PlatformConfig }) {
  const planned = platform.status === 'planned' || !platform.command;

  async function onCopy() {
    if (planned || !platform.command) return;
    try {
      await navigator.clipboard.writeText(platform.command);
      toast.success('Command copied');
    } catch {
      toast.error('Could not copy the command');
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Terminal className="size-3.5" aria-hidden />
          Install command
        </span>
        {planned ? (
          <span className="rounded-full border bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
            Coming soon — example only
          </span>
        ) : null}
      </div>
      <div className="flex items-center gap-2 rounded-lg border bg-muted/50 py-2 pl-3 pr-1.5 font-mono text-sm">
        <span className="select-none text-muted-foreground" aria-hidden>
          $
        </span>
        <code className={cn('min-w-0 flex-1 truncate', planned && 'italic text-muted-foreground')}>
          {platform.command ?? platform.commandPlaceholder}
        </code>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8 shrink-0"
          onClick={onCopy}
          disabled={planned}
          aria-label={planned ? 'Copy command (not available yet)' : 'Copy command'}
        >
          <Copy className="size-4" aria-hidden />
        </Button>
      </div>
    </div>
  );
}

// ─── Main component ─────────────────────────────────────────────────────────

/** Install section of Settings → Desktop Agent, with per-platform tabs. */
export function AgentInstallInstructions() {
  const timeZone = useUserTimeZone();
  const { data: release, isLoading, isError } = useAgentRelease();
  const [busy, setBusy] = useState(false);
  // Fixed default for SSR / first render; the real OS is detected after mount.
  const [selected, setSelected] = useState<PlatformId>('windows');
  const tabRefs = useRef<Record<PlatformId, HTMLButtonElement | null>>({ windows: null, ubuntu: null, macos: null });
  const baseId = useId();

  useEffect(() => {
    setSelected(detectPlatform());
  }, []);

  // Fetch first so an error shows as a toast, not a broken download.
  async function onDownload() {
    setBusy(true);
    try {
      const res = await fetch('/api/agent/download');
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        toast.error(body?.error ?? `Download failed (${res.status})`);
        return;
      }
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = 'FocusTrackerAgent.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Download failed. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  function onTabKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    const idx = PLATFORM_ORDER.indexOf(selected);
    let next: number | null = null;
    if (e.key === 'ArrowRight') next = (idx + 1) % PLATFORM_ORDER.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + PLATFORM_ORDER.length) % PLATFORM_ORDER.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = PLATFORM_ORDER.length - 1;
    if (next === null) return;
    e.preventDefault();
    const id = PLATFORM_ORDER[next];
    if (!id) return;
    setSelected(id);
    tabRefs.current[id]?.focus();
  }

  const windowsVersion = (release?.version ?? FALLBACK_WINDOWS_VERSION).replace(/^v/i, '');

  const windowsReleaseText = isLoading
    ? 'Checking for the latest version…'
    : isError
      ? 'Could not load version info'
      : release
        ? `Version ${release.version} · ${Math.max(1, Math.round(release.size / 1_000_000))} MB · Updated ${formatIsoInTZ(release.uploadedAt, timeZone, 'MMM d, yyyy')}`
        : 'Not yet available';

  const platform = PLATFORMS[selected];
  const isWindows = selected === 'windows';
  const available = platform.status === 'available';
  const PanelIcon = platform.icon;

  const staticReleaseText = [
    platform.version && `Version ${platform.version}`,
    platform.fileSize,
    platform.releaseDate && `Released ${platform.releaseDate}`,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <SettingsSection
      title="Install FocusTracker Desktop Agent"
      description="The agent records active app / site (domain only) and optional screenshots, then syncs to FocusTracker."
    >
      <div className="space-y-6">
        <div role="tablist" aria-label="Operating system" className="grid grid-cols-3 gap-1 rounded-lg border bg-muted/40 p-1">
          {PLATFORM_ORDER.map((id) => {
            const p = PLATFORMS[id];
            const Icon = p.icon;
            const isSelected = id === selected;
            return (
              <button
                key={id}
                ref={(el) => {
                  tabRefs.current[id] = el;
                }}
                type="button"
                role="tab"
                id={`${baseId}-tab-${id}`}
                aria-selected={isSelected}
                aria-controls={`${baseId}-panel`}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => setSelected(id)}
                onKeyDown={onTabKeyDown}
                className={cn(
                  'flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-md border px-2 py-2 text-sm font-medium transition-colors sm:flex-row sm:gap-2',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
                  isSelected
                    ? 'border-border bg-background text-foreground shadow-sm'
                    : 'border-transparent text-muted-foreground hover:bg-background/60 hover:text-foreground',
                )}
              >
                <span className="flex items-center gap-1.5">
                  <Icon className="size-4 shrink-0" />
                  <span className="truncate">{p.name}</span>
                </span>
                <StatusBadge status={p.status} />
              </button>
            );
          })}
        </div>

        <div
          role="tabpanel"
          id={`${baseId}-panel`}
          aria-labelledby={`${baseId}-tab-${selected}`}
          className="space-y-5"
        >
          <div className="flex items-start gap-3">
            <span
              className={cn('flex size-10 shrink-0 items-center justify-center rounded-lg', platform.iconContainerClass)}
              aria-hidden
            >
              <PanelIcon className="size-5" />
            </span>
            <div className="min-w-0 space-y-1">
              <h3 className="text-base font-semibold leading-tight">{platform.heading}</h3>
              {platform.description ? <p className="text-sm text-muted-foreground">{platform.description}</p> : null}
            </div>
          </div>

          <Steps steps={platform.steps} />

          {!isWindows ? <CommandBox platform={platform} /> : null}

          <div className="space-y-2">
            {isWindows ? (
              <Button type="button" onClick={onDownload} disabled={busy || isLoading || release === null}>
                {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Download aria-hidden />}
                {busy ? 'Preparing download…' : platform.downloadLabel}
              </Button>
            ) : available && platform.downloadUrl ? (
              <Button asChild>
                <a href={platform.downloadUrl} download>
                  <Download aria-hidden />
                  {platform.downloadLabel}
                </a>
              </Button>
            ) : (
              <Button type="button" variant="secondary" disabled aria-disabled>
                <Download aria-hidden />
                {platform.downloadLabel}
              </Button>
            )}
            {isWindows ? (
              <p className="text-xs text-muted-foreground">{windowsReleaseText}</p>
            ) : staticReleaseText ? (
              <p className="text-xs text-muted-foreground">{staticReleaseText}</p>
            ) : null}
          </div>
        </div>

        <div className="flex items-start gap-3 rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            Windows v{windowsVersion} is available now. Linux (Ubuntu) and macOS packages are pending and will be released
            in a future update.
          </p>
        </div>
      </div>
    </SettingsSection>
  );
}

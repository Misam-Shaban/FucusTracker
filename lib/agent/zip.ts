import { ZipArchive } from 'archiver';

import { INSTALL_BAT, README_TXT, UNINSTALL_BAT } from '@/lib/agent/templates';

export const AGENT_EXE_NAME = 'FocusTrackerAgent.exe';

export type AgentZipInput = { exe: Buffer; apiUrl: string; apiKey: string; version: string };

/** Build the pre-configured Desktop Agent ZIP in memory. */
export async function buildAgentZip({ exe, apiUrl, apiKey, version }: AgentZipInput): Promise<Buffer> {
  const config = {
    api_url: apiUrl,
    api_key: apiKey,
    screenshot_enabled: true,
    screenshot_interval_minutes: 10,
  };
  const withVersion = (template: string) => template.replaceAll('__VERSION__', version);

  const archive = new ZipArchive();
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    archive.on('data', (chunk: Buffer) => chunks.push(chunk));
    archive.on('end', () => resolve(Buffer.concat(chunks)));
    archive.on('error', reject);
    archive.on('warning', reject);
  });
  // PyInstaller exes are already compressed; deflating again only costs time.
  archive.append(exe, { name: AGENT_EXE_NAME, store: true });
  archive.append(`${JSON.stringify(config, null, 2)}\n`, { name: 'config.json' });
  archive.append(withVersion(INSTALL_BAT), { name: 'Install.bat' });
  archive.append(withVersion(UNINSTALL_BAT), { name: 'Uninstall.bat' });
  archive.append(withVersion(README_TXT), { name: 'README.txt' });
  const [zip] = await Promise.all([done, archive.finalize()]);
  return zip;
}

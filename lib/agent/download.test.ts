import { readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { INSTALL_BAT, README_TXT, UNINSTALL_BAT } from '@/lib/agent/templates';
import { buildAgentZip } from '@/lib/agent/zip';

const mocks = vi.hoisted(() => ({
  downloadAgentRelease: vi.fn(),
}));

vi.mock('@/lib/storage', () => ({ downloadAgentRelease: mocks.downloadAgentRelease }));

import { AgentReleaseMissingError, createAgentDownload, getAgentRelease } from '@/lib/agent/download';

/** Minimal ZIP reader (central directory), so the test doesn't trust archiver to check itself. */
function readZip(zip: Buffer): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  const eocd = zip.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  expect(eocd).toBeGreaterThan(0);
  let at = zip.readUInt32LE(eocd + 16);
  for (let i = zip.readUInt16LE(eocd + 10); i > 0; i--) {
    const method = zip.readUInt16LE(at + 10);
    const size = zip.readUInt32LE(at + 20);
    const nameLength = zip.readUInt16LE(at + 28);
    const local = zip.readUInt32LE(at + 42);
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const data = zip.subarray(start, start + size);
    files.set(zip.toString('utf8', at + 46, at + 46 + nameLength), method === 0 ? data : inflateRawSync(data));
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  return files;
}

const FILES = ['FocusTrackerAgent.exe', 'Install.bat', 'README.txt', 'Uninstall.bat', 'config.json'];
const exe = Buffer.from('MZ fake exe');
const metadata = { version: '1.2.3', size: 20_000_000, uploadedAt: '2026-12-15T00:00:00Z' };

function publish(files: Record<string, Buffer>) {
  mocks.downloadAgentRelease.mockImplementation(async (path: string) => files[path] ?? null);
}

beforeEach(() => {
  publish({
    'FocusTrackerAgent.exe': exe,
    'metadata.json': Buffer.from(JSON.stringify(metadata)),
  });
});

describe('templates', () => {
  it.each([
    ['Install.bat', INSTALL_BAT],
    ['Uninstall.bat', UNINSTALL_BAT],
    ['README.txt', README_TXT],
  ])('%s matches distribution/agent', (name, inlined) => {
    expect(inlined).toBe(readFileSync(`distribution/agent/${name}.template`, 'utf8'));
  });
});

describe('buildAgentZip', () => {
  it('returns a ZIP with the five expected files', async () => {
    const zip = await buildAgentZip({ exe, apiUrl: 'https://ft.example', version: '1.2.3' });
    const files = readZip(zip);
    expect([...files.keys()].sort()).toEqual(FILES);
    expect(files.get('FocusTrackerAgent.exe')).toEqual(exe);
    expect(JSON.parse(files.get('config.json')!.toString())).toEqual({
      api_url: 'https://ft.example',
      screenshot_enabled: true,
      screenshot_interval_minutes: 10,
    });
    expect(files.get('Install.bat')!.toString()).toContain('version 1.2.3)\r\n');
    for (const content of files.values()) expect(content.includes('__VERSION__')).toBe(false);
  });
});

describe('createAgentDownload', () => {
  it('builds a ZIP without credentials', async () => {
    const files = readZip(await createAgentDownload('https://ft.example'));
    expect([...files.keys()].sort()).toEqual(FILES);
    expect(JSON.parse(files.get('config.json')!.toString())).not.toHaveProperty('api_key');
  });

  it('still works when the release metadata is missing', async () => {
    publish({ 'FocusTrackerAgent.exe': exe });
    const files = readZip(await createAgentDownload('https://ft.example'));
    expect(files.get('README.txt')!.toString()).toContain('(version unknown)');
  });

  it('fails when the exe is missing', async () => {
    publish({});
    await expect(createAgentDownload('https://ft.example')).rejects.toBeInstanceOf(AgentReleaseMissingError);
  });
});

describe('getAgentRelease', () => {
  it('returns metadata, or null when missing', async () => {
    expect(await getAgentRelease()).toEqual(metadata);
    publish({});
    expect(await getAgentRelease()).toBeNull();
  });
  it('rejects a version that is unsafe in a .bat file', async () => {
    publish({ 'metadata.json': Buffer.from(JSON.stringify({ ...metadata, version: '1 & calc' })) });
    await expect(getAgentRelease()).rejects.toThrow('metadata.json is invalid');
  });
});

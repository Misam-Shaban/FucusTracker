import fs from 'node:fs';
import path from 'node:path';

import dotenv from 'dotenv';

dotenv.config({ path: '.env.local', quiet: true });

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set (expected in .env.local)`);
  return value;
}

/** Git-ignored folder for saved sessions and per-run state. */
export const AUTH_DIR = path.join(process.cwd(), 'e2e', '.auth');

export const storageStatePath = (role: string) => path.join(AUTH_DIR, `${role}.json`);

const STATE_FILE = path.join(AUTH_DIR, 'state.json');

/** Written by global setup, read by tests (IDs + the per-run password). */
export type E2EState = {
  orgId: string;
  password: string;
  users: Record<'admin' | 'manager' | 'employee', { id: string; email: string }>;
  projects: { active: string; archived: string };
};

export function writeState(state: E2EState): void {
  fs.mkdirSync(AUTH_DIR, { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), { mode: 0o600 });
}

let cached: E2EState | null = null;
export function readState(): E2EState {
  cached ??= JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) as E2EState;
  return cached;
}

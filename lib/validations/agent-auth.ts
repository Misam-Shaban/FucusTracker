import { z } from 'zod';

/** Desktop Agent device login payloads. */

/** The agent sends null for values it can't determine. */
const label = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || undefined);

export const startDeviceAuthSchema = z.object({ deviceName: label(100), osInfo: label(200) });
export type StartDeviceAuthInput = z.output<typeof startDeviceAuthSchema>;

export const deviceCodeSchema = z.string().regex(/^[0-9a-f]{64}$/, 'Invalid device code');

export const approveDeviceAuthSchema = z.object({ userCode: z.string().max(20) });

export const refreshDeviceAuthSchema = z.object({ refreshToken: z.string().min(1).max(200) });

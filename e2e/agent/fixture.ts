/**
 * DB fixture for the Agent API curl tests (e2e/agent/agent-api.sh).
 * Run with `pnpm exec tsx e2e/agent/fixture.ts <command> [args]`.
 *
 * Works on the e2e employee from e2e/.auth/state.json (written by Playwright
 * global setup). Devices it creates are tagged device_name = 'e2e-curl'.
 *
 *   create-device              → pairs an agent_devices row, prints its Bearer access token
 *   revoke-devices             → revokes every e2e-curl device
 *   screenshots <on|off>       → sets org screenshot_enabled, prints the previous value
 *   count <sampleAt ISO>       → number of employee samples at that minute
 *   category <sampleAt ISO>    → category name of that sample ('' if none)
 *   cleanup                    → deletes e2e-curl devices and the employee's samples/screenshot rows
 */
import dotenv from 'dotenv';
import postgres from 'postgres';

import { mintDeviceTokens } from '../../lib/agent/device-tokens';
import { readState } from '../support/env';

dotenv.config({ path: '.env.local', quiet: true });

const DEVICE = 'e2e-curl';

async function main() {
  const [cmd, arg] = process.argv.slice(2);
  const state = readState();
  const userId = state.users.employee.id;
  const sql = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1, onnotice: () => {} });
  try {
    switch (cmd) {
      case 'create-device': {
        const { tokens, columns: c } = mintDeviceTokens(new Date());
        await sql`insert into agent_devices (organization_id, user_id, device_name, os_info, access_token_hash,
                    refresh_token_hash, access_expires_at, refresh_expires_at)
                  values (${state.orgId}, ${userId}, ${DEVICE}, 'curl', ${c.accessTokenHash},
                    ${c.refreshTokenHash}, ${c.accessExpiresAt}, ${c.refreshExpiresAt})`;
        console.log(tokens.accessToken);
        break;
      }
      case 'revoke-devices':
        await sql`update agent_devices set revoked_at = now()
                  where user_id = ${userId} and device_name = ${DEVICE} and revoked_at is null`;
        break;
      case 'screenshots': {
        const [o] = await sql<{ v: boolean }[]>`select screenshot_enabled as v from organizations where id = ${state.orgId}`;
        await sql`update organizations set screenshot_enabled = ${arg === 'on'} where id = ${state.orgId}`;
        console.log(o!.v ? 'on' : 'off');
        break;
      }
      case 'count': {
        const [r] = await sql<{ n: number }[]>`select count(*)::int as n from activity_samples
                                             where user_id = ${userId} and sample_at = ${new Date(arg!)}`;
        console.log(r!.n);
        break;
      }
      case 'category': {
        const [r] = await sql<{ name: string | null }[]>`
          select c.name from activity_samples s left join activity_categories c on c.id = s.category_id
          where s.user_id = ${userId} and s.sample_at = ${new Date(arg!)}`;
        console.log(r?.name ?? '');
        break;
      }
      case 'cleanup':
        await sql`delete from screenshots where user_id = ${userId}`;
        await sql`delete from activity_samples where user_id = ${userId}`;
        await sql`delete from agent_devices where user_id = ${userId} and device_name = ${DEVICE}`;
        break;
      default:
        throw new Error(`Unknown command: ${cmd}`);
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

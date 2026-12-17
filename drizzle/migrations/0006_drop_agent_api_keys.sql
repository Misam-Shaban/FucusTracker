-- Legacy Desktop Agent API keys are gone; agents authenticate via device login (agent_devices).
-- No CASCADE: nothing references this table, so fail loudly if that ever changes.
-- audit_logs/notifications CHECK values agent_api_key / agent_key_generated are kept for historical rows.
DROP TABLE "agent_api_keys";

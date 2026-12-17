#!/usr/bin/env bash
# Desktop Agent API tests (curl) — test-cases.csv AG-01 … AG-09, following
# TESTING-GUIDE.md §6. AG-10 needs a signed-in browser session, so it lives in
# e2e/agent.spec.ts (Playwright).
#
# Needs: a running server at $BASE (default http://localhost:3000), curl, jq,
# python3, and e2e/.auth/state.json from a Playwright run (the e2e employee).
# Usage:  bash e2e/agent/agent-api.sh
set -uo pipefail

BASE="${BASE:-http://localhost:3000}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
TMP="$(mktemp -d)"
FIX=(pnpm --silent --dir "$ROOT" exec tsx e2e/agent/fixture.ts)
PASS=0
FAIL=0

fixture() { "${FIX[@]}" "$@"; }

check() { # check ID "description" expected actual
  if [[ "$3" == "$4" ]]; then
    PASS=$((PASS + 1)); printf '  ✓ %-6s %s\n' "$1" "$2"
  else
    FAIL=$((FAIL + 1)); printf '  ✘ %-6s %s (expected %s, got %s)\n' "$1" "$2" "$3" "$4"
  fi
}

# http METHOD PATH [curl args...] → sets $STATUS and $BODY
http() {
  local method=$1 path=$2; shift 2
  STATUS=$(curl -s -o "$TMP/body" -w '%{http_code}' -X "$method" "$BASE$path" "$@")
  BODY=$(cat "$TMP/body")
}
json() { jq -r "$1" <<<"$BODY" 2>/dev/null; }

minute() { date -u -d "$1" +%Y-%m-%dT%H:%M:00Z; }

SCREENSHOTS_BEFORE=""
cleanup() {
  [[ -n "$SCREENSHOTS_BEFORE" ]] && fixture screenshots "$SCREENSHOTS_BEFORE" >/dev/null
  fixture cleanup
  rm -rf "$TMP"
}
trap cleanup EXIT

echo "Agent API tests against $BASE"
fixture cleanup
TOKEN=$(fixture create-device) # Bearer access token, as issued by browser device login
SCREENSHOTS_BEFORE=$(fixture screenshots on) # AG-07 needs screenshots enabled; restored on exit
H=(-H "Authorization: Bearer $TOKEN")
JSONH=(-H "Content-Type: application/json")

# AG-01 — config with a valid device token
http GET /api/agent/config "${H[@]}"
check AG-01 "config with valid Bearer token → 200" 200 "$STATUS"
check AG-01 "config has screenshot settings, patterns, projects" true \
  "$(json 'has("screenshotEnabled") and has("screenshotIntervalMinutes") and (.sensitivePatterns|type=="array") and (.projectsAndKeywords|type=="array")')"

# AG-02 — missing / invalid token (legacy X-Agent-Key is no longer accepted)
http GET /api/agent/config
check AG-02 "config without token → 401" 401 "$STATUS"
http GET /api/agent/config -H "Authorization: Bearer ftat_invalid"
check AG-02 "config with invalid token → 401" 401 "$STATUS"
http POST /api/agent/sync "${JSONH[@]}" -d '{"samples":[]}'
check AG-02 "sync without token → 401" 401 "$STATUS"
http GET /api/agent/config -H "X-Agent-Key: ftak_legacy"
check AG-02 "legacy X-Agent-Key header → 401" 401 "$STATUS"

# AG-03 — sync 2 valid samples
NOW=$(minute "-2 minutes"); PREV=$(minute "-3 minutes")
SYNC=$(cat <<JSON
{"samples":[
  {"sampleAt":"$PREV","activeApp":"Code.exe","activeWindowTitle":"index.ts","isIdle":false,"idleSeconds":0},
  {"sampleAt":"$NOW","activeApp":"chrome.exe","activeWindowTitle":"GitHub","activeDomain":"github.com","isIdle":false,"idleSeconds":5}
]}
JSON
)
http POST /api/agent/sync "${H[@]}" "${JSONH[@]}" -d "$SYNC"
check AG-03 "sync 2 samples → 200" 200 "$STATUS"
check AG-03 "accepted = 2" 2 "$(json .accepted)"
check AG-03 "sample stored" 1 "$(fixture count "$PREV")"
echo "         (categories by rules: Code.exe → '$(fixture category "$PREV")', github.com → '$(fixture category "$NOW")')"

# AG-04 — same sampleAt again → upsert
http POST /api/agent/sync "${H[@]}" "${JSONH[@]}" -d "$SYNC"
check AG-04 "re-sync same minutes → 200" 200 "$STATUS"
check AG-04 "no duplicate row for $PREV" 1 "$(fixture count "$PREV")"
check AG-04 "no duplicate row for $NOW" 1 "$(fixture count "$NOW")"

# AG-05 — invalid payloads
T=$(minute "-10 minutes")
http POST /api/agent/sync "${H[@]}" "${JSONH[@]}" \
  -d "{\"samples\":[{\"sampleAt\":\"$T\",\"activeApp\":\"Code.exe\",\"activeWindowTitle\":\"x\",\"isIdle\":false,\"idleSeconds\":120}]}"
check AG-05 "idleSeconds 120 → 400" 400 "$STATUS"
http POST /api/agent/sync "${H[@]}" "${JSONH[@]}" \
  -d "{\"samples\":[{\"sampleAt\":\"$T\",\"activeApp\":\"\",\"activeWindowTitle\":\"x\",\"isIdle\":false,\"idleSeconds\":0}]}"
check AG-05 "empty activeApp → 400" 400 "$STATUS"
http POST /api/agent/sync "${H[@]}" "${JSONH[@]}" -d '{bad'
check AG-05 "malformed JSON → 400" 400 "$STATUS"

# AG-06 — 101 samples
python3 - "$TMP/big.json" <<'PY'
import json, sys, datetime
base = datetime.datetime.now(datetime.timezone.utc).replace(second=0, microsecond=0) - datetime.timedelta(hours=3)
samples = [{"sampleAt": (base + datetime.timedelta(minutes=i)).strftime("%Y-%m-%dT%H:%M:00Z"),
            "activeApp": "a", "activeWindowTitle": "t", "isIdle": False, "idleSeconds": 0} for i in range(101)]
json.dump({"samples": samples}, open(sys.argv[1], "w"))
PY
http POST /api/agent/sync "${H[@]}" "${JSONH[@]}" --data @"$TMP/big.json"
check AG-06 "101 samples → 400" 400 "$STATUS"

# AG-07 — screenshot > 500KB with a valid sample: screenshot rejected, sample accepted.
# (a) just over the limit (515 KB) and (b) well over it (1 MB).
for size in 515000 1048576; do
  S=$(minute "-5 minutes")
  python3 - "$TMP/shot.json" "$size" "$S" <<'PY'
import base64, json, os, sys
path, size, at = sys.argv[1], int(sys.argv[2]), sys.argv[3]
jpeg = b"\xff\xd8\xff\xe0" + os.urandom(size - 4)
json.dump({"samples": [{"sampleAt": at, "activeApp": "Code.exe", "activeWindowTitle": "big", "isIdle": False, "idleSeconds": 0}],
           "screenshots": [{"capturedAt": at, "base64": base64.b64encode(jpeg).decode(), "width": 1920, "height": 1080}]},
          open(path, "w"))
PY
  http POST /api/agent/sync "${H[@]}" "${JSONH[@]}" --data @"$TMP/shot.json"
  label="$((size / 1024))KB screenshot"
  check AG-07 "$label + sample → 200" 200 "$STATUS"
  check AG-07 "$label: sample accepted" 1 "$(json .samples.accepted)"
  check AG-07 "$label: screenshot rejected" 1 "$(json .screenshots.rejected)"
done

# AG-09 — admin disables screenshots → config says so
fixture screenshots off >/dev/null
http GET /api/agent/config "${H[@]}"
check AG-09 "screenshots off → screenshotEnabled false" false "$(json .screenshotEnabled)"

# AG-08 — revoked device
fixture revoke-devices
http GET /api/agent/config "${H[@]}"
check AG-08 "revoked device → 401" 401 "$STATUS"
check AG-08 "error says 'Unauthorized'" "Unauthorized" "$(json .error)"

echo
echo "Agent API: $PASS passed, $FAIL failed"
[[ $FAIL -eq 0 ]]

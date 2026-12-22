---
name: freellmapi-operator
description: Operate the existing FreeLLMAPI gateway, accept provider routes and Google project identity safely, and coordinate worker windows without exposing credentials or generating traffic for statistics.
---

# FreeLLMAPI operator

Use for gateway/provider acceptance, including Google Developer API. User-facing reports are Russian.
Installation belongs to the host; this procedure does not authorize service, key, permission or worker changes.

## 1. Identify the target and window

- Read the task's project, owner and required delivery; follow `dev-session`. Do not take another agent's task.
- Identify the actual host, installed gateway revision/container and worker revision from live read-only interfaces.
  A source checkout, client hostname or old snapshot does not identify the installed target.
- The gateway is the owner's service at `master@home-server`, `~/services/freellmapi`, loopback port 3001.
  Forward with `ssh -N -L 3001:127.0.0.1:3001 master@home-server`; open `http://127.0.0.1:3001`.
  Current deployment details belong in [infra state](../../../docs/state/infra.md), not a second version pin here.
- Check `/api/ping` and permitted read-only service status. Keep loopback exposure, persistent storage,
  restricted install-directory/secret permissions and restart policy. Do not repair/rebuild the owner's service.
- Read live worker pause, active attempts, queue and the coordinator's current window. Preserve active work,
  manual pins, generations and dependencies. Paused is not permission to probe. Change configuration only
  between attempts in a specifically authorized window; record and preserve the original pause state.
- If a read is denied, use the authorized operator interface or report the gap. Do not change rights to inspect it.

## 2. Credentials and routes

- The owner enters provider credentials in **Keys**, never chat, argv, logs, screenshots or task attachments.
  Inspect only supported masked metadata. A browser account switch does not rotate the gateway service key.
- **Profiles** holds a separate least-privilege worker inference profile (`sk-cp`), not the owner's admin/unified key.
  Deliver config/env only to the intended executor. Do not duplicate the secret in config and environment (#949).
- Inventory all available providers, explicit models and profiles through read-only gateway interfaces.
  Do not equate the `ocworker-free` route or Groq with the whole gateway. Record each route's actual upstream,
  account/pool binding, eligibility and limits separately; a catalogue entry is not successful inference or budget.
- Slot acceptance (#939) and any activation require their own completed checks/authorization. Provider acceptance
  does not connect Google to the worker or approve shared queue admission.

## 3. Google project acceptance

Read current official [rate limits](https://aistudio.google.com/docs/rate-limits),
[verification](https://aistudio.google.com/docs/verification), [pricing](https://aistudio.google.com/docs/pricing)
and [function calling](https://aistudio.google.com/docs/function-calling) before a new acceptance.

1. In [Projects](https://aistudio.google.com/projects), identify the owner's selected Google account and exact
   API project. Confirm **Free tier**, project/model eligibility and any required verification. AI Studio/AI PRO
   interactive access is not Developer API eligibility. Owner performs device verification and secret entry;
   never add billing, create keys or change IAM without explicit scope.
2. Safely correlate the current gateway key record with that exact project using the owner's supported masked
   key metadata and project UI. Record a nonsecret key-record handle and project binding in task evidence,
   not personal project IDs in this skill. If the binding cannot be established, stop before generation.
3. Read the selected project's [Usage](https://aistudio.google.com/usage) and active model limits. Record RPM,
   input TPM, RPD and other applicable windows with their source. Limits are project-wide, not per key;
   model-specific limits and other consumers matter. Delayed peaks/usage charts are not current remaining.
   Unknown remaining stays unknown; a successful request is not a trusted quota observation.
4. Check the existing route without credentials: DNS, TCP to proxy, CONNECT, verified TLS and HTTP separately.
   Preserve required proxy/Xray policy. Do not disable certificate checks or switch to a direct route/fallback.
   Distinguish DNS failure, proxy rejection and upstream HTTP from local header/body deadlines.
5. Before generation, coordinate the exact project/model/route, window, single-use budget and executor with
   the active session/root. Existing acceptance consumes its budget even on failure. Documentation changes
   and a new session do not renew it. For the new-project tool-call failure, only #1130 with separately agreed
   admission may retry. The #1070 smoke is a different budget and does not authorize a Google retry.
6. Only when specifically admitted: one text request and one custom `noop` request, each recorded as a durable
   single-use intent before sending; no retries, redirects, fallback, paid route or worker connection. Use the
   installed gateway's reviewed transport/proxy interface; do not copy old scripts containing key IDs/project
   checks or decrypt keys into a local file. Verify the current interface and ensure it cannot retry internally.
   Pin model, output cap and header/body deadlines to the admitted plan. Exhausted/uncertain intent means hold.
7. Use a harmless synthetic prompt and one custom function declaration `noop(value: string)` with an expected
   value; require that function via the provider's supported tool configuration. Accept only the expected
   structured `functionCall` and arguments. Do not execute it or issue a second turn returning a function result.
   Built-in tools, normal visible text and old-project function calls do not prove this acceptance.
8. Record HTTP/provider reason, elapsed headers/total time, finish reason, visible-text presence, exact function
   result validity and reported usage or unknown. Distinguish 403 verification, 429 quota, 503 upstream overload,
   local deadline and HTTP-success empty output. A 503 without usage has unknown spend and failed tool acceptance;
   do not retry automatically or transfer old-project success after rotation.
9. Attach sanitized evidence and verify its downloaded checksums. Never retain real prompts/responses or keys;
   a synthetic acceptance response is scoped evidence. Separate reported upstream tokens, unknown spend and
   remaining quota. Return the agreed window and verify unchanged profiles, queue/pause and zero worker connection.

## 4. Passive usage and trusted quota

For the installed worker's authoritative contract and commands use
[trusted quota](https://github.com/Jason1258t/opencode-worker/blob/main/docs/trusted-quota.md).
Source, installed revision, enabled state and live evidence are separate checks.

- Observe ordinary controller/OpenCode exchanges at physical transport boundaries, including retries, errors,
  first event/visible text, completion and actual routed upstream. Never generate traffic just for statistics.
  SDK steps, model checks and a fetch UUID alone do not prove an ordinary physical dispatch.
- Correlate worker-to-gateway calls with gateway request/attempt identifiers. Do not add both levels as extra calls
  or mix projects/accounts/windows; hidden gateway attempts and incomplete lineage remain explicit gaps.
- Passive ledger usage is not a collector or current remaining. NVIDIA without an authoritative source remains
  unknown. For Groq, token and request headers cover different windows; neither alone proves the full budget.
- Before registering a collector (#1068), establish exact executor/provider/account/pool/model/transport and
  all applicable source windows. Use authorized account read-only API or metadata from existing ordinary calls.
  Do not put an admin/unified credential in the runner or manufacture observations from published limits.
- The owner installs protected bindings/collectors only in an authorized window. Verify root custody and parent
  directories against the contract, then `ocw quota refresh SOURCE` and `ocw quota show`. Real source evidence,
  fresh observations, expiry, exact replay and restart without TTL extension are separate acceptance requirements.
  Use isolated fixtures for destructive/restart checks until the production window explicitly permits them.
- Unknown/expired quota must hold admission. Fresh ingestion does not enable routing. #1069 separately requires
  identical bounded scope for both executors, atomic reserve, durable single-use intent, server CAS and uncertain
  outcome hold, followed by its own agreed shared canary. Never enable the ordinary publishing runner as fallback.

## 5. Finish

Report target/revision, bindings, read-only findings, calls actually consumed, reported/unknown usage, accepted
capabilities and remaining blockers in the task. Record no dates or acceptance history in this skill.
Follow `ship` for verified documentation/code delivery; a shared service deployment remains coordinator-owned.

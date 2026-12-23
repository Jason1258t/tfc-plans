# State: Worker detail pages

## Panel transport

`VITE_OCW_API_URL` selects the OCW origin at build time (HTTPS or HTTP loopback). Unset selects the legacy
Pack transport. The deployment target for the direct panel is `https://oc-worker.duckdns.org:28789`.
The Pack task tracker retains its independent address. In direct mode Firebase ID and App Check headers go to OCW for the worker snapshot, sessions,
statistics and commands. The visible panel subscribes to `/dev/worker/events` separately from the task transcript.
A periodic GET and reconnect use the same origin. Errors never switch the reader or command target to Pack.
Direct pause/resume requires a positive safe integer `workerEpoch` in snapshots. Send `expectedWorkerEpoch`
and `expectedStateVersion` with the command ID. The applied receipt must match `result.workerEpoch`.
Deploy the worker and compatible API before enabling the panel. A transport may retry a POST, so the
server must deduplicate command IDs and reject stale epochs even at equal versions. The UI reconciles uncertain delivery by reading the
same command ID. Only a matching applied result updates the shared state. Older snapshots cannot revert it.
Direct SSE requests reject redirects. After reconnect the panel reads the snapshot again and compares
epoch, state version and publication time across both transports. A pending command locks its target
within the tab. Transient receipt lookup failures retry the same GET without repeating the POST.
Run `npx --no-install vitest run test/dev/ocw-panel.test.ts test/dev/ocw-stream.test.ts` with local
dependencies for the simulated API and reconnect checks (no live credentials).

Run `node test/dev/ocw-browser.mjs` from the repository root with esbuild, Playwright Core and Chromium
available. Set `PLAYWRIGHT_CORE` to an absolute index.mjs path and `CHROMIUM` to the browser executable
when outside default locations. The loopback fixture mounts WorkerStatus with the real store and HTTP/SSE
client, replacing authentication and unrelated widgets. Two pages alternate 30 clicks. The nearest-rank
p95 uses the first animation frame with visible matching confirmation text, measured from click capture.
Fault cases run separately. This measures local rendering with a simulated service.

Only direct snapshots marked `statisticsProtocol=statistics-v1` use the separate authenticated
`GET /dev/worker/statistics?workerEpoch=N`. Each visible tab shares one outstanding request across
subscribers. A full frame replaces stats, passiveStats and qualityCases. Sequence numbers are local
to a stream. Epoch or mode changes discard the frame and cancel the request. Unmarked snapshots
keep their inline metrics. A 204 clears data and a 409 invalidates it. Other failures retain the
last frame with its original timestamp and a warning. Read again after 60 seconds with data or
10 seconds when empty or failed. The request times out after 15 seconds. Statistics never advance
control freshness or revision. The Chromium fixture holds both statistics requests through the
30 clicks, checks publication time and rejects cross-epoch data and unexpected routes.

For the local transport integration run from the site root with Node 24, Git,
OpenSSL 3+ and the browser dependencies above. Set both browser paths explicitly when using a local
browser cache because the runner starts with a temporary home directory.

```sh
bash test/dev/ocw-integration.sh /path/to/opencode-worker /path/to/tfc-server
```

The runner uses each repository's HEAD by default. To reproduce a run, append the worker commit SHA
as argument 3 and the API commit SHA as argument 4. Use HEAD for either unpinned side.
It prints both resolved full commit IDs and archives those commits without uncommitted changes into
a private temporary directory, generates a one-day certificate and runs the API on loopback with
builtin SQLite. The real worker Store, control server and DirectChannel use a fixture snapshot publisher
and a seeded model measurement. No task runner is started. A loopback proxy accepts only the fixture
browser token and panel routes and substitutes a temporary admin key. Two Chromium pages must see
the measurement and match SQLite after each of 30 alternating clicks. The test counts authenticated
gRPC operations and SSE connections, rejects external browser traffic and fails if the Pack trap is
contacted. It does not exercise Firebase, production TLS termination or the installed daemon.

### Switching control endpoints

Pack returns HTTP 409 with `OCW_LEGACY_CLOSED` or `OCW_LEGACY_NOT_READY` on worker reads and
commands while fenced. The panel discards the snapshot, invalidates outstanding requests and removes
the controls. Only a fresh GET started after the refusal in that tab can restore them. A direct
`OCW_DIRECT_CLOSED` refusal keeps telemetry visible but locks commands until reload. Direct GET
alone does not advertise write permission. Ordinary conflicts do not lock the panel. BroadcastChannel
shares refusals only between tabs using the same mode and origin. It never grants access.

An already loaded old bundle cannot gain these checks until reload. A tab may still show controls
until it learns of closure. Both servers and the strict worker must enforce their own restrictions.
There is no shared lock across hosts. Close both inputs, drain in-flight calls and check refusals
before opening exactly one. On rollback require a fresh authorized Pack publication. Do not retry
a refused action or transfer it to another endpoint.

With compatible repositories and the browser paths above, run these checks from the site root.
The direct fixture requests strict worker control. The rollback fixture uses the supplied Pack source
on loopback with temporary keys, SQLite and a simulated relay. It holds a stale GET across closure,
tests a raw legacy POST and restores each tab independently after publication.

```sh
TEST_PANEL_CLOSED=1 bash test/dev/ocw-integration.sh /path/to/opencode-worker /path/to/tfc-server
node test/dev/ocw-rollback.mjs /path/to/tfc-server
```

### TaskService queue and assignments

In direct mode the panel reads `GET /tasks?state=queued&sort=queued_at` on OCW, preserving the
adapter's order and the full count including opaque references. Project and assignment filters
preserve original positions. Only unique numeric IDs or explicit `_externalDevId` values can join
sessions. A queue containing unlinked references cannot be compared to the worker's numeric list.
The TaskService executor and the worker slot are distinct. A slot requires a fresh snapshot and
one matching waiting row for the same task and queue generation.

The separate `GET /tasks` cache supplies titles and session links. Detail and journal use
`GET /tasks/:encodedRef` with the full reference. The direct worker section ignores Pack document
and journal parameters. A source error does not trigger a retry against Pack. The ordinary Dev
section retains its own Pack client.

Firebase panel identity grants TaskService reads only. General adapter capabilities and the Firebase
admin claim are not authorization for task writes. Queue editing, transfer, retry and CLI updates
are unavailable here (tracked as #1055). Never supply an OCW machine key to the browser. The local
transport fixture seeds isolated tasks and uses a separate read-only site key behind its proxy for
TaskService reads. It checks filtering, keyboard access and detail refresh at two viewport widths.

## Detail pages

- Executor cards (`ui/AgentList`) appear in the overview and `/dev/executors`, separate from the task list. They
  show role, state, task link, published queue length and problems as visible text. Stale snapshots cannot report
  readiness. Registered executors link to `/dev/executor/:id`; legacy provider slots link to their provider page.
- An executor page (`ui/ExecutorPage`) shows only confirmed attribution: global progress/attempt details require
  matching `devId` and `queueId`; the model comes from a matching active provider entry. Otherwise it says the
  data was not published. Saved attempts are scoped to the current queue entry, not claimed as the executor's
  entire history. Logs/reports open on demand. The published waiting count links to the shared queue; a provider's
  waiting entries are not presented as an instance's private queue.
- `/dev/agent/:provider` remains a compatibility redirect to the provider's primary registered executor, or to the
  provider page when no registry exists.
- `/dev/providers` is the worker gateway gallery with cards for NVIDIA API and FreeLLMAPI. NVIDIA API
  (`/dev/providers/nvidia`) has its own direct connection page. The FreeLLMAPI card opens its custom page; the older
  `/dev/providers/freellmapi` link still opens detailed model statistics. Shared attempt and token statistics use
  only unambiguously attributed model measurements; missing data remains unknown, rather than zero. The availability
  cell uses each route’s own control request timestamp and latency, not the snapshot age or average work attempt.
- `/dev/models/:provider/:subprovider/:model` shows model availability, internal tier, cumulative attempts, tokens,
  duration and completion share, with catalogue/provider links. URL parts are encoded individually; `_` represents
  the absent subprovider. Published subprovider metadata is preserved; missing gateway attribution is not guessed. There is one compact
  explanation when quality evaluations are unavailable; unrelated worker history is not shown as model history.
- `/dev/freellmapi` shows the published slot, internal providers/models, availability/reasons and quota. Nested and legacy
  flat quota formats preserve unknown values. The page explains host setup, provider accounts and the separate
  client-profile key. The admin-only link is read from private Firestore `gatewayAdmin/freellmapi.url` (tailnet HTTPS),
  never from a public build variable. Optional recovery instructions read only the operator command in the same admin-only
  document's `recoveryCommand` field; never store OTPs, passwords, outputs or user identifiers there. Before enabling the slot,
  the host configures the worker URL
  and key and checks a real model/tool call. The page never writes gateway settings or ranks unconnected services.

### FreeLLMAPI provider recommendations

The bottom section is admin-only and reads the same private `gatewayAdmin/freellmapi` document.
Its independent `providerInventory` field has `{ complete: true, checkedAt, providerIds }`: publish
only canonical platform IDs from a successful full dashboard Keys inventory, including disabled or
unhealthy configured rows. Do not infer this inventory from gateway health, public model catalog,
or a failing fetch, and never publish raw key records, secrets, or dashboard sessions. Keep provider
IDs fresh (7 days); after any key change, refresh the inventory or leave it marked incomplete.

`providerRecommendations` is a separate reviewed list of
`{ providerId, title, summary, signupUrl, termsUrl, reviewedAt }`, using epoch milliseconds and
public HTTPS provider sources. No discovery, signup, or provider request happens in the website.
Entries reviewed more than 45 days ago are omitted. An authorized publisher updates the two fields
independently with field masks, leaving the admin URL and recovery help untouched.

For the pinned FreeLLMAPI v0.16.76 host, a local operator can project the SQLite inventory in read-only
mode with `SELECT DISTINCT platform FROM api_keys ORDER BY platform`. Run the fixed query within the
existing trusted host/database context, with an established path and pinned schema; share only the
validated identifiers, not a database copy or a dashboard token. Keyless sentinel rows conservatively
suppress duplicate connections; the section does not claim an account exists or offer account upgrades.
If the schema/query or completeness cannot be verified, do not advance the inventory timestamp.
Do not place this projection in the existing worker snapshot: the normal Dev reader can read that snapshot,
while the recommendation inventory is admin-only. A future host-side publisher must use a separate
private field-masked write path; the weekly discovery job prepares candidates for review, not live writes.

Operator handoff (`gateway/freellmapi/provider-feed.mjs`, Node with TypeScript stripping and local
`sqlite3`): `node gateway/freellmapi/provider-feed.mjs project <local-sqlite-path>` prints only
an inventory JSON projection. Keep it private. Validate a local inventory or reviewed offer list with
`node gateway/freellmapi/provider-feed.mjs publish <field> <json-path>` (no network by default).
Only after owner approval, an existing authorized Firestore operator can add `--apply`: only the chosen
field is written with an update-time precondition; no URL/recovery settings are overwritten.

### Passive stream measurements

The model catalogue reads `passiveStats` v1 from the existing authorized worker snapshot.
Rolling event-time windows (24h/7d/30d) have executor/model/project filters and retain role
and OpenCode version. SDK/live observations are separate from probe history and model quality.
Every latency shows known/eligible samples; p95 is unknown below 20 observations.
A missing field in an older snapshot explains that passive data has not been published;
an empty filtered window is distinct from an unavailable source. Staleness uses both the
snapshot cut and the last measurement. Transport retries, gateway and unsupported TPS remain unknown.

For shared routes, `activeByExecutor` is authoritative. Match the instance ID,
queue ID, task ID and provider together. Two instances may run NVIDIA at once.
An absent entry in this map is never filled from the provider summary. Older
snapshots without the map retain the original provider lookup.

## Services registry

`/dev/services` lists executor instances and provider slots explicitly declared by the published worker snapshot.
Provider configuration alone does not create a registry entry, including disabled providers.
An empty instance registry without active attempts stays empty; only an active attempt creates an agent entry.
The view does not discover host processes.

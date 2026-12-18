# State: Worker detail pages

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
  only unambiguously attributed model measurements; missing data remains unknown, rather than zero.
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

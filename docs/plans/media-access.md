# Media access — dev #438

The host requested one media interface with interchangeable implementations and confirmed that there is nothing to
migrate from Firestore. Existing development attachments must conform to that interface.

## Design

Keep domain ownership intact: development files retain SQLite task links, audit notes, SHA-addressed files and the
existing MCP routes. Reports keep their own metadata. A common `FileAccess` owns upload/get/read/objectUrl/download/
remove/release; list subscriptions belong to each domain. HTTP and Firestore implement that contract. HTTP content
uses one size/SHA verification and byte-limited cache. Rejected reads must be retryable; removal invalidates caches.

Use the already deployed pack server for the site's `/files` API, guarded by its player authorization and App Check.
Preserve the existing site's HTTP adapter protocol (including SSE), so components need no storage-specific branches.
The default site implementation becomes the pack server; Firestore remains an explicit compatibility implementation.
Remove the unused standalone file-server application and obsolete migration utility. No Firestore transfer or deletion.

Alternatives: deploying the old standalone service would duplicate authorization and operations; replacing development
storage with its old JSON records would lose task relations and audit behavior. Neither serves this request.

## Implementation and verification

- [x] Extract the access contract and verified content cache; check corrupted content, retry and release in a temporary
      Node script outside the repository. No permanent test framework (repository policy).
- [x] Implement shared HTTP upload/read/remove and adapt site files, dev attachments and report downloads. Keep lists
      scoped to their existing domains, progress reporting and cancellation.
- [x] Move generic site-file storage/API into pack-server; keep dev routes/data intact. Check player authorization,
      CORS, upload/list/read/SSE/delete, bad hash, bounds and deduplication through a temporary local server.
- [x] Remove standalone service/migration/workspace references, update operational documentation. Check schematic
      downloads from the CLI use the new source too.
- [x] Check the browser against the local API, types, lint, formatting and package/UI boundaries; review the diff.
      Delivery is tracked in dev task #438: commit, merge clean main, deploy server then site, verify live reads, push.

# Workspace observations in the Office

The read-only WorkspaceAuditPanel consumes optional worker workspace schemaVersion 1.
Pre and post observations remain separate and retain their own observation time and
project, queue, generation and attempt identity. Consultation is advice requiring a
separate grant, never evidence of completed repair. Weekly results come from the
bound scheduler job; cleanMerged is an observation and does not authorize removal.
Absent schema, empty observation arrays and unpublished repair/archive receipts mean
data is not published. They do not prove a clean workspace or absence of archives.
The component does not start audits, repair, resume, quarantine or scheduled jobs.
The panel is mounted after the existing service cards in the Office, behind the existing loading, error and snapshot guards. It is read-only and uses the existing access policy. Component fixtures do not establish live Office authentication or acceptance; that remains with task #1084.

The repair and archive sections show the last published owner event, including its
original time and operation ID. A repair identifies the requested tool image, even
on failure. A quarantine or restore identifies the archive and the queue attempt.
The controller verifies owner custody. The panel checks source, status, timestamp
against publication time, identifiers and SHA-256, and omits raw text. Missing or
invalid events remain unpublished independently of other sections.

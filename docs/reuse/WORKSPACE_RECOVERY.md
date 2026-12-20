# Large workspace recovery

BendCore reads IndexedDB before mounting the editor. A valid snapshot takes
precedence over localStorage, including after closing a large tab. The same
document parser, active-tab fallback, dirty fingerprints and geometry checks
apply to both backends. Undo stacks and selections remain session-only.

## Migration and commits

- The serialized workspace contains every document and its saved fingerprint.
  Small sessions use the existing synchronous two-slot localStorage writer.
  Beyond 1,048,576 UTF-16 code units, or on local quota exhaustion, the editor
  moves the complete snapshot to IndexedDB. This limit leaves room for both
  local generations. It is independent of the browser's actual byte quota.
- Database `bendcore-recovery`, store `snapshots`, key `workspace` stores a
  primary JSON string, backup and revision. The first indexed save retains
  the validated local primary as its backup, while both legacy slots remain
  available. Subsequent commits rotate the validated indexed primary.
- One write runs at a time. Rapid changes replace the waiting snapshot.
  Compare-and-swap checks the expected revision inside the read/write
  transaction. A competing writer, quota error or interruption stops
  autosave and leaves the last committed indexed generations intact.
- When a backup opens, export the documents to JSON before resuming.
  **Возобновить автосохранение** archives the original pair under
  `archive:<revision>` and replaces both generations in one transaction.
  A failed transaction preserves the source and allows a retry.
- A pending local marker protects the first transfer against edits in another
  tab. An aborted transaction releases its reservation. If the browser exits
  with a reservation and no database record, the next startup shows the local
  tabs with autosave paused. Check the contents before explicitly resuming.
- A local marker detects a missing database after migration and stops
  autosave. Browsers can deny the marker when localStorage is already full.
  In that case the database still loads first, but detection of later eviction
  and protection against older local writers are best effort. Clearing site
  data can remove all local copies. Export JSON for an independent backup.

## Verification

Run `node src/editor/indexedWorkspace.test.cjs` and
`node src/editor/workspacePersistence.test.cjs` for transactions, revision
conflicts, coalescing, quota fallback and database loss. Run
`python -m pytest -q e2e/test_indexed_workspace.py` against a running preview
with BENDCORE_URL set. The test generates OCCT compounds in Node, migrates
two native tabs, reopens and inspects the bodies, and checks backup recovery.
It injects a quota exception and separately aborts a real browser transaction
after the write request succeeds.

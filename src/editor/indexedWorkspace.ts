import { openDB, type DBSchema, type IDBPDatabase } from 'idb'

const DATABASE = 'bendcore-recovery'
const STORE = 'snapshots'
const WORKSPACE = 'workspace'

export type IndexedSnapshot = {
  primary: string
  backup: string | null
  revision: number
}

interface RecoveryDatabase extends DBSchema {
  snapshots: {
    key: string
    value: IndexedSnapshot
  }
}

function validateSnapshot(value: unknown): IndexedSnapshot {
  const record = value as Partial<IndexedSnapshot> | null | undefined
  if (!record
    || typeof record.primary !== 'string'
    || (record.backup !== null && typeof record.backup !== 'string')
    || typeof record.revision !== 'number'
    || !Number.isSafeInteger(record.revision)
    || record.revision < 1) {
    throw new Error('Invalid workspace recovery record')
  }
  return record as IndexedSnapshot
}

function openWorkspace(): Promise<IDBPDatabase<RecoveryDatabase>> {
  return new Promise((resolve, reject) => {
    let blocked = false
    openDB<RecoveryDatabase>(DATABASE, 1, {
      upgrade(database) {
        database.createObjectStore(STORE)
      },
      blocked() {
        blocked = true
        reject(new Error('Workspace recovery database is blocked by another connection'))
      },
      blocking(_currentVersion, _newVersion, event) {
        (event.target as IDBDatabase).close()
      },
    }).then(database => {
      // IndexedDB cannot cancel an open request after it reports that it is blocked.
      if (blocked) database.close()
      else resolve(database)
    }, reject)
  })
}

export async function readIndexedWorkspace(): Promise<IndexedSnapshot | null> {
  const database = await openWorkspace()
  try {
    const transaction = database.transaction(STORE)
    const [cursor] = await Promise.all([
      transaction.store.openCursor(WORKSPACE),
      transaction.done,
    ])
    return cursor ? validateSnapshot(cursor.value) : null
  } finally {
    database.close()
  }
}

export async function writeIndexedWorkspace(
  expectedRevision: number,
  next: string,
  previous: string | null,
  archive = false,
): Promise<number> {
  const database = await openWorkspace()
  try {
    const transaction = database.transaction(STORE, 'readwrite')
    const done = transaction.done
    // A request and its transaction can both reject when IndexedDB aborts.
    void done.catch(() => {})
    try {
      const cursor = await transaction.store.openCursor(WORKSPACE)
      const current = cursor ? validateSnapshot(cursor.value) : null
      const revision = current?.revision ?? 0
      if (revision !== expectedRevision) {
        throw new Error('Workspace recovery snapshot was changed by another writer')
      }
      if (revision === Number.MAX_SAFE_INTEGER) {
        throw new Error('Workspace recovery revision limit reached')
      }
      if (archive && current) {
        await transaction.store.add(current, `archive:${revision}`)
      }
      const nextRevision = revision + 1
      await transaction.store.put({
        primary: next,
        backup: archive ? next : previous,
        revision: nextRevision,
      }, WORKSPACE)
      await done
      return nextRevision
    } catch (error) {
      // Synchronous request failures can leave a transaction active with an archive queued.
      try {
        transaction.abort()
      } catch {
        // IndexedDB may have already aborted the transaction.
      }
      await done.catch(() => {})
      throw error
    }
  } finally {
    database.close()
  }
}

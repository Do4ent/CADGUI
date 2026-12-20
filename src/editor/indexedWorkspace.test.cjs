const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { beforeEach, test } = require('node:test')
const vm = require('node:vm')
const ts = require('typescript')
require('fake-indexeddb/auto')
const { openDB } = require('idb')

const source = fs.readFileSync(path.join(__dirname, 'indexedWorkspace.ts'), 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
})
const moduleExports = {}
vm.runInNewContext(outputText, { exports: moduleExports, require })
const { readIndexedWorkspace: read, writeIndexedWorkspace: write } = moduleExports

const databaseName = 'bendcore-recovery'
const storeName = 'snapshots'
beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
})

async function archiveEntries() {
  const database = await openDB(databaseName, 1)
  try {
    const transaction = database.transaction(storeName)
    const keys = await transaction.store.getAllKeys()
    const archives = []
    for (const key of keys) {
      if (key !== 'workspace') archives.push(await transaction.store.get(key))
    }
    await transaction.done
    return archives
  } finally {
    database.close()
  }
}

test('reopens large snapshots and rotates the supplied validated backup', async () => {
  const first = JSON.stringify({ tabs: [{ brep: 'a'.repeat(3_000_000) }, { brep: 'b'.repeat(3_000_000) }] })
  const second = JSON.stringify({ tabs: [{ brep: 'c'.repeat(3_000_000) }, { brep: 'd'.repeat(3_000_000) }] })
  assert.equal(await read(), null)
  assert.equal(await write(0, first, 'legacy snapshot'), 1)
  assert.deepEqual(await read(), { primary: first, backup: 'legacy snapshot', revision: 1 })
  assert.equal(await write(1, second, first), 2)
  assert.deepEqual(await read(), { primary: second, backup: first, revision: 2 })
})

test('concurrent writers at the same revision cannot overwrite each other', async () => {
  const outcome = await Promise.allSettled([
    write(0, 'first writer', null),
    write(0, 'second writer', null),
  ])
  const successes = outcome.filter(result => result.status === 'fulfilled')
  const failures = outcome.filter(result => result.status === 'rejected')
  assert.equal(successes.length, 1)
  assert.equal(successes[0].value, 1)
  assert.match(failures[0].reason.message, /changed by another writer/)
  const primary = outcome[0].status === 'fulfilled' ? 'first writer' : 'second writer'
  assert.deepEqual(await read(), { primary, backup: null, revision: 1 })
})

test('malformed stored records cannot be mistaken for an empty workspace', async () => {
  assert.equal(await read(), null)
  const database = await openDB(databaseName, 1)
  try {
    for (const invalid of [
      undefined,
      null,
      { primary: 'valid data', backup: null },
      { primary: 'valid data', backup: null, revision: 0 },
      { primary: 'valid data', backup: null, revision: -1 },
      { primary: 'valid data', backup: null, revision: 1.5 },
      { primary: 'valid data', backup: null, revision: Number.MAX_SAFE_INTEGER + 1 },
      { primary: 'valid data', backup: null, revision: '1' },
    ]) {
      await database.put(storeName, invalid, 'workspace')
      await assert.rejects(read(), /Invalid workspace recovery record/)
      await assert.rejects(write(0, 'replacement', null), /Invalid workspace recovery record/)
      assert.equal(await database.getKey(storeName, 'workspace'), 'workspace')
      assert.deepEqual(await database.get(storeName, 'workspace'), invalid)
    }

    const lastRevision = { primary: 'valid data', backup: null, revision: Number.MAX_SAFE_INTEGER }
    await database.put(storeName, lastRevision, 'workspace')
    await assert.rejects(write(lastRevision.revision, 'replacement', null, true), /revision limit reached/)
    assert.deepEqual(await read(), lastRevision)
    assert.deepEqual(await archiveEntries(), [])
  } finally {
    database.close()
  }
})

test('explicit recovery preserves prior raw records in distinct archives', async () => {
  await write(0, '{broken', 'valid backup')
  await write(1, 'recovered', 'valid backup', true)
  const recovered = { primary: 'recovered', backup: 'recovered', revision: 2 }
  assert.deepEqual(await read(), recovered)
  await write(2, 'recovered again', null, true)
  assert.deepEqual(await archiveEntries(), [
    { primary: '{broken', backup: 'valid backup', revision: 1 },
    recovered,
  ])
  assert.deepEqual(await read(), { primary: 'recovered again', backup: 'recovered again', revision: 3 })
})

test('quota failure rolls back the archive and keeps both active generations', async t => {
  await write(0, 'primary', 'backup')
  t.mock.method(IDBObjectStore.prototype, 'put', () => {
    throw new DOMException('Simulated quota failure', 'QuotaExceededError')
  })
  await assert.rejects(write(1, 'replacement', null, true), { name: 'QuotaExceededError' })
  assert.deepEqual(await read(), { primary: 'primary', backup: 'backup', revision: 1 })
  assert.deepEqual(await archiveEntries(), [])
})

test('transaction interrupted after the write request succeeds rolls back both records', async t => {
  await write(0, 'primary', 'backup')
  const originalPut = IDBObjectStore.prototype.put
  t.mock.method(IDBObjectStore.prototype, 'put', function (...args) {
    const request = originalPut.apply(this, args)
    request.addEventListener('success', () => this.transaction.abort(), { once: true })
    return request
  })
  await assert.rejects(write(1, 'replacement', null, true), { name: 'AbortError' })
  assert.deepEqual(await read(), { primary: 'primary', backup: 'backup', revision: 1 })
  assert.deepEqual(await archiveEntries(), [])
})

test('a blocked open rejects and closes a late connection', { timeout: 5000 }, async t => {
  const oldDatabase = await openDB(databaseName, 1)
  const nativeOpen = indexedDB.open.bind(indexedDB)
  const bumpedOpen = t.mock.method(indexedDB, 'open', (name, version) => nativeOpen(name, version + 1))
  try {
    await assert.rejects(read(), /blocked by another connection/)
  } finally {
    oldDatabase.close()
    bumpedOpen.mock.restore()
  }
  // The pending version-two request can succeed now. Its connection must release the upgrade lock.
  const newerDatabase = await openDB(databaseName, 3, {
    blocked() {
      assert.fail('Late database connection blocked a subsequent upgrade')
    },
  })
  newerDatabase.close()
})

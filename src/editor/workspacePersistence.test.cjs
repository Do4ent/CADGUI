const assert = require('node:assert/strict');
const fs = require('node:fs');
const {test, beforeEach} = require('node:test');
const ts = require('typescript');
require('fake-indexeddb/auto');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(
  fs.readFileSync(file, 'utf8'),
  {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}},
).outputText, file);

const {openWorkspacePersistence: open, LOCAL_LIMIT} = require('./workspacePersistence');
const {readIndexedWorkspace: read} = require('./indexedWorkspace');
const {WORKSPACE_KEY: key, WORKSPACE_BACKUP_KEY: backup} = require('./workspaceRecovery');
const small = '{"tabs":[1]}';
const large = JSON.stringify({tabs:['x'.repeat(LOCAL_LIMIT)]});
const decode = JSON.parse;
beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  const slots = new Map();
  globalThis.localStorage = {
    getItem: k => slots.get(k) ?? null,
    setItem: (k,v) => slots.set(k,v),
    removeItem: k => slots.delete(k),
  };
});

test('legacy saves stay synchronous until migration, concurrent edits coalesce to the latest state', async () => {
  const store = await open();
  const other = await open();
  assert.equal(store.save(small, decode), undefined);
  assert.equal(localStorage.getItem(key), small);
  assert.equal(await read(), null);
  const writing = store.save(large, decode);
  assert.ok(store.busy);
  assert.throws(() => other.save('[]', decode));
  assert.equal(localStorage.getItem(key), small);
  store.save('{"tabs":[2]}', decode);
  const last = '{"tabs":[3]}';
  store.save(last, decode);
  await writing;
  assert.ok(!store.busy);
  assert.deepEqual(await read(), {revision:2, primary:last, backup:large});
  assert.equal(localStorage.getItem(key), small);
  assert.equal(localStorage.getItem(backup), null);
  assert.throws(() => other.save('[]', decode));
  const reopened = await open();
  assert.deepEqual(reopened.read(decode), {status:'primary', value:decode(last)});
  await reopened.save(last, decode);
  assert.equal((await read()).revision, 2);
});

test('failed validation and stale writers preserve both committed generations', async () => {
  const store = await open();
  await store.save(large, decode);
  const stale = await open();
  await store.save(small, decode);
  const record = await read();
  await assert.rejects(stale.save('[]', decode));
  assert.throws(() => stale.save(small, decode));
  await assert.rejects(store.save('{', decode));
  assert.deepEqual(await read(), record);
});

test('evicted database retains the legacy snapshot in read-only mode', async () => {
  const store = await open();
  store.save(small, decode);
  await store.save(large, decode);
  globalThis.indexedDB = new IDBFactory();
  const recovered = await open();
  assert.equal(recovered.unavailable, true);
  assert.deepEqual(recovered.read(decode).value, decode(small));
  assert.throws(() => recovered.save('[]', decode));
  assert.equal(localStorage.getItem(key), small);
});

test('local quota fallback moves the complete snapshot into IndexedDB', async () => {
  const store = await open();
  localStorage.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); };
  await store.save(small, decode);
  assert.equal((await read()).primary, small);
  assert.deepEqual((await open()).read(decode).value, decode(small));
});

test('aborted first migration releases its reservation without changing the source', async t => {
  const store = await open();
  store.save(small, decode);
  const original = IDBObjectStore.prototype.put;
  const fault = t.mock.method(IDBObjectStore.prototype, 'put', function (...args) {
    const request = original.apply(this, args);
    request.addEventListener('success', () => this.transaction.abort());
    return request;
  });
  await assert.rejects(store.save(large, decode));
  fault.mock.restore();
  assert.equal(await read(), null);
  const retry = await open();
  assert.equal(retry.unavailable, false);
  assert.equal(localStorage.getItem(key), small);
  await retry.save(large, decode);
  assert.equal((await read()).backup, small);
});

test('interrupted migration only restarts by explicit action and preserves local slots', async () => {
  localStorage.setItem(key, small);
  localStorage.setItem(key + '-indexed', 'pending:closed-window');
  const recovered = await open();
  assert.ok(recovered.interrupted);
  assert.throws(() => recovered.save(large, decode));
  assert.equal(await read(), null);
  await recovered.save(small, decode, true);
  assert.equal(recovered.interrupted, false);
  assert.equal(localStorage.getItem(key), small);
  await recovered.save(large, decode);
  assert.equal((await read()).revision, 2);
});

const assert = require('node:assert/strict');
const fs = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const timers = new Map();
const links = new Set();
const revoked = [];
let timerId = 0;
let urlId = 0;
const context = {
  Blob,
  URL: {
    createObjectURL(blob) {
      assert.equal(blob.type, 'application/json');
      return `blob:${++urlId}`;
    },
    revokeObjectURL(url) { revoked.push(url); },
  },
  document: {
    body: {append(link) { links.add(link); }},
    createElement(tag) {
      assert.equal(tag, 'a');
      return {
        click() {
          assert.ok(links.has(this));
          assert.ok(this.hidden);
          assert.equal(this.download, 'document.bendcore.json');
        },
        remove() { links.delete(this); },
      };
    },
  },
  window: {
    setTimeout(callback, delay) {
      assert.equal(delay, 60000);
      timers.set(++timerId, callback);
      return timerId;
    },
    clearTimeout(id) { timers.delete(id); },
  },
  exports: {},
};
const source = fs.readFileSync(join(__dirname, 'downloadNativeDocument.ts'), 'utf8');
vm.runInNewContext(ts.transpileModule(source, {
  compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
}).outputText, context);

for (let index = 0; index < 9; index++) {
  context.exports.downloadNativeDocument('{}', 'document.bendcore.json');
}
assert.equal(links.size, 8);
assert.equal(timers.size, 8);
assert.deepEqual(revoked, ['blob:1']);

for (const release of timers.values()) release();
assert.equal(links.size, 0);
assert.equal(timers.size, 0);
assert.deepEqual(revoked, Array.from({length: 9}, (_, index) => `blob:${index + 1}`));
console.log('PASS native download links remain attached for handoff and release within bounded retention');

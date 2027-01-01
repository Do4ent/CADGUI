const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('./drawingIntent.ts'), 'utf8');
const timers = new Map();
const document = {hidden:false};
const navigator = {connection:{saveData:false}};
let sequence = 0;
const api = {};
vm.runInNewContext(ts.transpileModule(source, {
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText, {
  exports:api, navigator, document,
  setTimeout(callback, ms) {
    assert.equal(ms, 150);
    timers.set(++sequence, callback);
    return sequence;
  },
  clearTimeout(id) { timers.delete(id); },
});

function fire() {
  assert.equal(timers.size, 1);
  const [callback] = timers.values();
  timers.clear();
  callback();
}

async function check() {
  let calls = 0;
  const {events, cancel} = api.drawingIntent(async () => {
    if (++calls === 1) throw Error('offline');
  });
  const hover = () => events.onPointerEnter({pointerType:'mouse',buttons:0});
  const focus = visible => events.onFocus({currentTarget:{matches:() => visible}});
  events.onPointerEnter({pointerType:'touch',buttons:0});
  events.onPointerEnter({pointerType:'mouse',buttons:1});
  focus(false);
  assert.equal(timers.size, 0);
  hover();
  events.onPointerCancel();
  assert.equal(timers.size, 0);
  focus(true);
  hover();
  cancel();
  assert.equal(timers.size, 0);

  navigator.connection.saveData = true;
  hover();
  fire();
  events.onPointerLeave();
  navigator.connection.saveData = false;
  document.hidden = true;
  focus(true);
  fire();
  events.onBlur();
  document.hidden = false;
  assert.equal(calls, 0);

  hover();
  focus(true);
  events.onPointerLeave();
  fire();
  await Promise.resolve();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 1);
  events.onBlur();
  hover();
  fire();
  events.onPointerLeave();
  focus(true);
  assert.equal(calls, 2);
  assert.equal(timers.size, 0);
  console.log('PASS drawing intent cancellation, mixed inputs, data saver, visibility and failed preload recovery');
}
check().catch(error => { console.error(error); process.exitCode = 1; });

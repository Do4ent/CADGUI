// Shared dependency for the isolated model VM suites.
const fs = require('node:fs');
const ts = require('typescript');
const vm = require('node:vm');
const modules = new Map();
module.exports = function loadModelDependency(name) {
  if (!modules.has(name)) {
    const source = fs.readFileSync(require.resolve(name + '.ts'), 'utf8');
    const exports = {};
    vm.runInNewContext(ts.transpileModule(source, {
      compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
    }).outputText, {exports});
    modules.set(name, exports);
  }
  return modules.get(name);
};

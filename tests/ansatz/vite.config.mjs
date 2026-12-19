import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {defineConfig} from 'vite';

const require = createRequire(import.meta.url);

// The pinned npm artifact uses wasm-bindgen's Node loader. Keep its glue and
// binary together and replace only the file read and CommonJS exports at build time.
function browserSolver() {
  return {
    name: 'ansatz-test-worker',
    enforce: 'pre',
    resolveId(id) {
      if (id === 'ansatz-wasm') return '\0ansatz-worker.js';
    },
    load(id) {
      if (id !== '\0ansatz-worker.js') return;
      const source = readFileSync(require.resolve('ansatz-wasm'), 'utf8');
      const loader = /const wasmPath = [^\n]+\nconst wasmBytes = require\('fs'\).readFileSync\(wasmPath\);/;
      if (!loader.test(source)) throw new Error('Review changed Ansatz WASM loader');
      return source.replace(/^exports\.(\w+) = \1;$/gm, 'export { $1 };')
        .replace(loader, `import url from 'ansatz-wasm/ansatz_wasm_bg.wasm?url';
          const response = await fetch(url);
          if (!response.ok) throw new Error('Ansatz binary unavailable');
          const wasmBytes = await response.arrayBuffer();`);
    },
  };
}

export default defineConfig({
  build: {target: 'esnext'},
  worker: {format: 'es', plugins: () => [browserSolver()]},
});

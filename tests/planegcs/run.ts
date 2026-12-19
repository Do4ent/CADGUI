import {cases} from './cases';

// Terminate a stuck WASM solve without blocking the browser's main thread.
async function compare() {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), {type: 'module'});
  let timer: number | undefined;
  try {
    return await new Promise((resolve, reject) => {
      timer = window.setTimeout(() => reject(new Error('Solver timeout')), 30000);
      worker.onerror = event => reject(new Error(event.message));
      worker.onmessage = ({data}) => data.error ? reject(new Error(data.error)) : resolve(data.results);
      worker.postMessage(cases);
    });
  } finally {
    window.clearTimeout(timer);
    worker.terminate();
  }
}

Object.assign(window, {compare});

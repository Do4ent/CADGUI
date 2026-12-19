// Terminate a stuck WASM solve without blocking the browser's main thread.
export async function compareWorker(worker: Worker, input: unknown) {
  let timer: number | undefined;
  try {
    return await new Promise((resolve, reject) => {
      timer = window.setTimeout(() => reject(new Error('Solver timeout')), 30000);
      worker.onerror = event => reject(new Error(event.message || 'Worker failed to load'));
      worker.onmessage = ({data}) => data.error ? reject(new Error(data.error)) : resolve(data.results);
      worker.postMessage(input);
    });
  } finally {
    window.clearTimeout(timer);
    worker.terminate();
  }
}

import {compareWorker} from '../compareWorker';

function compare() {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), {type: 'module'});
  return compareWorker(worker, null);
}

Object.assign(window, {compare});

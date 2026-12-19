import {cases} from './cases';
import {compareWorker} from '../compareWorker';

function compare() {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), {type: 'module'});
  return compareWorker(worker, cases);
}

Object.assign(window, {compare});

import {runRigid} from './rigid';
import {runJoints} from './joints';

self.onmessage = async () => {
  try {
    // Install the listener before the asynchronous WASM fetch can yield.
    const {solve, version} = await import('ansatz-wasm');
    const results = {version: version(), rigid: runRigid(solve), joints: runJoints(solve)};
    self.postMessage({results});
  } catch (error) {
    self.postMessage({error: String(error)});
  }
};

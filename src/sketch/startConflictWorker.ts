export function startConflictWorker() {
  return new Worker(new URL('./conflictWorker.ts', import.meta.url), {type: 'module'});
}

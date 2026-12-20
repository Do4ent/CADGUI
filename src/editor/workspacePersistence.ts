import {readIndexedWorkspace, writeIndexedWorkspace, type IndexedSnapshot} from './indexedWorkspace';
import {
  readWorkspaceRecovery, resumeWorkspaceRecovery, saveWorkspaceRecovery,
  WORKSPACE_KEY, type RecoveryResult,
} from './workspaceRecovery';

// Leave room for both local generations, preferences and multi-byte characters.
export const LOCAL_LIMIT = 1_048_576;
const MIGRATED = WORKSPACE_KEY + '-indexed';

export async function openWorkspacePersistence(): Promise<WorkspacePersistence> {
  try {
    const snapshot = await readIndexedWorkspace();
    const marker = snapshot ? null : localStorage.getItem(MIGRATED);
    const interrupted = marker?.startsWith('pending:') ? marker : null;
    return new WorkspacePersistence(snapshot, marker !== null && !interrupted, interrupted);
  } catch {
    // A blocked/failed read is not proof that no newer session exists.
    return new WorkspacePersistence(null, true);
  }
}

/** One writer per mounted editor. Indexed transactions also reject stale browser tabs. */
export class WorkspacePersistence {
  private indexed: boolean;
  private running: Promise<void> | null = null;
  private pending: string | null = null;
  private failed = false;

  constructor(
    private snapshot: IndexedSnapshot | null,
    readonly unavailable = false,
    private interruptedMarker: string | null = null,
  ) {
    this.indexed = snapshot !== null;
  }

  get interrupted() { return this.interruptedMarker !== null; }
  get busy() { return this.running !== null; }

  read<T>(decode: (raw: string) => T): RecoveryResult<T> {
    const source = this.snapshot;
    return readWorkspaceRecovery(source ? {
      getItem: key => key === WORKSPACE_KEY ? source.primary : source.backup,
    } : localStorage, decode);
  }

  save(raw: string, decode: (raw: string) => unknown, resume = false): Promise<void> | void {
    if (this.failed || this.unavailable) throw Error('Хранилище недоступно.');
    if (this.interrupted) {
      // A hard browser shutdown may leave a reservation but no committed record.
      // Only an explicit retry can claim it. Indexed revision zero must still match.
      if (!resume || localStorage.getItem(MIGRATED) !== this.interruptedMarker) {
        throw Error('Перенос прерван или сессия изменена в другой вкладке.');
      }
      return this.enqueue(raw, decode, true);
    }
    if (!this.indexed && localStorage.getItem(MIGRATED) !== null) throw Error('Сессия изменена в другой вкладке.');
    if (!this.indexed && raw.length <= LOCAL_LIMIT) {
      // Preserve the synchronous legacy path and its explicit archive contract.
      if (resume) resumeWorkspaceRecovery(localStorage, raw, decode);
      else {
        try { saveWorkspaceRecovery(localStorage, raw, decode); }
        catch (error) {
          if (!(error instanceof DOMException && error.name === 'QuotaExceededError')) throw error;
          return this.enqueue(raw, decode, false);
        }
      }
      return;
    }
    return this.enqueue(raw, decode, resume);
  }

  private enqueue(raw: string, decode: (raw: string) => unknown, resume: boolean): Promise<void> | void {
    if (this.running) {
      if (resume) throw Error('Дождитесь окончания записи.');
      this.pending = raw;
      return this.running;
    }
    if (!resume && raw === this.snapshot?.primary) return;
    this.indexed = true;
    // Reserve the legacy slots synchronously, before opening the first write
    // transaction. Other loaded editors check this marker before local saves.
    let reservation: string | null = null;
    if (!this.snapshot && !this.interrupted) {
      const token = 'pending:' + crypto.randomUUID();
      try {
        localStorage.setItem(MIGRATED, token);
        reservation = token;
      } catch {
        // A full local store is itself a reason to migrate. IndexedDB still
        // serializes competing indexed writes by revision.
      }
    }
    const run = async () => {
      let next: string | null = raw;
      while (next !== null) {
        const previous = this.snapshot?.primary ?? localStorage.getItem(WORKSPACE_KEY);
        if (resume || next !== this.snapshot?.primary) {
          decode(next);
          if (!resume && previous !== null) decode(previous);
          const revision = await writeIndexedWorkspace(
            this.snapshot?.revision ?? 0, next, previous, resume,
          );
          this.snapshot = {revision, primary: next, backup: resume ? next : previous};
          // The database is always queried first. The marker detects later eviction.
          this.interruptedMarker = null;
          reservation = null;
          try { localStorage.setItem(MIGRATED, '1'); } catch { /* local quota may be exhausted */ }
        }
        resume = false;
        next = this.pending;
        this.pending = null;
      }
    };
    this.running = run().catch(error => {
      this.pending = null;
      if (reservation !== null) {
        try {
          if (localStorage.getItem(MIGRATED) === reservation) localStorage.removeItem(MIGRATED);
        } catch { /* Leave the legacy slots untouched if access was revoked. */ }
      }
      if (!resume) this.failed = true;
      throw error;
    }).finally(() => { this.running = null; });
    return this.running;
  }
}

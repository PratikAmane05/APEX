/**
 * Task bus — polls `hive/tasks.json` and reports status transitions.
 *
 * The ledger is edited by hand (god, workers, the renderer, voice), so there is
 * no single write path to hook. Polling the file's mtime is cheap and catches
 * every writer. The first pass PRIMES the snapshot without firing, so a restart
 * never re-announces history; the handler is then called once per batch of
 * changes with the full ledger, and may itself write the ledger (its writes
 * show up as transitions on a later tick, which the handler is built to ignore).
 */
import { statSync } from 'node:fs';
import { diffTransitions, isFlowTask, snapshotStatuses, type FlowStatus, type FlowTask, type Transition } from '../shared/taskFlow';

export interface TaskBusDeps {
  ledgerPath: () => string | null;
  readLedger: () => unknown;
  onChange: (transitions: Transition[], tasks: FlowTask[]) => void | Promise<void>;
  intervalMs?: number;
}

export class TaskBus {
  private timer: ReturnType<typeof setInterval> | null = null;
  private snapshot: Map<string, FlowStatus> | null = null;
  private lastMtime = -1;
  private running = false;

  constructor(private readonly deps: TaskBusDeps) {}

  start(): void {
    if (this.timer) return;
    this.snapshot = null;
    this.lastMtime = -1;
    this.timer = setInterval(() => { void this.tick(); }, this.deps.intervalMs ?? 1500);
  }

  stop(): void {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    this.snapshot = null;
  }

  /** Force a re-read on the next tick (after a write the bus itself made). */
  invalidate(): void { this.lastMtime = -1; }

  private readTasks(): FlowTask[] {
    const raw = this.deps.readLedger() as { tasks?: unknown } | null;
    return Array.isArray(raw?.tasks) ? raw!.tasks.filter(isFlowTask) : [];
  }

  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const path = this.deps.ledgerPath();
      if (!path) return;
      let mtime: number;
      try { mtime = statSync(path).mtimeMs; } catch { return; }
      if (mtime === this.lastMtime) return;
      this.lastMtime = mtime;

      const tasks = this.readTasks();
      if (!this.snapshot) { this.snapshot = snapshotStatuses(tasks); return; }
      const transitions = diffTransitions(this.snapshot, tasks);
      this.snapshot = snapshotStatuses(tasks);
      if (transitions.length) await this.deps.onChange(transitions, tasks);
    } catch (e) {
      console.error('[task bus] tick error:', e);
    } finally {
      this.running = false;
    }
  }
}

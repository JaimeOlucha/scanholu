/**
 * Command/Memento history stack supporting both Undo and Redo with merge windows.
 * Pure, immutable-friendly, testable without DOM.
 */
export class HistoryStack<T> {
  private past: T[] = [];
  private future: T[] = [];
  private lastPushAt = 0;

  constructor(private readonly maxEntries = 60, private readonly mergeWindowMs = 700) {}

  push(snapshot: T, opts: { merge?: boolean; now?: number } = {}): void {
    const now = opts.now ?? Date.now();
    if (opts.merge && this.past.length > 0 && now - this.lastPushAt < this.mergeWindowMs) {
      this.lastPushAt = now;
      return;
    }
    this.lastPushAt = now;
    this.past.push(snapshot);
    if (this.past.length > this.maxEntries) {
      this.past.shift();
    }
    this.future = [];
  }

  undo(current: T): T | null {
    const prev = this.past.pop();
    if (prev === undefined) return null;
    this.future.push(current);
    return prev;
  }

  redo(current: T): T | null {
    const next = this.future.pop();
    if (next === undefined) return null;
    this.past.push(current);
    return next;
  }

  canUndo(): boolean {
    return this.past.length > 0;
  }

  canRedo(): boolean {
    return this.future.length > 0;
  }

  clear(): void {
    this.past = [];
    this.future = [];
    this.lastPushAt = 0;
  }
}

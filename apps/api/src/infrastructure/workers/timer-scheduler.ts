/**
 * Keyed one-shot timers. Scheduling a key again replaces its previous timer.
 * Used for game deadlines (one timer per session).
 */
export class KeyedTimerScheduler {
  private readonly timers = new Map<string, NodeJS.Timeout>();

  schedule(key: string, at: number, task: () => void | Promise<void>): void {
    this.cancel(key);
    const delay = Math.max(0, at - Date.now());
    const timer = setTimeout(() => {
      this.timers.delete(key);
      void Promise.resolve()
        .then(task)
        .catch(() => undefined);
    }, delay);
    timer.unref?.();
    this.timers.set(key, timer);
  }

  cancel(key: string): void {
    const timer = this.timers.get(key);
    if (timer) clearTimeout(timer);
    this.timers.delete(key);
  }

  has(key: string): boolean {
    return this.timers.has(key);
  }

  cancelAll(): void {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }
}

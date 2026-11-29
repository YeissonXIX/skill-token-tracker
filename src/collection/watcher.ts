import chokidar from 'chokidar';

export interface WatcherOptions {
  roots: string[];
  /** Called with the debounced, de-duplicated paths that changed. */
  onPaths: (paths: string[]) => void;
  debounceMs?: number;
}

export interface Watcher {
  close(): Promise<void>;
}

function isWatchedFile(filePath: string): boolean {
  return filePath.endsWith('.jsonl') || filePath.endsWith('.meta.json');
}

/**
 * Watches transcript roots read-only. Partial lines are handled by the reader, so there is no
 * awaitWriteFinish; changes are debounced per file instead.
 */
export function startWatcher(options: WatcherOptions): Watcher {
  const debounceMs = options.debounceMs ?? 500;
  const timers = new Map<string, NodeJS.Timeout>();

  const schedule = (filePath: string): void => {
    if (!isWatchedFile(filePath)) return;
    const existing = timers.get(filePath);
    if (existing) clearTimeout(existing);
    timers.set(
      filePath,
      setTimeout(() => {
        timers.delete(filePath);
        options.onPaths([filePath]);
      }, debounceMs),
    );
  };

  const watcher = chokidar.watch(options.roots, {
    ignoreInitial: true,
    awaitWriteFinish: false,
    ignored: (candidate, stats) => Boolean(stats?.isFile()) && !isWatchedFile(candidate),
  });
  watcher.on('add', schedule).on('change', schedule).on('unlink', schedule);
  watcher.on('error', (error) => console.error('[stt] watcher error:', error));

  return {
    async close() {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
      await watcher.close();
    },
  };
}

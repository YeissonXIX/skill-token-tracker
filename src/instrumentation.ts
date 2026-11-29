export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    if (process.env.STT_DISABLE_WATCHER) return;
    const { startIngestWorker } = await import('@/collection/worker');
    startIngestWorker();
  }
}

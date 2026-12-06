const handoffTimeoutMs = 60_000;
const maxPendingDownloads = 8;
const pendingDownloads = new Set<() => void>();

export function downloadNativeDocument(json: string, filename: string): void {
  if (pendingDownloads.size === maxPendingDownloads) {
    pendingDownloads.values().next().value?.();
  }

  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.hidden = true;

  // A download can start asynchronously after the click that initiated it.
  const release = () => {
    window.clearTimeout(timeout);
    pendingDownloads.delete(release);
    link.remove();
    URL.revokeObjectURL(url);
  };
  const timeout = window.setTimeout(release, handoffTimeoutMs);
  pendingDownloads.add(release);
  try {
    document.body.append(link);
    link.click();
  } catch (error) {
    release();
    throw error;
  }
}

const QUEUE_KEY = 'knightscope:analysis-queue';

export interface QueueEntry {
  id: string;
  title: string;
}

/** Remaining games for a batch review, stored for the current browser tab. */
export function getAnalysisQueue(): QueueEntry[] {
  try {
    const raw = window.sessionStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is QueueEntry =>
        Boolean(item) && typeof item === 'object' && typeof (item as QueueEntry).id === 'string' && typeof (item as QueueEntry).title === 'string',
    );
  } catch {
    return [];
  }
}

export function setAnalysisQueue(entries: QueueEntry[]): void {
  try {
    window.sessionStorage.setItem(QUEUE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage failures; the current game still opens.
  }
}

export function clearAnalysisQueue(): void {
  try {
    window.sessionStorage.removeItem(QUEUE_KEY);
  } catch {
    // Ignore.
  }
}

export function shiftAnalysisQueue(): QueueEntry | null {
  const queue = getAnalysisQueue();
  const next = queue.shift() ?? null;
  setAnalysisQueue(queue);
  return next;
}

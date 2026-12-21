const DRAFT_KEY = 'knightscope:pgn-draft';
export const MAX_PGN_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_PGN_CHARS = 5_000_000;

/** Hold a just-selected PGN between the landing page and /analyze without putting it in a URL. */
export function savePgnDraft(text: string): boolean {
  try {
    window.sessionStorage.setItem(DRAFT_KEY, text);
    return true;
  } catch {
    return false;
  }
}

export function readPgnDraft(): string | null {
  try {
    return window.sessionStorage.getItem(DRAFT_KEY);
  } catch {
    return null;
  }
}

export function clearPgnDraft(): void {
  try {
    window.sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    // Ignore storage failures.
  }
}

export function readPgnFile(file: File): Promise<string> {
  if (!file.name.toLowerCase().endsWith('.pgn') && file.type !== 'application/x-chess-pgn' && file.type !== 'text/plain') {
    return Promise.reject(new Error('Choose a .pgn file. Other file types are not supported.'));
  }
  if (file.size > MAX_PGN_FILE_BYTES) {
    return Promise.reject(new Error('That PGN is larger than 5 MB. Split the collection into smaller files and try again.'));
  }
  return file.text().then((text) => {
    if (text.length > MAX_PGN_CHARS) throw new Error('That PGN is too large to process comfortably in a browser tab.');
    if (!text.trim()) throw new Error('That PGN file is empty.');
    return text;
  });
}

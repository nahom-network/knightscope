import type { GameRecord } from '@/lib/chess/types';
import type { AnalysisRecord } from '@/features/game-analysis/types';

export const DB_NAME = 'knightscope';
export const DB_VERSION = 1;
export const GAMES_STORE = 'games';
export const ANALYSES_STORE = 'analyses';

export interface StoredGame extends GameRecord {
  /** Number of times the game was opened in the analysis workspace. */
  openCount?: number;
}

export interface StoredAnalysis extends AnalysisRecord {
  updatedAt: number;
  /** IndexedDB review tracking: when the review was completed and last opened. */
  reviewedAt?: number;
  lastViewedAt?: number;
}

/** IndexedDB record that tracks completed reviews and when the user opened them. */
export interface StoredReview {
  gameId: string;
  reviewedAt: number;
  lastViewedAt?: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function getIndexedDb(): IDBFactory | null {
  if (typeof indexedDB === 'undefined') return null;
  return indexedDB;
}

export function isPersistenceAvailable(): boolean {
  return getIndexedDb() !== null;
}

export function openDatabase(): Promise<IDBDatabase> {
  if (typeof window === 'undefined' && typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is not available in this environment'));
  }
  if (dbPromise) return dbPromise;
  const factory = getIndexedDb();
  if (!factory) return Promise.reject(new Error('IndexedDB is not available in this browser'));

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = factory.open(DB_NAME, DB_VERSION);
    } catch (error) {
      reject(error instanceof Error ? error : new Error('Could not open local storage'));
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(GAMES_STORE)) {
        const games = db.createObjectStore(GAMES_STORE, { keyPath: 'id' });
        games.createIndex('updatedAt', 'updatedAt', { unique: false });
        games.createIndex('createdAt', 'createdAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(ANALYSES_STORE)) {
        const analyses = db.createObjectStore(ANALYSES_STORE, { keyPath: 'gameId' });
        analyses.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Could not open local database'));
    };
    request.onblocked = () => {
      // Another tab has an older version open. The request will continue once it closes.
    };
  });
  return dbPromise;
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Local storage request failed'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Local storage transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('Local storage transaction was aborted'));
  });
}

export async function dbGet<T>(storeName: string, key: IDBValidKey): Promise<T | undefined> {
  const db = await openDatabase();
  const tx = db.transaction(storeName, 'readonly');
  const result = await requestToPromise(tx.objectStore(storeName).get(key));
  return result as T | undefined;
}

export async function dbGetAll<T>(storeName: string): Promise<T[]> {
  const db = await openDatabase();
  const tx = db.transaction(storeName, 'readonly');
  const result = await requestToPromise(tx.objectStore(storeName).getAll());
  return result as T[];
}

export async function dbPut<T>(storeName: string, value: T): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).put(value);
  await transactionDone(tx);
}

export async function dbDelete(storeName: string, key: IDBValidKey): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).delete(key);
  await transactionDone(tx);
}

export async function dbDeleteGameWithAnalysis(gameId: string): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction([GAMES_STORE, ANALYSES_STORE], 'readwrite');
  tx.objectStore(GAMES_STORE).delete(gameId);
  tx.objectStore(ANALYSES_STORE).delete(gameId);
  await transactionDone(tx);
}

export async function dbClearAll(): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction([GAMES_STORE, ANALYSES_STORE], 'readwrite');
  tx.objectStore(GAMES_STORE).clear();
  tx.objectStore(ANALYSES_STORE).clear();
  await transactionDone(tx);
}

/** Test helper: forget the cached database handle (e.g. after deleting the database). */
export function resetDatabaseHandle(): void {
  dbPromise = null;
}

import type { ProjectFileHandle } from './files';

const DB_NAME = 'video-tool';
const STORE = 'kv';
const DRAFT_KEY = 'draft';
const HANDLE_KEY = 'handle';
const LOCAL_KEY = 'video-tool-draft';

export interface VideoDraft {
  project: unknown;
  savedAt: number;
  dirty: boolean;
  fileName: string | null;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('indexedDB'));
  });
}

function idbGet(key: string): Promise<unknown> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readonly');
        const request = tx.objectStore(STORE).get(key);
        request.onsuccess = () => {
          resolve(request.result);
          db.close();
        };
        request.onerror = () => {
          reject(request.error ?? new Error('indexedDB'));
          db.close();
        };
      }),
  );
}

function idbSet(key: string, value: unknown): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(value, key);
        tx.oncomplete = () => {
          resolve();
          db.close();
        };
        tx.onerror = () => {
          reject(tx.error ?? new Error('indexedDB'));
          db.close();
        };
      }),
  );
}

function idbDelete(key: string): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).delete(key);
        tx.oncomplete = () => {
          resolve();
          db.close();
        };
        tx.onerror = () => {
          reject(tx.error ?? new Error('indexedDB'));
          db.close();
        };
      }),
  );
}

function isDraft(value: unknown): value is VideoDraft {
  if (!value || typeof value !== 'object') return false;
  const draft = value as Partial<VideoDraft>;
  return typeof draft.savedAt === 'number' && typeof draft.dirty === 'boolean' && 'project' in draft;
}

function readLocal(): VideoDraft | null {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isDraft(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeLocal(draft: VideoDraft): void {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(draft));
  } catch {
    // De browser weigert de extra kopie. IndexedDB blijft de bron.
  }
}

export async function readDraft(): Promise<VideoDraft | null> {
  try {
    const stored = await idbGet(DRAFT_KEY);
    if (isDraft(stored)) return stored;
  } catch {
    // IndexedDB ontbreekt of is geblokkeerd.
  }
  return readLocal();
}

export async function writeDraft(draft: VideoDraft): Promise<void> {
  writeLocal(draft);
  try {
    await idbSet(DRAFT_KEY, draft);
  } catch {
    // localStorage heeft de kopie al.
  }
}

export async function clearDraft(): Promise<void> {
  try {
    localStorage.removeItem(LOCAL_KEY);
  } catch {
    // niets te wissen
  }
  try {
    await idbDelete(DRAFT_KEY);
    await idbDelete(HANDLE_KEY);
  } catch {
    // IndexedDB was al leeg of dicht.
  }
}

export async function writeFileHandle(handle: ProjectFileHandle | null): Promise<void> {
  try {
    if (!handle) {
      await idbDelete(HANDLE_KEY);
      return;
    }
    await idbSet(HANDLE_KEY, handle);
  } catch {
    // Een handle overleeft alleen in IndexedDB. Zonder die opslag blijft Opslaan een download.
  }
}

export async function readFileHandle(): Promise<ProjectFileHandle | null> {
  try {
    const stored = await idbGet(HANDLE_KEY);
    if (!stored || typeof stored !== 'object') return null;
    const handle = stored as Partial<ProjectFileHandle>;
    if (typeof handle.getFile !== 'function' || typeof handle.createWritable !== 'function') return null;
    return handle as ProjectFileHandle;
  } catch {
    return null;
  }
}

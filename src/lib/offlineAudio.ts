const DB_NAME = "audora-offline";
const STORE_NAME = "chapters";
// Version 1 kept one file per book without recording which chapter it was, so
// that file played for every chapter.
const LEGACY_STORE_NAME = "audio";
const DB_VERSION = 2;

type OfflineAudioRecord = {
  bookId: string;
  chapterId: string;
  blob: Blob;
  updatedAt: number;
};

export type OfflineAudioMeta = {
  bookId: string;
  sizeBytes: number;
  updatedAt: number;
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;
      if (db.objectStoreNames.contains(LEGACY_STORE_NAME)) {
        db.deleteObjectStore(LEGACY_STORE_NAME);
      }
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: ["bookId", "chapterId"] });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Failed to open offline database"));
  });
}

function bookRange(bookId: string) {
  // In IndexedDB key order an array sorts after every string.
  return IDBKeyRange.bound([bookId], [bookId, []]);
}

function withStore<T>(
  mode: IDBTransactionMode,
  handler: (store: IDBObjectStore) => IDBRequest,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, mode);
        const store = tx.objectStore(STORE_NAME);
        const req = handler(store);

        req.onsuccess = () => resolve(req.result as T);
        req.onerror = () => reject(req.error || new Error("IndexedDB request failed"));
        tx.oncomplete = () => db.close();
        tx.onerror = () => reject(tx.error || new Error("IndexedDB transaction failed"));
      }),
  );
}

export async function saveOfflineAudio(
  bookId: string,
  chapterId: string,
  blob: Blob,
): Promise<void> {
  await withStore<void>("readwrite", (store) =>
    store.put({
      bookId,
      chapterId,
      blob,
      updatedAt: Date.now(),
    } satisfies OfflineAudioRecord),
  );
}

export async function getOfflineAudio(
  bookId: string,
  chapterId: string,
): Promise<Blob | null> {
  const record = await withStore<OfflineAudioRecord | undefined>("readonly", (store) =>
    store.get([bookId, chapterId]),
  );
  return record?.blob || null;
}

export async function listOfflineChapterIds(bookId: string): Promise<string[]> {
  const keys = await withStore<[string, string][]>("readonly", (store) =>
    store.getAllKeys(bookRange(bookId)),
  );
  return keys.map(([, chapterId]) => chapterId);
}

/** Removes every downloaded chapter of the book. */
export async function removeOfflineAudio(bookId: string): Promise<void> {
  await withStore<void>("readwrite", (store) => store.delete(bookRange(bookId)));
}

/** One entry per book, totalling its downloaded chapters. */
export async function listOfflineAudioMeta(): Promise<OfflineAudioMeta[]> {
  const records = await withStore<OfflineAudioRecord[]>("readonly", (store) =>
    store.getAll(),
  );

  const byBook = new Map<string, OfflineAudioMeta>();
  for (const { bookId, blob, updatedAt } of records) {
    const meta = byBook.get(bookId);
    byBook.set(bookId, {
      bookId,
      sizeBytes: (meta?.sizeBytes ?? 0) + blob.size,
      updatedAt: Math.max(meta?.updatedAt ?? 0, updatedAt),
    });
  }
  return Array.from(byBook.values());
}

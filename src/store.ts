import type { Pack } from './pack';

let opening: Promise<IDBDatabase> | undefined;
function open(): Promise<IDBDatabase> {
  return (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('passnotes', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('packs', { keyPath: 'id' });
    req.onsuccess = () => { req.result.onclose = () => { opening = undefined; }; resolve(req.result); };
    req.onerror = () => reject(req.error);
  }).catch((e) => { opening = undefined; throw e; }));
}

async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('packs', mode), req = work(tx.objectStore('packs'));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('Storage failed.'));
  });
}

export const allPacks = async () => (await run<Pack[]>('readonly', (s) => s.getAll())).sort((a, b) => b.updatedAt - a.updatedAt);
export const getPack = (id: string) => run<Pack | undefined>('readonly', (s) => s.get(id));
export const putPack = (p: Pack) => run('readwrite', (s) => s.put(p));
export const deletePack = (id: string) => run('readwrite', (s) => s.delete(id));

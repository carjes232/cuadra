// Keep local photos as File objects. A revision prevents stale tabs from
// replacing another tab's drafts or undoing a deletion.
export async function draftStore(key) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open("cuadra-inbox", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("drafts");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  db.onversionchange = () => db.close();
  const saved = await new Promise((resolve, reject) => {
    const read = db.transaction("drafts").objectStore("drafts").get(key);
    read.onsuccess = () => resolve(read.result);
    read.onerror = () => reject(read.error);
  });
  let revision = saved?.revision;
  return {
    saved,
    write(value) {
      return new Promise((resolve, reject) => {
        const tx = db.transaction("drafts", "readwrite");
        const store = tx.objectStore("drafts");
        const check = store.get(key);
        const next = value ? crypto.randomUUID() : undefined;
        check.onsuccess = () => {
          if (check.result?.revision !== revision) {
            tx.abort();
            return;
          }
          if (value) store.put({ ...value, revision: next }, key);
          else store.delete(key);
        };
        tx.onabort = () => reject(Error("Draft storage changed or is full."));
        tx.oncomplete = () => {
          revision = next;
          resolve();
        };
      });
    },
  };
}
export async function removeInbox(key) {
  const store = await draftStore(key);
  await store.write(null);
}

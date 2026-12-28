import {
  personalBook,
  restore,
  storageKey,
  journalVersion,
} from "./journal.js";

// No writes until the user opts in. A stale tab must not silently undo a deletion.
export function journalStore(getStorage) {
  let snapshot = null;
  const state = {
    books: [personalBook()],
    enabled: false,
    message: "",
    load() {
      try {
        snapshot = getStorage().getItem(storageKey);
        if (snapshot === null) return;
        state.books = restore(snapshot);
        state.enabled = true;
      } catch {
        state.message =
          "Could not open saved data. Using a temporary journal. Your saved copy was left alone.";
      }
    },
    save() {
      try {
        const storage = getStorage();
        if (storage.getItem(storageKey) !== snapshot) {
          state.changedElsewhere();
          return;
        }
        const data = JSON.stringify({
          version: journalVersion,
          books: state.books,
        });
        storage.setItem(storageKey, data);
        snapshot = data;
        state.enabled = true;
        state.message = "";
      } catch {
        state.enabled = false;
        state.message =
          "Save failed. Keep this tab open and check browser storage.";
      }
    },
    changedElsewhere() {
      state.enabled = false;
      state.message =
        "Saved data changed in another tab. Saving paused. Reload to open the latest copy and discard unsaved edits.";
    },
    clear() {
      const storage = getStorage();
      if (storage.getItem(storageKey) !== snapshot)
        return state.changedElsewhere();
      storage.removeItem(storageKey);
      snapshot = null;
      state.enabled = false;
      state.message = "";
    },
    get hasCopy() {
      return snapshot !== null;
    },
  };
  state.load();
  return state;
}

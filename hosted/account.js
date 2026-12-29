import { setupSharing } from "./shared.js";
import { syncDrafts } from "./sync.js";
import { removeInbox } from "./drafts.js";
import { restore, journalVersion } from "./journal.js";
const $ = (s) => document.querySelector(s);
export async function openAccount() {
  let data;
  try {
    const result = await fetch("/api/journal", { cache: "no-store" });
    if (result.status === 401) {
      location.replace("/");
      return new Promise(() => {});
    }
    if (!result.ok) throw Error();
    data = await result.json();
    data.books = restore(data.journal);
  } catch {
    $("#connecting").textContent =
      "Could not open your account. Check your connection and reload.";
    throw Error("Account unavailable");
  }
  const { name, guard, books } = data;
  let inbox = data.inbox ?? null,
    savedInbox = JSON.stringify(inbox),
    invalidInbox = false;
  let revision = data.revision,
    saved = JSON.stringify({ version: journalVersion, books }),
    saving = false,
    problem = "",
    blocked = false;
  const snapshot = () => JSON.stringify({ version: journalVersion, books });
  const changed = () =>
    snapshot() !== saved ||
    JSON.stringify(inbox) !== savedInbox ||
    invalidInbox;
  const channel = new BroadcastChannel("cuadra-account");
  function leave() {
    document.body.replaceChildren();
    location.replace("/");
  }
  channel.onmessage = () => {
    if (!state.dirty) leave();
    else
      conflict("Account changed. Export your unsaved copy before reloading.");
  };
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) location.reload();
  });
  window.addEventListener("pagehide", (e) => {
    if (e.persisted) document.body.hidden = true;
  });
  const post = (path, body) =>
    fetch("/api/" + path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Journal-Session": guard,
      },
      body: JSON.stringify(body),
    });
  function conflict(text) {
    blocked = true;
    problem = text;
    display();
  }
  function display() {
    $("#storage").textContent = name + " · Account";
    $("#storage-error").textContent = problem;
    $("#retry").hidden = !problem || blocked;
    $("#sync").textContent = problem
      ? "Unsaved changes"
      : saving
        ? "Saving…"
        : "Saved to account";
    $("#logout").disabled = saving;
    const status = $("#cloud-status");
    if (status)
      status.textContent =
        problem ||
        (saving
          ? "Saving to account…"
          : inbox === null
            ? "Sync off"
            : "Account inbox saved · Refresh other devices to update.");
  }
  async function save() {
    if (saving || blocked || invalidInbox) return;
    problem = "";
    saving = true;
    display();
    try {
      while (changed() && !invalidInbox) {
        const journal = snapshot();
        const nextInbox = JSON.stringify(inbox);
        const r = await post("journal", {
          revision,
          journal,
          ...(savedInbox !== nextInbox ? { inbox } : {}),
        });
        if ([401, 403, 409].includes(r.status)) {
          conflict(
            "Account changed elsewhere. Your edits were not saved. Copy draft changes and export journal edits before reloading.",
          );
          return;
        }
        if (!r.ok) {
          problem =
            r.status === 413
              ? "Journal or inbox too large. Reduce drafts or export the journal."
              : "Save failed. Keep this tab open and retry.";
          return;
        }
        revision = (await r.json()).revision;
        saved = journal;
        savedInbox = nextInbox;
      }
    } catch {
      problem = "Connection lost. Keep this tab open and retry saving.";
    } finally {
      saving = false;
      display();
    }
  }
  const panel = document.createElement("dialog");
  panel.id = "account-panel";
  panel.setAttribute("aria-label", "Account settings");
  panel.innerHTML = `<h2>Account</h2><p></p>
 <p>Free preview · Refresh to see edits from another device. Your journal is stored on the server. The operator can read it. Avoid sensitive data.</p>
 <button id="download">Export journal</button>
 <details id="import-settings"><summary>Restore journal</summary>
 <p>Export first to keep a copy. Restoring replaces private groups and personal entries. Shared groups are unaffected. Only open a Cuadra JSON export you trust.</p>
 <label>Journal file<input type="file" accept=".json,application/json" id="import-file"></label>
 <p id="preview-import" aria-live="polite"></p><button id="replace-journal" disabled>Replace journal</button></details>
 <details><summary>Signed-in sessions</summary><p id="sessions"></p><button id="revoke">Sign out other sessions</button></details>
 <details id="recovery-settings"><summary>Recovery code</summary>
 <p>Save this one-use code with your username in a password manager. Creating a code or changing your password invalidates the previous code. Anyone with your username and code can reset your password.</p>
 <label>Confirm current password<input id="recovery-pass" type="password" autocomplete="current-password" maxlength="128"></label>
 <button id="generate">Create new code</button>
 <div id="generated" hidden><label>Save before closing<input id="recovery-value" readonly autocomplete="off"></label></div></details>
 <details id="change-settings"><summary>Change password</summary>
 <label>Current password<input id="current" type="password" autocomplete="current-password" maxlength="128"></label>
 <label>New password · 15–128 characters<input id="next" type="password" autocomplete="new-password" maxlength="128"></label>
 <button id="change-pass">Update and sign out everywhere</button></details>
 <details id="delete-settings"><summary>Delete account</summary>
 <p>This permanently deletes shared groups you own and removes your account and journal from the live database and signs out all devices.</p>
 <label>Confirm password<input id="delete-pass" type="password" autocomplete="current-password" maxlength="128"></label>
 <button id="erase">Permanently delete account</button></details>
 <p><a href="/privacy" target="_blank" rel="noopener">Privacy and use</a></p>
 <p role="alert"></p><button id="dismiss">Close</button>`;
  document.body.append(panel);
  panel.querySelector("p").textContent = "Signed in as " + name;
  $("#dismiss").onclick = () => panel.close();
  const status = panel.querySelector("[role=alert]");
  const file = $("#import-file"),
    replace = $("#replace-journal"),
    preview = $("#preview-import");
  let candidate;
  function clearImport() {
    candidate = null;
    replace.disabled = true;
    preview.textContent = "";
  }
  file.onchange = async () => {
    clearImport();
    const source = file.files[0];
    if (!source) return;
    try {
      if (source.size > 1048576) throw Error();
      const text = await source.text();
      if (source !== file.files[0]) return;
      const imported = restore(text);
      const journal = JSON.stringify({
        version: journalVersion,
        books: imported,
      });
      if (new Blob([JSON.stringify({ revision, journal })]).size > 1048576)
        throw Error();
      candidate = journal;
      preview.textContent =
        "Groups · " +
        (imported.length - 1) +
        " · Entries · " +
        imported.reduce((n, b) => n + b.entries.length, 0);
      replace.disabled = false;
    } catch {
      if (source === file.files[0])
        preview.textContent =
          "Choose a valid Cuadra export that fits the 1 MiB save limit.";
    }
  };
  replace.onclick = async () => {
    if (!candidate) return;
    if (state.dirty || blocked) {
      preview.textContent =
        "Resolve unsaved changes and reload before restoring.";
      return;
    }
    if (!confirm("Replace your entire saved journal? This cannot be undone."))
      return;
    replace.disabled = file.disabled = $("#dismiss").disabled = true;
    panel.oncancel = (e) => e.preventDefault();
    try {
      const r = await post("journal", { revision, journal: candidate });
      if (r.ok) {
        location.reload();
        return;
      }
      preview.textContent =
        "Restore refused. Export any changes and reload to check your latest journal.";
    } catch {
      preview.textContent =
        "Connection lost. Reload to check which journal was saved.";
    } finally {
      file.disabled = $("#dismiss").disabled = false;
      panel.oncancel = null;
    }
  };
  $("#sessions").textContent =
    "Active sessions at page load · " + data.sessions;
  $("#revoke").onclick = async () => {
    try {
      if ((await post("revoke", {})).ok) {
        $("#sessions").textContent =
          "Other sessions signed out. Already open pages may still show old data.";
        return;
      }
    } catch {}
    status.textContent =
      "Could not sign out other sessions. Reload and try again.";
  };
  const generated = $("#generated"),
    code = $("#recovery-value"),
    generate = $("#generate");
  generate.onclick = async () => {
    generate.disabled = true;
    generated.hidden = true;
    code.value = "";
    status.textContent = "";
    const input = $("#recovery-pass");
    try {
      const response = post("recovery-code", { password: input.value });
      input.value = "";
      const r = await response;
      if (!r.ok) throw Error();
      const result = await r.json();
      if (!panel.open) return;
      code.value = result.code;
      generated.hidden = false;
      code.select();
    } catch {
      status.textContent =
        "Code unavailable. Check your password and session, then create a fresh code.";
    } finally {
      generate.disabled = false;
    }
  };
  panel.onclose = () => {
    clearImport();
    generated.hidden = true;
    panel.querySelectorAll("input").forEach((i) => (i.value = ""));
    panel.querySelectorAll("details").forEach((d) => (d.open = false));
    panel.querySelector("[role=alert]").textContent = "";
  };
  $("#download").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([snapshot()], { type: "application/json" }),
    );
    a.download = "cuadra-journal.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  async function end(remove) {
    const where = remove
      ? panel.querySelector("[role=alert]")
      : $("#storage-error");
    if (saving) {
      where.textContent = "Wait for saving to finish.";
      return;
    }
    if (
      !remove &&
      state.dirty &&
      !confirm("Discard unsaved changes and sign out?")
    )
      return;
    if (
      remove &&
      !confirm(
        "Delete your account, journal and groups you own? Past expenses in other groups remain.",
      )
    )
      return;
    try {
      const response = await post(
        remove ? "delete" : "logout",
        remove ? { password: $("#delete-pass").value } : {},
      );
      if (response.ok || (!remove && response.status === 401)) {
        if (remove)
          await removeInbox(data.inboxKey).catch(() =>
            alert("Account deleted. Clear site data to remove local drafts."),
          );
        blocked = true;
        state.dirtyOverride = false;
        channel.postMessage("signed-out");
        leave();
        return;
      }
      where.textContent = remove
        ? "Check your password and session, then retry."
        : "Session changed. Reload to continue.";
    } catch {
      where.textContent = "Connection lost. Try again.";
    }
  }
  const state = {
    books,
    inboxKey: data.inboxKey,
    inbox,
    get synchronizing() {
      return saving || blocked;
    },
    setInbox(queue) {
      try {
        inbox = syncDrafts(queue);
        invalidInbox = false;
      } catch {
        invalidInbox = true;
        problem = "Invalid inbox edits. Check draft fields or disable sync.";
        display();
        return;
      }
      save();
    },
    enabled: true,
    message: "",
    get dirty() {
      return this.dirtyOverride ?? (saving || changed());
    },
    save,
    display,
    manage() {
      panel.showModal();
    },
  };
  $("#logout").onclick = () => end(false);
  $("#change-pass").onclick = async () => {
    const status = panel.querySelector("[role=alert]");
    if (state.dirty) {
      status.textContent = "Save your changes before changing the password.";
      return;
    }
    $("#change-pass").disabled = true;
    try {
      const r = await post("password", {
        password: $("#current").value,
        next: $("#next").value,
      });
      if (!r.ok) {
        status.textContent =
          "Check the current password and choose a different new password of 15–128 characters.";
        return;
      }
      channel.postMessage("signed-out");
      leave();
    } catch {
      status.textContent =
        "Connection lost. Sign in again to check your password.";
    } finally {
      $("#change-pass").disabled = false;
    }
  };
  $("#erase").onclick = () => end(true);
  const manageGoogle = async (action) => {
    const status = panel.querySelector("[role=alert]");
    if (state.dirty) {
      status.textContent = "Save your changes first.";
      return;
    }
    if (
      action === "delete" &&
      !confirm("Continue to Google to permanently delete this account?")
    )
      return;
    try {
      const response = await post("google/start", {
        action,
        password: $("#link-password")?.value,
      });
      if (!response.ok) {
        status.textContent = "Check your password or session and try again.";
        return;
      }
      location.assign("/google/" + action);
    } catch {
      status.textContent = "Check your connection and try again.";
    }
  };
  if (!data.password) {
    $("#recovery-settings").remove();
    $("#change-settings").remove();
    $("#delete-settings").remove();
  }
  if (data.google && data.linked) {
    $("#download").insertAdjacentHTML(
      "afterend",
      "<p>Google account linked</p>",
    );
    if (!data.password) {
      $("#dismiss").insertAdjacentHTML(
        "beforebegin",
        '<button id="remove-google">Delete account with Google</button><small>Deleting your account also deletes shared groups you own. Past expenses in other groups remain.</small>',
      );
      $("#remove-google").onclick = () => manageGoogle("delete");
    }
  } else if (data.google && data.password) {
    $("#download").insertAdjacentHTML(
      "afterend",
      '<details><summary>Link Google account</summary><label>Confirm your Cuadra password<input id="link-password" type="password" autocomplete="current-password" maxlength="128"></label><button id="link-google">Continue with Google</button></details>',
    );
    $("#link-google").onclick = () => manageGoogle("link");
  }
  $("#retry").onclick = save;
  $("#connecting").remove();
  $("#workspace").hidden = false;
  $("#reset").hidden = true;
  setupSharing(post, name);
  return state;
}

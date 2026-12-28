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
  let revision = data.revision,
    saved = JSON.stringify({ version: journalVersion, books }),
    saving = false,
    problem = "",
    blocked = false;
  const snapshot = () => JSON.stringify({ version: journalVersion, books });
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
  }
  async function save() {
    if (saving || blocked) return;
    problem = "";
    saving = true;
    display();
    try {
      while (snapshot() !== saved) {
        const journal = snapshot();
        const r = await post("journal", { revision, journal });
        if ([401, 403, 409].includes(r.status)) {
          conflict(
            "This journal or session changed elsewhere. Export your edits from Account before reloading. The saved copy was not overwritten.",
          );
          return;
        }
        if (!r.ok) {
          problem =
            r.status === 413
              ? "Journal too large. Export it from Account."
              : "Save failed. Keep this tab open and retry.";
          return;
        }
        revision = (await r.json()).revision;
        saved = journal;
      }
    } catch {
      problem = "Connection lost. Keep this tab open and retry saving.";
    } finally {
      saving = false;
      display();
    }
  }
  const panel = document.createElement("dialog");
  panel.setAttribute("aria-label", "Account settings");
  panel.innerHTML = `<h2>Account</h2><p></p>
 <p>Free preview · Refresh to see edits from another device. Your journal is stored on the server. The operator can read it. Avoid sensitive data.</p>
 <button id="download">Export journal</button>
 <details id="change-settings"><summary>Change password</summary>
 <label>Current password<input id="current" type="password" autocomplete="current-password" maxlength="128"></label>
 <label>New password · 15–128 characters<input id="next" type="password" autocomplete="new-password" maxlength="128"></label>
 <button id="change-pass">Update and sign out everywhere</button></details>
 <details id="delete-settings"><summary>Delete account</summary>
 <p>This permanently removes your account and journal from the live database and signs out all devices.</p>
 <label>Confirm password<input id="delete-pass" type="password" autocomplete="current-password" maxlength="128"></label>
 <button id="erase">Permanently delete account</button></details>
 <p role="alert"></p><button id="dismiss">Close</button>`;
  document.body.append(panel);
  panel.querySelector("p").textContent = "Signed in as " + name;
  $("#dismiss").onclick = () => panel.close();
  panel.onclose = () => {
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
      !confirm("Permanently delete your account and all saved expenses?")
    )
      return;
    try {
      const response = await post(
        remove ? "delete" : "logout",
        remove ? { password: $("#delete-pass").value } : {},
      );
      if (response.ok || (!remove && response.status === 401)) {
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
    enabled: true,
    message: "",
    get dirty() {
      return this.dirtyOverride ?? (saving || saved !== snapshot());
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
        '<button id="remove-google">Delete account with Google</button>',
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
  return state;
}

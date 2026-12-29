import { escape as h } from "./html.js";
import { currencyOptions, money, decimal } from "./money.js";
import { readImage, readerReady } from "./reader.js";
import { parseReceipt } from "./receipt.js";
import { holds } from "./imports.js";
import { localDate } from "./calendar.js";

export function setupSharing(post, username) {
  const dialog = document.createElement("dialog");
  dialog.id = "groups-panel";
  dialog.setAttribute("aria-labelledby", "groups-title");
  document.body.append(dialog);
  const $ = (s) => dialog.querySelector(s);
  const alias =
    '<label>Your name in the group<input name="alias" maxlength="40" required autocomplete="off"></label>';
  let busy = false;
  let timer, scan, preview;
  function stop() {
    clearInterval(timer);
    timer = undefined;
    scan?.abort();
    if (preview) URL.revokeObjectURL(preview);
    scan = preview = undefined;
    submit = undefined;
  }
  dialog.onclose = () => {
    if (dialog.open) return;
    stop();
    dialog.replaceChildren();
  };
  // Ignore late responses after navigating or starting an edit.
  function watch(body, update) {
    let pending = false;
    const current = (timer = setInterval(async () => {
      if (document.hidden || busy || pending || !dialog.open) return;
      pending = true;
      const valid = () =>
        current === timer && !busy && dialog.open && !document.hidden;
      try {
        const response = await post("groups", body);
        if (!response.ok) {
          if (valid() && [401, 403, 404].includes(response.status)) {
            render("Group unavailable", back);
            $("#group-error").textContent =
              "Check your sign-in and group access.";
            return;
          }
          throw Error();
        }
        const data = await response.json();
        if (!valid()) return;
        $("#group-live").textContent = "Updates every 5 seconds";
        update(data);
      } catch {
        if (valid()) $("#group-live").textContent = "Updates paused. Retrying…";
      } finally {
        pending = false;
      }
    }, 5000));
  }
  const live =
    '<small id="group-live" role="status">Updates every 5 seconds</small>';
  async function api(action, fields = {}) {
    const r = await post("groups", { action, ...fields });
    if (!r.ok && action === "view" && [401, 403, 404].includes(r.status))
      render("Group unavailable", back);
    if (!r.ok)
      throw Error(
        {
          400: "Check the fields and select at least one person.",
          401: "Sign in again.",
          403: "You do not have permission.",
          404: "This invitation or group is unavailable. Check access or ask for a new link.",
          409: "Check for an existing membership, duplicate name or group limit. Refresh before retrying.",
          429: "Too many requests. Try again later.",
        }[r.status] || "Could not save. Refresh to check before retrying.",
      );
    return r.json();
  }
  async function task(fn) {
    if (busy) return;
    busy = true;
    try {
      if ($("#group-error")) $("#group-error").textContent = "";
      await fn();
    } catch (err) {
      if ($("#group-error")) {
        $("#group-error").textContent = err.message;
        $("#group-error").scrollIntoView({ block: "nearest" });
      }
    } finally {
      busy = false;
    }
  }
  function render(title, body) {
    if (busy && !dialog.open) return;
    stop();
    dialog.innerHTML = `<div class="group-head"><h2 id="groups-title">${h(title)}</h2><button id="group-close">Close</button></div><div class="group-body">${body}<p id="group-error" role="alert"></p></div>`;
    $("#group-close").onclick = () => dialog.close();
    if (!dialog.open) dialog.showModal();
    const form = $("form");
    if (form)
      form.onsubmit = (e) => {
        e.preventDefault();
        task(() => submit(form));
      };
    if ($("#groups-back")) $("#groups-back").onclick = () => task(home);
    dialog.scrollTop = 0;
  }
  const back = '<button id="groups-back">‹ All shared groups</button>';
  let submit;
  function join(token) {
    render(
      "Group invitation",
      `<p>Signed in as <b>${h(username)}</b>. Check your account before requesting access.</p><p>Only the owner sees your request. After approval you can see the full group history and add expenses. Your personal journal stays private.</p><form>${alias}<button class="primary">Request access</button></form><button id="decline">Discard invitation</button>`,
    );
    $("#decline").onclick = () => {
      sessionStorage.removeItem("cuadra-invite");
      dialog.close();
    };
    submit = async (form) => {
      await api("request", { token, alias: form.elements.alias.value });
      sessionStorage.removeItem("cuadra-invite");
      await home();
    };
  }
  async function home(data) {
    data ??= await api("list");
    const { groups, waiting } = data;
    if (!dialog.open) return;
    render(
      "Shared groups",
      `<p>Share a trip, dinner or household. Each member can add expenses. Your personal journal and budgets stay separate.</p>${live}
 ${waiting.map((r, i) => `<div class="group-card"><b>Waiting for approval · ${h(r.alias)}</b><p>Tell the owner this code privately · <strong>${r.code}</strong></p><button data-withdraw="${i}">Withdraw request</button></div>`).join("")}
 ${groups.map((g) => `<button class="group-row" data-space="${g.id}">${h(g.title)} · ${g.currency} ›</button>`).join("")}
 <button id="group-create" class="primary">Create shared group</button> <button id="group-refresh">Refresh</button>`,
    );
    watch({ action: "list" }, (next) => {
      if (JSON.stringify(next) !== JSON.stringify(data)) task(() => home(next));
    });
    $("#group-refresh").onclick = () => task(home);
    for (const el of dialog.querySelectorAll("[data-space]"))
      el.onclick = () => task(() => view(el.dataset.space));
    for (const el of dialog.querySelectorAll("[data-withdraw]"))
      el.onclick = () =>
        task(async () => {
          await api("withdraw", { invite: waiting[el.dataset.withdraw].id });
          await home();
        });
    $("#group-create").onclick = () => {
      render(
        "Create shared group",
        `${back}<form><label>Group name<input name="title" required maxlength="80" placeholder="Weekend trip"></label>${alias}<label>Group currency<select name="currency">${currencyOptions()}</select></label><small>All expenses use this currency. Approved members see all past and future group entries.</small><button class="primary">Create group</button></form>`,
      );
      submit = async (form) =>
        view(
          (await api("create", Object.fromEntries(new FormData(form)))).space,
        );
    };
  }
  async function view(space, issued, next) {
    const g = next ?? (await api("view", { space }));
    if (!dialog.open) return;
    const fmt = (n) => money(n, g.currency);
    const who = (i) => h(g.members[i].name);
    const active = g.members.filter((m) => m.active);
    if (issued && !g.invites.some((v) => v.id === issued.invite && !v.alias))
      issued = null;
    const scroll = dialog.scrollTop,
      expanded = $("details")?.open;
    const left = g.budget - g.total;
    const inviteUrl = issued ? location.origin + "/join#" + issued.token : "";
    render(
      g.title,
      `${back} <button id="group-refresh">Refresh</button>${live}
 <div class="group-card"><small>Group spending · ${active.length} active</small><strong>${fmt(g.total)}</strong>
 ${g.budget ? `<progress aria-label="Group budget used" max="${g.budget}" value="${g.total}"></progress><p class="${left < 0 ? "over" : ""}">${fmt(Math.abs(left))} ${left < 0 ? "over budget" : "left"} · ${fmt(g.budget)} budget</p>` : ""}
 ${g.owner ? `<button id="group-budget">${g.budget ? "Edit" : "Set"} group budget</button>` : ""}
 ${g.rows.map((r, i) => `<p>${who(i)}${g.members[i].id === g.me ? " (you)" : ""}${g.members[i].active ? "" : " (left)"} · ${r.net > 0 ? "gets back" : r.net < 0 ? "owes" : "settled"} ${r.net ? fmt(Math.abs(r.net)) : ""}</p>`).join("")}
 ${g.transfers.length ? "<b>Suggested repayments</b>" : ""}
 ${g.transfers.map((t) => `<p>${h(t.from)} → ${h(t.to)} · ${fmt(t.amount)}</p>`).join("")}</div>
 <button id="group-add" class="primary">Add expense</button> <button id="group-scan">Scan receipt</button> ${g.owner ? '<button id="group-invite">Invite someone</button>' : ""}
 ${issued ? `<div class="group-card"><label>Single-use link · expires in 24 hours<input id="group-url" readonly value="${h(inviteUrl)}"></label><button id="group-copy">Copy link</button> ${navigator.share ? '<button id="group-share">Share link</button>' : ""}<small>Copy before closing. Send privately. Verify their code before approving.</small></div>` : ""}
 ${g.invites.length ? "<h3>Invitations</h3>" : ""}
 ${g.invites.map((v, i) => `<div class="group-card">${v.alias ? `<b>${h(v.alias)} requested access</b><p>Check their code · ${v.code}</p><button data-approve="${i}">Approve</button>` : `Open link · expires ${h(new Date(v.expires).toLocaleString())} `}<button data-revoke="${i}">${v.alias ? "Reject" : "Revoke"}</button></div>`).join("")}
 <h3>Expenses</h3>
 ${
   g.entries
     .slice()
     .reverse()
     .map(
       (e) =>
         `<div class="group-card"><b>${h(e.label)} · ${fmt(e.amount)}</b><small>${e.date} · Paid by ${who(e.payer)} · Added by ${who(e.author)}</small><p>Split equally · ${e.participants.map(who).join(", ")}</p>${e.mine ? `<button data-undo="${e.id}">Remove expense</button>` : ""}</div>`,
     )
     .join("") ||
   "<small>No expenses yet. Add a purchase when you’re ready.</small>"
 }
 <details><summary>Manage membership</summary><small>Leaving or removing someone keeps their name, balances and past entries.</small>
 ${
   g.owner
     ? active
         .filter((m) => m.id !== g.me)
         .map(
           (m) => `<button data-remove="${m.id}">Remove ${h(m.name)}</button>`,
         )
         .join("")
     : ""
 }
 <button id="group-exit">${g.owner ? "Delete group for everyone" : "Leave group"}</button></details>`,
    );
    if (next) {
      $("details").open = expanded;
      dialog.scrollTop = scroll;
    }
    watch({ action: "view", space, known: g.revision }, (data) => {
      if (!data.unchanged) task(() => view(space, issued, data));
    });
    const refresh = () => view(space);
    if (g.owner)
      $("#group-budget").onclick = () => {
        render(
          "Group budget",
          `<p>${h(g.title)} · A target for all expenses, visible to everyone. Spending above it is allowed.</p>
      <form><label>Total budget · ${g.currency}<input name="amount" inputmode="decimal" required value="${g.budget ? decimal(g.budget) : ""}"></label><button class="primary">Save budget</button></form>
      ${g.budget ? '<button id="group-clear">Remove budget</button>' : ""} <button id="group-cancel">Cancel</button>`,
        );
        const save = async (amount) => {
          await api("budget", { space, amount });
          await refresh();
        };
        submit = (form) => save(form.elements.amount.value);
        if ($("#group-clear"))
          $("#group-clear").onclick = () => task(() => save(null));
        $("#group-cancel").onclick = () => task(refresh);
      };
    $("#group-refresh").onclick = () => task(refresh);
    if (g.owner)
      $("#group-invite").onclick = () =>
        task(async () => view(space, await api("invite", { space })));
    if (issued) {
      $("#group-url").onclick = (e) => e.target.select();
      $("#group-copy").onclick = async () => {
        try {
          await navigator.clipboard.writeText(inviteUrl);
          $("#group-copy").textContent = "Copied";
        } catch {
          $("#group-url").select();
        }
      };
      if ($("#group-share"))
        $("#group-share").onclick = () =>
          navigator.share({ url: inviteUrl }).catch(() => {});
    }
    for (const action of ["approve", "revoke", "remove", "undo"]) {
      for (const el of dialog.querySelectorAll("[data-" + action + "]"))
        el.onclick = () =>
          task(async () => {
            const value = el.dataset[action],
              v = g.invites[value];
            if (
              !confirm(
                action === "approve"
                  ? "Verified the code with this person? They will see all expenses and can add purchases."
                  : el.textContent + "?",
              )
            )
              return;
            await api(action, {
              space,
              ...(action === "remove"
                ? { member: Number(value) }
                : action === "undo"
                  ? { id: value }
                  : { invite: v.id, code: v.code }),
            });
            await refresh();
          });
    }
    $("#group-exit").onclick = () =>
      task(async () => {
        if (
          !confirm(
            g.owner
              ? "Permanently delete all shared expenses and invitations for everyone?"
              : "Leave and lose access to this group?",
          )
        )
          return;
        await api(g.owner ? "delete" : "leave", { space });
        await home();
      });
    $("#group-add").onclick = () => expense();
    $("#group-scan").onclick = () => {
      render(
        "Scan receipt",
        `<p>${h(g.title)} · ${g.currency}</p><p>The photo stays on this device. Review the total and choose who shares it before posting.</p>
      ${
        readerReady
          ? `<form><label>Receipt image<input type="file" required name="photo" accept="image/png,image/jpeg,image/webp"></label>
      <label>Receipt language<select name="language"><option value="eng">English</option><option value="spa">Spanish</option></select></label>
      <button class="primary">Read receipt</button></form>`
          : "<p>The local reader is unavailable. Enter the expense manually.</p>"
      }
      <button id="group-manual">Enter manually</button> <button id="group-cancel">Cancel</button>`,
      );
      $("#group-manual").onclick = () => expense();
      $("#group-cancel").onclick = () => {
        if (busy && scan) scan.abort();
        else task(refresh);
      };
      submit = async (form) => {
        scan = new AbortController();
        const signal = scan.signal,
          file = form.elements.photo.files[0];
        const button = $("form button");
        button.textContent = "Reading on this device…";
        for (const el of form.elements) el.disabled = true;
        try {
          const text = await readImage(
            file,
            signal,
            form.elements.language.value,
          );
          signal.throwIfAborted();
          if (!dialog.open) return;
          const draft = parseReceipt(text, "Group", g.currency);
          if (draft.amount <= 0 || draft.currency !== g.currency)
            throw Error("Check the receipt total and group currency.");
          expense(draft, file);
        } catch (error) {
          if (!signal.aborted) throw error;
          if (dialog.open && form.isConnected) await refresh();
        } finally {
          for (const el of form.elements) el.disabled = false;
          button.textContent = "Read receipt";
        }
      };
    };
    function expense(draft, file) {
      const id = crypto.randomUUID();
      render(
        draft ? "Review receipt" : "Add shared expense",
        `<p>${h(g.title)} · Visible to everyone in this group</p>
 ${
   draft
     ? `<img id="group-photo" alt="Your receipt for comparison"><small>Only the confirmed expense and split are shared. Check the total in ${g.currency}. The photo and item lines stay private.</small>
 ${draft.chosenCurrency ? "<b>No currency detected. Verify the group currency.</b>" : ""}
 ${draft.skippedLines ? "<p>Some lines could not be read.</p>" : ""}
 <b>${h(holds(draft).join(" · "))}</b>
 ${draft.items?.length ? `<details><summary>Check ${draft.items.length} item lines</summary>${draft.items.map((i) => `<p>${h(i.label)} · ${fmt(i.amount)}</p>`).join("")}</details>` : ""}`
     : ""
 }
 <form>
 <label>Description<input name="label" maxlength="120" required></label>
 <label>Amount · ${g.currency}<input name="amount" inputmode="decimal" required></label>
 <label>Date<input type="date" name="date" required value="${localDate()}"></label>
 <label>Paid by<select name="payer">${active.map((m) => `<option value="${m.id}" ${m.id === g.me ? "selected" : ""}>${h(m.name)}</option>`).join("")}</select></label>
 <fieldset><legend>Split equally between</legend>${active.map((m) => `<label><input type="checkbox" name="share" value="${m.id}" checked> ${h(m.name)}</label>`).join("")}</fieldset>
 ${draft ? '<label><input id="group-checked" type="checkbox" required> I checked the currency, total and split.</label>' : ""}
 <button class="primary">Confirm expense</button></form><button id="group-cancel">Cancel</button>`,
      );
      $("#group-cancel").onclick = () => task(refresh);
      if (draft) {
        preview = URL.createObjectURL(file);
        $("#group-photo").src = preview;
        const fields = $("form").elements;
        fields.label.value = draft.label || "";
        fields.amount.value = decimal(draft.amount);
        fields.date.value = draft.date || "";
        $("form").oninput = (e) => {
          if (e.target !== $("#group-checked"))
            $("#group-checked").checked = false;
        };
      }
      submit = async (form) => {
        const data = new FormData(form);
        await api("add", {
          space,
          id,
          label: data.get("label"),
          amount: data.get("amount"),
          date: data.get("date"),
          payer: Number(data.get("payer")),
          participants: data.getAll("share").map(Number),
        });
        await refresh();
      };
    }
  }
  function open() {
    let token;
    try {
      token = sessionStorage.getItem("cuadra-invite");
    } catch {}
    if (token) return join(token);
    render("Shared groups", "Loading…");
    task(home);
  }
  document.querySelector("#shared").onclick = open;
  try {
    if (sessionStorage.getItem("cuadra-invite")) open();
  } catch {}
}

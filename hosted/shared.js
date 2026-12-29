import { escape as h } from "./html.js";
import { currencyOptions, money } from "./money.js";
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
  async function home() {
    const { groups, waiting } = await api("list");
    if (!dialog.open) return;
    render(
      "Shared groups",
      `<p>Share a trip, dinner or household. Each member can add expenses. Refresh to see new requests and purchases. Your personal journal and budgets stay separate.</p>
 ${waiting.map((r, i) => `<div class="group-card"><b>Waiting for approval · ${h(r.alias)}</b><p>Tell the owner this code privately · <strong>${r.code}</strong></p><button data-withdraw="${i}">Withdraw request</button></div>`).join("")}
 ${groups.map((g) => `<button class="group-row" data-space="${g.id}">${h(g.title)} · ${g.currency} ›</button>`).join("")}
 <button id="group-create" class="primary">Create shared group</button> <button id="group-refresh">Refresh</button>`,
    );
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
  async function view(space, issued) {
    const g = await api("view", { space });
    if (!dialog.open) return;
    const fmt = (n) => money(n, g.currency);
    const who = (i) => h(g.members[i].name);
    const active = g.members.filter((m) => m.active);
    const inviteUrl = issued ? location.origin + "/join#" + issued.token : "";
    render(
      g.title,
      `${back} <button id="group-refresh">Refresh</button>
 <div class="group-card"><small>Group spending · ${active.length} active</small><strong>${fmt(g.total)}</strong>
 ${g.rows.map((r, i) => `<p>${who(i)}${g.members[i].id === g.me ? " (you)" : ""}${g.members[i].active ? "" : " (left)"} · ${r.net > 0 ? "gets back" : r.net < 0 ? "owes" : "settled"} ${r.net ? fmt(Math.abs(r.net)) : ""}</p>`).join("")}
 ${g.transfers.length ? "<b>Suggested repayments</b>" : ""}
 ${g.transfers.map((t) => `<p>${h(t.from)} → ${h(t.to)} · ${fmt(t.amount)}</p>`).join("")}</div>
 <button id="group-add" class="primary">Add expense</button> ${g.owner ? '<button id="group-invite">Invite someone</button>' : ""}
 ${issued ? `<div class="group-card"><label>Single-use link · expires in 24 hours<input id="group-url" readonly value="${h(inviteUrl)}"></label><button id="group-copy">Copy link</button> ${navigator.share ? '<button id="group-share">Share link</button>' : ""}<small>Copy before closing. Send privately. Refresh after they request access. Verify their code before approving.</small></div>` : ""}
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
    const refresh = () => view(space);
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
    $("#group-add").onclick = () => {
      const id = crypto.randomUUID();
      render(
        "Add shared expense",
        `<p>${h(g.title)} · Visible to everyone in this group</p><form>
 <label>Description<input name="label" maxlength="120" required></label>
 <label>Amount · ${g.currency}<input name="amount" inputmode="decimal" required></label>
 <label>Date<input type="date" name="date" required value="${localDate()}"></label>
 <label>Paid by<select name="payer">${active.map((m) => `<option value="${m.id}" ${m.id === g.me ? "selected" : ""}>${h(m.name)}</option>`).join("")}</select></label>
 <fieldset><legend>Split equally between</legend>${active.map((m) => `<label><input type="checkbox" name="share" value="${m.id}" checked> ${h(m.name)}</label>`).join("")}</fieldset>
 <button class="primary">Confirm expense</button></form><button id="group-cancel">Cancel</button>`,
      );
      $("#group-cancel").onclick = () => task(refresh);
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
    };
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

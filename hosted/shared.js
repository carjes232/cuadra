import { escape as h } from "./html.js";
import { currencyOptions, money, decimal, cents, itemCents } from "./money.js";
import { allocation } from "./engine.js";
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
    if (
      r.status === 409 &&
      ["claim", "release", "closeClaims"].includes(action)
    )
      throw Error("The receipt changed. Refresh and check the latest split.");
    if (r.status === 409 && ["confirm", "reject", "read"].includes(action))
      throw Error("The group changed. Refresh and review the latest activity.");
    if (!r.ok && action === "repay" && r.status === 409)
      throw Error(
        "The group changed. Cancel and check the latest balance before recording.",
      );
    if (!r.ok)
      throw Error(
        {
          400: "Check the fields and select at least one person.",
          401: "Sign in again.",
          403: "You do not have permission.",
          404: "This invitation or group is unavailable. Check access or ask for a new link.",
          409: "Check for an existing membership, duplicate name or group limit. Refresh before retrying.",
          422: "This claim would leave a negative share. Ask the author to adjust the discount.",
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
    badge(groups);
    if (!dialog.open) return;
    render(
      "Shared groups",
      `<p>Share a trip, dinner or household. Each member can add expenses. Your personal journal and budgets stay separate.</p>${live}
 ${waiting.map((r, i) => `<div class="group-card"><b>Waiting for approval · ${h(r.alias)}</b><p>Tell the owner this code privately · <strong>${r.code}</strong></p><button data-withdraw="${i}">Withdraw request</button></div>`).join("")}
 ${groups.map((g) => `<button class="group-row" data-space="${g.id}">${h(g.title)} · ${g.currency}${g.unread ? ` · ${g.unread} unread` : ""}${g.requests ? ` · ${g.requests} awaiting approval` : ""} ›</button>`).join("")}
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
      expanded = $("#membership")?.open,
      historyOpen = $("#activity")?.open;
    const unread = g.activity.filter((e) => e.unread).length;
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
 ${g.transfers.map((t, i) => `<p>${h(t.from)} → ${h(t.to)} · ${fmt(t.amount)} ${active.some((m) => m.id === g.me && m.name === t.from) && active.some((m) => m.name === t.to) ? `<button data-pay="${i}">Record repayment</button>` : ""}</p>`).join("")}</div>
 <button id="group-add" class="primary">Add expense</button> <button id="group-scan">Scan receipt</button> ${g.owner ? '<button id="group-invite">Invite someone</button>' : ""}
 ${issued ? `<div class="group-card"><label>Single-use link · expires in 24 hours<input id="group-url" readonly value="${h(inviteUrl)}"></label><button id="group-copy">Copy link</button> ${navigator.share ? '<button id="group-share">Share link</button>' : ""}<small>Copy before closing. Send privately. Verify their code before approving.</small></div>` : ""}
 ${g.invites.length ? "<h3>Invitations</h3>" : ""}
 ${g.invites.map((v, i) => `<div class="group-card">${v.alias ? `<b>${h(v.alias)} requested access</b><p>Check their code · ${v.code}</p><button data-approve="${i}">Approve</button>` : `Open link · expires ${h(new Date(v.expires).toLocaleString())} `}<button data-revoke="${i}">${v.alias ? "Reject" : "Revoke"}</button></div>`).join("")}
 <details id="activity"><summary>Group activity${unread ? ` · ${unread} unread` : ""}</summary>${unread ? '<button id="mark-read">Mark all as read</button>' : ""}<small>Latest 100 changes · local time</small>
 ${g.activity.map((e) => `<p>${e.unread ? "<strong>New</strong> " : ""}<b>${who(e.actor)}</b> ${h(e.event)}${e.target === null ? "" : " " + who(e.target)}${e.amount === null ? "" : " · " + fmt(e.amount)}<small>${h(new Date(e.at).toLocaleString())}</small></p>`).join("") || "No recent changes."}</details>
 ${g.repayments.length ? "<h3>Recorded repayments</h3><small>Balances include pending payments. Confirmation does not change them again.</small>" : ""}
 ${g.repayments.map((r) => `<div class="group-card payment">${who(r.from)} → ${who(r.to)} · ${fmt(r.amount)}<small>${r.date} · ${r.confirmed ? "Confirmed by recipient" : "Awaiting confirmation"}</small>${!r.confirmed && g.members[r.to].id === g.me ? `<button data-confirm="${r.id}">Confirm received</button> <button data-reject="${r.id}">Reject payment</button>` : ""}${r.mine && !r.confirmed ? `<button data-reverse="${r.id}">Remove repayment</button>` : ""}</div>`).join("")}
 <h3>Expenses</h3>
 ${
   g.entries
     .slice()
     .reverse()
     .map(
       (e) =>
         `<div class="group-card"><b>${h(e.label)} · ${fmt(e.amount)}</b><small>${e.date} · Paid by ${who(e.payer)} · Added by ${who(e.author)}</small>${
           e.items
             ? e.items
                 .map(
                   (
                     i,
                     line,
                   ) => `<p>${h(i.label)} · ${fmt(i.amount)} · ${i.participants.map(who).join(", ")}
 ${i.open && i.amount > 0 && i.participants.every((k) => g.members[k].active) && (i.claimed || !i.participants.some((k) => g.members[k].id === g.me)) ? `<button data-action="${i.claimed ? "release" : "claim"}" data-entry="${e.id}" data-line="${line}">${i.claimed ? "Withdraw claim" : "Claim a share"}</button>` : ""}</p>`,
                 )
                 .join("") +
               (e.items.some((i) => i.open)
                 ? `<small>Open for claims · shares may change</small>${e.mine ? `<button data-action="closeClaims" data-entry="${e.id}">Close claims</button>` : ""}`
                 : "")
             : `<p>Split equally · ${e.participants.map(who).join(", ")}</p>`
         }${e.mine ? `<button data-undo="${e.id}">Remove expense</button>` : ""}</div>`,
     )
     .join("") ||
   "<small>No expenses yet. Add a purchase when you’re ready.</small>"
 }
 <details id="membership"><summary>Manage membership</summary><small>Leaving or removing someone keeps their name, balances and past entries.</small>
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
      $("#membership").open = expanded;
      $("#activity").open = historyOpen;
      dialog.scrollTop = scroll;
    }
    watch({ action: "view", space, known: g.revision }, (data) => {
      if (!data.unchanged) task(() => view(space, issued, data));
    });
    const refresh = () => view(space, issued);
    if ($("#mark-read"))
      $("#mark-read").onclick = () =>
        task(async () => {
          await api("read", { space, cursor: g.activity[0].cursor });
          await refresh();
          $("#activity").open = true;
        });
    for (const el of dialog.querySelectorAll("[data-entry]"))
      el.onclick = () =>
        task(async () => {
          const { action, entry, line } = el.dataset;
          if (
            !confirm(
              action === "closeClaims"
                ? "Lock these item assignments? Claims cannot reopen."
                : action === "claim"
                  ? "Join this item and split its price equally with the listed people?"
                  : "Withdraw your claim and recalculate everyone’s shares?",
            )
          )
            return;
          const receipt = g.entries.find((e) => e.id === entry);
          await api(action, {
            space,
            id: entry,
            line: line === undefined ? undefined : Number(line),
            revision:
              line === undefined
                ? receipt.receiptRevision
                : receipt.items[Number(line)].revision,
          });
          await refresh();
        });
    for (const el of dialog.querySelectorAll("[data-pay]"))
      el.onclick = () => {
        const t = g.transfers[el.dataset.pay],
          to = active.find((m) => m.name === t.to).id,
          id = crypto.randomUUID();
        render(
          "Record repayment",
          `<p>${h(t.from)} → ${h(t.to)} · up to ${fmt(t.amount)}</p>
      <p>Only record money you have already sent. Everyone sees this record. Cuadra does not transfer funds.</p>
      <form><label>Amount · ${g.currency}<input name="amount" inputmode="decimal" required value="${decimal(t.amount)}"></label>
      <label>Payment date<input type="date" name="date" required value="${localDate()}" max="${localDate()}"></label>
      <button class="primary">Confirm repayment</button></form><button id="group-cancel">Cancel</button>`,
        );
        $("#group-cancel").onclick = () => task(refresh);
        submit = async (form) => {
          const amount = form.elements.amount.value;
          if (cents(amount, g.currency) > t.amount)
            throw Error("Enter no more than " + fmt(t.amount));
          await api("repay", {
            space,
            id,
            to,
            amount,
            date: form.elements.date.value,
            revision: g.revision,
          });
          await refresh();
        };
      };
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
    for (const action of [
      "approve",
      "revoke",
      "remove",
      "undo",
      "reverse",
      "confirm",
      "reject",
    ]) {
      for (const el of dialog.querySelectorAll("[data-" + action + "]"))
        el.onclick = () =>
          task(async () => {
            const value = el.dataset[action],
              v = g.invites[value];
            if (
              !confirm(
                action === "confirm"
                  ? "Have you received this payment? Confirmed records cannot be removed."
                  : action === "approve"
                    ? "Verified the code with this person? They will see all expenses and can add purchases."
                    : el.textContent + "?",
              )
            )
              return;
            await api(action, {
              space,
              ...(action === "remove"
                ? { member: Number(value) }
                : action === "undo" ||
                    action === "reverse" ||
                    action === "confirm" ||
                    action === "reject"
                  ? {
                      id: value,
                      revision: g.repayments.find((r) => r.id === value)
                        ?.revision,
                    }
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
     ? `<img id="group-photo" alt="Your receipt for comparison"><small>Only the confirmed expense and split are shared. Check the total in ${g.currency}. The photo stays private. Item names and amounts are shared only if you split by item.</small>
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
 <label><input type="checkbox" id="by-item"> Split by item</label>
 <div id="group-items" hidden><small>Everyone will see these lines. Include tax or tips as separate items. Use a minus sign for discounts. Assign each line to one or more people.</small><label><input id="allow-claims" type="checkbox"> Let members claim a share</label><small>Keep at least one assigned person per line. Others can join positive items until you close claims. Balances update immediately.</small><div id="lines"></div><button type="button" id="add-line">Add item</button><p role="status" id="line-total"></p></div>
 <fieldset id="equal"><legend>Split equally between</legend>${active.map((m) => `<label><input type="checkbox" name="share" value="${m.id}" checked> ${h(m.name)}</label>`).join("")}</fieldset>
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
      }
      const lines = $("#lines"),
        toggle = $("#by-item");
      function addLine(item) {
        const row = document.createElement("fieldset");
        row.innerHTML = `<label>Item<input required maxlength="120" name="item"></label><label>Price<input name="price" required></label>${active.map((m) => `<label><input type="checkbox" checked name="part" value="${m.id}"> ${h(m.name)}</label>`).join("")}<button type="button">Remove item</button>`;
        if (item) {
          row.querySelector("[name=item]").value = item.label;
          row.querySelector("[name=price]").value = decimal(item.amount);
        }
        row.querySelector("button").onclick = () => {
          row.remove();
          changed();
        };
        lines.append(row);
      }
      function split() {
        const items = Array.from(lines.children, (row) => ({
          label: row.querySelector("[name=item]").value.trim(),
          amount: row.querySelector("[name=price]").value,
          participants: Array.from(row.querySelectorAll(":checked"), (el) =>
            Number(el.value),
          ),
        }));
        if (!items.length || items.some((i) => !i.participants.length))
          throw Error("Assign every item to at least one person.");
        const participants = [...new Set(items.flatMap((i) => i.participants))];
        const index = (id) => g.members.findIndex((m) => m.id === id);
        const parsed = items.map((i) => ({
          ...i,
          amount: itemCents(i.amount, g.currency),
          participants: i.participants.map(index),
        }));
        const amount = cents($("form").elements.amount.value, g.currency);
        const sum = parsed.reduce((n, i) => n + i.amount, 0);
        if (sum !== amount)
          throw Error(
            "Items total " +
              fmt(sum) +
              ". Match the receipt total of " +
              fmt(amount) +
              ".",
          );
        const shares = allocation(g.members.length, {
          amount,
          payer: index(g.me),
          participants: participants.map(index),
          items: parsed,
        });
        if (shares.some((v) => v < 0))
          throw Error(
            "Assign the discount to people who shared the purchase. No share can be negative.",
          );
        $("#line-total").textContent = participants
          .map(
            (id) => g.members[index(id)].name + " · " + fmt(shares[index(id)]),
          )
          .join(" / ");
        return { items, participants };
      }
      let initialized = false;
      function changed() {
        if (draft) $("#group-checked").checked = false;
        $("#equal").hidden = toggle.checked;
        $("#group-items").hidden = !toggle.checked;
        if (toggle.checked && !initialized) {
          initialized = true;
          if (draft?.items?.length) draft.items.forEach(addLine);
          else addLine();
        }
        for (const row of lines.children) row.disabled = !toggle.checked;
        $("#add-line").disabled = lines.children.length >= 50;
        if (toggle.checked)
          try {
            split();
          } catch (err) {
            $("#line-total").textContent = err.message;
          }
      }
      $("#add-line").onclick = () => {
        addLine();
        changed();
      };
      $("form").oninput = (e) => {
        if (e.target !== $("#group-checked")) changed();
      };
      submit = async (form) => {
        const data = new FormData(form);
        await api("add", {
          space,
          id,
          label: data.get("label"),
          amount: data.get("amount"),
          date: data.get("date"),
          payer: Number(data.get("payer")),
          ...(toggle.checked
            ? {
                ...split(),
                ...($("#allow-claims").checked ? { allowClaims: true } : {}),
              }
            : { participants: data.getAll("share").map(Number) }),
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
  const shared = document.querySelector("#shared");
  shared.onclick = open;
  function badge(groups) {
    const count = groups.reduce((n, g) => n + g.unread + g.requests, 0);
    shared.textContent = count
      ? "Shared groups (" + count + ")"
      : "Shared groups";
  }
  let checking = false;
  async function notify() {
    if (document.hidden || dialog.open || checking) return;
    checking = true;
    try {
      const response = await post("groups", { action: "list" });
      if (response.ok) badge((await response.json()).groups);
      else if ([401, 403].includes(response.status)) clearInterval(alerts);
    } catch {
    } finally {
      checking = false;
    }
  }
  const alerts = setInterval(notify, 30000);
  dialog.addEventListener("close", notify);
  notify();
  try {
    if (sessionStorage.getItem("cuadra-invite")) open();
  } catch {}
}

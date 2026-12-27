import { cents, allocation, group, settle, walletLabels } from "./engine.js";
import { demo, replay, reviewDraft } from "./replay.js";
const $ = (s) => document.querySelector(s);
const escape = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll('"', "&quot;");
const usd = (v) => (v < 0 ? "−" : "") + "$" + (Math.abs(v) / 100).toFixed(2);
let g = demo(),
  pending = replay(),
  isExample = true,
  tab = 0;
const dialog = $("dialog"),
  form = $("form");
$("#cancel").onclick = () => dialog.close();
function promptForm(title, body, action, save) {
  $("#fields").innerHTML =
    '<h2 id="dialog-title">' + escape(title) + "</h2>" + body;
  form.oninput = null;
  $("#skip").hidden = true;
  $("#skip").onclick = null;
  $("#confirm").textContent = action;
  $("[role=alert]").textContent = "";
  form.onsubmit = (e) => {
    e.preventDefault();
    try {
      save(new FormData(form));
      dialog.close();
      render();
      if (document.activeElement === document.body)
        $('nav [aria-pressed="true"]').focus({ preventScroll: true });
    } catch (err) {
      $("[role=alert]").textContent = err.message;
    }
  };
  dialog.showModal();
}
$("#new").onclick = () =>
  promptForm(
    "New group",
    '<label>Group name<input required name="title" placeholder="Sunday dinner"></label><label>People, separated by commas<input required name="people" placeholder="Person 1, Person 2, Person 3"></label>This replaces the current group and review queue.',
    "Create group",
    (d) => {
      g = group(
        d.get("title"),
        d.get("people").replace(/,\s*$/, "").split(","),
      );
      pending = [];
      isExample = false;
      tab = 0;
    },
  );
$("#reset").onclick = () =>
  promptForm(
    "Load example",
    "Replace this group and all edits with the original example?",
    "Replace group",
    () => {
      g = demo();
      pending = replay();
      isExample = true;
      tab = 0;
    },
  );
function wallets() {
  promptForm(
    "Shared wallets",
    "Give people the same wallet name to settle together. Leave blank to settle separately. Capitalization and extra spaces are ignored." +
      g.people
        .map(
          (n, i) =>
            `<label>${escape(n)}<input name="wallet" value="${escape(g.wallets[i])}"></label>`,
        )
        .join(""),
    "Save wallets",
    (d) => {
      g.wallets = walletLabels(g.people, d.getAll("wallet"));
    },
  );
}
function source(e) {
  return e.id
    ? `<small>${escape(e.id)} · ${escape(e.time)} · Ref ${escape(e.ref)}</small>`
    : "";
}
function remove(e, index, review) {
  promptForm(
    review ? "Skip suggestion?" : "Remove expense?",
    escape(e.label) +
      " · " +
      usd(e.amount) +
      source(e) +
      (review
        ? "<p>" +
          escape(e.reason) +
          "</p>Skipped items only return when you reload the example. That replaces all edits."
        : ""),
    review ? "Confirm skip" : "Confirm removal",
    () => (review ? pending : g.entries).splice(index, 1),
  );
}
function edit(entry, index, candidate = false) {
  const e = candidate
    ? reviewDraft(entry, g.entries)
    : (entry ?? {
        label: "",
        amount: 0,
        payer: 0,
        participants: g.people.map((_, i) => i),
      });
  promptForm(
    candidate
      ? "Review " + e.id
      : index === undefined
        ? "Add expense"
        : "Edit expense",
    `
 ${source(e)}
 ${candidate ? "<p>" + escape(e.reason) + "</p>" : ""}
 <label>Description<input required name="label" value="${escape(e.label)}"></label>
 <label>Type<select name="sign"><option value="1">Expense</option><option value="-1" ${e.amount < 0 ? "selected" : ""}>Refund</option></select></label>
 <label>Amount in USD<input required inputmode="decimal" name="amount" value="${e.amount ? (Math.abs(e.amount) / 100).toFixed(2) : ""}"></label>
 <label>Paid by or refund received by<select name="payer">${g.people.map((n, i) => `<option value="${i}" ${e.payer === i ? "selected" : ""}>${escape(n)}</option>`).join("")}</select></label>
 <fieldset><legend>Split equally among</legend>${g.people.map((n, i) => `<label><input type="checkbox" name="person" value="${i}" ${e.participants.includes(i) ? "checked" : ""}> ${escape(n)}</label>`).join("")}</fieldset><p id="preview" aria-live="polite"></p>
 ${candidate && e.needsCheck ? '<label class="verify"><input type="checkbox" required> I checked the warning and want to post this item.</label>' : ""}`,
    index !== undefined && !candidate ? "Confirm edit" : "Confirm & post",
    (d) => {
      const row = read(d);
      if (!row.label) throw Error("Add a description.");
      allocation(g.people.length, row);
      if (candidate || index === undefined) g.entries.push(row);
      else g.entries[index] = row;
      if (candidate) pending.splice(index, 1);
    },
  );
  if (candidate) {
    $("#skip").hidden = false;
    $("#skip").onclick = () => {
      dialog.close();
      remove(entry, index, true);
    };
  }
  function read(d) {
    return {
      ...e,
      label: d.get("label").trim(),
      amount: cents(d.get("amount")) * Number(d.get("sign")),
      payer: Number(d.get("payer")),
      participants: d.getAll("person").map(Number),
    };
  }
  form.oninput = () => {
    if (!form.elements.amount.value.trim()) {
      $("#preview").textContent = "Enter an amount to see each share.";
      return;
    }
    try {
      $("#preview").textContent = split(read(new FormData(form)));
    } catch (err) {
      $("#preview").textContent = err.message;
    }
  };
  form.oninput();
}
function split(e) {
  const shares = allocation(g.people.length, e);
  return e.participants
    .map((i) => g.people[i] + " " + usd(shares[i]))
    .join(" · ");
}
function render() {
  const { rows, transfers, total } = settle(g);
  $("h1").textContent = g.title;
  $("#members").innerHTML =
    escape(
      g.people
        .map((n, i) => (g.wallets[i] ? n + " (" + g.wallets[i] + ")" : n))
        .join(" · "),
    ) + " <button>Shared wallets</button>";
  $("#members button").onclick = wallets;
  $("nav").innerHTML = [
    "Expenses",
    "Review (" + pending.length + ")",
    "Settle up",
  ]
    .map((n, i) => `<button aria-pressed="${i === tab}">${n}</button>`)
    .join("");
  document.querySelectorAll("nav button").forEach(
    (b, i) =>
      (b.onclick = () => {
        tab = i;
        render();
        $('nav [aria-pressed="true"]').focus({ preventScroll: true });
      }),
  );
  const panel = $("section");
  if (tab === 2) {
    panel.innerHTML =
      "<h2>Suggested payments</h2>" +
      (transfers
        .map(
          (t) =>
            `<article><b>${escape(t.from)} → ${escape(t.to)}</b><strong>${usd(t.amount)}</strong></article>`,
        )
        .join("") || "All settled.") +
      "<h2>How it adds up</h2>Paid minus share gives the balance. A positive balance means money back." +
      rows
        .map(
          (r) =>
            `<article><div><b>${escape(r.name)}</b><small>${r.members[0] === r.name ? "" : escape(r.members.join(", ")) + " · "}Paid ${usd(r.paid)} · Share ${usd(r.share)}</small></div><strong>${r.net > 0 ? "+" : ""}${usd(r.net)}</strong></article>`,
        )
        .join("");
    return;
  }
  const review = tab === 1;
  const list = review ? pending : g.entries;
  const expanded = panel.querySelector("details")?.open;
  if (review && !isExample) {
    panel.innerHTML =
      "<h2>Nothing waiting for review</h2><p>Add items under Expenses. Load example replaces your group with the screenshot demo.</p>";
    return;
  }
  panel.innerHTML =
    (review
      ? `<h2>Offline replay</h2><p>Two overlapping synthetic screenshots. These suggestions are scripted. No live extraction. Check each split before posting.</p>
 <details ${expanded ? "open" : ""}><summary>Compare screenshots</summary><img src="/A.svg" alt="View A with bakery and morning metro"><img src="/B.svg" alt="View B repeats morning metro and includes four later items"></details>${pending.length ? "" : "<p>Nothing waiting for review.</p>"}`
      : `<div class="actions"><h2>Net total &nbsp; ${usd(total)}</h2><button class="primary" id="add">+ Add expense</button></div>${list.length ? "" : "Add your first expense."}`) +
    list
      .map(
        (e, i) => `<article><div><b>${escape(e.label)}</b>${source(e)}
 <small>${review ? escape(e.reason) : escape(g.people[e.payer]) + (e.amount < 0 ? " received refund" : " paid") + " · " + escape(split(e))}</small></div>
 <strong>${usd(e.amount)}</strong><div><button data-edit="${i}">${review ? "Review" : "Edit"}</button><button data-remove="${i}">${review ? "Skip" : "Remove"}</button></div></article>`,
      )
      .join("");
  if (!review) $("#add").onclick = () => edit();
  panel
    .querySelectorAll("[data-edit]")
    .forEach((b, i) => (b.onclick = () => edit(list[i], i, review)));
  panel
    .querySelectorAll("[data-remove]")
    .forEach((b, i) => (b.onclick = () => remove(list[i], i, review)));
}
render();

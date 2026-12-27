import {
  cents,
  allocation,
  group,
  possibleRepeat,
  settle,
  walletLabels,
} from "./engine.js";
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
  decision = $("#decision"),
  form = $("form");
$("#cancel").onclick = () => dialog.close();
$("#back").onclick = () => decision.close();
form.addEventListener("input", () => ($("#error").textContent = ""));
function finish(target) {
  dialog.close();
  render();
  const button =
    (target && $(target)) || $("#add") || $('nav [aria-pressed="true"]');
  button.focus({ preventScroll: true });
  button.scrollIntoView({ block: "nearest" });
}
function promptForm(title, body, action, save) {
  $("#dialog-title").textContent = title;
  $("#fields").innerHTML = body;
  form.oninput = null;
  form.onkeydown = null;
  $("#skip").hidden = true;
  $("#skip").onclick = null;
  $("#confirm").textContent = action;
  $("#error").textContent = "";
  form.onsubmit = (e) => {
    e.preventDefault();
    try {
      finish(save(new FormData(form)));
    } catch (err) {
      $("#error").textContent = err.message;
    }
  };
  dialog.showModal();
  $("#fields").scrollTop = 0;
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
      return "#members button";
    },
  );
}
function source(e) {
  return e.id
    ? `<small>${escape(e.id)} · ${escape(e.time)} · Ref ${escape(e.ref)}</small>`
    : "";
}
function rowTarget(index, length) {
  if (length) return '[data-edit="' + Math.min(index, length - 1) + '"]';
}
function remove(entry, index, review) {
  const e = review ? reviewDraft(entry, g.entries, pending) : entry;
  $("#decision-title").textContent = review
    ? "Skip suggestion?"
    : "Remove expense?";
  $("#details").innerHTML =
    escape(e.label) +
    " · " +
    usd(e.amount) +
    source(e) +
    (review
      ? "<p>" +
        escape(e.reason) +
        "</p>Skipped items only return when you reload the example. That replaces all edits."
      : refundNotice(e));
  $("#proceed").textContent = review ? "Confirm skip" : "Confirm removal";
  $("#decision form").onsubmit = (event) => {
    event.preventDefault();
    const list = review ? pending : g.entries;
    list.splice(index, 1);
    decision.close();
    finish(rowTarget(index, list.length));
  };
  decision.showModal();
  $("#details").scrollTop = 0;
}
function refundNotice(entry) {
  const refund = entry.id && g.entries.find((row) => row.refundOf === entry.id);
  return refund
    ? '<p class="verify">Refund ' +
        escape(refund.id) +
        " will stay unchanged. Check it separately.</p>"
    : "";
}
function edit(entry, index, candidate = false) {
  const e = candidate
    ? reviewDraft(entry, g.entries, pending)
    : (entry ?? {
        label: "",
        amount: 0,
        payer: null,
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
 ${candidate ? '<p id="reason">' + escape(e.reason) + "</p>" : refundNotice(e)}
 ${candidate && e.needsCheck ? '<label class="verify"><input type="checkbox" name="verified" aria-describedby="reason" required> I checked the warning and want to post this item.</label>' : ""}
 <label>Description<input required name="label" value="${escape(e.label)}"></label>
 <label>Type<select name="sign"><option value="1">Expense</option><option value="-1" ${e.amount < 0 ? "selected" : ""}>Refund</option></select></label>
 <label>Amount in USD<input required inputmode="decimal" name="amount" aria-describedby="amount-error" value="${e.amount ? (Math.abs(e.amount) / 100).toFixed(2) : ""}"></label>
 <small id="amount-error" aria-live="polite"></small>
 <label><span id="payer-label">Paid by</span><select required name="payer"><option value="">Choose a person</option>${g.people.map((n, i) => `<option value="${i}" ${e.payer === i ? "selected" : ""}>${escape(n)}</option>`).join("")}</select></label>
 <div id="repeat" hidden><label class="verify"><input type="checkbox" name="separate"> Possible duplicate. I confirm this is a separate transaction.</label></div>
 <fieldset><legend>Split equally among</legend>${g.people.map((n, i) => `<label><input type="checkbox" name="person" value="${i}" ${e.participants.includes(i) ? "checked" : ""}> ${escape(n)}</label>`).join("")}</fieldset><p id="preview" aria-live="polite"></p>`,
    index !== undefined && !candidate ? "Confirm edit" : "Confirm & post",
    (d) => {
      const row = read(d);
      if (!row.label) throw Error("Add a description.");
      if (!row.participants.length)
        throw Error("Pick at least one person to share this amount.");
      allocation(g.people.length, row);
      if (
        candidate &&
        reviewDraft(entry, g.entries, pending).needsCheck &&
        !d.has("verified")
      )
        throw Error("Check the warning before posting.");
      if (isRepeat(row) && !d.has("separate")) {
        showRepeat(true);
        form.elements.separate.focus();
        throw Error("Confirm this is a separate transaction or cancel.");
      }
      if (candidate || index === undefined) g.entries.push(row);
      else g.entries[index] = row;
      if (candidate) pending.splice(index, 1);
      if (index !== undefined)
        return rowTarget(index, candidate ? pending.length : g.entries.length);
    },
  );
  if (candidate) {
    $("#skip").hidden = false;
    $("#skip").onclick = () => remove(entry, index, true);
  }
  // Native validation bubbles can cover the warning or the actions on small screens.
  for (const box of form.querySelectorAll(".verify input")) {
    box.oninvalid = (event) => {
      event.preventDefault();
      $("#error").textContent = "Review the warning before confirming.";
      box.closest("label").scrollIntoView({ block: "center" });
      box.focus({ preventScroll: true });
    };
  }
  form.elements.amount.oninvalid = (event) => {
    const input = event.target;
    if (!input.validity.customError) return;
    event.preventDefault();
    input.scrollIntoView({ block: "center" });
    input.focus({ preventScroll: true });
  };
  // Enter in a text field must not post a bill before the user reviews the split.
  form.onkeydown = (event) => {
    if (
      event.key === "Enter" &&
      !event.isComposing &&
      event.target.matches("input")
    )
      event.preventDefault();
  };
  function isRepeat(row) {
    return !row.id && possibleRepeat(row, g.entries, index);
  }
  function showRepeat(show) {
    $("#repeat").hidden = !show;
    form.elements.separate.required = show;
    form.elements.separate.checked = false;
  }
  function read(d, value = cents(d.get("amount"))) {
    if (!d.get("payer")) throw Error("Choose who paid or received the refund.");
    return {
      ...e,
      label: d.get("label").trim(),
      amount: value * Number(d.get("sign")),
      payer: Number(d.get("payer")),
      participants: d.getAll("person").map(Number),
    };
  }
  form.oninput = (event) => {
    if (event?.target === form.elements.separate) return;
    $("#payer-label").textContent =
      form.elements.sign.value === "1" ? "Paid by" : "Refund received by";
    showRepeat(false);
    const input = form.elements.amount;
    input.setCustomValidity("");
    input.removeAttribute("aria-invalid");
    $("#amount-error").textContent = "";
    if (!input.value) {
      $("#preview").textContent = "Enter an amount to see each share.";
      return;
    }
    let value;
    try {
      value = cents(input.value);
    } catch (err) {
      input.setCustomValidity(err.message);
      input.setAttribute("aria-invalid", "true");
      $("#amount-error").textContent = err.message;
      $("#preview").textContent = "";
      return;
    }
    try {
      const row = read(new FormData(form), value);
      if (!row.participants.length) {
        $("#preview").textContent = "Nobody selected.";
        return;
      }
      $("#preview").textContent =
        g.people[row.payer] +
        (row.amount < 0 ? " received " : " paid ") +
        usd(Math.abs(row.amount)) +
        " · " +
        split(row);
      showRepeat(isRepeat(row));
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
  $("#notice").textContent =
    (isExample ? "Example group. " : "") +
    "Use fictional details only. Reloading clears all changes.";
  $("#members").innerHTML =
    g.people
      .map(
        (n, i) =>
          "<span>" +
          escape(g.wallets[i] ? n + " (" + g.wallets[i] + ")" : n) +
          "</span>",
      )
      .join(" · ") + " <button>Shared wallets</button>";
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
        (
          e,
          i,
        ) => `<article><div id="row-${i}"><b>${escape(e.label)}</b>${source(e)}
 <small>${review ? escape(reviewDraft(e, g.entries, pending).reason) : escape(g.people[e.payer]) + (e.amount < 0 ? " received refund" : " paid") + " · " + escape(split(e))}</small></div>
 <strong>${usd(e.amount)}</strong><div><button aria-describedby="row-${i}" data-edit="${i}">${review ? "Review" : "Edit"}</button><button aria-describedby="row-${i}" data-remove="${i}">${review ? "Skip" : "Remove"}</button></div></article>`,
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

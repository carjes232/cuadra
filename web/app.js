import {
  cents,
  allocation,
  group,
  possibleRepeat,
  settle,
  settlementFor,
  walletLabels,
} from "./engine.js";
import { demo, replay, reviewDraft } from "./replay.js";
import { currencyOptions, money } from "./money.js";
import { rateInput, automatic, permissionText } from "./rate-input.js";
import { quoteText } from "./exchange.js";
import {
  budgetKey,
  categories,
  localDate,
  monthly,
  storageKey,
  validDate,
} from "./journal.js";
import { journalStore } from "./storage.js";
import { setupOffline, receiptDraft } from "./offline.js";
import { createInbox } from "./inbox.js";
const $ = (s) => document.querySelector(s);
const escape = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll('"', "&quot;");
const currentCurrency = () =>
  g === personal ? personal.viewCurrency : g.currency;
const display = (value) => money(value, currentCurrency());
const store = journalStore(() => localStorage);
const books = store.books;
const personal = books[0];
const sample = demo();
let g = personal,
  month = localDate().slice(0, 7),
  pending = replay(),
  skipped = [],
  tab = 0;
const dialog = $("dialog"),
  decision = $("#decision"),
  form = $("form");
$("#cancel").onclick = () => dialog.close();
$("#back").onclick = () => decision.close();
form.addEventListener("input", () => ($("#error").textContent = ""));
function finish(target) {
  dialog.close();
  if (store.enabled && g !== sample && target !== "#storage") store.save();
  render();
  const button =
    (target && $(target)) ||
    $("#add") ||
    $('nav [aria-pressed="true"]') ||
    $("#ledger");
  button.focus({ preventScroll: true });
  button.scrollIntoView({ block: "nearest" });
}
function promptForm(title, body, action, save) {
  $("#dialog-title").textContent = title;
  $("#fields").innerHTML = body;
  form.oninput = null;
  form.onkeydown = null;
  $("#skip").hidden = true;
  $("#skip").textContent = "Skip";
  $("#skip").onclick = null;
  $("#confirm").textContent = action;
  $("#confirm").disabled = false;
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
function changeBook(book) {
  g = book;
  tab = 0;
  render();
  $("#ledger").focus();
}
$("#ledger").onchange = (event) =>
  changeBook(books[Number(event.target.value)] ?? sample);
window.addEventListener("storage", (event) => {
  if (event.key !== storageKey && event.key !== null) return;
  store.changedElsewhere();
  showStorage();
  $("#notice").textContent =
    "Changes in this tab are no longer saving. Use fictional details only.";
});
function showStorage() {
  $("#storage").textContent = store.enabled
    ? "Saved locally"
    : store.hasCopy
      ? "Manage save"
      : "Save on device";
  $("#storage-error").textContent = store.message;
}
$("#storage").onclick = () => {
  const removeCopy = store.hasCopy;
  promptForm(
    removeCopy ? "Delete saved copy?" : "Save on this device?",
    removeCopy
      ? "Delete Cuadra’s saved journal and stop saving? The open journal stays in this tab until you reload."
      : "Save your journal and all future edits here. The data is unencrypted and anyone using this browser profile can read it. The example, screenshots and unfinished drafts stay out of storage. Use fictional data only.",
    removeCopy ? "Delete saved copy" : "Enable saving",
    () => {
      if (removeCopy) {
        try {
          store.clear();
        } catch {
          throw Error("This browser could not delete the saved copy.");
        }
      } else store.save();
      return "#storage";
    },
  );
};
$("#new").onclick = () =>
  promptForm(
    "New group",
    `<label>Group name<input required name="title" placeholder="Sunday dinner"></label><label>People, separated by commas<input required name="people" placeholder="Person 1, Person 2, Person 3"></label>Include yourself to track your share. You can choose your name in the group.
    <label>Settlement currency<select name="currency">${currencyOptions(currentCurrency())}</select></label>
    <label class="travel-choice"><input type="checkbox" name="travel">Travel group · pay in other currencies</label>
    <small>Everyone settles in the currency above. In travel mode you can add purchases in other currencies with a rate for each expense.</small>`,
    "Create group",
    (d) => {
      const next = group(
        d.get("title"),
        d.get("people").replace(/,\s*$/, "").split(","),
        d.get("currency"),
        d.has("travel"),
      );
      next.me = null;
      books.push(next);
      g = next;
      tab = 0;
    },
  );
$("#reset").onclick = () =>
  promptForm(
    "Load example",
    "Open the scripted example from the start? Only the example resets. Your journal and groups stay separate.",
    "Open example",
    () => {
      Object.assign(sample, demo());
      g = sample;
      pending = replay();
      skipped = [];
      tab = 0;
    },
  );
function linkMember() {
  promptForm(
    "My share",
    '<label>Which person are you?<select name="me"><option value="">Keep separate</option>' +
      g.people
        .map(
          (n, i) =>
            `<option value="${i}" ${g.me === i ? "selected" : ""}>${escape(n)}</option>`,
        )
        .join("") +
      "</select></label>Include this person’s share and payments in My spending. Shared wallets only affect settlement.",
    "Save choice",
    (data) => {
      g.me = data.get("me") === "" ? null : Number(data.get("me"));
      return "#link";
    },
  );
  $("#skip").hidden = false;
  $("#skip").textContent = "Delete group";
  $("#skip").onclick = () => {
    dialog.close();
    promptForm(
      "Delete group?",
      "Delete " +
        escape(g.title) +
        " and all its expenses? This removes its shares from your journal.",
      "Delete group",
      () => {
        books.splice(books.indexOf(g), 1);
        g = personal;
        tab = 0;
      },
    );
  };
}
function travelSettings() {
  const locked = g.entries.some((e) => e.exchange);
  promptForm(
    "Travel mode",
    `<p>Everyone settles in <b>${g.currency}</b>. This currency stays fixed.</p>
      <label class="travel-choice"><input name="travel" type="checkbox" ${g.travel ? "checked" : ""} ${locked ? "disabled" : ""}>Allow purchases in other currencies</label>
      <small>Enter a rate, reuse one or get a daily rate. Editing a rate changes only that expense.</small>
      <div id="rate-settings">
        <label class="travel-choice"><input name="automatic" type="checkbox" ${automatic.has(g) ? "checked" : ""}>Auto-fill rates</label>
        <small>${permissionText}</small>
      </div>
      ${locked ? "<p>Travel mode stays on while this group has expenses in other currencies.</p>" : ""}`,
    "Save settings",
    (data) => {
      if (!locked) g.travel = data.has("travel");
      if (g.travel && data.has("automatic")) automatic.add(g);
      else automatic.delete(g);
      return "#travel";
    },
  );
  form.oninput = () => {
    $("#rate-settings").hidden = !form.elements.travel.checked;
  };
  form.oninput();
}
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
  if (e.origins)
    return (
      "<small>" +
      (e.items
        ? "Receipt · " +
          e.items.length +
          " items" +
          (e.origins.length === 2 ? " · Linked to card" : "")
        : "Statement") +
      "</small>"
    );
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
    money(e.amount, e.currency ?? currentCurrency()) +
    (e.exchange
      ? " → " +
        display(settlementFor(g, e).amount) +
        " · " +
        quoteText(e.exchange, e.rateSource)
      : "") +
    source(e) +
    (review
      ? "<p>" + escape(e.reason) + "</p>You can undo this skip in Review."
      : refundNotice(e));
  $("#proceed").textContent = review ? "Confirm skip" : "Confirm removal";
  $("#decision form").onsubmit = (event) => {
    event.preventDefault();
    const list = review ? pending : g.entries;
    if (review) skipped.push(entry.id);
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
function sharingFields(book, e) {
  if (book === personal) return "";
  return `
 <label><span id="payer-label">Paid by</span><select required name="payer"><option value="">Choose a person</option>${book.people.map((n, i) => `<option value="${i}" ${e.payer === i ? "selected" : ""}>${escape(n)}</option>`).join("")}</select></label>
 <fieldset><legend>Split equally among</legend>${book.people.map((n, i) => `<label><input type="checkbox" name="person" value="${i}" ${e.participants.includes(i) ? "checked" : ""}> ${escape(n)}</label>`).join("")}</fieldset>`;
}
function edit(entry, index, candidate = false, image = null) {
  if (entry?.origins && !candidate) return inbox.edit(g, entry);
  let target = g;
  const linked = books.slice(1).filter((book) => book.me !== null);
  const solo = g === personal;
  const currency = entry?.currency ?? currentCurrency();
  const selectedCurrency = () => form.elements.currency?.value ?? currency;
  const e = candidate
    ? reviewDraft(entry, g.entries, pending)
    : (entry ?? {
        label: "",
        amount: 0,
        payer: null,
        participants: g.people.map((_, i) => i),
      });
  promptForm(
    image
      ? "Enter from screenshot"
      : candidate
        ? "Review " + e.id
        : index === undefined
          ? solo
            ? "Add transaction"
            : "Add expense"
          : "Edit expense",
    `
 ${image ? '<div id="receipt"></div>' : ""}
 ${source(e)}
 ${candidate ? '<p id="reason">' + escape(e.reason) + "</p>" : refundNotice(e)}
 ${candidate && e.needsCheck ? '<label class="verify"><input type="checkbox" name="verified" aria-describedby="reason" required> I checked the warning and want to post this item.</label>' : ""}
 <label>Description<input required name="label" value="${escape(e.label)}"></label>
 <label>Type<select name="sign"><option value="1">Expense</option><option value="-1" ${e.amount < 0 ? "selected" : ""}>Refund</option>${solo ? '<option value="income" ' + (e.income ? "selected" : "") + ">Income</option>" : ""}</select></label>
 ${(solo || g.travel) && !entry ? `<label>Purchase currency<select name="currency">${currencyOptions(currency)}</select></label>` : ""}
 <label><span id="amount-label">Amount in ${currency}</span><input required inputmode="decimal" name="amount" aria-describedby="amount-error" value="${e.amount ? (Math.abs(e.amount) / 100).toFixed(2) : ""}"></label>
 <small id="amount-error" aria-live="polite"></small>
 ${solo && linked.length ? '<label id="dest">Split with<select name="destination"><option value="0">Only me</option>' + linked.map((book) => `<option value="${books.indexOf(book)}">${escape(book.title)} · ${book.currency} · ${escape(book.people[book.me])}</option>`).join("") + "</select></label>" : ""}
 ${g === sample ? "" : `<div class="meta"><label>Date<input name="date" required type="date" value="${e.date || localDate()}"></label><label>Category<select name="category">${categories.map((c) => `<option ${c === e.category ? "selected" : ""}>${c}</option>`).join("")}</select></label></div>`}
 <div class="rate-box" hidden></div>
 <div id="sharing">${sharingFields(g, e)}</div>
 <div id="repeat" hidden><label class="verify"><input type="checkbox" name="separate"> Possible duplicate. I confirm this is a separate transaction.</label></div>
 <p id="preview" aria-live="polite"></p>`,
    index !== undefined && !candidate ? "Confirm edit" : "Confirm & post",
    (d) => {
      const row = read(d);
      if (!row.label) throw Error("Add a description.");
      if (!row.participants.length)
        throw Error("Pick at least one person to share this amount.");
      if (target === personal) allocation(1, row);
      else {
        const others = target.entries.filter(
          (_, i) => target !== g || candidate || i !== index,
        );
        settle({ ...target, entries: others.concat(row) });
      }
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
      if (target !== g || candidate || index === undefined)
        target.entries.push(row);
      else g.entries[index] = row;
      if (target !== g && index !== undefined) g.entries.splice(index, 1);
      if (solo || target.me != null) {
        month = row.date.slice(0, 7);
        personal.viewCurrency = row.currency;
      }
      if (candidate) pending.splice(index, 1);
      if (index !== undefined)
        return rowTarget(index, candidate ? pending.length : g.entries.length);
    },
  );
  const rate = rateInput(form.querySelector(".rate-box"), entry);
  if (image) receiptDraft(dialog, image);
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
    return (
      !row.id &&
      possibleRepeat(row, target.entries, target === g ? index : undefined)
    );
  }
  function showRepeat(show) {
    $("#repeat").hidden = !show;
    form.elements.separate.required = show;
    form.elements.separate.checked = false;
  }
  function read(d, value = cents(d.get("amount"), selectedCurrency())) {
    const code = selectedCurrency();
    if (target !== personal && !target.travel && target.currency !== code)
      throw Error(
        "This group uses " +
          target.currency +
          ". Choose a matching group, a travel group or Only me.",
      );
    if (target !== personal && !d.get("payer"))
      throw Error("Choose who paid or received the refund.");
    if (g !== sample && !validDate(d.get("date")))
      throw Error("Choose a valid date.");
    const income = d.get("sign") === "income";
    const exchange = rate.read();
    return {
      ...e,
      ...(exchange ? { exchange } : {}),
      rateSource: rate.rateSource,
      currency: code,
      ...(g === sample
        ? {}
        : { date: d.get("date"), category: d.get("category"), income }),
      label: d.get("label").trim(),
      amount: income ? value : value * Number(d.get("sign")),
      payer: target === personal ? 0 : Number(d.get("payer")),
      participants: target === personal ? [0] : d.getAll("person").map(Number),
    };
  }
  form.oninput = (event) => {
    if (event?.target === form.elements.separate) return;
    $("#amount-label").textContent = "Amount in " + selectedCurrency();
    if ($("#dest")) {
      const income = form.elements.sign.value === "income";
      $("#dest").hidden = income;
      if (income) form.elements.destination.value = "0";
      const chosen = books[Number(form.elements.destination.value)];
      if (chosen !== target) {
        target = chosen;
        $("#sharing").innerHTML = sharingFields(target, {
          payer: target.me,
          participants: target.people.map((_, i) => i),
        });
      }
    }
    rate.update(
      target,
      selectedCurrency(),
      form.elements.amount.value,
      form.elements.date?.value,
    );
    if ($("#payer-label"))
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
      value = cents(input.value, selectedCurrency());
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
        target === personal
          ? (row.income ? "Income " : row.amount < 0 ? "Refund " : "Expense ") +
            money(Math.abs(row.amount), row.currency)
          : (target !== g
              ? "This entry will move to " + target.title + ". "
              : "") +
            target.people[row.payer] +
            (row.amount < 0 ? " received " : " paid ") +
            money(Math.abs(row.amount), row.currency) +
            " · " +
            split(row, target);
      showRepeat(isRepeat(row));
    } catch (err) {
      $("#preview").textContent = err.message;
    }
  };
  form.oninput();
}
function split(e, book = g) {
  const { amount, shares } = settlementFor(book, e);
  const people = e.participants
    .map((i) => book.people[i] + " " + money(shares[i], book.currency))
    .join(" · ");
  return e.exchange
    ? quoteText(e.exchange, e.rateSource) +
        " · Settles as " +
        money(amount, book.currency) +
        " · " +
        people
    : people;
}
function addButtons() {
  return (
    '<div class="entry-buttons"><button id="photo">' +
    (g === sample ? "Use screenshot" : "Upload receipt") +
    '</button><button class="primary" id="add">' +
    (g === personal ? "+ Add transaction" : "+ Add expense") +
    "</button></div>"
  );
}
function photoControls() {
  if ($("#add")) $("#add").onclick = () => edit();
  $("#photo").onclick = () => $("#picker").click();
}
function openReceipt(file) {
  if (dialog.open || decision.open || !file) return;
  $("#share-error").textContent = "";
  if (g === sample) edit(undefined, undefined, false, file);
  else inbox.upload(file);
}
$("#picker").onchange = (event) => {
  const [file] = event.target.files;
  event.target.value = "";
  openReceipt(file);
};
function editBudget() {
  const key = budgetKey(month, personal.viewCurrency);
  const current = personal.budgets[key];
  promptForm(
    "Monthly budget",
    `
    <label>Spending limit for ${month} in ${personal.viewCurrency}<input name="limit" inputmode="decimal" placeholder="0.00" value="${current ? (current / 100).toFixed(2) : ""}"></label>
    This uses your own share after refunds. Leave blank to remove the limit for this month.`,
    "Save budget",
    (data) => {
      const value = data.get("limit").trim();
      if (value) personal.budgets[key] = cents(value, personal.viewCurrency);
      else delete personal.budgets[key];
      return "#budget";
    },
  );
}
function personalView(panel) {
  const { spent, income, paid, activity, categories, otherCurrencies } =
    monthly(books, month, personal.viewCurrency);
  const limit = personal.budgets[budgetKey(month, personal.viewCurrency)];
  const totals = [...categories].sort((a, b) => b[1] - a[1]);
  panel.innerHTML = `
   ${addButtons()}
   <div class="overview">
    <div class="period"><b>My share of expenses</b><select aria-label="View currency" id="view-currency">${currencyOptions(personal.viewCurrency)}</select><input aria-label="Month" id="month" type="month" value="${month}"></div>
    <strong id="spent">${display(spent)}</strong>
    ${otherCurrencies.size ? `<div class="other-currencies">Also this month ${[...otherCurrencies].map((code) => `<button data-currency="${code}">${code}</button>`).join("")}</div>` : ""}
    <div class="budget">${
      limit
        ? `<span>${display(Math.abs(limit - spent))} ${spent > limit ? "over" : "left"} · ${display(limit)} budget</span>
    <progress aria-label="Budget used" max="${limit}" value="${Math.max(0, Math.min(spent, limit))}"></progress>`
        : ""
    }
    <button id="budget">${limit ? "Edit budget" : "Set monthly budget"}</button></div>
    <div class="numbers"><div>Paid by me <b id="paid">${display(paid)}</b></div><div>Income <b id="income">${display(income)}</b></div></div>
   </div>
   <small>Showing ${personal.viewCurrency} only, including your share of linked groups. Switching currency filters entries without converting amounts. Paid by me includes money you covered for others.</small>
   ${totals.length ? '<h2>By category</h2><div class="categories">' + totals.map(([c, v]) => "<span>" + escape(c) + " <b>" + display(v) + "</b></span>").join("") + "</div>" : ""}
   <h2>Activity</h2>
   ${
     activity.length
       ? activity
           .map(
             ({ entry: e, book, share, paid, index }, i) => `
    <article><div><b>${escape(e.label)}</b>${source(e)}
      <small>${e.date} · ${e.income ? "Income" : (e.amount < 0 ? "Refund · " : "") + escape(e.category)}</small>
      ${book !== personal ? "<small>" + escape(book.title) + " · My share " + display(share) + " · I paid " + display(paid) + "</small>" : ""}
      ${e.exchange ? "<small>My share for settlement " + money(settlementFor(book, e).shares[book.me], book.currency) + " · " + quoteText(e.exchange, e.rateSource) + "</small>" : ""}
    </div><strong>${e.income ? "+" : ""}${display(share)}</strong><div>
    ${
      book === personal
        ? `<button data-edit="${index}">Edit</button><button data-remove="${index}">Remove</button>`
        : `<button data-view="${i}">View group</button>`
    }
    </div></article>`,
           )
           .join("")
       : `<p>No ${personal.viewCurrency} entries this month. Start with a personal expense or income. For a shared cost, create a group and choose who you are.</p>`
   }`;
  $("#month").onchange = (event) => {
    const value = event.target.value;
    if (validDate(value + "-01")) month = value;
    personalView(panel);
    $("#month").focus();
  };
  function showCurrency(code) {
    personal.viewCurrency = code;
    if (store.enabled) store.save();
    render();
    $("#view-currency").focus({ preventScroll: true });
  }
  $("#view-currency").onchange = (event) => showCurrency(event.target.value);
  panel
    .querySelectorAll("[data-currency]")
    .forEach((b) => (b.onclick = () => showCurrency(b.dataset.currency)));
  $("#budget").onclick = editBudget;
  photoControls();
  panel
    .querySelectorAll("[data-view]")
    .forEach(
      (b) => (b.onclick = () => changeBook(activity[b.dataset.view].book)),
    );
  panel
    .querySelectorAll("[data-edit]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          edit(g.entries[b.dataset.edit], Number(b.dataset.edit))),
    );
  panel
    .querySelectorAll("[data-remove]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          remove(g.entries[b.dataset.remove], Number(b.dataset.remove), false)),
    );
}
function undoSkip() {
  const id = skipped.pop();
  const remaining = new Set([...pending.map((item) => item.id), id]);
  pending = replay().filter((item) => remaining.has(item.id));
  finish(
    rowTarget(
      pending.findIndex((item) => item.id === id),
      pending.length,
    ),
  );
}
function render() {
  const isExample = g === sample;
  $("#open-inbox").hidden = isExample;
  const solo = g === personal;
  $("#currency-tag").textContent = "LOCAL DEMO · " + currentCurrency();
  showStorage();
  $("#ledger").innerHTML = [...books, sample]
    .map(
      (book, i) =>
        `<option value="${i}" ${g === book ? "selected" : ""}>${book === sample ? "Example" : (i ? "Group " + i + " · " + book.currency + " · " : "") + escape(book.title)}</option>`,
    )
    .join("");
  $("h1").textContent = g.title;
  $("#notice").textContent =
    (isExample
      ? "Example only. Excluded from your journal and saved data."
      : store.enabled
        ? "Saved in this browser."
        : "Temporary. Reloading clears unsaved changes.") +
    " Use fictional details only.";
  const panel = $("section");
  $("nav").hidden = solo;
  $("#members").hidden = solo;
  if (solo) {
    $("nav").replaceChildren();
    $("#members").replaceChildren();
    personalView(panel);
    return;
  }
  const { rows, transfers, total } = settle(g);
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
  if (!isExample) {
    const button = document.createElement("button");
    button.id = "link";
    button.textContent =
      g.me === null ? "Include my share" : "My share · " + g.people[g.me];
    button.onclick = linkMember;
    $("#members").append(" ", button);
    const travel = document.createElement("button");
    travel.id = "travel";
    travel.textContent = g.travel
      ? "Travel · settle in " + g.currency
      : "Travel mode";
    travel.onclick = travelSettings;
    $("#members").append(" ", travel);
  }
  $("nav").innerHTML = [
    "Expenses",
    "Review (" + (isExample ? pending.length : 0) + ")",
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
  if (tab === 2) {
    panel.innerHTML =
      "<h2>Suggested payments</h2>" +
      (g.travel
        ? `<p class="travel-note">Settle in <b>${g.currency}</b>. Each purchase uses its own saved rate. Check the original amounts and rates under Expenses.</p>`
        : "") +
      (transfers
        .map(
          (t) =>
            `<article><b>${escape(t.from)} → ${escape(t.to)}</b><strong>${display(t.amount)}</strong></article>`,
        )
        .join("") || "All settled.") +
      "<h2>How it adds up</h2>Paid minus share gives the balance. A positive balance means money back." +
      rows
        .map(
          (r) =>
            `<article><div><b>${escape(r.name)}</b><small>${r.members[0] === r.name ? "" : escape(r.members.join(", ")) + " · "}Paid ${display(r.paid)} · Share ${display(r.share)}</small></div><strong>${r.net > 0 ? "+" : ""}${display(r.net)}</strong></article>`,
        )
        .join("");
    return;
  }
  const review = tab === 1;
  const list = review ? pending : g.entries;
  const expanded = panel.querySelector("details")?.open;
  if (review && !isExample) {
    panel.innerHTML =
      '<h2>Nothing waiting for review</h2><p>Read a fictional screenshot beside a new draft and enter the details yourself. The scripted example stays separate.</p><button id="photo">' +
      (g === sample ? "Use screenshot" : "Upload receipt") +
      "</button>";
    photoControls();
    return;
  }
  panel.innerHTML =
    (review
      ? `<div class="actions"><h2>Offline replay</h2>${skipped.length ? '<button id="undo">Undo skip · ' + skipped.at(-1) + "</button>" : ""}</div><p>Two overlapping synthetic screenshots. These suggestions are scripted. No live extraction. Check each split before posting.</p>
 <details ${expanded ? "open" : ""}><summary>Compare screenshots</summary><img src="/A.svg" alt="View A with bakery and morning metro"><img src="/B.svg" alt="View B repeats morning metro and includes four later items"></details>${pending.length ? "" : "<p>Nothing waiting for review.</p>"}`
      : `<div class="actions"><h2>Net total &nbsp; ${display(total)}</h2>${addButtons()}</div>${list.length ? "" : "Add your first expense."}`) +
    list
      .map(
        (
          e,
          i,
        ) => `<article><div id="row-${i}"><b>${escape(e.label)}</b>${source(e)}
 ${e.date ? "<small>" + e.date + " · " + escape(e.category) + "</small>" : ""}
 <small>${review ? escape(reviewDraft(e, g.entries, pending).reason) : escape(g.people[e.payer]) + (e.amount < 0 ? " received refund" : " paid") + " · " + escape(split(e))}</small></div>
 <strong>${money(e.amount, e.currency ?? g.currency)}</strong><div><button aria-describedby="row-${i}" data-edit="${i}">${review ? "Review" : "Edit"}</button><button aria-describedby="row-${i}" data-remove="${i}">${review ? "Skip" : "Remove"}</button></div></article>`,
      )
      .join("");
  if (!review) photoControls();
  if ($("#undo")) $("#undo").onclick = undoSkip;
  panel
    .querySelectorAll("[data-edit]")
    .forEach((b, i) => (b.onclick = () => edit(list[i], i, review)));
  panel
    .querySelectorAll("[data-remove]")
    .forEach((b, i) => (b.onclick = () => remove(list[i], i, review)));
}
const inbox = createInbox({
  books,
  getBook: () => g,
  openManual: (file) => edit(undefined, undefined, false, file),
  escape,
  onSave(book, entry) {
    g = book;
    if (book === personal || book.me !== null)
      personal.viewCurrency = entry.currency;
    month = entry.date.slice(0, 7);
    tab = 0;
    if (store.enabled) store.save();
    render();
    return store.message;
  },
});
render();
setupOffline(openReceipt, () => edit());

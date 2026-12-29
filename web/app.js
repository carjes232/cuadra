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
import { currencyOptions, money, decimal } from "./money.js";
import {
  dashboard,
  shiftMonth,
  period,
  overview,
  breakdown,
  activityList,
} from "./dashboard.js";
import { convertedSplit, quoteText } from "./exchange.js";
import { rateInput, automatic, permissionText } from "./rate-input.js";
import { suggestCategory, showSuggestion } from "./categories.js";
import {
  categoryName,
  changeCategory,
  entriesUsing,
  keepCategory,
  readCategory,
} from "./category-list.js";
import { escape, categoryOptions, newCategoryField } from "./html.js";
import { settlementView } from "./repayments.js";
import {
  planningView,
  budgetView,
  scheduleForm,
  planningNotice,
  detectionNotice,
} from "./planning.js";
import { detectRecurring } from "./detection.js";
import { scheduleReport } from "./schedules.js";
import { budgetKey, localDate, storageKey, validDate } from "./journal.js";
import { journalStore } from "./storage.js";
import { setupOffline, receiptDraft } from "./offline.js";
import { createInbox } from "./inbox.js";
const $ = (s) => document.querySelector(s);
const currentCurrency = () =>
  g === personal ? personal.viewCurrency : g.currency;
const display = (value) => money(value, currentCurrency());
const account = document.documentElement.hasAttribute("data-account");
const store = account
  ? await (await import("/account.js")).openAccount()
  : journalStore(() => localStorage);
const books = store.books;
const personal = books[0];
const sample = demo();
let g = personal,
  filter = null,
  month = localDate().slice(0, 7),
  pending = replay(),
  skipped = [],
  tab = 0;
// Show a linked trip in its settlement currency until the user picks a view.
// Older journals may already contain a linked trip without a view preference.
function includeTrip(book) {
  if (
    personal.combined === undefined &&
    book.travel &&
    book.me != null &&
    book.entries.some((e) => e.exchange)
  ) {
    personal.viewCurrency = book.currency;
    personal.combined = true;
  }
}
for (const book of books) includeTrip(book);
function followEntry(book, entry) {
  if (book !== personal && book.me == null) return;
  month = entry.date.slice(0, 7);
  includeTrip(book);
  if (!personal.combined && (!book.travel || personal.combined === undefined))
    personal.viewCurrency = entry.currency;
}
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
  if (account) return;
  if (event.key !== storageKey && event.key !== null) return;
  store.changedElsewhere();
  showStorage();
  $("#notice").textContent =
    "Changes in this tab are no longer saving. Use fictional details only.";
});
function unsaved() {
  if (account) return store.dirty;
  return (
    !store.enabled &&
    (books.length > 1 ||
      personal.entries.length > 0 ||
      personal.customCategories.length > 0 ||
      personal.schedules.length > 0 ||
      personal.categoryBudgets.length > 0 ||
      Object.keys(personal.budgets).length > 0)
  );
}
window.addEventListener("beforeunload", (event) => {
  if (unsaved()) {
    event.preventDefault();
    event.returnValue = true;
  }
});
function showStorage() {
  if (account) return store.display();
  $("#storage").textContent = store.enabled
    ? "Saved locally"
    : store.hasCopy
      ? "Manage save"
      : "Save on device";
  $("#storage-error").textContent = store.message;
}
$("#storage").onclick = () => {
  if (account) return store.manage();
  const removeCopy = store.hasCopy;
  promptForm(
    removeCopy ? "Delete saved copy?" : "Save on this device?",
    removeCopy
      ? "Delete Cuadra’s saved journal and stop saving? The open journal stays in this tab until you reload."
      : "Save your journal and all future edits here. The data is unencrypted and anyone using this browser profile can read it. The example stays temporary. Inbox storage is a separate option. Use fictional data only.",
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
$("#new").onclick = () => {
  promptForm(
    "New group",
    `<label>Group name<input required name="title" placeholder="Sunday dinner"></label><label>People, separated by commas<input required name="people" placeholder="Person 1, Person 2, Person 3"></label>Include yourself to track your share. You can choose your name in the group.
    <label>Which person are you?<select name="member"><option value="">Keep separate from My spending</option></select></label>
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
      next.me = d.get("member") === "" ? null : Number(d.get("member"));
      books.push(next);
      g = next;
      tab = 0;
    },
  );
  form.elements.people.oninput = () => {
    const select = form.elements.member;
    const previous = select.value ? select.selectedOptions[0].text : null;
    select.length = 1;
    form.elements.people.value.split(",").forEach((name, i) => {
      if (name.trim())
        select.add(
          new Option(name.trim(), String(i), false, name.trim() === previous),
        );
    });
  };
};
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
      "</select></label>Include this person’s share and purchases in My spending. Shared wallets and repayments only affect settlement.",
    "Save choice",
    (data) => {
      g.me = data.get("me") === "" ? null : Number(data.get("me"));
      includeTrip(g);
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
        " and all its expenses and repayments? This removes its shares from your journal.",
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
      (g.repayments.length
        ? "<p>Recorded repayments stay with the people who made and received them. Balances will be recalculated.</p>"
        : "") +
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
  const marker = e.occurrence
    ? `<small>Recurring · Due ${e.occurrence.due}</small>`
    : "";
  if (e.origins)
    return (
      marker +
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
    : marker;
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
    (e.occurrence
      ? "<p>Removing this expense returns its scheduled charge to review.</p>"
      : "") +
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
function edit(entry, index, candidate = false, image = null, onPosted) {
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
 ${(solo || g.travel) && !entry ? `<label>Currency<select name="currency">${currencyOptions(currency)}</select></label>` : ""}
 <label><span id="amount-label">Amount in ${currency}</span><input required inputmode="decimal" name="amount" aria-describedby="amount-error" value="${e.amount ? (Math.abs(e.amount) / 100).toFixed(2) : ""}"></label>
 <small id="amount-error" aria-live="polite"></small>
 ${solo && linked.length ? '<label id="dest">Split with<select name="destination"><option value="0">Only me</option>' + linked.map((book) => `<option value="${books.indexOf(book)}">${escape(book.title)} · ${book.currency} · ${escape(book.people[book.me])}</option>`).join("") + "</select></label>" : ""}
 ${g === sample ? "" : `<div class="meta"><label>Date<input name="date" required type="date" value="${e.date || localDate()}"></label><label>Category<select name="category">${categoryOptions(personal, e.category, { create: true })}</select></label></div>${newCategoryField}`}
 <div class="category-hint" hidden></div>
 <div class="rate-box" hidden></div>
 <div id="sharing">${sharingFields(g, e)}</div>
 <div id="repeat" hidden><label class="verify"><input type="checkbox" name="separate"> Possible duplicate. I confirm this is a separate transaction.</label></div>
 <p id="preview" aria-live="polite"></p>`,
    index !== undefined && !candidate ? "Confirm edit" : "Confirm & post",
    (d) => {
      const row = read(d);
      delete row.hiddenHint;
      if (row.occurrence && (row.income || row.amount < 0))
        throw Error(
          "Unlink the charge in Bills & subscriptions before changing its type.",
        );
      if (g !== sample && !row.income)
        row.category = readCategory(
          personal,
          d.get("category"),
          d.get("newCategory"),
        );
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
      if (g !== sample) keepCategory(personal, row.category);
      if (target !== g || candidate || index === undefined)
        target.entries.push(row);
      else g.entries[index] = row;
      if (target !== g && index !== undefined) g.entries.splice(index, 1);
      followEntry(target, row);
      onPosted?.();
      if (solo) tab = 0;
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
      throw Error(
        d.get("sign") === "-1"
          ? "Choose who received the refund."
          : "Choose who paid.",
      );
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
        : {
            date: d.get("date"),
            category: income ? "Other" : d.get("category"),
            income,
          }),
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
    if (g !== sample) {
      const income = form.elements.sign.value === "income";
      form.elements.category.closest("label").hidden = income;
      form.querySelector(".new-category").hidden =
        income || form.elements.category.value !== "";
      showSuggestion(
        form.querySelector(".category-hint"),
        form.elements.category,
        !income &&
          suggestCategory(form.elements.label.value, [], target.entries, entry),
      );
      if (
        event?.target === form.elements.category ||
        event?.target === form.elements.newCategory
      )
        return;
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
      $("#preview").textContent =
        target === personal
          ? "Enter an amount."
          : "Enter an amount to see each share.";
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
  $("#picker").multiple = g !== sample;
  $("#photo").onclick = () => $("#picker").click();
}
function openReceipt(file) {
  if (dialog.open || decision.open || !file) return;
  $("#share-error").textContent = "";
  if (g === sample) edit(undefined, undefined, false, file);
  else inbox.upload(file);
}
$("#picker").onchange = (event) => {
  const files = [...event.target.files];
  event.target.value = "";
  openReceipt(files.length > 1 ? files : files[0]);
};
function editBudget() {
  const key = budgetKey(month, personal.viewCurrency);
  const current = personal.budgets[key];
  const previous =
    personal.budgets[budgetKey(shiftMonth(month, -1), personal.viewCurrency)];
  promptForm(
    "Monthly budget",
    `
    <label>Spending limit for ${month} in ${personal.viewCurrency}<input name="limit" inputmode="decimal" placeholder="0.00" value="${current ? (current / 100).toFixed(2) : ""}"></label>
    ${!current && previous ? `<button type="button" id="copy-budget">Use last month’s ${display(previous)}</button>` : ""}
    This uses your own share after refunds. Leave blank to remove the limit for this month.`,
    "Save budget",
    (data) => {
      const value = data.get("limit").trim();
      if (value) personal.budgets[key] = cents(value, personal.viewCurrency);
      else delete personal.budgets[key];
      return "#budget";
    },
  );
  if ($("#copy-budget"))
    $("#copy-budget").onclick = () =>
      (form.elements.limit.value = decimal(previous));
}
function editReportRate(row, activity, review = false) {
  const { entry, key } = row;
  const existing = personal.reportRates[key];
  const rows = activity.filter((r) => r.key === key);
  const next = review && activity.some((r) => r.missing && r.key !== key);
  const currency = personal.viewCurrency;
  // A dialog has its own lookup permission. It never inherits a trip's consent.
  const context = { travel: true, currency, entries: [] };
  promptForm(
    "Report rate",
    `
    <b>${entry.date} · ${entry.currency} → ${currency}</b>
    <p>Applies to ${rows.length} ${rows.length === 1 ? "entry" : "entries"} here. Reports use this rate in both directions on this date. Original budgets, expenses and group payments stay unchanged.</p>
    <div class="rate-box" hidden></div>
    <small>Preview uses the full amount of ${escape(entry.label)}. Only your share counts toward spending.</small>`,
    next ? "Save & next rate" : "Save rate",
    () => {
      const exchange = input.read();
      for (const r of rows)
        convertedSplit(
          r.book.people.length,
          { ...r.entry, exchange },
          currency,
        );
      personal.reportRates[key] = {
        exchange,
        ...(input.rateSource ? { rateSource: input.rateSource } : {}),
      };
      if (next)
        dialog.addEventListener("close", () => $("#fix-rate")?.click(), {
          once: true,
        });
      return "#combine";
    },
  );
  const input = rateInput(form.querySelector(".rate-box"), existing, true);
  form.oninput = () =>
    input.update(
      context,
      entry.currency,
      decimal(Math.abs(entry.amount)),
      entry.date,
    );
  form.oninput();
  if (existing) {
    $("#skip").hidden = false;
    $("#skip").textContent = "Remove rate";
    $("#skip").onclick = () => {
      delete personal.reportRates[key];
      finish("#combine");
    };
  }
}

function manageCategories() {
  const names = personal.customCategories;
  promptForm(
    "Manage categories",
    `<label>New category name<input name="newCategory" maxlength="32" required placeholder="e.g. Pets"></label>
    <small>Available in My spending and all your groups. You can also add a category while entering an expense.</small>
    ${names.length ? "<h3>Your categories</h3>" : ""}
    ${names
      .map((name, i) => {
        const count = entriesUsing(books, name).length;
        return `<article class="category-row"><div><b id="name-${i}">${escape(name)}</b>
        <small>${count} ${count === 1 ? "entry" : "entries"}</small></div>
        <div><button type="button" aria-describedby="name-${i}" data-rename="${i}">Rename</button>
        <button type="button" aria-describedby="name-${i}" data-delete-category="${i}">Delete</button></div></article>`;
      })
      .join("")}`,
    "Add category",
    (data) => {
      names.push(categoryName(data.get("newCategory"), names));
      return "#manage-categories";
    },
  );
  function change(name, remove) {
    const count = entriesUsing(books, name).length;
    const plans = personal.schedules.filter((s) => s.category === name).length;
    const limits = personal.categoryBudgets.filter(
      (b) => b.category === name,
    ).length;
    promptForm(
      remove ? "Delete category?" : "Rename category",
      `<b>${escape(name)}</b>
      <p>This changes ${count} ${count === 1 ? "entry" : "entries"} across all months and groups, including unlinked groups. Amounts stay the same.</p>
      ${plans ? `<p>${plans} recurring schedule(s) will also change.</p>` : ""}
      ${limits ? `<p>Category budgets affected · ${limits}. ${remove ? "These limits will be removed. Other limits stay unchanged." : "Your limits will keep the new name."}</p>` : ""}` +
        (remove
          ? count || plans
            ? `<label>Move to<select name="replacement" required><option value="">Choose a category</option>${categoryOptions(personal, null, { exclude: name })}</select></label>`
            : ""
          : `<label>New name<input required name="replacement" maxlength="32" value="${escape(name)}"></label>`),
      remove ? "Delete category" : "Save name",
      (data) => {
        const target = changeCategory(
          books,
          name,
          data.get("replacement") ?? "Other",
          remove,
        );
        if (filter === name) filter = remove ? null : target;
        return "#manage-categories";
      },
    );
  }
  for (const button of form.querySelectorAll("[data-rename]"))
    button.onclick = () => change(names[button.dataset.rename], false);
  for (const button of form.querySelectorAll("[data-delete-category]"))
    button.onclick = () => change(names[button.dataset.deleteCategory], true);
}

function categoryReview(rows) {
  const proposals = rows.map(({ entry, book }) =>
    suggestCategory(
      entry.label,
      entry.items?.map((i) => i.label),
      book.entries,
      entry,
    ),
  );
  promptForm(
    "Review categories",
    `
    <small>Suggestions stay on this device. Choose a category for each expense you want to update. Linked expenses also change in their group.</small>
    ${rows
      .map(
        ({ entry, book }, i) => `<div class="suggestion-row">
      <b>${escape(entry.label)}</b>
      <small>${entry.date} · ${escape(book.title)} · ${money(entry.amount, entry.currency)} total</small>
      <label>Category<select name="choice${i}">${categoryOptions(personal, "Other", { other: "Keep uncategorized" })}</select></label>
      <div class="category-hint" hidden></div>
    </div>`,
      )
      .join("")}`,
    "Save categories",
    (data) => {
      const chosen = rows.map((_, i) =>
        readCategory(personal, data.get("choice" + i)),
      );
      rows.forEach(({ entry }, i) => (entry.category = chosen[i]));
      return "#review-categories";
    },
  );
  form.querySelectorAll(".suggestion-row").forEach((el, i) => {
    const select = el.querySelector("select");
    select.oninput = () =>
      showSuggestion(el.querySelector(".category-hint"), select, proposals[i]);
    select.oninput();
  });
}

function personalView(panel, keepPeriod = false) {
  const data = dashboard(books, month, personal.combined);
  const report = scheduleReport(books, month);
  const hints = tab === 2 ? [] : detectRecurring(books);
  function showPage(page, selected = month) {
    tab = page;
    month = selected;
    personalView(panel);
    $(`[data-page="${tab}"]`).focus();
  }
  const context = {
    books,
    data,
    report,
    hints,
    finish,
    form,
    promptForm,
    manageCategories,
    goToMonth(selected) {
      showPage(1, selected);
    },
    showSchedule(date) {
      tab = 1;
      month = date.slice(0, 7);
    },
    showCategory(category) {
      filter = category;
      showPage(0);
    },
  };
  const { activity } = data;
  const unlinked = books.filter(
    (b) => b.me === null && b.entries.some((e) => e.date.startsWith(month)),
  );
  if (!keepPeriod) {
    panel.innerHTML =
      addButtons() +
      `<div class="plan-tabs" role="group" aria-label="Personal views">
      ${["Overview", "Bills &amp; subscriptions", "Budgets"].map((name, i) => `<button data-page="${i}" aria-pressed="${tab === i}">${name}</button>`).join("")}</div>` +
      period(data, tab === 1) +
      '<div id="month-content"></div>';
    for (const button of panel.querySelectorAll("[data-page]"))
      button.onclick = () => showPage(Number(button.dataset.page));
    photoControls();
  }
  const content = $("#month-content");
  if (tab === 1) planningView(content, context);
  else if (tab === 2) budgetView(content, context);
  else {
    content.innerHTML =
      overview(data, filter) +
      detectionNotice(hints) +
      planningNotice(report) +
      (unlinked.length
        ? `<div class="unlinked">Excluded until you choose your share ${unlinked.map((b, i) => `<button data-link="${i}">${escape(b.title)} · Link me</button>`).join("")}</div>`
        : "") +
      `<div class="transactions">${breakdown(data, filter)}${activityList(data, filter, personal, source)}</div>`;
    $("#manage-categories").onclick = manageCategories;
    if ($("#detection-notice"))
      $("#detection-notice").onclick = () => {
        showPage(1);
        $("#suggestions").focus();
      };
    if ($("#plan-notice"))
      $("#plan-notice").onclick = (event) =>
        showPage(1, event.currentTarget.dataset.billMonth);
    for (const button of panel.querySelectorAll("[data-repeat-entry]"))
      button.onclick = () =>
        scheduleForm(context, {
          entry: personal.entries[button.dataset.repeatEntry],
        });
  }
  const switchMonth = (value, typing = false) => {
    if (!validDate(value + "-01")) return;
    month = value;
    // Keep the native month field mounted while someone types its digits.
    if (!typing) $("#month").value = month;
    personalView(panel, true);
    if (!typing) $("#month").focus({ preventScroll: true });
  };
  $("#month").onchange = (event) => switchMonth(event.target.value, true);
  $("#month").onblur = (event) => {
    event.target.value = month;
  };
  $("#prev-month").disabled = !shiftMonth(month, -1);
  $("#next-month").disabled = !shiftMonth(month, 1);
  $("#prev-month").onclick = () => switchMonth(shiftMonth(month, -1));
  $("#next-month").onclick = () => switchMonth(shiftMonth(month, 1));
  if (tab === 1) return;
  for (const button of panel.querySelectorAll("[data-month]")) {
    button.onclick = () => switchMonth(button.dataset.month);
    button.onfocus = button.onmouseenter = () =>
      ($("#trend-detail").textContent = button.getAttribute("aria-label"));
    button.onblur = button.onmouseleave = () =>
      ($("#trend-detail").textContent = "Select a month");
  }
  $("#combine").onclick = () => {
    personal.combined = !data.combined;
    if (store.enabled) store.save();
    render();
    $("#combine").focus({ preventScroll: true });
  };
  function showCurrency(code) {
    filter = null;
    personal.viewCurrency = code;
    if (store.enabled) store.save();
    render();
    $("#view-currency").focus({ preventScroll: true });
  }
  $("#view-currency").onchange = (event) => showCurrency(event.target.value);
  for (const b of panel.querySelectorAll("[data-currency]"))
    b.onclick = () => {
      personal.combined = false;
      showCurrency(b.dataset.currency);
    };
  if ($("#budget")) $("#budget").onclick = editBudget;
  if ($("#review-categories"))
    $("#review-categories").onclick = () => categoryReview(data.uncategorized);
  if ($("#fix-rate"))
    $("#fix-rate").onclick = () =>
      editReportRate(
        activity.find((r) => r.missing),
        activity,
        true,
      );
  if (tab === 2) return;
  const filterBy = (category) => {
    filter = category;
    personalView(panel);
    const target =
      $("#clear-filter") || panel.querySelector("[data-filter]") || $("#month");
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "nearest" });
  };
  for (const b of panel.querySelectorAll("[data-filter]"))
    b.onclick = () =>
      filterBy(b.dataset.filter === filter ? null : b.dataset.filter);
  if ($("#clear-filter")) $("#clear-filter").onclick = () => filterBy(null);
  for (const b of panel.querySelectorAll("[data-rate]"))
    b.onclick = () => editReportRate(activity[b.dataset.rate], activity);
  for (const b of panel.querySelectorAll("[data-link]"))
    b.onclick = () => {
      changeBook(unlinked[b.dataset.link]);
      linkMember();
    };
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
          edit(personal.entries[b.dataset.edit], Number(b.dataset.edit))),
    );
  panel
    .querySelectorAll("[data-remove]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          remove(
            personal.entries[b.dataset.remove],
            Number(b.dataset.remove),
            false,
          )),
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
  $("#currency-tag").textContent =
    (account ? "MY ACCOUNT · " : "LOCAL DEMO · ") + currentCurrency();
  document.querySelector("main").classList.toggle("personal", solo);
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
      : account
        ? "Online journal. Changes save automatically."
        : store.enabled
          ? "Saved in this browser."
          : "Temporary. Reloading clears unsaved changes.") +
    (account ? "" : " Use fictional details only.");
  $("#notice").classList.toggle("unsaved", !account && !isExample && unsaved());
  if (!account && !isExample && unsaved()) {
    const save = document.createElement("button");
    save.textContent = store.hasCopy ? "Review save" : "Save changes";
    save.onclick = () => $("#storage").click();
    $("#notice").append(" ", save);
  }
  const panel = $("section");
  $("nav").hidden = solo;
  $("#members").hidden = solo;
  if (solo) {
    $("nav").replaceChildren();
    $("#members").replaceChildren();
    personalView(panel);
    return;
  }
  const result = settle(g);
  const { total } = result;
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
    settlementView(panel, g, result, form, promptForm);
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
 ${e.date ? "<small>" + e.date + " · " + (e.category === "Other" ? "Uncategorized" : escape(e.category)) + "</small>" : ""}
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
const inbox = await createInbox({
  accountStore: account ? store : null,
  inboxKey: account ? store.inboxKey : "demo",
  books,
  getBook: () => g,
  openManual: (file, onPosted) =>
    edit(undefined, undefined, false, file, onPosted),
  escape,
  onSave(book, entry) {
    g = book;
    followEntry(book, entry);
    tab = 0;
    if (store.enabled) store.save();
    render();
    return store.message;
  },
});
render();
if (!account) setupOffline(openReceipt, () => edit());

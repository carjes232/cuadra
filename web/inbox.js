import { allocation, group, settle, settlementFor } from "./engine.js";
import { rateInput } from "./rate-input.js";
import { suggestCategory, showSuggestion } from "./categories.js";
import { personalBook } from "./journal.js";
import { keepCategory } from "./category-list.js";
import { categoryOptions, newCategoryField } from "./html.js";
import { cents, currencyOptions, decimal, money, supported } from "./money.js";
import { startUpload, uploadPanel, uploadActions } from "./upload.js";
import { readImage } from "./reader.js";
import { parseReceipt } from "./receipt.js";
import { example } from "./inbox-example.js";
import {
  findPosted,
  holds,
  parseImport,
  related,
  resolveReview,
  signedCents,
  reviewPlan,
} from "./imports.js";

const ref = (source) =>
  [source.ref || "No reference", source.time].filter(Boolean).join(" · ");
const recorded = (draft, books) =>
  findPosted(draft, books).some((match) => match.exact);
const visible = (rows) => rows.filter((d) => !d.dismissed);

export function createInbox({ books, getBook, onSave, openManual, escape }) {
  const dialog = document.querySelector("#inbox");
  const open = document.querySelector("#open-inbox");
  const $ = (selector) => dialog.querySelector(selector);
  const all = (selector) => [...dialog.querySelectorAll(selector)];
  const personal = { queue: [], books };
  const pendingPhotos = new Set();
  let batch = personal,
    disposeUpload,
    disposeRate,
    previewURL;
  function badge() {
    const count =
      pendingPhotos.size +
      visible(personal.queue).filter((d) => !recorded(d, books)).length;
    open.textContent = count ? "AI inbox (" + count + ")" : "AI inbox";
  }
  function cleanup() {
    disposeRate?.();
    disposeRate = null;
    disposeUpload?.();
    disposeUpload = null;
    if (previewURL) URL.revokeObjectURL(previewURL);
    previewURL = null;
  }
  function view(title, content, footer = "") {
    cleanup();
    dialog.innerHTML = `
      <div class="inbox-head"><h2 id="inbox-title" tabindex="-1">${title}</h2>
      <button id="inbox-close" aria-label="Close inbox">Close</button></div>
      <div class="inbox-body">${content}</div>
      ${footer ? ' <div class="actions">' + footer + "</div>" : ""}`;
    $("#inbox-close").onclick = () => dialog.close();
    if (!dialog.open) dialog.showModal();
    $("#inbox-title").focus({ preventScroll: true });
    $(".inbox-body").scrollTop = 0;
    badge();
  }
  dialog.onclose = () => {
    cleanup();
    dialog.replaceChildren();
    batch = personal;
    badge();
  };
  open.onclick = () => list();

  function list(message = "", posted = false) {
    const { queue, books: targets } = batch;
    const photos = batch === personal ? [...pendingPhotos] : [];
    const waiting = [],
      copies = [];
    for (const draft of visible(queue))
      (recorded(draft, targets) ? copies : waiting).push(draft);
    const rows = waiting.concat(copies);
    const sample = batch !== personal;
    const skipped = queue.filter((d) => d.dismissed);
    const entries = sample ? targets[1].entries : [];
    const intro = sample
      ? `
      <div class="inbox-highlight"><strong>Offline replay · Fictional dinner</strong>
      <small>Try linking the $54 receipt to the posted charge. Pick Me as payer and keep the packed lunch for yourself. Closing ends this practice session.</small>
      ${entries.map((e) => `<p>${escape(e.label)} · ${money(e.amount, e.currency)} recorded once · My share ${money(allocation(3, e)[0], e.currency)}</p>`).join("")}</div>`
      : `<small>Review before posting. Use fictional details only. Drafts and their images stay in this tab until you clear them or reload.</small>`;
    view(
      sample ? "Practice inbox" : "AI inbox",
      `
      ${intro}
      ${message ? `<p role="status" class="inbox-highlight">${escape(message)}</p>` : ""}
      ${posted && !sample ? '<button id="view-journal">View journal</button>' : ""}
      ${waiting.length ? `<h3>To review · ${waiting.length}</h3>` : ""}
      ${rows
        .map((d, i) => {
          const stored = findPosted(d, targets);
          const warnings = holds(d);
          if (stored.some((s) => s.exact)) warnings.unshift("Already recorded");
          else if (stored.length) warnings.unshift("Check journal match");
          else if (related(d, rows).length) warnings.push("Possible overlap");
          const kind = d.items
            ? "Receipt · " + d.items.length + " items"
            : d.status === "posted"
              ? "Posted charge"
              : d.status === "pending"
                ? "Card hold"
                : "Card";
          return `${i === waiting.length ? "<h3>Already recorded · " + copies.length + "</h3><small>These copies cannot be posted again.</small>" : ""}<button class="draft" data-review="${i}">
          <span><b>${escape(d.label || "Unknown merchant")}</b>
          <small>${d.amount < 0 && !d.items ? "Credit" : kind} · ${escape(ref(d))}</small>
          <small class="flags">${warnings.join(" · ")}</small></span>
          <strong>${escape(d.currency || "?")} ${decimal(d.amount)} ›</strong></button>`;
        })
        .join("")}
      ${
        photos.length
          ? `<h3>Photos needing attention · ${photos.length}</h3>
        ${photos
          .map(
            (job, i) => `<div class="photo-job">
          <b>${escape(job.file.name)}</b><small>${escape(job.problem)}</small>
          <button data-retry-photo="${i}">Retry photo</button>
          <button data-remove-photo="${i}">Remove</button></div>`,
          )
          .join("")}`
          : ""
      }
      ${skipped.length ? `<button id="restore-drafts">Restore skipped (${skipped.length})</button>` : ""}
      ${
        sample
          ? ""
          : `
       <div class="inbox-choices">
       <button id="start-import" class="primary">Add documents</button>
       <button id="practice">Try a sample</button></div>
       <small>Choose up to 10 receipt photos or import an assistant’s response. The sample replays three fictional images offline.</small>
       ${queue.length || photos.length ? '<button id="empty-inbox">Clear all drafts</button>' : ""}`
      }
    `,
      sample ? '<button id="end-practice">End practice</button>' : "",
    );
    if ($("#view-journal")) $("#view-journal").onclick = () => dialog.close();
    all(".draft").forEach((el, i) => (el.onclick = () => review(rows[i])));
    if (skipped.length)
      $("#restore-drafts").onclick = () => {
        skipped.forEach((d) => (d.dismissed = false));
        list();
      };
    if (sample) {
      $("#end-practice").onclick = () => {
        batch = personal;
        list();
      };
      return;
    }
    $("#practice").onclick = () => {
      const table = {
        ...group("Example dinner", ["Me", "Guest 1", "Guest 2"]),
        me: 0,
      };
      batch = {
        queue: parseImport(JSON.stringify(example)),
        books: [personalBook(), table],
      };
      list();
    };
    $("#start-import").onclick = () => add();
    all("[data-retry-photo]").forEach(
      (el, i) => (el.onclick = () => add(photos[i].file, photos[i])),
    );
    all("[data-remove-photo]").forEach(
      (el, i) =>
        (el.onclick = () => {
          pendingPhotos.delete(photos[i]);
          list();
        }),
    );
    if (queue.length || photos.length)
      $("#empty-inbox").onclick = () => {
        view(
          "Clear all drafts?",
          "Remove every unfinished and skipped draft and its image from this tab? Your posted entries stay in the journal.",
          '<button id="keep">Cancel</button><button id="clear-all" class="primary">Clear drafts</button>',
        );
        $("#keep").onclick = () => list();
        $("#clear-all").onclick = () => {
          personal.queue = [];
          pendingPhotos.clear();
          list();
        };
      };
  }

  function checkCapacity(extra) {
    if (personal.queue.length + pendingPhotos.size + extra > 100)
      throw Error(
        "Finish or clear earlier drafts first. Keep at most 100 drafts and pending photos.",
      );
  }

  function startBatch(files, language, scope) {
    checkCapacity(files.length);
    const jobs = files.map((file) => ({
      file,
      scope,
      problem: "Reading stopped before this photo finished.",
    }));
    for (const job of jobs) pendingPhotos.add(job);
    view(
      "Reading receipts",
      `<p id="batch-status" role="status"></p>
      <progress id="batch-progress" value="0" max="${jobs.length}" aria-label="Photos processed"></progress>
      <small>Reading on this device. Stop anytime to review completed drafts and retry remaining photos. Nothing posts automatically.</small>`,
      '<button id="stop-batch">Stop and review</button>',
    );
    let current;
    let stopped = false;
    disposeUpload = () => {
      stopped = true;
      current?.abort();
    };
    let count = 0;
    function finish() {
      list(count + " of " + jobs.length + " photos read. Nothing posted.");
    }
    $("#stop-batch").onclick = finish;
    async function processPhotos() {
      for (const [i, job] of jobs.entries()) {
        $("#batch-status").textContent =
          "Photo " + (i + 1) + " of " + jobs.length + " · " + job.file.name;
        const controller = (current = new AbortController());
        const { signal } = controller;
        const timer = setTimeout(() => controller.abort(), 60000);
        try {
          const text = await readImage(job.file, signal, language);
          signal.throwIfAborted();
          if (!dialog.open) return;
          const draft = parseReceipt(text, scope);
          draft.file = job.file;
          draft.via = "Receipt reader";
          personal.queue.push(draft);
          pendingPhotos.delete(job);
          count++;
        } catch (err) {
          if (stopped || !dialog.open) return;
          job.problem = signal.aborted
            ? "Reading timed out. Try a smaller photo."
            : err.message;
        } finally {
          clearTimeout(timer);
        }
        $("#batch-progress").value = i + 1;
      }
      finish();
    }
    void processPhotos();
  }

  function add(initial, retryJob) {
    view(
      retryJob ? "Retry photo" : "Upload receipt",
      uploadPanel,
      uploadActions,
    );
    disposeUpload = startUpload({
      dialog,
      initial,
      nickname: retryJob?.scope,
      startBatch,
      back: () => list(),
      manual(file) {
        dialog.close();
        openManual(file);
      },
      deliver(rows, direct) {
        const replaces = retryJob && rows[0]?.file;
        checkCapacity(rows.length - (replaces ? 1 : 0));
        if (replaces) pendingPhotos.delete(retryJob);
        personal.queue.push(...rows);
        if (direct) review(rows[0]);
        else
          list(
            rows.length +
              " draft" +
              (rows.length === 1 ? "" : "s") +
              " added. Nothing posted.",
          );
      },
    });
  }

  function review(source, editing, book = getBook()) {
    const sample = batch !== personal;
    const { queue, books: targets } = batch;
    if (sample) book = targets[1];
    const remaining = editing
      ? []
      : visible(queue).filter((d) => !recorded(d, targets));
    const already = findPosted(source, targets, editing).find((r) => r.exact);
    const blocked =
      source.status === "pending"
        ? "Pending authorizations stay out of spending. Wait for the final charge."
        : source.items && source.amount < 0
          ? "Record refunds from the posted statement credit or enter them manually."
          : already
            ? "This reference is already in " +
              already.book.title +
              ". Skip this draft to avoid counting it twice."
            : source.currency && !supported(source.currency)
              ? source.currency +
                " is not supported in this preview, including travel groups."
              : "";
    const info = sample
      ? "Offline replay"
      : editing
        ? "Confirmed journal entry"
        : source.via;
    const notes = related(source, remaining);
    const receipts = notes.filter((d) => d.items && !source.items);
    const opt = (value, label, selected = false) =>
      `<option value="${escape(value)}" ${selected ? "selected" : ""}>${escape(label)}</option>`;
    const credit = source.amount < 0;
    const initialType = editing?.income
      ? "income"
      : credit
        ? editing
          ? "refund"
          : ""
        : "expense";
    const form = `
      ${!sample && !editing ? `<label>Record in<select id="target">${targets.map((b, i) => opt(i, (i ? (b.travel ? "Travel " : "Group ") + i + " · " + b.currency + " · " : "") + b.title, b === book)).join("")}</select></label>` : ""}
      <label>Description<input id="description" value="${escape(source.label)}" maxlength="120"></label>
      ${editing ? "" : `<label>Reference (optional)<input id="source-ref" maxlength="48" autocomplete="off" spellcheck="false" value="${escape(source.ref ?? "")}"><small>Compare with the original. Check letters like O against digits like 0.</small></label>`}
      <div class="inbox-pair">
        <label>Date<input type="date" id="transaction-date" value="${source.date ?? ""}"></label>
        <label>Category<select id="category">${categoryOptions(targets[0], editing?.category, { create: !sample })}</select></label>
        <label>Total (positive)<input inputmode="decimal" id="total" value="${decimal(Math.abs(source.amount))}"></label>
        <label>Currency<select id="currency" ${source.currency ? "disabled" : ""}>${source.currency ? "" : opt("", "Check currency")}${currencyOptions(source.currency)}</select></label>
      </div>
      ${sample ? "" : newCategoryField}
      ${credit ? "<small>Check what this credit means. Skip transfers between accounts and repayments. Record group repayments under Settle up.</small>" : ""}
      <div class="category-hint" hidden></div>
      <div class="rate-box" hidden></div>
      <div id="assignment"></div>
      ${source.status === "unknown" ? '<label class="verify"><input type="checkbox" id="final-charge">I checked that this charge has posted.</label>' : ""}
      ${
        source.items
          ? `<h3 id="lines-title">Receipt items</h3><small>Use a minus sign for discounts. Check each amount against the original.</small><div id="lines"></div>
      <button id="new-line">Add item</button><p id="item-balance" role="status"></p>`
          : ""
      }
      <div id="shares" aria-live="polite"></div><div id="matches"></div>
      ${source.file ? '<label class="verify"><input id="checked-photo" type="checkbox">I checked the amounts and details against the photo.</label>' : ""}`;
    view(
      editing ? "Edit entry" : sample ? "Practice review" : "Review draft",
      `
      <div class="review-grid">
        <div class="evidence">
          <div class="tag">${info}</div>
          <h3>${escape(source.label || "Missing merchant")}</h3>
          <b>${escape(source.amountText)} · <span id="review-currency">${escape(source.currency || "Unknown currency")}</span></b>
          ${source.chosenCurrency ? "<small>You chose this currency. Check it against the original.</small>" : ""}
          <small>${escape(source.dateText || "No date")} · ${escape(ref(source))}</small>
          ${source.scope !== "Card 1" ? `<small>Account · ${escape(source.scope)}</small>` : ""}
          ${!sample && !editing && document.documentElement.hasAttribute("data-account") ? "<small>Confirmed details, including the reference and account nickname, save to the server. Photos stay in this browser.</small>" : ""}
          ${editing?.origins.length === 2 ? `<small>Linked card · ${escape(editing.origins[1].scope)} · ${escape(editing.origins[1].ref || "No reference")}</small>` : ""}
          ${!editing ? `<small id="review-flags" class="flags">${holds(source).join(" · ")}</small>` : ""}
          ${source.skippedLines ? '<small class="flags">Some lines could not be read. Check every item against the photo.</small>' : ""}
          ${!editing && !source.ref ? '<small class="flags">No reference to check for repeats. Compare with your journal before posting.</small>' : ""}
          ${source.zeroItems ? `<small>Zero amounts excluded from the split and journal</small>${source.zeroItems.map((i) => `<small>${escape(i.label)} · ${escape(i.amountText)}</small>`).join("")}` : ""}
          ${source.file || sample ? '<div class="original-frame"><img id="original" alt="Fictional document for comparison"></div><button id="zoom-doc">Enlarge</button>' : source.items && !editing ? `<details><summary>Extracted lines</summary>${source.items.map((i) => `<small>${escape(i.label)} · ${escape(i.amountText)}</small>`).join("")}</details>` : ""}
          ${source.file && !blocked ? '<button id="jump-details">Check details ↓</button>' : ""}
          ${notes.length ? `<p><b>Possible overlap</b></p>${notes.map((d) => `<small>${d.items ? "Receipt" : d.status === "pending" ? "Pending · excluded" : d.status} · ${escape(ref(d))} · ${escape(d.amountText)}</small>`).join("")}` : ""}
          ${source.items && notes.some((d) => d.status === "posted") ? "<small>Complete the details and split to see matching card charges you can link below.</small>" : ""}
          ${receipts
            .map(
              (d, i) =>
                `<button data-switch="${i}">Review receipt ${escape(ref(d))}</button>`,
            )
            .join("")}
        </div>
        <div>${blocked ? `<p class="inbox-highlight">${escape(blocked)}</p>` : form}</div>
      </div>`,
      `
        ${source.file && !blocked ? '<small id="post-help">Check the details and photo below before posting.</small>' : ""}
        <button id="inbox-back">${editing ? "Cancel" : "Back"}</button>
        ${editing ? "" : '<button id="dismiss">Skip</button>'}
        ${blocked ? "" : `<button id="post" class="primary" disabled>${editing ? "Confirm edit" : sample ? "Post in practice" : "Confirm &amp; post"}</button>`}`,
    );
    if (source.file)
      $("#original").src = previewURL = URL.createObjectURL(source.file);
    if ($("#jump-details"))
      $("#jump-details").onclick = () => {
        $("#description").focus({ preventScroll: true });
        $("#description")
          .closest(".review-grid > div")
          .scrollIntoView({ block: "start" });
      };
    if ($("#zoom-doc"))
      $("#zoom-doc").onclick = () => {
        $("#zoom-doc").textContent = $("#original").classList.toggle("large")
          ? "Fit image"
          : "Enlarge";
      };
    if (sample) $("#original").src = "/" + source.id[0] + ".svg";
    $("#inbox-back").onclick = () => (editing ? dialog.close() : list());
    if (!editing)
      $("#dismiss").onclick = () => {
        source.dismissed = true;
        list("Skipped. You can restore skipped drafts here.");
      };
    all("[data-switch]").forEach(
      (button, i) => (button.onclick = () => review(receipts[i])),
    );
    if (blocked) return;
    const rate = rateInput($(".rate-box"), editing);
    disposeRate = rate.dispose;

    function sharing(selected) {
      if (book === targets[0]) return "";
      return `<fieldset><legend>Shared by</legend>${book.people.map((name, i) => `<label><input type="checkbox" value="${i}" ${!selected || selected.includes(i) ? "checked" : ""}>${escape(name)}</label>`).join("")}</fieldset>`;
    }
    function members(el) {
      return book === targets[0]
        ? [0]
        : [...el.querySelectorAll("input:checked")].map((i) => +i.value);
    }
    function line(row = {}) {
      const el = document.createElement("div");
      el.className = "line";
      el.innerHTML = `<div class="line-fields">
        <input aria-label="Item" class="line-label" maxlength="120" value="${escape(row.label ?? "")}">
        <input aria-label="Item amount" class="line-amount" value="${escape(row.amount ?? "")}">
        <button aria-label="Remove item">×</button></div>
        ${sharing(row.participants)}`;
      el.querySelector("button").onclick = () => {
        el.remove();
        update();
        $("#new-line").focus();
      };
      $("#lines").append(el);
    }
    function assign(lines) {
      const solo = book === targets[0];
      $("#assignment").innerHTML = `
        ${credit ? `<label>Record credit as<select id="credit-type">${opt("", "Choose a type") + opt("refund", "Refund", initialType === "refund") + (solo ? opt("income", "Income", initialType === "income") : "")}</select></label>` : ""}
        ${
          solo
            ? ""
            : `<label>${credit ? "Received by" : "Paid by"}<select id="payer">${opt("", "Choose a person") + book.people.map((name, i) => opt(i, name, editing?.payer === i)).join("")}</select></label>
          ${book.me === null ? "<small>This group is unlinked. Choose your name in the group to include your share in My spending.</small>" : ""}`
        }
        ${source.items ? "" : sharing(editing?.participants)}`;
      if (lines) {
        $("#lines-title").textContent = solo
          ? "Receipt items"
          : "Who shares each item?";
        $("#lines").replaceChildren();
        lines.forEach(line);
      }
    }
    function readLines() {
      return all(".line").map((el) => ({
        label: el.querySelector(".line-label").value,
        amount: el.querySelector(".line-amount").value,
        participants: members(el),
      }));
    }
    function plan() {
      const fields = {
        label: $("#description").value,
        ref: $("#source-ref")?.value,
        amount: $("#total").value,
        category:
          $("#credit-type")?.value === "income"
            ? "Other"
            : $("#category").value,
        newCategory: $("[name=newCategory]")?.value,
        date: $("#transaction-date").value,
        currency: $("#currency").value,
        exchange: rate.read(),
        rateSource: rate.rateSource,
        type: $("#credit-type")?.value ?? "expense",
        posted: $("#final-charge")?.checked,
        payer:
          book === targets[0]
            ? 0
            : $("#payer").value === ""
              ? null
              : +$("#payer").value,
        participants: members($("#assignment")),
        items: readLines(),
      };
      return reviewPlan(source, fields, book, targets, remaining, editing);
    }
    function showBalance() {
      const balance = $("#item-balance");
      if (!balance) return;
      const currency = $("#currency").value;
      const display = (n) => (currency ? money(n, currency) : decimal(n));
      balance.className = "flags";
      try {
        const total = cents($("#total").value, currency);
        const sum = readLines().reduce(
          (n, row) => n + signedCents(row.amount, currency),
          0,
        );
        const diff = total - sum;
        if (!diff) balance.className = "inbox-highlight";
        balance.textContent =
          "Items · " +
          display(sum) +
          (diff
            ? " · " +
              display(Math.abs(diff)) +
              (diff > 0 ? " below" : " above") +
              " the total. Check taxes, tips and discounts."
            : " · Matches total");
      } catch {
        balance.textContent = "Check the total and each item amount.";
      }
    }
    function update(event) {
      if (event?.target.id === "target") {
        const lines = readLines().map(({ label, amount }) => ({
          label,
          amount,
        }));
        book = targets[+$("#target").value];
        assign(source.items ? lines : null);
      }
      $("#category").closest("label").hidden =
        $("#credit-type")?.value === "income";
      if (!sample)
        $(".new-category").hidden =
          $("#category").value !== "" || $("#credit-type")?.value === "income";
      showSuggestion(
        $(".category-hint"),
        $("#category"),
        !sample &&
          (!credit || $("#credit-type")?.value === "refund") &&
          suggestCategory(
            $("#description").value,
            all(".line-label").map((el) => el.value),
            book.entries,
            editing,
          ),
      );
      rate.update(
        book,
        $("#currency").value,
        $("#total").value,
        $("#transaction-date").value,
      );
      const preview = $("#shares"),
        decisions = $("#matches");
      $("#post").disabled = true;
      showBalance();
      if (!source.currency)
        $("#review-currency").textContent =
          $("#currency").value || "Unknown currency";
      if ($("#review-flags")) {
        const revised = {
          amount: source.amount,
          label: $("#description").value.trim(),
          date: $("#transaction-date").value,
          currency: $("#currency").value,
          status: $("#final-charge")?.checked ? "posted" : source.status,
        };

        $("#review-flags").textContent = holds(revised).join(" · ");
      }
      if (source.items) $("#new-line").disabled = all(".line").length >= 50;
      const checked = $("#checked-photo");
      // A category is a personal label, independent of the photo and matching.
      if (
        !["choice", "checked-photo", "category"].includes(event?.target.id) &&
        event?.target.name !== "newCategory"
      ) {
        decisions.replaceChildren();
        if (checked) checked.checked = false;
      }
      preview.className = "inbox-highlight";
      try {
        const proposal = plan();
        const { entry, posted, matches, links, copiesOnly } = proposal;
        const { amount, shares } = settlementFor(book, entry);
        const display = (value) =>
          money(value, book.currency ?? entry.currency);
        const share = book.me === null ? null : shares[book.me];
        const paid = book.me === entry.payer ? amount : 0;
        preview.innerHTML = entry.income
          ? `Income · ${display(entry.amount)}`
          : `
          ${entry.exchange ? `<small>Settlement in ${book.currency} · ${money(entry.amount, entry.currency)} → ${display(amount)}</small>` : ""}
          <b>${share === null ? "Split preview" : "My share " + display(share) + " · " + (credit ? "I received " : "I paid ") + display(credit ? -paid : paid)}</b>
          ${entry.exchange && share !== null ? `<small>My share in the original currency · ${money(allocation(book.people.length, entry)[book.me], entry.currency)}</small>` : ""}
          ${book !== targets[0] ? `<small>${book.people.map((name, i) => escape(name) + " " + display(shares[i])).join(" · ")}</small>` : ""}
          ${share !== null && paid !== share ? `<small>${paid > share ? "Owed to me " : "I owe "}${display(Math.abs(paid - share))} on this entry, before shared wallets.</small>` : ""}`;
        if ((posted.length || matches.length) && !$("#choice")) {
          decisions.innerHTML = `<label>${posted.length ? "Possible duplicate in " + escape(posted[0].book.title) : "Possible duplicate in your drafts"}
          <select id="choice">${opt("", "Check matching purchase")}
          ${posted.length ? "" : links.map((other, i) => opt("link-" + i, "Link posted " + ref(other) + " · " + other.scope + " · record once")).join("")}
          ${opt("separate", copiesOnly && !posted.length ? "Record only this copy" : "Separate purchase · record another")}</select></label>
          <small>${posted.length ? "Check the journal before posting." : copiesOnly ? "Other copies of this reference will be blocked." : links.length ? "Link a matching charge to keep one entry." : "Check the reference and time."} Skip the draft if it is already counted.</small>`;
        }
        if (
          (!$("#choice") || $("#choice").value) &&
          (!checked || checked.checked)
        )
          $("#post").disabled = false;
      } catch (err) {
        preview.className = "flags";
        preview.textContent =
          $("#item-balance")?.classList.contains("flags") &&
          err.message.startsWith("Items differ")
            ? ""
            : err.message;
      }
      if ($("#post-help")) {
        const help = $("#post-help");
        help.hidden = !$("#post").disabled;
        help.textContent =
          preview.className === "flags" ? preview.textContent : "";
        const actions = [
          ["#currency", "Choose the currency"],
          ["#transaction-date", "Check the date"],
          ["#description", "Add a description"],
          ["#payer", "Choose a payer"],
          ["#choice", "Check the possible duplicate"],
        ];
        const missing = actions.find(([id]) => $(id)?.value.trim() === "");
        const mismatch = $("#item-balance")?.classList.contains("flags");
        const action =
          missing ??
          (mismatch
            ? ["#total", "Check items and total"]
            : preview.className === "flags"
              ? null
              : ["#checked-photo", "Check the photo and tick the box"]);
        if (action && !help.hidden) {
          const target = $(action[0]);
          const jump = document.createElement("button");
          jump.type = "button";
          jump.textContent = action[1] + " ↓";
          jump.onclick = () => {
            target.focus({ preventScroll: true });
            target.scrollIntoView({ block: "center" });
          };
          help.replaceChildren(jump);
        }
      }
    }
    assign(source.items?.map((i) => ({ ...i, amount: decimal(i.amount) })));
    $(".review-grid").oninput = update;
    if (source.items)
      $("#new-line").onclick = () => {
        line();
        update();
        all(".line-label").at(-1).focus();
      };
    $("#post").onclick = () => {
      let entry, link;
      if ($("#checked-photo") && !$("#checked-photo").checked) return;
      try {
        ({ entry, link } = resolveReview(plan(), $("#choice")?.value));
        if (book !== targets[0]) {
          const entries = book.entries
            .filter((e) => e !== editing)
            .concat(entry);
          settle({ ...book, entries });
        }
      } catch (err) {
        $("#shares").textContent = err.message;
        $("#post").disabled = true;
        return;
      }
      if (!sample) keepCategory(targets[0], entry.category);
      if (editing) book.entries[book.entries.indexOf(editing)] = entry;
      else {
        book.entries.push(entry);
        batch.queue = queue.filter((row) => row !== source && row !== link);
      }
      const warning = sample ? "" : onSave(book, entry);
      if (editing) dialog.close();
      else
        list(
          [
            link
              ? "Linked and recorded once."
              : "Recorded in " + book.title + ".",
            warning,
          ]
            .filter(Boolean)
            .join(" "),
          true,
        );
    };
    update();
  }

  return {
    upload: add,
    edit(book, entry) {
      const origin = entry.origins[0];
      review(
        {
          ...entry,
          ...origin,
          via: "Confirmed journal entry",
          status: entry.items ? "total" : "posted",
          amount: entry.income ? -entry.amount : entry.amount,
          amountText: decimal(entry.amount),
          date: entry.date,
          dateText: entry.date,
          currency: entry.currency,
        },
        entry,
        book,
      );
    },
  };
}

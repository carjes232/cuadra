import { allocation, group, settle } from "./engine.js";
import { categories, personalBook } from "./journal.js";
import { canRead, extract, promptText } from "./capture.js";
import { example } from "./inbox-example.js";
import {
  findPosted,
  holds,
  maxInput,
  parseImport,
  related,
  resolveReview,
  reviewPlan,
} from "./imports.js";

const decimal = (n) => (n / 100).toFixed(2);
const ref = (source) =>
  [source.ref || "No reference", source.time].filter(Boolean).join(" · ");
const visible = (rows) => rows.filter((d) => !d.dismissed);

export function createInbox({ books, getBook, onSave, escape, usd }) {
  const dialog = document.querySelector("#inbox");
  const open = document.querySelector("#open-inbox");
  const $ = (selector) => dialog.querySelector(selector);
  const all = (selector) => [...dialog.querySelectorAll(selector)];
  const personal = { queue: [], books };
  let batch = personal,
    cancel,
    previewURL;
  function badge() {
    const count = visible(personal.queue).length;
    open.textContent = count ? "AI inbox (" + count + ")" : "AI inbox";
  }
  function cleanup() {
    cancel?.abort();
    cancel = null;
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

  function list(message = "") {
    const { queue, books: targets } = batch;
    const rows = visible(queue);
    const sample = batch !== personal;
    const skipped = queue.filter((d) => d.dismissed);
    const entries = sample ? targets[1].entries : [];
    const intro = sample
      ? `
      <div class="inbox-highlight"><strong>Offline replay · Fictional dinner</strong>
      <small>Try linking the $54 receipt to the posted charge. Pick Me as payer and keep the packed lunch for yourself. Closing ends this practice session.</small>
      ${entries.map((e) => `<p>${escape(e.label)} · ${usd(e.amount)} recorded once · My share ${usd(allocation(3, e)[0])}</p>`).join("")}</div>`
      : `<small>Review before posting. Use fictional details only. Drafts and their images stay in this tab until you clear them or reload.</small>`;
    view(
      sample ? "Practice inbox" : "AI inbox",
      `
      ${intro}
      ${message ? `<p role="status" class="inbox-highlight">${escape(message)}</p>` : ""}
      ${rows.length ? `<h3>To review · ${rows.length}</h3>` : ""}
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
          return `<button class="draft" data-review="${i}">
          <span><b>${escape(d.label || "Unknown merchant")}</b>
          <small>${d.amount < 0 && !d.items ? "Credit" : kind} · ${escape(ref(d))}</small>
          <small class="flags">${warnings.join(" · ")}</small></span>
          <strong>${escape(d.currency || "?")} ${decimal(d.amount)} ›</strong></button>`;
        })
        .join("")}
      ${skipped.length ? `<button id="restore-drafts">Restore skipped (${skipped.length})</button>` : ""}
      ${
        sample
          ? ""
          : `
       <div class="inbox-choices">
       <button id="start-import" class="primary">Add documents</button>
       <button id="practice">Try a sample</button></div>
       <small>Read an image on supported devices or paste an assistant’s response. The sample replays three fictional images offline.</small>
       ${queue.length ? '<button id="empty-inbox">Clear all drafts</button>' : ""}`
      }
    `,
      sample ? '<button id="end-practice">End practice</button>' : "",
    );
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
    if (queue.length)
      $("#empty-inbox").onclick = () => {
        view(
          "Clear all drafts?",
          "Remove every unfinished and skipped draft and its image from this tab? Your posted entries stay in the journal.",
          '<button id="keep">Cancel</button><button id="clear-all" class="primary">Clear drafts</button>',
        );
        $("#keep").onclick = () => list();
        $("#clear-all").onclick = () => {
          personal.queue = [];
          list();
        };
      };
  }

  function add() {
    view(
      "Add documents",
      `
      <small>Use fictional data only. Use the same nickname for overlapping images of one account. Never enter a card number.</small>
      <label>Account nickname<input id="scope" maxlength="32" value="Card 1" autocomplete="off"></label>
      <div class="inbox-highlight">
       <strong>Read an image on this device</strong>
       <small id="availability" role="status">Checking for an installed image model…</small>
       <div id="scan-controls" hidden>
        <label>Fictional receipt or card image<input id="scan-file" type="file" accept="image/png,image/jpeg,image/webp"></label>
        <button id="scan" class="primary">Read on device</button>
       </div>
      </div>
      <h3>Use an assistant’s response</h3>
      <small>Copy the instructions and give them to an assistant with fictional images. Anything you share there follows its privacy rules. Cuadra sends nothing.</small>
      <details><summary>View instructions</summary><textarea readonly id="prompt" aria-label="Instructions" rows="6">${escape(promptText)}</textarea></details>
      <button id="copy">Copy instructions</button>
      <label>Paste response<textarea autocomplete="off" spellcheck="false" rows="4" id="response" placeholder="Paste JSON here"></textarea></label>
      <label>Or choose a JSON file<input type="file" id="response-file" accept=".json,application/json"></label>
      <small>Version 1 · up to 64 KB, 10 documents and 100 rows. Check every draft against the original.</small>
      <p id="import-error" role="alert"></p>
      `,
      '<button id="inbox-back">Back</button><button class="primary" id="import">Review response</button>',
    );
    const availability = $("#availability");
    canRead().then((ready) => {
      if (!availability.isConnected) return;
      availability.textContent = ready
        ? "An image model is ready. Only the selected file and instructions go to the browser model. PNG, JPEG or WebP up to 8 MB."
        : "No compatible image model is ready. You can paste a response below or use the journal’s manual screenshot option.";
      $("#scan-controls").hidden = !ready;
    });
    $("#inbox-back").onclick = () => list();
    $("#copy").onclick = async (event) => {
      const button = event.currentTarget;
      try {
        await navigator.clipboard.writeText(promptText);
        button.textContent = "Copied";
      } catch {
        if (!button.isConnected) return;
        $("details").open = true;
        $("#prompt").select();
        button.textContent = "Select and copy manually";
      }
    };
    const response = $("#response"),
      picker = $("#response-file");
    response.oninput = () => (picker.value = "");
    picker.onchange = () => {
      if (picker.files.length) response.value = "";
    };
    async function read(local) {
      const error = $("#import-error");
      const image = $("#scan-file").files[0];
      const file = picker.files[0];
      const account = $("#scope").value;
      const button = $(local ? "#scan" : "#import");
      const label = button.textContent;
      const control = (cancel = new AbortController());
      const timer = setTimeout(() => control.abort(), 60000);
      try {
        button.textContent = "Reading…";
        error.textContent = "";
        $("#import").disabled = $("#scan").disabled = true;
        if (!local && file?.size > maxInput)
          throw Error("Choose a JSON file up to 64 KB.");
        const text = local
          ? await extract(image, control.signal)
          : file
            ? await file.text()
            : response.value;
        control.signal.throwIfAborted();
        if (!dialog.open || !button.isConnected) return;
        const rows = parseImport(text, account);
        if (personal.queue.length + rows.length > 100)
          throw Error(
            "Finish or clear earlier drafts first. Keep at most 100 drafts.",
          );
        rows.forEach((row) => {
          row.via = local ? "On-device reading" : "Imported response";
          if (local) row.file = image;
        });
        personal.queue.push(...rows);
        list(
          rows.length +
            " draft" +
            (rows.length === 1 ? "" : "s") +
            " added. Nothing posted.",
        );
      } catch (err) {
        if (!error.isConnected) return;
        error.textContent = control.signal.aborted
          ? "Reading timed out. Try a smaller image or paste a response."
          : err.message;
        error.scrollIntoView({ block: "nearest" });
      } finally {
        clearTimeout(timer);
        if (button.isConnected) {
          button.textContent = label;
          $("#import").disabled = $("#scan").disabled = false;
        }
      }
    }
    $("#import").onclick = () => read(false);
    $("#scan").onclick = () => read(true);
  }

  function review(source, editing, book = getBook()) {
    const sample = batch !== personal;
    const { queue, books: targets } = batch;
    if (sample) book = targets[1];
    const remaining = editing ? [] : visible(queue);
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
            : source.currency && source.currency !== "USD"
              ? "Only USD can be recorded in this preview."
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
      ${!sample && !editing ? `<label>Record in<select id="target">${targets.map((b, i) => opt(i, (i ? "Group " + i + " · " : "") + b.title, b === book)).join("")}</select></label>` : ""}
      <label>Description<input id="description" value="${escape(source.label)}" maxlength="120"></label>
      ${editing ? "" : `<label>Reference (optional)<input id="source-ref" maxlength="48" autocomplete="off" spellcheck="false" value="${escape(source.ref ?? "")}"><small>Compare with the original. Check letters like O against digits like 0.</small></label>`}
      <div class="inbox-pair">
        <label>Date<input type="date" id="transaction-date" value="${source.date ?? ""}"></label>
        <label>Category<select id="category">${categories.map((c) => opt(c, c, editing?.category === c)).join("")}</select></label>
        <label>Total (positive)<input inputmode="decimal" id="total" value="${decimal(Math.abs(source.amount))}"></label>
        <label>Currency<select id="currency" ${source.currency ? "disabled" : ""}>${source.currency ? "" : opt("", "Check currency")}${opt("USD", "USD")}</select></label>
      </div>
      ${credit ? "<small>Check what this credit means. Skip transfers between accounts and repayments. Recording a credit does not settle a debt.</small>" : ""}
      <div id="assignment"></div>
      ${source.status === "unknown" ? '<label class="verify"><input type="checkbox" id="final-charge">I checked that this charge has posted.</label>' : ""}
      ${
        source.items
          ? `<h3 id="lines-title">Receipt items</h3><small>Use a minus sign for discounts. Check each amount against the original.</small><div id="lines"></div>
      <button id="new-line">Add item</button>`
          : ""
      }
      <div id="shares" aria-live="polite"></div><div id="matches"></div>`;
    view(
      editing ? "Edit entry" : sample ? "Practice review" : "Review draft",
      `
      <div class="review-grid">
        <div class="evidence">
          <div class="tag">${info}</div>
          <h3>${escape(source.label || "Missing merchant")}</h3>
          <b>${escape(source.amountText)} · ${escape(source.currency || "Unknown currency")}</b>
          <small>${escape(source.dateText || "No date")} · ${escape(ref(source))}</small>
          <small>${escape(source.scope)} · ${source.items ? "Receipt" : source.status}</small>
          ${!sample && !editing ? "<small>Confirming keeps the account nickname and reference with the entry.</small>" : ""}
          ${editing?.origins.length === 2 ? `<small>Linked card · ${escape(editing.origins[1].scope)} · ${escape(editing.origins[1].ref || "No reference")}</small>` : ""}
          ${!editing ? `<small class="flags">${holds(source).join(" · ")}</small>` : ""}
          ${!editing && !source.ref ? '<small class="flags">No reference to check for repeats. Compare with your journal before posting.</small>' : ""}
          ${source.zeroItems ? `<small>Zero amounts excluded from the split and journal</small>${source.zeroItems.map((i) => `<small>${escape(i.label)} · ${escape(i.amountText)}</small>`).join("")}` : ""}
          ${source.file || sample ? '<img id="original" alt="Fictional document for comparison">' : source.items && !editing ? `<details><summary>Extracted lines</summary>${source.items.map((i) => `<small>${escape(i.label)} · ${escape(i.amountText)}</small>`).join("")}</details>` : ""}
          ${notes.length ? `<p><b>Possible overlap</b></p>${notes.map((d) => `<small>${d.items ? "Receipt" : d.status === "pending" ? "Pending · excluded" : d.status} · ${escape(ref(d))} · ${escape(d.amountText)}</small>`).join("")}` : ""}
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
        <button id="inbox-back">${editing ? "Cancel" : "Back"}</button>
        ${editing ? "" : '<button id="dismiss">Skip</button>'}
        ${blocked ? "" : `<button id="post" class="primary" disabled>${editing ? "Confirm edit" : sample ? "Post in practice" : "Confirm &amp; post"}</button>`}`,
    );
    if (source.file)
      $("#original").src = previewURL = URL.createObjectURL(source.file);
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
        category: $("#category").value,
        date: $("#transaction-date").value,
        currency: $("#currency").value,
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
    function update(event) {
      if (event?.target.id === "target") {
        const lines = readLines().map(({ label, amount }) => ({
          label,
          amount,
        }));
        book = targets[+$("#target").value];
        assign(source.items ? lines : null);
      }
      const preview = $("#shares"),
        decisions = $("#matches");
      $("#post").disabled = true;
      if (source.items) $("#new-line").disabled = all(".line").length >= 50;
      if (event?.target.id !== "choice") decisions.replaceChildren();
      preview.className = "inbox-highlight";
      try {
        const proposal = plan();
        const { entry, posted, matches, links, copiesOnly } = proposal;
        const shares = allocation(book.people.length, entry);
        const share = book.me === null ? null : shares[book.me];
        const paid = book.me === entry.payer ? entry.amount : 0;
        preview.innerHTML = entry.income
          ? `Income · ${usd(entry.amount)}`
          : `
          <b>${share === null ? "Split preview" : "My share " + usd(share) + " · " + (credit ? "I received " : "I paid ") + usd(credit ? -paid : paid)}</b>
          ${book !== targets[0] ? `<small>${book.people.map((name, i) => escape(name) + " " + usd(shares[i])).join(" · ")}</small>` : ""}
          ${share !== null && paid !== share ? `<small>${paid > share ? "Owed to me " : "I owe "}${usd(Math.abs(paid - share))} on this entry, before shared wallets.</small>` : ""}`;
        if ((posted.length || matches.length) && !$("#choice")) {
          decisions.innerHTML = `<label>${posted.length ? "Possible duplicate in " + escape(posted[0].book.title) : "Possible duplicate in your drafts"}
          <select id="choice">${opt("", "Check matching purchase")}
          ${posted.length ? "" : links.map((other, i) => opt("link-" + i, "Link posted " + ref(other) + " · " + other.scope + " · record once")).join("")}
          ${opt("separate", copiesOnly && !posted.length ? "Record only this copy" : "Separate purchase · record another")}</select></label>
          <small>${posted.length ? "Check the journal before posting." : copiesOnly ? "Other copies of this reference will be blocked." : links.length ? "Link a matching charge to keep one entry." : "Check the reference and time."} Skip the draft if it is already counted.</small>`;
        }
        if (!$("#choice") || $("#choice").value) $("#post").disabled = false;
      } catch (err) {
        preview.className = "flags";
        preview.textContent = err.message;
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
      try {
        ({ entry, link } = resolveReview(plan(), $("#choice")?.value));
        const entries = book.entries.filter((e) => e !== editing).concat(entry);
        settle({ ...book, entries });
      } catch (err) {
        $("#shares").textContent = err.message;
        $("#post").disabled = true;
        return;
      }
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
        );
    };
    update();
  }

  return {
    edit(book, entry) {
      const origin = entry.origins[0];
      review(
        {
          ...entry,
          ...origin,
          via: "Confirmed journal entry",
          status: entry.items ? "total" : "posted",
          amount: entry.income ? -entry.amount : entry.amount,
          amountText: usd(entry.amount),
          date: entry.date,
          dateText: entry.date,
          currency: "USD",
        },
        entry,
        book,
      );
    },
  };
}

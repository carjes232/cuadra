import { settle } from "./engine.js";
import { localDate, repaymentPlan } from "./journal.js";
import { cents, decimal, money } from "./money.js";
import { escape } from "./html.js";

export function settlementView(panel, book, result, form, promptForm) {
  const { rows, transfers } = result;
  const { currency, people, repayments } = book;
  const fmt = (value) => money(value, currency);
  const route = (from, to) => escape(from) + " → " + escape(to);
  const path = ({ from, to }) => route(people[from], people[to]);
  const outstanding = (state) =>
    state.transfers.reduce((total, t) => total + t.amount, 0);
  const summary = (state) =>
    state.transfers.length
      ? fmt(outstanding(state)) + " left to settle across the group."
      : "All settled.";
  panel.innerHTML = `<div class="settlement">
    <h2>Suggested payments</h2>
    <small>Record money already repaid outside Cuadra. This updates group balances only. Cuadra never sends money.</small>
    ${book.travel ? `<p class="travel-note">Settle in <b>${currency}</b>. Each purchase uses its own saved rate.</p>` : ""}
    ${
      transfers
        .map(
          (t, i) => `<article class="repay-row">
      <b id="route-${i}">${route(t.from, t.to)}</b>
      <strong id="suggested-${i}">${fmt(t.amount)}</strong>
      <button data-repay="${i}" aria-describedby="route-${i} suggested-${i}">Record repayment</button>
    </article>`,
        )
        .join("") || '<p class="settled" role="status">All settled.</p>'
    }
    ${
      repayments.length
        ? `<h2>Repayment history</h2>
    <small>To correct a record, remove it and record the right amount.</small>
    ${repayments
      .map(
        (p, i) => `<article class="payment-record">
      <div id="record-${i}"><b>${path(p)}</b><small>${p.date} · ${currency}</small></div>
      <strong>${fmt(p.amount)}</strong>
      <button data-remove-repayment="${i}" aria-describedby="record-${i}">Remove</button>
    </article>`,
      )
      .reverse()
      .join("")}`
        : ""
    }
    <h2>How it adds up</h2>
    <small>Paid for expenses minus your share, plus repayments sent and minus repayments received. A positive balance means money back.</small>
    ${rows
      .map(
        (r) => `<article><div><b>${escape(r.name)}</b>
      <small>${r.members[0] === r.name ? "" : escape(r.members.join(", ")) + " · "}Paid ${fmt(r.paid)} · Share ${fmt(r.share)}</small>
      ${r.sent || r.received ? `<small>Sent ${fmt(r.sent)} · Received ${fmt(r.received)}</small>` : ""}
      </div><strong>${r.net > 0 ? "+" : ""}${fmt(r.net)}</strong></article>`,
      )
      .join("")}
    </div>`;

  function record(transfer) {
    // Any debtor may pay any creditor. A shared wallet cannot tell us which
    // person actually paid, so leave the selection blank for that side.
    function choices(sender, suggested) {
      return rows
        .filter((r) => (sender ? r.net < 0 : r.net > 0))
        .flatMap((r) =>
          r.members.map((name) => {
            const selected = r.name === suggested && r.members.length === 1;
            const label = name === r.name ? name : name + " · " + r.name;
            return `<option value="${people.indexOf(name)}" ${selected ? "selected" : ""}>${escape(label)}</option>`;
          }),
        )
        .join("");
    }
    function read(data) {
      if (!data.get("from") || !data.get("to"))
        throw Error("Select who sent and received the repayment.");
      const raw = data.get("amount").trim();
      if (!raw || /^[-−]/.test(raw))
        throw Error("Enter a positive repayment amount.");
      return repaymentPlan(book, {
        from: Number(data.get("from")),
        to: Number(data.get("to")),
        amount: cents(raw, currency),
        date: data.get("date"),
      });
    }
    promptForm(
      "Record repayment",
      `
      <small>Only record a payment that already happened. Nothing will be sent. You can enter a partial amount.</small>
      <label>Who paid?<select required name="from"><option value="">Choose a person</option>${choices(true, transfer.from)}</select></label>
      <label>Who received it?<select required name="to"><option value="">Choose a person</option>${choices(false, transfer.to)}</select></label>
      <div class="meta"><label>Amount in ${currency}<input name="amount" required inputmode="decimal" value="${decimal(transfer.amount)}"></label>
      <label>Date paid<input name="date" required type="date" value="${localDate()}" max="${localDate()}"></label></div>
      <p id="repayment-preview" role="status"></p>
      <label class="verify" hidden><input type="checkbox" name="another">A matching repayment is already recorded for this date. I confirm this was another payment.</label>`,
      "Confirm repayment",
      (data) => {
        const plan = read(data);
        if (plan.repeat && !data.has("another"))
          throw Error("Check the matching repayment before recording another.");
        book.repayments = plan.repayments;
        return `[data-remove-repayment="${book.repayments.length - 1}"]`;
      },
    );
    const preview = form.querySelector("#repayment-preview");
    const confirm = form.querySelector("#confirm");
    const another = form.elements.another;
    form.onkeydown = (event) => {
      if (event.key === "Enter" && event.target.matches("input"))
        event.preventDefault();
    };
    form.oninput = (event) => {
      if (event?.target !== another) another.checked = false;
      another.closest("label").hidden = true;
      confirm.disabled = true;
      try {
        const { after, repeat, limit } = read(new FormData(form));
        another.closest("label").hidden = !repeat;
        preview.textContent =
          "Up to " +
          fmt(limit) +
          " for this pair. " +
          (after.transfers.length
            ? "The group will have " +
              fmt(outstanding(after)) +
              " left to settle."
            : "This settles the group.");
        confirm.disabled = repeat && !another.checked;
      } catch (err) {
        preview.textContent = err.message;
      }
    };
    form.oninput();
  }

  function remove(index) {
    const p = repayments[index];
    const remaining = repayments.filter((_, i) => i !== index);
    const after = settle({ ...book, repayments: remaining });
    promptForm(
      "Remove repayment?",
      `
      <b>${path(p)} · ${fmt(p.amount)}</b><small>${p.date}</small>
      <p>This removes the record and recalculates balances. It cannot reverse a payment made elsewhere.</p>
      <p class="travel-note">${summary(after)}</p>`,
      "Remove repayment",
      () => {
        book.repayments = remaining;
        return "[data-repay], [data-remove-repayment]";
      },
    );
  }
  for (const b of panel.querySelectorAll("[data-repay]"))
    b.onclick = () => record(transfers[b.dataset.repay]);
  for (const b of panel.querySelectorAll("[data-remove-repayment]"))
    b.onclick = () => remove(Number(b.dataset.removeRepayment));
}

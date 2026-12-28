import { categoryList, keepCategory, readCategory } from "./category-list.js";
import { categoryOptions, escape, newCategoryField } from "./html.js";
import { localDate, shiftMonth, validDate } from "./calendar.js";
import { budgetProgress, categoryLimits } from "./dashboard.js";
import { cents, money, decimal, currencyOptions } from "./money.js";
import { detectRecurring, stopTracking } from "./detection.js";
import {
  candidates,
  cycles,
  dueAt,
  recordCharge,
  skipCharge,
  validateSchedule,
} from "./schedules.js";

const categoryLabel = (name) =>
  name === "Other" ? "Uncategorized" : escape(name);
const amounts = (map, divisor = 1) =>
  [...map]
    .map(([code, value]) => money(Math.round(value / divisor), code))
    .join(" · ");
const kindLabel = (s) =>
  s.kind === "subscription" ? "Subscription" : "Recurring expense";
const price = (s) => money(s.amount, s.currency);
const caption = (s) => `${escape(s.label)} · ${price(s)}`;

export function planningNotice(report) {
  if (!report.schedules.length) return "";
  const { oldest, dueCount } = report;
  const next = report.schedules.find((r) => r.next);
  if (!oldest && !next) return "";
  const due = oldest?.due ?? next.next;
  return `<button id="plan-notice" data-bill-month="${due.slice(0, 7)}"><span><b>${oldest ? dueCount + " due for review" : "Coming up"}</b>
    ${caption((oldest ?? next).schedule)} · <time>${due}</time></span><b>View bills →</b></button>`;
}

export function scheduleForm(
  context,
  { kind = "bill", entry, row, hint } = {},
) {
  const { books, data, form, promptForm, showSchedule } = context;
  const personal = books[0],
    current = row?.schedule;
  const initial = current ?? entry ?? hint?.latest;
  const today = localDate();
  const start =
    current?.start ??
    entry?.date ??
    hint?.start ??
    (today.startsWith(data.month) ? today : data.month + "-01");
  const locked = row?.hasHistory;
  const code = initial?.currency ?? data.currency;
  const type = current?.kind ?? hint?.kind ?? kind;
  const frequency = current?.frequency ?? hint?.frequency ?? "monthly";
  function calendar(date, cycle) {
    const values = { start: date, frequency: cycle };
    const day = current?.billingDay ?? hint?.billingDay;
    if (day && start === date && frequency === cycle) values.billingDay = day;
    return values;
  }
  promptForm(
    hint
      ? "Review suggested schedule"
      : current
        ? "Edit schedule"
        : entry
          ? "Repeat this expense"
          : type === "subscription"
            ? "Add subscription"
            : "Add recurring expense",
    `${hint ? evidence(hint) : ""}<small>${hint ? "Check the prediction. Saving creates a schedule from the first due date below. Past expenses stay unchanged." : entry ? "This expense covers the first date. Only later charges need review." : current ? "Changes apply to unrecorded dates. Recorded expenses stay unchanged." : "Every charge waits for your review. Nothing is posted or paid automatically."}</small>
    <label>Type<select name="kind"><option value="bill">Recurring expense</option><option value="subscription" ${type === "subscription" ? "selected" : ""}>Subscription</option></select></label>
    <label>Name<input name="label" required maxlength="120" placeholder="e.g. Internet" value="${escape(initial?.label ?? "")}"></label>
    <div class="meta"><label>Usual amount<input required name="amount" inputmode="decimal" value="${initial ? decimal(initial.amount) : ""}"></label>
    <label>Currency<select name="currency" ${locked || entry || hint ? "disabled" : ""}>${currencyOptions(code)}</select></label></div>
    <div class="meta"><label>Repeats<select name="frequency" ${locked ? "disabled" : ""}>${Object.entries(
      cycles,
    )
      .map(
        ([id, cycle]) =>
          `<option value="${id}" ${id === frequency ? "selected" : ""}>${cycle.label}</option>`,
      )
      .join("")}</select></label>
    <label>First due date<input name="start" type="date" min="0001-01-01" max="9999-12-31" required value="${start}" ${locked || entry ? "disabled" : ""}></label></div>
    ${locked ? "<small>Dates and currency stay fixed after a recorded or skipped charge. Stop tracking and add another schedule to change them.</small>" : ""}
    <label>Category<select name="category">${categoryOptions(personal, initial?.category, { create: true })}</select></label>
    ${newCategoryField}
    <p id="schedule-preview" class="travel-note" aria-live="polite"></p>`,
    hint ? "Confirm schedule" : "Save schedule",
    (fields) => {
      if (hint) checkHint(books, hint);
      const currency = fields.get("currency") ?? code;
      const category = readCategory(
        personal,
        fields.get("category"),
        fields.get("newCategory"),
      );
      const label = fields.get("label").trim();
      if (!label || label.length > 120)
        throw Error("Enter a name of up to 120 characters.");
      const schedule = validateSchedule(
        {
          id:
            current?.id ??
            personal.schedules.reduce((n, s) => Math.max(n, s.id), 0) + 1,
          label,
          category,
          currency,
          kind: fields.get("kind"),
          ...calendar(
            fields.get("start") ?? start,
            fields.get("frequency") ?? frequency,
          ),
          patternLabel:
            currency === code
              ? (current?.patternLabel ?? hint?.latest.label)
              : undefined,
          amount: cents(fields.get("amount"), currency),
          skipped: current?.skipped ?? [],
          paused: current?.paused ?? false,
        },
        new Set([...categoryList(personal), category]),
      );
      if (
        entry &&
        (entry.occurrence ||
          entry.income ||
          entry.amount <= 0 ||
          !personal.entries.includes(entry))
      )
        throw Error("Choose an unlinked expense.");
      keepCategory(personal, category);
      if (current) {
        delete current.billingDay;
        delete current.patternLabel;
        Object.assign(current, schedule);
      } else personal.schedules.push(schedule);
      if (entry) entry.occurrence = { id: schedule.id, due: entry.date };
      showSchedule(current ? data.month : schedule.start);
      return `[data-plan-edit="${schedule.id}"]`;
    },
  );
  if (hint) form.onkeydown = preventImplicitPost;
  form.oninput = () => {
    form.querySelector(".new-category").hidden =
      form.elements.category.value !== "";
    const schedule = calendar(
      form.elements.start.value,
      form.elements.frequency.value,
    );
    const preview = form.querySelector("#schedule-preview");
    preview.textContent =
      validDate(schedule.start) && schedule.start >= "0001-01-01"
        ? (schedule.billingDay ? `Usually day ${schedule.billingDay}. ` : "") +
          "First dates · " +
          [0, 1, 2]
            .map((i) => dueAt(schedule, i))
            .filter(Boolean)
            .join(" · ")
        : "Choose a valid first date.";
  };
  form.oninput();
}

function preventImplicitPost(e) {
  if (e.key === "Enter" && e.target.matches("input")) e.preventDefault();
}

function reviewCharge({ books, form, promptForm }, { schedule: s, due }) {
  const personal = books[0],
    today = localDate();
  const target = `[data-due="${s.id}-${due}"]`;
  function read() {
    const data = new FormData(form);
    const date = data.get("date");
    const amount = cents(data.get("amount"), s.currency);
    if (!validDate(date) || date > today)
      throw Error("Use the actual payment date, up to today.");
    return {
      date,
      amount,
      category: data.get("category"),
      nearby: candidates(personal, s, due, date, amount),
    };
  }
  promptForm(
    "Review charge",
    `<b>${caption(s)}</b>
    <small>Due ${due}. Record only a charge that happened. This changes one expense and leaves the schedule unchanged.</small>
    ${due > today ? "<p class='travel-note'>This is upcoming. If you already paid, enter the actual date.</p>" : ""}
    <div class="meta"><label>Amount in ${s.currency}<input name="amount" required inputmode="decimal" value="${decimal(s.amount)}"></label>
    <label>Date paid<input name="date" required type="date" max="${today}" value="${due > today ? "" : due}"></label></div>
    <label>Category<select name="category">${categoryOptions(personal, s.category)}</select></label>
    <div id="charge-choice" aria-live="polite"></div>`,
    "Confirm & post",
    (fields) => {
      const values = read();
      const choice = fields.get("match");
      const existing = choice?.startsWith("link-")
        ? values.nearby[Number(choice.slice(5))]
        : undefined;
      recordCharge(books, s, due, {
        ...values,
        existing,
        separate: choice === "separate",
      });
      return target;
    },
  );
  const confirm = form.querySelector("#confirm"),
    box = form.querySelector("#charge-choice");
  form.onkeydown = preventImplicitPost;
  form.oninput = (event) => {
    confirm.disabled = true;
    confirm.textContent = "Confirm & post";
    try {
      const { nearby } = read();
      if (event?.target.name !== "match") {
        box.innerHTML = nearby.length
          ? `<div class="travel-note"><b>Possible match in My spending</b>
        <small>Check nearby expenses. Linking keeps the original amount, category and date.</small>
        <label>How should this be recorded?<select name="match" required>
          <option value="">Check the journal</option>
          ${nearby.map((e, i) => `<option value="link-${i}" ${e.occurrence || e.date > today ? "disabled" : ""}>${e.occurrence ? "Already linked" : e.date > today ? "Future date" : "Use existing"} · ${e.date} · ${escape(e.label)} · ${price(e)}</option>`).join("")}
          <option value="separate">Separate charge · post another</option>
        </select></label></div>`
          : "";
      }
      const choice = form.elements.match?.value;
      if (choice?.startsWith("link-")) confirm.textContent = "Confirm link";
      confirm.disabled = nearby.length > 0 && !choice;
    } catch (err) {
      box.textContent = err.message;
    }
  };
  form.oninput();
}

const hiddenHint = (hint) => hint.latest.hiddenHint === hint.type;

export function detectionNotice(hints) {
  const visible = hints.filter((h) => !hiddenHint(h));
  if (!visible.length) return "";
  const top = visible[0];
  return `<button id="detection-notice">
    <span><b>${visible.length === 1 ? "1 bill suggestion" : visible.length + " bill suggestions"}</b>
    ${escape(top.schedule?.label ?? top.latest.label)} · ${top.increase ? "Higher charge" : cycles[top.frequency].label}</span>
    <b>Review →</b></button>`;
}

function changeText(hint) {
  if (!hint.increase) return "";
  const { latest, increase, schedule } = hint;
  const amount = (n) => money(n, latest.currency);
  return `<small class="higher">+${amount(increase)} ${schedule ? "above estimate" : "since last time"} · ${amount(latest.amount - increase)} → ${price(latest)}</small>`;
}

function evidence(hint) {
  const { schedule, rows, latest, frequency, next, start } = hint;
  return `<div class="pattern-evidence">
    <b>${escape(schedule?.label ?? latest.label)}</b>
    <small>${hint.due ? "Possible match for " + hint.due : schedule ? "Linked payments · most recent shown last" : `${rows.length} purchases · ${cycles[frequency].label} pattern`}</small>
    ${rows.map((e) => `<div><span>${e.date}${e.label === (schedule?.label ?? latest.label) ? "" : " · " + escape(e.label)}</span><b>${price(e)}</b></div>`).join("")}
    ${changeText(hint)}
    ${next && next !== start ? `<small>The next expected date was ${next}. Check if this bill still repeats. Earlier dates are left out.</small>` : ""}
    ${start ? `<small>Suggested start · ${start}</small>` : ""}
    </div>`;
}

function checkHint(books, hint) {
  if (
    !detectRecurring(books).some(
      (h) =>
        h.latest === hint.latest &&
        h.type === hint.type &&
        h.schedule === hint.schedule &&
        h.start === hint.start &&
        h.due === hint.due &&
        h.increase === hint.increase &&
        !hiddenHint(h),
    )
  )
    throw Error(
      "This suggestion has changed. Close it and review your bills again.",
    );
}

function reviewPrice({ books, promptForm }, hint) {
  const { schedule, latest } = hint;
  promptForm(
    "Review higher charge",
    evidence(hint) +
      `<p>One payment can include a fee or a one-time change. Use <b>${price(latest)}</b> as the usual amount?</p>
    ${hint.due ? `<p>Confirming also links the existing purchase on ${latest.date} to the charge due ${hint.due}. It will count once.</p>` : ""}
    <small>This changes estimates for all unrecorded dates. Spending and budgets stay unchanged.</small>`,
    hint.due ? "Link & update" : "Update estimate",
    () => {
      checkHint(books, hint);
      if (hint.due)
        recordCharge(books, schedule, hint.due, {
          amount: latest.amount,
          category: latest.category,
          date: latest.date,
          existing: latest,
        });
      schedule.amount = latest.amount;
      return `[data-plan-edit="${schedule.id}"]`;
    },
  );
}

function suggestions(root, context) {
  const { hints, finish } = context;
  const visible = hints.filter((h) => !hiddenHint(h));
  const hidden = hints.filter(hiddenHint);
  root.innerHTML = `<div class="list-heading"><h2 id="suggestions" tabindex="-1">Suggested bills</h2>
    ${hidden.length ? `<button id="restore-hints">Show hidden (${hidden.length})</button>` : ""}</div>
    <small>${visible.length ? "On-device AI · All months and currencies. Review before saving." : "On-device AI looks for three or more similar personal purchases in one currency."}</small>
    ${visible
      .map((hint, i) => {
        const { schedule, latest, frequency, rows, start } = hint;
        return `<article><div id="hint-${i}"><b>${escape(schedule?.label ?? latest.label)}</b>
        <small>${schedule ? "Higher charge · " + latest.date : `Possible ${hint.kind === "subscription" ? "subscription" : "recurring expense"} · ${cycles[frequency].label} · ${rows.length} purchases`}</small>
        ${changeText(hint)}
        ${start ? `<small>${hint.next === start ? "Estimated next" : "Check if still active"} · ${start}</small>` : ""}
        </div><strong>${price(latest)}</strong>
        <div class="row-actions"><button data-hint="${i}" aria-describedby="hint-${i}">${schedule ? "Review price" : "Review pattern"}</button>
        <button data-hide-hint="${i}" aria-describedby="hint-${i}">Hide</button></div>
        </article>`;
      })
      .join("")}
    ${visible.length || hidden.length ? "" : '<details id="pattern-demo"><summary>See an example</summary><div></div></details>'}`;
  visible.forEach((hint, i) => {
    root.querySelector(`[data-hint="${i}"]`).onclick = () =>
      hint.schedule
        ? reviewPrice(context, hint)
        : scheduleForm(context, { hint });
    root.querySelector(`[data-hide-hint="${i}"]`).onclick = () => {
      hint.latest.hiddenHint = hint.type;
      finish("#suggestions");
    };
  });
  if (hidden.length)
    root.querySelector("#restore-hints").onclick = () => {
      for (const h of hidden) delete h.latest.hiddenHint;
      finish("#suggestions");
    };
  const demo = root.querySelector("#pattern-demo");
  if (demo)
    demo.ontoggle = () => {
      if (!demo.open) return;
      const entries = ["2026-01-31", "2026-02-28", "2026-03-31"].map(
        (date, i) => ({
          date,
          label: "Movie club",
          currency: "USD",
          amount: i === 2 ? 1200 : 1000,
        }),
      );
      const [example] = detectRecurring(
        [{ entries, schedules: [] }],
        "2026-04-01",
      );
      demo.querySelector("div").innerHTML =
        evidence(example) +
        `<small>Fictional example · Possible subscription. Next date ${example.start}. Nothing enters your journal.</small>`;
    };
}

export function planningView(root, context) {
  const { books, data, report, promptForm } = context;
  const { oldest, pending, annual, subscriptions, items, schedules } = report;
  const today = localDate();
  root.innerHTML = `<div class="planner">
    <div class="plan-summary">
      <div><b>Left to review · ${data.month}</b>
      <strong>${amounts(pending) || "No pending charges"}</strong>
      <small>Planned amounts only. Confirm purchases to count them as spending.</small></div>
      <div><b>Active subscriptions · ${subscriptions}</b>
      <strong>${annual.size ? amounts(annual, 12) + " / month" : "No active subscriptions"}</strong>
      <small>${annual.size ? amounts(annual) + " / year · estimated at current prices" : "Track renewals and compare ongoing costs."}</small></div>
    </div>
    <div class="plan-actions"><button class="primary" id="add-bill">+ Recurring expense</button>
    <button id="add-subscription">+ Subscription</button></div>
    <div class="suggestions"></div>
    ${oldest && !oldest.due.startsWith(data.month) ? `<div class="coverage"><div><b>${report.dueCount} due across all months</b><br>Oldest · ${escape(oldest.schedule.label)} · ${oldest.due}</div><button id="oldest">Go to month</button></div>` : ""}
    <h2>Charges · ${data.month}</h2>
    ${
      items
        .map(({ schedule: s, due, state, link }, i) => {
          const status =
            state === "recorded"
              ? "Recorded"
              : state === "skipped"
                ? "Skipped"
                : due < today
                  ? "Overdue"
                  : due === today
                    ? "Due today"
                    : "Upcoming";
          const e = link?.entry ?? s;
          return `<article><div id="charge-${i}"><b>${escape(e.label)}</b><small>${due} · <span class="${status === "Overdue" ? "missing" : ""}">${status}</span> · ${categoryLabel(e.category)}</small>
        ${link && e.label !== s.label ? `<small>Schedule · ${escape(s.label)}</small>` : ""}
        ${link ? `<small>${escape(link.book.title)} · Posted ${e.date}</small>` : ""}</div>
        <strong>${price(e)}</strong>
        <div class="row-actions"><button aria-describedby="charge-${i}" data-due="${s.id}-${due}" data-charge="${i}">${link ? "Unlink" : state === "skipped" ? "Undo skip" : "Review"}</button>
        ${state === "pending" ? `<button aria-describedby="charge-${i}" data-skip-charge="${i}">Skip</button>` : ""}</div></article>`;
        })
        .join("") || "<p>No charges scheduled for this month.</p>"
    }
    <h2>Your schedules</h2>
    <small>All currencies · Next dates use today’s calendar. Pausing or stopping here only changes Cuadra.</small>
    ${
      schedules
        .map(
          ({
            schedule: s,
            next,
            count,
          }) => `<article><div id="schedule-${s.id}"><b>${escape(s.label)}</b>
    <small>${kindLabel(s)} · ${cycles[s.frequency].label} · ${categoryLabel(s.category)}</small>
    <small>${s.paused ? "Paused" : (count ? count + " due · " : "") + (next ? (s.kind === "subscription" ? "Next renewal " : "Next due ") + next : "No next date")}</small>
    </div><strong>${price(s)}</strong>
    <div class="row-actions"><button aria-describedby="schedule-${s.id}" data-plan-edit="${s.id}">Edit</button>
    <button aria-describedby="schedule-${s.id}" data-pause="${s.id}">${s.paused ? "Resume" : "Pause"}</button>
    <button aria-describedby="schedule-${s.id}" data-stop="${s.id}">Stop tracking</button></div></article>`,
        )
        .join("") ||
      "<p>Add a bill or subscription above, or choose Repeat on a personal expense.</p>"
    }
  </div>`;
  const $ = (selector) => root.querySelector(selector);
  suggestions($(".suggestions"), context);
  $("#add-bill").onclick = () => scheduleForm(context);
  $("#add-subscription").onclick = () =>
    scheduleForm(context, { kind: "subscription" });
  if ($("#oldest"))
    $("#oldest").onclick = () => context.goToMonth(oldest.due.slice(0, 7));
  items.forEach((item, i) => {
    const { schedule: s, due, link, state } = item;
    const button = $(`[data-charge="${i}"]`);
    const target = `[data-due="${s.id}-${due}"]`;
    if (state === "pending") {
      button.onclick = () => reviewCharge(context, item);
      $(`[data-skip-charge="${i}"]`).onclick = () =>
        promptForm(
          "Skip this charge?",
          `${caption(s)} · ${due}<p>Only this date is skipped. You can undo it here.</p>`,
          "Confirm skip",
          () => {
            skipCharge(books, s, due);
            return target;
          },
        );
    } else
      button.onclick = () =>
        promptForm(
          link ? "Unlink expense?" : "Restore charge?",
          `${caption(link?.entry ?? s)} · ${due}<p>${link ? "The posted expense stays in your journal." : ""} This date returns to review when the schedule is active.</p>`,
          link ? "Unlink expense" : "Undo skip",
          () => {
            if (link) delete link.entry.occurrence;
            else s.skipped = s.skipped.filter((day) => day !== due);
            return target;
          },
        );
  });
  for (const row of schedules) {
    const s = row.schedule;
    const edit = `[data-plan-edit="${s.id}"]`;
    $(edit).onclick = () => scheduleForm(context, { row });
    const toggle = s.paused ? "Resume" : "Pause";
    $(`[data-pause="${s.id}"]`).onclick = () =>
      promptForm(
        toggle + " schedule?",
        `${caption(s)}<p>Pausing hides open charges and excludes this schedule from estimates. Resuming brings all unreviewed dates back, including dates during the pause.</p><small>This does not change billing with a provider.</small>`,
        toggle + " schedule",
        () => {
          s.paused = !s.paused;
          return edit;
        },
      );
    $(`[data-stop="${s.id}"]`).onclick = () =>
      promptForm(
        "Stop tracking?",
        `${caption(s)}<p>This removes the schedule and skips. Recorded expenses stay in your journal. Cuadra hides the same suggestion until a new purchase arrives. This does not cancel a subscription with a provider.</p>`,
        "Stop tracking",
        () => {
          stopTracking(books, s);
          return "#add-bill";
        },
      );
  }
}

export function budgetView(
  root,
  { data, books, form, promptForm, showCategory, manageCategories },
) {
  const { month, currency, limits, missing, spent, limit, combined } = data;
  const me = books[0];
  const names = categoryList(me);
  const previous = categoryLimits(me, shiftMonth(month, -1), currency);
  const fmt = (n) => money(n, currency);
  const allocated = [...limits.values()].reduce((a, b) => a + b, 0);
  root.innerHTML = `<div class="planner">
    ${missing ? `<div class="coverage"><b>Finish the combined report to compare budgets.</b><button id="fix-rate">Review rates</button></div>` : ""}
    <div class="plan-summary">
      <div><b>Monthly budget · ${currency}</b>
      <strong>${limit ? fmt(limit) : "No overall limit"}</strong>
      <button id="budget">${limit ? "Edit budget" : "Set monthly budget"}</button></div>
      <div><b>Category limits · ${limits.size}</b><strong>${fmt(allocated)}</strong>
      <small>${limit && allocated > limit ? "Limits exceed the monthly budget by " + fmt(allocated - limit) + "." : "Category limits are independent of your monthly budget."}</small>
      </div>
    </div>
    <div class="list-heading"><h2>Category budgets</h2><button id="manage-categories">Manage categories</button></div>
    <small>${combined ? "Combined spending in " + currency : currency + " purchases only"} · Your share after refunds. Pending charges stay separate.</small>
    <div class="plan-actions"><button class="primary" id="category-budgets">${limits.size ? "Edit category budgets" : "Set category budgets"}</button></div>
    ${!missing && limit ? `<div class="limit-row"><b>All spending</b><b>${fmt(spent)}</b>${budgetProgress(spent, limit, currency)}</div>` : ""}
    ${
      data.breakdown
        .map(
          ({
            category,
            total,
          }) => `<button class="limit-row" data-budget-filter="${escape(category)}">
      <b>${categoryLabel(category)} →</b><b>${fmt(total)}</b>
      ${!limits.has(category) ? "<small>No category limit</small>" : missing ? `<small>Limit ${fmt(limits.get(category))} · Spending incomplete</small>` : budgetProgress(total, limits.get(category), currency)}
      </button>`,
        )
        .join("") ||
      "<p>Add a limit before your first expense to track it here.</p>"
    }
  </div>`;
  for (const b of root.querySelectorAll("[data-budget-filter]"))
    b.onclick = () => showCategory(b.dataset.budgetFilter);
  root.querySelector("#manage-categories").onclick = manageCategories;
  root.querySelector("#category-budgets").onclick = () => {
    promptForm(
      "Category budgets",
      `<b>${month} · ${currency}</b>
      <small>Enter monthly limits. Blank removes a limit. Other months and currencies stay unchanged.</small>
      ${previous.size ? '<button type="button" id="copy-limits">Fill blanks from last month</button>' : ""}
      ${names
        .map(
          (
            category,
            i,
          ) => `<label class="limit-input"><span>${categoryLabel(category)}</span>
      <input inputmode="decimal" name="limit${i}" placeholder="No limit" value="${limits.has(category) ? decimal(limits.get(category)) : ""}"></label>`,
        )
        .join("")}
      <p class="travel-note" id="limit-preview" aria-live="polite"></p>`,
      "Save limits",
      () => {
        const next = read();
        me.categoryBudgets = me.categoryBudgets
          .filter((b) => b.month !== month || b.currency !== currency)
          .concat(next);
        return "#category-budgets";
      },
    );
    const field = (i) => form.elements["limit" + i];
    function read() {
      const result = [];
      names.forEach((category, i) => {
        const raw = field(i).value.trim();
        if (!raw) return;
        try {
          result.push({
            month,
            currency,
            category,
            limit: cents(raw, currency),
          });
        } catch {
          throw Error(
            "Enter a positive limit for " +
              (category === "Other" ? "Uncategorized" : category) +
              " or leave it blank.",
          );
        }
      });
      return result;
    }
    form.oninput = () => {
      const preview = form.querySelector("#limit-preview");
      try {
        const sum = read().reduce((total, b) => total + b.limit, 0);
        preview.textContent =
          "Total limits · " +
          fmt(sum) +
          (limit && sum > limit
            ? " · " + fmt(sum - limit) + " above your monthly budget."
            : "");
      } catch (err) {
        preview.textContent = err.message;
      }
    };
    if (previous.size)
      form.querySelector("#copy-limits").onclick = () => {
        names.forEach((name, i) => {
          if (previous.has(name) && !field(i).value.trim())
            field(i).value = decimal(previous.get(name));
        });
        form.oninput();
      };
    form.oninput();
  };
}

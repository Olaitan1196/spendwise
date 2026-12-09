// uiComponents.js
// Draws things on the screen. It does not save data and it does not do maths.
// main.js gives it the data and the functions to call.

import { EXPENSE_CATEGORIES } from "./stateManager.js";

// ---------- Small helper pieces (at the top) ----------

const CATEGORIES = {
  income: ["salary", "freelance", "gift", "other"],
  obligation: ["rent", "loan", "installment", "savings", "other"],
};

const FREQUENCY_LABELS = {
  once: "One time",
  daily: "Every day",
  weekly: "Every week",
  monthly: "Every month",
  yearly: "Every year",
};

const STATUS_LABELS = {
  ok: "OK",
  warn: "Be careful",
  danger: "Over budget",
};

function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// Show money the nice way, like "$1,200.00".
export function formatMoney(amount, currency) {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(amount);
  } catch (error) {
    return `${Number(amount).toFixed(2)} ${currency}`;
  }
}

// Turn "2026-12-25" into a nice date.
function formatDate(text) {
  const [year, month, day] = String(text).slice(0, 10).split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

// Show a rate the short way, like "1.085" or "0.0007216".
function formatRate(rate) {
  return new Intl.NumberFormat(undefined, { maximumSignificantDigits: 4 }).format(rate);
}

// Today as "YYYY-MM-DD", for the date box.
function todayText() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

// The small line under each name in a list. One way for each kind of list.
const DETAIL_BUILDERS = {
  recurring: (item) => {
    const details = [
      formatMoney(item.amount, item.currency),
      FREQUENCY_LABELS[item.frequency],
      `from ${formatDate(item.startDate)}`,
    ];
    if (item.endDate) details.push(`until ${formatDate(item.endDate)}`);
    details.push(capitalize(item.category || "other"));
    return details;
  },
  expense: (item) => [
    formatMoney(item.amount, item.currency),
    formatDate(item.date),
    capitalize(item.category || "other"),
  ],
  event: (item) => {
    const details = [formatMoney(item.amount, item.currency), formatDate(item.date)];
    if (item.weeklySaving > 0) {
      details.push(`Save ${formatMoney(item.weeklySaving, item.currency)} a week`);
    }
    return details;
  },
  loan: (item) => {
    const details = [
      formatMoney(item.amount, item.currency),
      FREQUENCY_LABELS[item.frequency],
      `from ${formatDate(item.startDate)}`,
    ];
    if (item.endDate) details.push(`until ${formatDate(item.endDate)}`);
    details.push(`Total owed ${formatMoney(item.totalOwed, item.currency)}`);
    details.push(
      item.amountLeft > 0 ? `Left ${formatMoney(item.amountLeft, item.currency)}` : "Paid off"
    );
    return details;
  },
  installment: (item) => {
    const left = item.paymentsLeft === 1 ? "1 payment left" : `${item.paymentsLeft} payments left`;
    return [
      formatMoney(item.amount, item.currency),
      FREQUENCY_LABELS[item.frequency],
      `from ${formatDate(item.startDate)}`,
      `${item.totalPayments} payments`,
      item.paymentsLeft > 0 ? left : "Paid off",
    ];
  },
};

// Make one element. We use textContent, so user words can never run as code.
function makeElement(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function makeRemoveButton(name, onClick) {
  const button = makeElement("button", "Remove", "btn btn--small btn--danger");
  button.type = "button";
  button.setAttribute("aria-label", `Remove ${name}`);
  button.addEventListener("click", onClick);
  return button;
}

function makeEditButton(name, onClick) {
  const button = makeElement("button", "Edit", "btn btn--small");
  button.type = "button";
  button.setAttribute("aria-label", `Edit ${name}`);
  button.addEventListener("click", onClick);
  return button;
}

const ALL_FREQUENCIES = Object.keys(FREQUENCY_LABELS);
const WEEKLY_OR_MONTHLY = ["weekly", "monthly"];

// ----- The boxes of each form (small pieces first) -----

const nameField = { name: "name", label: "Name", type: "text", maxlength: 60, clear: true };
const currencyField = { name: "currency", label: "Currency", type: "text", maxlength: 3 };

function amountField(label) {
  return { name: "amount", label, type: "number", min: "0.01", step: "0.01", clear: true };
}

function dateField(name, label, options = {}) {
  return { name, label, type: "date", today: !options.optional, optional: options.optional, clear: options.optional };
}

function wholeNumberField(name, label, min, optional) {
  return { name, label, type: "number", min, step: "1", optional, clear: true };
}

function moneyField(name, label, optional) {
  return { name, label, type: "number", min: "0", step: "0.01", optional, clear: true };
}

function selectField(name, label, values, labelFor) {
  return { name, label, type: "select", options: values.map((value) => [value, labelFor(value)]) };
}

function frequencyField(values) {
  return selectField("frequency", "How often", values, (value) => FREQUENCY_LABELS[value]);
}

function categoryField(label, values) {
  return selectField("category", label, values, capitalize);
}

// The boxes in each form, in order.
const FORM_FIELDS = {
  income: [
    nameField,
    amountField("Amount"),
    currencyField,
    frequencyField(ALL_FREQUENCIES),
    dateField("startDate", "Start date"),
    dateField("endDate", "End date", { optional: true }),
    categoryField("Type", CATEGORIES.income),
  ],
  obligation: [
    nameField,
    amountField("Amount"),
    currencyField,
    frequencyField(ALL_FREQUENCIES),
    dateField("startDate", "Start date"),
    dateField("endDate", "End date", { optional: true }),
    categoryField("Type", CATEGORIES.obligation),
  ],
  expense: [
    nameField,
    amountField("Amount"),
    currencyField,
    dateField("date", "Date"),
    categoryField("Category", EXPENSE_CATEGORIES),
  ],
  event: [nameField, amountField("Amount"), currencyField, dateField("date", "Date")],
  loan: [
    nameField,
    amountField("Payment amount"),
    currencyField,
    frequencyField(WEEKLY_OR_MONTHLY),
    dateField("startDate", "First payment date"),
    dateField("endDate", "Last payment date", { optional: true }),
    moneyField("totalOwed", "Total owed", false),
    moneyField("amountPaid", "Already paid", true),
  ],
  installment: [
    nameField,
    amountField("Payment amount"),
    currencyField,
    frequencyField(WEEKLY_OR_MONTHLY),
    dateField("startDate", "First payment date"),
    wholeNumberField("totalPayments", "Number of payments", "1", false),
    wholeNumberField("paymentsDone", "Payments already done", "0", true),
  ],
};

const BUTTON_TEXT = {
  income: "Add income",
  obligation: "Add obligation",
  expense: "Add expense",
  event: "Add event",
  loan: "Add loan",
  installment: "Add installment",
};

// Draw one box with its label and its (empty) error spot.
function fieldHtml(field, errorId) {
  const labelText = field.optional ? `${field.label} (optional)` : field.label;
  const required = field.optional ? "" : "required";
  let control;

  if (field.type === "select") {
    const options = field.options
      .map(([value, text]) => `<option value="${value}">${text}</option>`)
      .join("");
    control = `<select name="${field.name}" aria-describedby="${errorId}">${options}</select>`;
  } else {
    const extras = ["min", "step", "maxlength"]
      .filter((key) => field[key] !== undefined)
      .map((key) => `${key}="${field[key]}"`)
      .join(" ");
    const mode = field.type === "number" ? `inputmode="${field.step === "1" ? "numeric" : "decimal"}"` : "";
    control = `<input name="${field.name}" type="${field.type}" ${extras} ${mode} ${required} aria-describedby="${errorId}" />`;
  }

  return `
      <label>${labelText}
        ${control}
        <span class="field-error" id="${errorId}" hidden></span>
      </label>`;
}

// Hide the error of one box.
function clearBoxError(box) {
  const label = box.closest("label");
  const span = label && label.querySelector(".field-error");
  if (span) {
    span.hidden = true;
    span.textContent = "";
  }
  box.removeAttribute("aria-invalid");
}

// Hide every error in a form.
function clearErrors(form) {
  form.querySelectorAll("[name]").forEach(clearBoxError);
  const general = form.querySelector(".form-error");
  if (general) general.hidden = true;
}

// Show the error next to the wrong box.
// If we cannot find the box, show it in the one spot at the bottom.
function showError(form, result) {
  const box = result.field ? form.elements.namedItem(result.field) : null;
  const label = box && box.closest ? box.closest("label") : null;

  if (label) {
    const span = label.querySelector(".field-error");
    span.textContent = result.error;
    span.hidden = false;
    box.setAttribute("aria-invalid", "true");
    box.focus();
    return;
  }

  const general = form.querySelector(".form-error");
  general.textContent = result.error;
  general.hidden = false;
}

// ---------- Forms ----------

// Draw a form to add one thing.
// kind: "income", "obligation", "expense", "event", "loan" or "installment"
// onSubmit(data) must give back { ok: true } or { ok: false, field, error }
// "field" is the name of the wrong box, so the error shows next to it.
// Call this only ONE time for each form.
export function renderEntryForm(form, kind, defaultCurrency, onSubmit, onUpdate, options = {}) {
  // options.buttonText = words on the button. options.keepValues = do not clear the boxes after a good submit.
  const addText = options.buttonText || BUTTON_TEXT[kind];
  const fields = FORM_FIELDS[kind];
  const idPrefix = form.id || `${kind}-form`;
  // The id of the item being edited. It is null when the form is adding.
  let editingId = null;

  form.noValidate = true;
  form.innerHTML = `
    <div class="form-grid">
      ${fields.map((field) => fieldHtml(field, `${idPrefix}-${field.name}-error`)).join("")}
    </div>
    <button type="submit" class="btn">${addText}</button>
    <button type="button" class="btn btn--secondary" data-cancel hidden>Cancel</button>
    <p class="form-error" role="alert" hidden></p>
  `;
  const submitButton = form.querySelector('button[type="submit"]');
  const cancelButton = form.querySelector("[data-cancel]");

  for (const field of fields) {
    if (field.today) form.elements.namedItem(field.name).value = todayText();
  }
  form.elements.currency.dataset.autofill = "";
  setFormCurrency(form, defaultCurrency);

  // When the user types in a wrong box, hide its error.
  form.addEventListener("input", (event) => {
    if (event.target.name) clearBoxError(event.target);
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    clearErrors(form);
    const data = Object.fromEntries(new FormData(form));
    const result = editingId ? onUpdate(editingId, data) : onSubmit(data);

    if (!result.ok) {
      showError(form, result);
      return;
    }

    if (options.keepValues) return;
    resetForm();
    form.elements.namedItem(fields[0].name).focus();
  });

  cancelButton.addEventListener("click", () => {
    clearErrors(form);
    resetForm();
  });

  // Fill the form with an item, so the user can change it.
  function startEdit(item) {
    clearErrors(form);
    editingId = item.id;
    for (const field of fields) {
      const value = item[field.name];
      form.elements.namedItem(field.name).value =
        value === null || value === undefined ? "" : value;
    }
    submitButton.textContent = "Save changes";
    cancelButton.hidden = false;
    form.scrollIntoView({ behavior: "smooth", block: "start" });
    form.elements.namedItem(fields[0].name).focus();
  }

  // Go back to the normal "add" form.
  function resetForm() {
    const wasEditing = editingId !== null;
    editingId = null;
    for (const field of fields) {
      const box = form.elements.namedItem(field.name);
      if (field.clear) box.value = "";
      if (wasEditing && field.today) box.value = todayText();
      if (wasEditing && field.type === "select") box.selectedIndex = 0;
    }
    if (wasEditing) form.elements.currency.value = form.elements.currency.dataset.autofill;
    submitButton.textContent = addText;
    cancelButton.hidden = true;
  }

  return { startEdit };
}

// When the main currency changes, update the currency box in the form.
// But only if the user has not typed their own currency there.
export function setFormCurrency(form, code) {
  const input = form.elements.currency;
  if (!input) return;
  if (input.value === "" || input.value === input.dataset.autofill) {
    input.value = code;
  }
  input.dataset.autofill = code;
}

// Draw the settings form: main currency and the money the user has now.
// onSave({ baseCurrency, currentBalance, country }) must give back { ok, error? }
export function renderSettingsForm(panel, settings, onSave) {
  panel.innerHTML = `
    <form class="settings-form" novalidate>
      <div class="form-grid">
        <label>Main currency
          <input name="baseCurrency" type="text" maxlength="3" required />
        </label>
        <label>Money I have now
          <input name="currentBalance" type="number" step="0.01" inputmode="decimal" required />
        </label>
        <label>Country code for holidays (like NG)
          <input name="country" type="text" maxlength="2" required />
        </label>
      </div>
      <button type="submit" class="btn">Save settings</button>
      <p class="form-message" role="status" hidden></p>
    </form>
  `;

  const form = panel.querySelector("form");
  const message = panel.querySelector(".form-message");
  form.elements.baseCurrency.value = settings.baseCurrency;
  form.elements.currentBalance.value = settings.currentBalance;
  form.elements.country.value = settings.country || "NG";

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const result = onSave({
      baseCurrency: form.elements.baseCurrency.value,
      currentBalance: form.elements.currentBalance.value,
      country: form.elements.country.value,
    });
    message.textContent = result.ok ? "Saved." : result.error;
    message.classList.toggle("form-message--error", !result.ok);
    message.hidden = false;
  });
}

// ---------- Exchange rates box ----------

// Draw the exchange rates box on the Currency page.
// codes: the other currencies the user uses.
// info: { details, missing, fetchedAt, error } from currencyService, or null while we wait.
// onRefresh() asks for new rates.
export function renderRatesPanel(panel, baseCurrency, codes, info, onRefresh) {
  panel.replaceChildren(makeElement("h2", "Exchange rates", "page-subhead"));

  if (codes.length === 0) {
    panel.append(makeElement("p", "No other currencies in use yet.", "rates-meta"));
  } else {
    const list = makeElement("ul", undefined, "item-list");

    for (const code of codes) {
      const detail = info && info.details[code];
      const isMissing = info && info.missing.includes(code);
      const box = makeElement("div");
      box.append(makeElement("strong", code));

      if (detail) {
        box.append(
          makeElement(
            "p",
            `1 ${code} = ${formatRate(detail.rate)} ${baseCurrency} · ${formatDate(detail.date)}`,
            "item-details"
          )
        );
        if (detail.isOld) {
          box.append(
            makeElement("p", `Warning: this rate is ${detail.ageDays} days old.`, "rate-warning")
          );
        }
      } else if (isMissing) {
        box.append(
          makeElement("p", "No rate yet. Items in this currency are not counted.", "rate-warning")
        );
      } else {
        box.append(makeElement("p", "Getting the rate...", "item-details"));
      }

      const row = makeElement("li", undefined, "item-row");
      row.append(box);
      list.append(row);
    }
    panel.append(list);

    const updated = info && info.fetchedAt ? new Date(info.fetchedAt).toLocaleString() : "Never";
    panel.append(makeElement("p", `Last updated: ${updated}`, "rates-meta"));

    if (info && info.error) {
      panel.append(makeElement("p", `We could not get new rates. ${info.error}`, "rate-warning"));
    }

    const button = makeElement("button", "Refresh rates", "btn");
    button.type = "button";
    button.addEventListener("click", () => {
      button.disabled = true;
      button.textContent = "Refreshing...";
      onRefresh();
    });
    panel.append(button);
  }

  const credit = makeElement("p", "Exchange rates: ", "rates-meta");
  const link = makeElement("a", "Frankfurter");
  link.href = "https://frankfurter.dev";
  link.target = "_blank";
  link.rel = "noopener";
  credit.append(link);
  panel.append(credit);
}

// ---------- Tabs ----------

// Make tab buttons switch panels.
// Buttons have data-tab="name". Panels have data-tab-panel="name".
// The first button starts as the open one.
export function setupTabs(container) {
  const buttons = container.querySelectorAll("[data-tab]");
  const panels = container.querySelectorAll("[data-tab-panel]");

  function openTab(name) {
    buttons.forEach((button) => {
      const isOpen = button.dataset.tab === name;
      button.setAttribute("aria-selected", String(isOpen));
      button.classList.toggle("active", isOpen);
    });
    panels.forEach((panel) => {
      panel.hidden = panel.dataset.tabPanel !== name;
    });
  }

  buttons.forEach((button) => {
    button.addEventListener("click", () => openTab(button.dataset.tab));
  });
  openTab(buttons[0].dataset.tab);
}

// ---------- Lists and table ----------

// Draw a list of things.
// kind: "recurring" (income and obligations, the default), "expense" or "event"
export function renderItemList(listElement, items, onRemove, kind = "recurring", onEdit = null) {
  listElement.replaceChildren();

  if (items.length === 0) {
    listElement.append(makeElement("li", "Nothing here yet.", "empty-state"));
    return;
  }

  for (const item of items) {
    const row = makeElement("li", undefined, "item-row");
    const info = makeElement("div");

    const details = (DETAIL_BUILDERS[kind] || DETAIL_BUILDERS.recurring)(item);

    info.append(makeElement("strong", item.name));
    info.append(makeElement("p", details.join(" · "), "item-details"));

    const buttons = makeElement("div", undefined, "row-actions");
    if (onEdit) buttons.append(makeEditButton(item.name, () => onEdit(item)));
    buttons.append(makeRemoveButton(item.name, () => onRemove(item.id)));

    row.append(info, buttons);
    listElement.append(row);
  }
}

// Draw the table on the dashboard.
// Each row is: { type, listName, id, startDate, category, name, amount, currency }
export function renderTransactionsTable(rows, baseCurrency, onRemove, onEdit = null) {
  const body = document.getElementById("transactions-body");
  body.replaceChildren();

  if (rows.length === 0) {
    const emptyRow = document.createElement("tr");
    const cell = makeElement("td", "Nothing to show. Add an income or an obligation, or change the filter.");
    cell.colSpan = 7;
    emptyRow.append(cell);
    body.append(emptyRow);
    return;
  }

  for (const row of rows) {
    const tr = document.createElement("tr");
    const converted =
      row.converted === null ? "No rate" : formatMoney(row.converted, baseCurrency);

    tr.append(
      makeElement("td", formatDate(row.startDate)),
      makeElement("td", `${capitalize(row.type)} · ${capitalize(row.category || "other")}`),
      makeElement("td", row.name),
      makeElement("td", Number(row.amount).toFixed(2)),
      makeElement("td", row.currency),
      makeElement("td", converted)
    );

    const actionCell = document.createElement("td");
    const buttons = makeElement("div", undefined, "row-actions");
    if (onEdit) buttons.append(makeEditButton(row.name, () => onEdit(row.listName, row.id)));
    buttons.append(makeRemoveButton(row.name, () => onRemove(row.listName, row.id)));
    actionCell.append(buttons);
    tr.append(actionCell);
    body.append(tr);
  }
}

// ---------- Forecast (day, week and month) ----------

const PROJECTION_TABS = [
  { name: "day", label: "Day" },
  { name: "week", label: "Week" },
  { name: "month", label: "Month" },
];
const DAY_TAB_DAYS = 30;

// Remember which tab is open, because the panel is drawn again on every change.
let openProjectionTab = "day";

// Turn "2026-12-09" into a month name, like "December 2026".
function formatMonth(text) {
  const [year, month] = String(text).split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });
}

// A money cell. Money below zero gets the red style.
function makeMoneyCell(amount, currency) {
  const cell = makeElement("td", formatMoney(amount, currency));
  if (amount < 0) cell.classList.add("is-negative");
  return cell;
}

// Make a table from a list of headings and a list of ready rows.
function makeTable(headings, rows) {
  const wrap = makeElement("div", undefined, "table-wrap");
  const table = document.createElement("table");
  const head = document.createElement("thead");
  const headRow = document.createElement("tr");
  for (const text of headings) headRow.append(makeElement("th", text));
  head.append(headRow);

  const body = document.createElement("tbody");
  body.append(...rows);

  table.append(head, body);
  wrap.append(table);
  return wrap;
}

// What happened on one day, as short text. Example: "Rent -$50.00, Pay +$500.00"
function describeMoves(moves, currency) {
  return moves
    .map((move) => {
      const sign = move.amount > 0 ? "+" : "-";
      return `${move.name} ${sign}${formatMoney(Math.abs(move.amount), currency)}`;
    })
    .join(", ");
}

function makeDayRows(days, currency) {
  return days.map((day) => {
    const row = document.createElement("tr");
    row.append(
      makeElement("td", formatDate(day.date)),
      makeElement("td", describeMoves(day.moves, currency) || "-"),
      makeElement("td", day.holidays.join(", ") || "-"),
      makeMoneyCell(day.balance, currency)
    );
    return row;
  });
}

function makeGroupRows(groups, currency, labelFor) {
  return groups.map((group) => {
    const row = document.createElement("tr");
    row.append(
      makeElement("td", labelFor(group)),
      makeElement("td", formatMoney(group.income, currency)),
      makeElement("td", formatMoney(group.outgoing, currency)),
      makeMoneyCell(group.lowest, currency),
      makeMoneyCell(group.endBalance, currency)
    );
    return row;
  });
}

// Draw the forecast on the dashboard, with Day, Week and Month tabs.
// projection: what projectBalance gives back.
// holidayInfo: { error } from the holiday service, or null while we do not have it.
export function renderProjectionPanel(panel, projection, holidayInfo) {
  const currency = projection.baseCurrency;

  const tabs = makeElement("div", undefined, "tabs");
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", "Forecast");

  const panels = {
    day: makeTable(
      ["Date", "What happens", "Holiday", "Balance at end of day"],
      makeDayRows(projection.days.slice(0, DAY_TAB_DAYS), currency)
    ),
    week: makeTable(
      ["Week", "Money in", "Money out", "Lowest", "End of week"],
      makeGroupRows(
        projection.weeks,
        currency,
        (group) => `${formatDate(group.start)} to ${formatDate(group.end)}`
      )
    ),
    month: makeTable(
      ["Month", "Money in", "Money out", "Lowest", "End of month"],
      makeGroupRows(projection.months, currency, (group) => formatMonth(group.start))
    ),
  };

  function openTab(name) {
    openProjectionTab = name;
    for (const button of tabs.children) {
      const isOpen = button.dataset.tab === name;
      button.setAttribute("aria-selected", String(isOpen));
      button.classList.toggle("active", isOpen);
    }
    for (const [key, element] of Object.entries(panels)) {
      element.hidden = key !== name;
    }
  }

  for (const tab of PROJECTION_TABS) {
    const button = makeElement("button", tab.label, "tab-btn");
    button.type = "button";
    button.setAttribute("role", "tab");
    button.dataset.tab = tab.name;
    button.addEventListener("click", () => openTab(tab.name));
    tabs.append(button);
    panels[tab.name].setAttribute("role", "tabpanel");
  }

  panel.replaceChildren(tabs, panels.day, panels.week, panels.month);
  panel.append(
    makeElement(
      "p",
      "Only your saved income, bills, events, loans and installments are counted. No other spending is guessed.",
      "rates-meta"
    )
  );

  if (holidayInfo) {
    panel.append(
      makeElement(
        "p",
        "Holidays are from Nager.Date. Moon-based holidays may be missing.",
        "rates-meta"
      )
    );
    if (holidayInfo.error) {
      panel.append(
        makeElement("p", `We could not get all holidays. ${holidayInfo.error}`, "rate-warning")
      );
    }
  }

  openTab(openProjectionTab);
}

// ---------- Dashboard pieces ----------
// Fill the three number cards. "summary" comes from calculateSafeSpending.
export function renderMetrics(summary) {
  const money = (number) => formatMoney(number, summary.baseCurrency);

  document.getElementById("metric-inflow").textContent = money(summary.inflow);
  document.getElementById("metric-liabilities").textContent = money(summary.liabilities);
  document.getElementById("metric-spent").textContent = money(summary.spent);

  const daily = document.getElementById("metric-daily");
  daily.textContent = money(summary.daily);
  daily.classList.toggle("is-negative", summary.shortfall);
}

// Show warning lines at the top. Give it a list of texts.
// An empty list hides the banner.
export function renderAlertBanner(messages) {
  const banner = document.getElementById("alert-banner");
  banner.replaceChildren();
  banner.hidden = messages.length === 0;
  for (const message of messages) {
    banner.append(makeElement("p", message));
  }
}

// Show the What-if answer: the daily amount now, with the pretend item, and the difference.
export function renderWhatIfResult(element, now, withIt, currency) {
  const difference = Math.round((withIt - now) * 100) / 100;
  const sign = difference > 0 ? "+" : difference < 0 ? "-" : "";
  element.replaceChildren(
    makeElement("p", `Safe Daily Power now: ${formatMoney(now, currency)}`),
    makeElement("p", `Safe Daily Power with this: ${formatMoney(withIt, currency)}`),
    makeElement("p", `Difference: ${sign}${formatMoney(Math.abs(difference), currency)} a day`)
  );
  element.hidden = false;
}

// status: "ok", "warn" or "danger"
export function renderStatusBadge(status) {
  const badge = document.getElementById("status-badge");
  const safeStatus = STATUS_LABELS[status] ? status : "ok";
  badge.className = `badge badge--${safeStatus}`;
  badge.textContent = STATUS_LABELS[safeStatus];
}
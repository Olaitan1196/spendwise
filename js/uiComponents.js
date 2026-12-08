// uiComponents.js
// Draws things on the screen. It does not save data and it does not do maths.
// main.js gives it the data and the functions to call.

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
function formatMoney(amount, currency) {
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

// Today as "YYYY-MM-DD", for the date box.
function todayText() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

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

function categoryOptions(kind) {
  return CATEGORIES[kind]
    .map((value) => `<option value="${value}">${capitalize(value)}</option>`)
    .join("");
}

function frequencyOptions() {
  return Object.entries(FREQUENCY_LABELS)
    .map(([value, label]) => `<option value="${value}">${label}</option>`)
    .join("");
}

// ---------- Forms ----------

// Draw the form to add an income or an obligation.
// kind: "income" or "obligation"
// onSubmit(data) must give back { ok: true } or { ok: false, error: "..." }
// Call this only ONE time for each form.
export function renderEntryForm(form, kind, defaultCurrency, onSubmit) {
  const buttonText = kind === "income" ? "Add income" : "Add obligation";

  form.innerHTML = `
    <div class="form-grid">
      <label>Name
        <input name="name" type="text" required maxlength="60" />
      </label>
      <label>Amount
        <input name="amount" type="number" min="0.01" step="0.01" inputmode="decimal" required />
      </label>
      <label>Currency
        <input name="currency" type="text" maxlength="3" required />
      </label>
      <label>How often
        <select name="frequency">${frequencyOptions()}</select>
      </label>
      <label>Start date
        <input name="startDate" type="date" required />
      </label>
      <label>End date (optional)
        <input name="endDate" type="date" />
      </label>
      <label>Type
        <select name="category">${categoryOptions(kind)}</select>
      </label>
    </div>
    <button type="submit" class="btn">${buttonText}</button>
    <p class="form-error" role="alert" hidden></p>
  `;

  form.elements.startDate.value = todayText();
  form.elements.currency.dataset.autofill = "";
  setFormCurrency(form, defaultCurrency);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const errorBox = form.querySelector(".form-error");
    const result = onSubmit(Object.fromEntries(new FormData(form)));

    if (result.ok) {
      errorBox.hidden = true;
      form.elements.name.value = "";
      form.elements.amount.value = "";
      form.elements.endDate.value = "";
      form.elements.name.focus();
    } else {
      errorBox.textContent = result.error;
      errorBox.hidden = false;
    }
  });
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
// onSave({ baseCurrency, currentBalance }) must give back { ok, error? }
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
      </div>
      <button type="submit" class="btn">Save settings</button>
      <p class="form-message" role="status" hidden></p>
    </form>
  `;

  const form = panel.querySelector("form");
  const message = panel.querySelector(".form-message");
  form.elements.baseCurrency.value = settings.baseCurrency;
  form.elements.currentBalance.value = settings.currentBalance;

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const result = onSave({
      baseCurrency: form.elements.baseCurrency.value,
      currentBalance: form.elements.currentBalance.value,
    });
    message.textContent = result.ok ? "Saved." : result.error;
    message.classList.toggle("form-message--error", !result.ok);
    message.hidden = false;
  });
}

// ---------- Lists and table ----------

// Draw the list of incomes or obligations.
export function renderItemList(listElement, items, onRemove) {
  listElement.replaceChildren();

  if (items.length === 0) {
    listElement.append(makeElement("li", "Nothing here yet.", "empty-state"));
    return;
  }

  for (const item of items) {
    const row = makeElement("li", undefined, "item-row");
    const info = makeElement("div");

    const details = [
      formatMoney(item.amount, item.currency),
      FREQUENCY_LABELS[item.frequency],
      `from ${formatDate(item.startDate)}`,
    ];
    if (item.endDate) details.push(`until ${formatDate(item.endDate)}`);
    details.push(capitalize(item.category || "other"));

    info.append(makeElement("strong", item.name));
    info.append(makeElement("p", details.join(" · "), "item-details"));

    row.append(info, makeRemoveButton(item.name, () => onRemove(item.id)));
    listElement.append(row);
  }
}

// Draw the table on the dashboard.
// Each row is: { type, listName, id, startDate, category, name, amount, currency }
export function renderTransactionsTable(rows, baseCurrency, onRemove) {
  const body = document.getElementById("transactions-body");
  body.replaceChildren();

  if (rows.length === 0) {
    const emptyRow = document.createElement("tr");
    const cell = makeElement("td", "Nothing yet. Add an income or an obligation.");
    cell.colSpan = 7;
    emptyRow.append(cell);
    body.append(emptyRow);
    return;
  }

  for (const row of rows) {
    const tr = document.createElement("tr");
    const converted =
      row.currency === baseCurrency ? formatMoney(row.amount, baseCurrency) : "—";

    tr.append(
      makeElement("td", formatDate(row.startDate)),
      makeElement("td", `${capitalize(row.type)} · ${capitalize(row.category || "other")}`),
      makeElement("td", row.name),
      makeElement("td", Number(row.amount).toFixed(2)),
      makeElement("td", row.currency),
      makeElement("td", converted)
    );

    const actionCell = document.createElement("td");
    actionCell.append(makeRemoveButton(row.name, () => onRemove(row.listName, row.id)));
    tr.append(actionCell);
    body.append(tr);
  }
}

// ---------- Dashboard pieces ----------

// Fill the three number cards. "summary" comes from calculateSafeSpending.
export function renderMetrics(summary) {
  const money = (number) => formatMoney(number, summary.baseCurrency);

  document.getElementById("metric-inflow").textContent = money(summary.inflow);
  document.getElementById("metric-liabilities").textContent = money(summary.liabilities);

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

// status: "ok", "warn" or "danger"
export function renderStatusBadge(status) {
  const badge = document.getElementById("status-badge");
  const safeStatus = STATUS_LABELS[status] ? status : "ok";
  badge.className = `badge badge--${safeStatus}`;
  badge.textContent = STATUS_LABELS[safeStatus];
}
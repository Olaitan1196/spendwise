// main.js
// This is the starting point. It connects all the other files together.

import {
  getState,
  subscribe,
  setBaseCurrency,
  setCurrentBalance,
  setCountry,
  addIncome,
  addObligation,
  addExpense,
  addEvent,
  addLoan,
  addInstallment,
  removeItem,
  updateItem,
  buildPretendItem,
} from "./stateManager.js";
import {
  calculateSafeSpending,
  projectBalance,
  calculateSpendingPace,
  getSpendingStatus,
  getWeeklySaving,
  getLoanLeft,
  getPaymentsLeft,
} from "./calculatorModule.js";
import { getCurrenciesInUse, loadRates } from "./currencyService.js";
import { renderBreakdownChart } from "./chartRenderer.js";
import { getYearsAhead, loadHolidays } from "./holidayService.js";
import {
  formatMoney,
  renderEntryForm,
  setFormCurrency,
  renderSettingsForm,
  renderItemList,
  renderTransactionsTable,
  renderMetrics,
  renderAlertBanner,
  renderStatusBadge,
  renderRatesPanel,
  renderProjectionPanel,
  renderWhatIfResult,
  setupTabs,
} from "./uiComponents.js";

// ---------- Small helper pieces (at the top) ----------

const DEFAULT_ROUTE = "dashboard";
const MAX_TABLE_ROWS = 10;

const views = document.querySelectorAll("[data-view]");
const routeLinks = document.querySelectorAll("[data-route]");
const incomeForm = document.getElementById("income-form");
const obligationForm = document.getElementById("obligation-form");
const incomeList = document.getElementById("income-list");
const obligationList = document.getElementById("obligation-list");
const expenseForm = document.getElementById("expense-form");
const eventForm = document.getElementById("event-form");
const expenseList = document.getElementById("expense-list");
const eventList = document.getElementById("event-list");
const loanForm = document.getElementById("loan-form");
const installmentForm = document.getElementById("installment-form");
const loanList = document.getElementById("loan-list");
const installmentList = document.getElementById("installment-list");
const debtsTabs = document.getElementById("debts-tabs");
const currencyPanel = document.getElementById("currency-panel");
const ratesPanel = document.getElementById("rates-panel");
const projectionPanel = document.getElementById("projection-panel");
const breakdownChart = document.getElementById("breakdown-chart");
const filterType = document.getElementById("filter-type");
const filterSearch = document.getElementById("filter-search");
const whatIfTabs = document.getElementById("whatif-tabs");
const whatIfInstallmentForm = document.getElementById("whatif-installment-form");
const whatIfEventForm = document.getElementById("whatif-event-form");
const whatIfResult = document.getElementById("whatif-result");

// The six forms. A list uses these to ask a form to start editing.
const editors = {};

// The latest exchange rates. They only fit the main currency they were made for.
let ratesInfo = { base: null, rates: {}, details: {}, missing: [], fetchedAt: null, error: null };
// Remembers which main currency and other currencies we last asked about.
let ratesKey = "";

// The latest holidays. They only fit the country they were made for.
let holidayInfo = { country: null, holidays: {}, missingYears: [], error: null };
// Remembers which country and years we last asked about.
let holidayKey = "";

// Find which page the user wants, from the web address (like #income).
function getRouteName() {
  const name = window.location.hash.replace("#", "");
  const isKnown = Array.from(views).some((view) => view.dataset.view === name);
  return isKnown ? name : DEFAULT_ROUTE;
}

// Show one page and hide the others. Mark the right menu link.
function showRoute() {
  const name = getRouteName();

  views.forEach((view) => {
    view.hidden = view.dataset.view !== name;
  });

  routeLinks.forEach((link) => {
    const isActive = link.dataset.route === name;
    link.classList.toggle("active", isActive);
    if (isActive) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  });

  window.scrollTo(0, 0);
}

// Make the warning lines for the top of the dashboard.
function buildAlertMessages(summary, oldRates, pace, status) {
  const messages = [];
  const money = (number) => formatMoney(number, summary.baseCurrency);

  if (summary.shortfall) {
    messages.push("Your bills are more than your money for the next 30 days.");
  } else if (status === "danger") {
    messages.push(
      `At your pace of ${money(pace.daily)} a day over the last ${pace.days} days, your money will run out before the 30 days end. Your safe amount is ${money(summary.daily)} a day.`
    );
  } else if (status === "warn") {
    messages.push(
      `You are spending ${money(pace.daily)} a day over the last ${pace.days} days. Your safe amount is ${money(summary.daily)} a day, so be careful.`
    );
  }

  if (summary.skipped.length > 0) {
    const names = summary.skipped.map((item) => `${item.name} (${item.currency})`).join(", ");
    messages.push(`These use another currency, so they are not counted yet: ${names}.`);
  }

  if (oldRates.length > 0) {
    const names = oldRates.map((rate) => `${rate.code} (${rate.ageDays} days)`).join(", ");
    messages.push(`Some exchange rates are old: ${names}. Your numbers may be a little off.`);
  }

  return messages;
}

// Join incomes and obligations into one list for the dashboard table.
// Newest start date goes first. Only show the first few.
function buildTableRows(state) {
  const incomeRows = state.incomes.map((item) => ({
    ...item,
    type: "income",
    listName: "incomes",
  }));
  const obligationRows = state.obligations.map((item) => ({
    ...item,
    type: "obligation",
    listName: "obligations",
  }));

  const typeWanted = filterType.value;
  const wordWanted = filterSearch.value.trim().toLowerCase();

  return [...incomeRows, ...obligationRows]
    .filter((row) => typeWanted === "all" || row.type === typeWanted)
    .filter((row) => row.name.toLowerCase().includes(wordWanted))
    .sort((a, b) => b.startDate.localeCompare(a.startDate))
    .slice(0, MAX_TABLE_ROWS);
}

// Turn an item's amount into the main currency. Gives back null if we have no rate.
function convertToBase(item, base, rates) {
  if (item.currency === base) return item.amount;
  const rate = rates[item.currency];
  return rate ? item.amount * rate : null;
}

// Ask the user first, then remove.
function removeWithConfirm(listName, id) {
  const state = getState();
  const item = state[listName].find((entry) => entry.id === id);
  const name = item ? item.name : "this item";

  if (window.confirm(`Remove "${name}"?`)) {
    removeItem(listName, id);
  }
}

// Edit an item from the dashboard table.
// It opens the page that holds the form, then fills the form.
function editFromTable(listName, id) {
  const item = getState()[listName].find((entry) => entry.id === id);
  if (!item) return;

  const form = listName === "incomes" ? incomeForm : obligationForm;
  const view = form.closest("[data-view]");

  // If we cannot find the page, or we are already on it, just fill the form.
  if (!view || view.dataset.view === getRouteName()) {
    editors[listName].startEdit(item);
    return;
  }

  // Wait until the page has switched, then fill the form.
  window.addEventListener("hashchange", () => editors[listName].startEdit(item), { once: true });
  window.location.hash = view.dataset.view;
}

// What-if: add a pretend item to a COPY of the data and compare. Nothing is saved.
function runWhatIf(kind, data) {
  const made = buildPretendItem(kind, data);
  if (!made.ok) return made;

  const state = getState();
  const rates = ratesInfo.base === state.settings.baseCurrency ? ratesInfo.rates : {};
  const now = new Date();
  const before = calculateSafeSpending(state, { now, rates });

  const copy = getState();
  copy[kind === "installment" ? "installments" : "events"].push(made.item);
  const after = calculateSafeSpending(copy, { now, rates });

  // If the pretend item was skipped (no exchange rate), the answer would be wrong.
  if (after.skipped.length > before.skipped.length) {
    return {
      ok: false,
      field: "currency",
      error: "There is no exchange rate for this currency yet, so it cannot be tested.",
    };
  }

  renderWhatIfResult(whatIfResult, before.daily, after.daily, before.baseCurrency);
  return { ok: true };
}

// Used by the settings form. It saves all three values.
function saveSettings({ baseCurrency, currentBalance, country }) {
  const currencyResult = setBaseCurrency(baseCurrency);
  if (!currencyResult.ok) return currencyResult;
  const countryResult = setCountry(country);
  if (!countryResult.ok) return countryResult;
  return setCurrentBalance(currentBalance);
}

// Get rates for the currencies the user uses. Then draw again.
async function refreshRates(force = false) {
  const state = getState();
  const base = state.settings.baseCurrency;
  const codes = getCurrenciesInUse(state);
  const key = `${base}:${codes.join(",")}`;
  ratesKey = key;

  const result = await loadRates(base, codes, { force });
  if (key !== ratesKey) return; // The user changed something while we waited.

  ratesInfo = { base, ...result };
  render(getState());
}

// Get the holidays for the user's country. Then draw again.
async function refreshHolidays(force = false) {
  const country = getState().settings.country || "NG";
  const years = getYearsAhead();
  const key = `${country}:${years.join(",")}`;
  holidayKey = key;

  const result = await loadHolidays(country, years, { force });
  if (key !== holidayKey) return; // The user changed the country while we waited.

  holidayInfo = { country, ...result };
  render(getState());
}

// ---------- Draw everything ----------

// This runs one time at the start, and again every time the data changes.
function render(state) {
  // Rates for an old main currency would give wrong numbers, so we ignore them.
  const rates = ratesInfo.base === state.settings.baseCurrency ? ratesInfo.rates : {};
  const summary = calculateSafeSpending(state, { now: new Date(), rates });

  renderMetrics(summary);
  renderBreakdownChart(breakdownChart, summary.breakdown, summary.baseCurrency);
  const pace = calculateSpendingPace(state, { now: new Date(), rates });
  const status = getSpendingStatus(summary, pace);
  renderStatusBadge(status);
  // Holidays for an old country would be wrong, so we ignore them.
  const country = state.settings.country || "NG";
  const holidaysReady = holidayInfo.country === country;
  renderProjectionPanel(
    projectionPanel,
    projectBalance(state, {
      now: new Date(),
      rates,
      holidays: holidaysReady ? holidayInfo.holidays : {},
    }),
    holidaysReady ? holidayInfo : null
  );
  const codesInUse = getCurrenciesInUse(state);
  const ratesReady = ratesInfo.base === state.settings.baseCurrency;
  const oldRates = ratesReady
    ? codesInUse
        .filter((code) => ratesInfo.details[code] && ratesInfo.details[code].isOld)
        .map((code) => ({ code, ageDays: ratesInfo.details[code].ageDays }))
    : [];

  renderAlertBanner(buildAlertMessages(summary, oldRates, pace, status));
  renderRatesPanel(
    ratesPanel,
    state.settings.baseCurrency,
    codesInUse,
    ratesReady ? ratesInfo : null,
    () => refreshRates(true)
  );

  renderItemList(
    incomeList,
    state.incomes,
    (id) => removeWithConfirm("incomes", id),
    "recurring",
    (item) => editors.incomes.startEdit(item)
  );
  renderItemList(
    obligationList,
    state.obligations,
    (id) => removeWithConfirm("obligations", id),
    "recurring",
    (item) => editors.obligations.startEdit(item)
  );
  // Expenses: newest first. Events: the soonest first.
  const expenses = [...state.expenses].sort((a, b) => b.date.localeCompare(a.date));
  const events = [...state.events]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((event) => ({ ...event, weeklySaving: getWeeklySaving(event) }));
  renderItemList(
    expenseList,
    expenses,
    (id) => removeWithConfirm("expenses", id),
    "expense",
    (item) => editors.expenses.startEdit(item)
  );
  renderItemList(
    eventList,
    events,
    (id) => removeWithConfirm("events", id),
    "event",
    (item) => editors.events.startEdit(item)
  );
  const loans = state.loans.map((loan) => ({ ...loan, amountLeft: getLoanLeft(loan) }));
  const plans = state.installments.map((plan) => ({
    ...plan,
    paymentsLeft: getPaymentsLeft(plan),
  }));
  renderItemList(
    loanList,
    loans,
    (id) => removeWithConfirm("loans", id),
    "loan",
    (item) => editors.loans.startEdit(item)
  );
  renderItemList(
    installmentList,
    plans,
    (id) => removeWithConfirm("installments", id),
    "installment",
    (item) => editors.installments.startEdit(item)
  );

  const tableRows = buildTableRows(state).map((row) => ({
    ...row,
    converted: convertToBase(row, state.settings.baseCurrency, rates),
  }));
  renderTransactionsTable(tableRows, state.settings.baseCurrency, removeWithConfirm, editFromTable);

  setFormCurrency(incomeForm, state.settings.baseCurrency);
  setFormCurrency(obligationForm, state.settings.baseCurrency);
  setFormCurrency(expenseForm, state.settings.baseCurrency);
  setFormCurrency(eventForm, state.settings.baseCurrency);
  setFormCurrency(loanForm, state.settings.baseCurrency);
  setFormCurrency(installmentForm, state.settings.baseCurrency);
  setFormCurrency(whatIfInstallmentForm, state.settings.baseCurrency);
  setFormCurrency(whatIfEventForm, state.settings.baseCurrency);
}

// ---------- Start the app ----------

function startApp() {
  const state = getState();

  // Draw the forms one time. They stay on the page.
  const base = state.settings.baseCurrency;
  const draw = (form, kind, listName, addFunction) =>
    renderEntryForm(form, kind, base, addFunction, (id, data) =>
      updateItem(listName, id, data)
    );
  editors.incomes = draw(incomeForm, "income", "incomes", addIncome);
  editors.obligations = draw(obligationForm, "obligation", "obligations", addObligation);
  editors.expenses = draw(expenseForm, "expense", "expenses", addExpense);
  editors.events = draw(eventForm, "event", "events", addEvent);
  editors.loans = draw(loanForm, "loan", "loans", addLoan);
  editors.installments = draw(installmentForm, "installment", "installments", addInstallment);
  setupTabs(debtsTabs);

  // What-if forms. They never save anything.
  const whatIfOptions = { buttonText: "Test it", keepValues: true };
  renderEntryForm(
    whatIfInstallmentForm, "installment", base,
    (data) => runWhatIf("installment", data), null, whatIfOptions
  );
  renderEntryForm(
    whatIfEventForm, "event", base,
    (data) => runWhatIf("event", data), null, whatIfOptions
  );
  setupTabs(whatIfTabs);

  // Draw the table again when the user changes the filter.
  filterType.addEventListener("change", () => render(getState()));
  filterSearch.addEventListener("input", () => render(getState()));
  renderSettingsForm(currencyPanel, state.settings, saveSettings);

  // Redraw the numbers and lists when the data changes.
  subscribe((newState) => {
    render(newState);
    // If the main currency or the other currencies changed, ask for rates again.
    const base = newState.settings.baseCurrency;
    if (`${base}:${getCurrenciesInUse(newState).join(",")}` !== ratesKey) refreshRates();
    // If the country changed, ask for holidays again.
    const country = newState.settings.country || "NG";
    if (`${country}:${getYearsAhead().join(",")}` !== holidayKey) refreshHolidays();
  });
  render(state);
  refreshRates();
  refreshHolidays();

  // Switch pages when the web address changes.
  window.addEventListener("hashchange", showRoute);
  showRoute();
}

startApp();
// main.js
// This is the starting point. It connects all the other files together.

import {
  getState,
  subscribe,
  setBaseCurrency,
  setCurrentBalance,
  addIncome,
  addObligation,
  addExpense,
  addEvent,
  addLoan,
  addInstallment,
  removeItem,
} from "./stateManager.js";
import {
  calculateSafeSpending,
  getWeeklySaving,
  getLoanLeft,
  getPaymentsLeft,
} from "./calculatorModule.js";
import {
  renderEntryForm,
  setFormCurrency,
  renderSettingsForm,
  renderItemList,
  renderTransactionsTable,
  renderMetrics,
  renderAlertBanner,
  renderStatusBadge,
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
function buildAlertMessages(summary) {
  const messages = [];

  if (summary.shortfall) {
    messages.push("Your bills are more than your money for the next 30 days.");
  }

  if (summary.skipped.length > 0) {
    const names = summary.skipped.map((item) => `${item.name} (${item.currency})`).join(", ");
    messages.push(`These use another currency, so they are not counted yet: ${names}.`);
  }

  return messages;
}

// For now there are only two states. A "be careful" state comes in Week 6.
function getStatus(summary) {
  return summary.shortfall ? "danger" : "ok";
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

  return [...incomeRows, ...obligationRows]
    .sort((a, b) => b.startDate.localeCompare(a.startDate))
    .slice(0, MAX_TABLE_ROWS);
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

// Used by the settings form. It saves both values.
function saveSettings({ baseCurrency, currentBalance }) {
  const currencyResult = setBaseCurrency(baseCurrency);
  if (!currencyResult.ok) return currencyResult;
  return setCurrentBalance(currentBalance);
}

// ---------- Draw everything ----------

// This runs one time at the start, and again every time the data changes.
function render(state) {
  const summary = calculateSafeSpending(state);

  renderMetrics(summary);
  renderStatusBadge(getStatus(summary));
  renderAlertBanner(buildAlertMessages(summary));

  renderItemList(incomeList, state.incomes, (id) => removeWithConfirm("incomes", id));
  renderItemList(obligationList, state.obligations, (id) =>
    removeWithConfirm("obligations", id)
  );
  // Expenses: newest first. Events: the soonest first.
  const expenses = [...state.expenses].sort((a, b) => b.date.localeCompare(a.date));
  const events = [...state.events]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((event) => ({ ...event, weeklySaving: getWeeklySaving(event) }));
  renderItemList(expenseList, expenses, (id) => removeWithConfirm("expenses", id), "expense");
  renderItemList(eventList, events, (id) => removeWithConfirm("events", id), "event");
  const loans = state.loans.map((loan) => ({ ...loan, amountLeft: getLoanLeft(loan) }));
  const plans = state.installments.map((plan) => ({
    ...plan,
    paymentsLeft: getPaymentsLeft(plan),
  }));
  renderItemList(loanList, loans, (id) => removeWithConfirm("loans", id), "loan");
  renderItemList(
    installmentList,
    plans,
    (id) => removeWithConfirm("installments", id),
    "installment"
  );

  renderTransactionsTable(buildTableRows(state), state.settings.baseCurrency, removeWithConfirm);

  setFormCurrency(incomeForm, state.settings.baseCurrency);
  setFormCurrency(obligationForm, state.settings.baseCurrency);
  setFormCurrency(expenseForm, state.settings.baseCurrency);
  setFormCurrency(eventForm, state.settings.baseCurrency);
  setFormCurrency(loanForm, state.settings.baseCurrency);
  setFormCurrency(installmentForm, state.settings.baseCurrency);
}

// ---------- Start the app ----------

function startApp() {
  const state = getState();

  // Draw the forms one time. They stay on the page.
  renderEntryForm(incomeForm, "income", state.settings.baseCurrency, addIncome);
  renderEntryForm(obligationForm, "obligation", state.settings.baseCurrency, addObligation);
  renderEntryForm(expenseForm, "expense", state.settings.baseCurrency, addExpense);
  renderEntryForm(eventForm, "event", state.settings.baseCurrency, addEvent);
  renderEntryForm(loanForm, "loan", state.settings.baseCurrency, addLoan);
  renderEntryForm(installmentForm, "installment", state.settings.baseCurrency, addInstallment);
  setupTabs(debtsTabs);
  renderSettingsForm(currencyPanel, state.settings, saveSettings);

  // Redraw the numbers and lists when the data changes.
  subscribe(render);
  render(state);

  // Switch pages when the web address changes.
  window.addEventListener("hashchange", showRoute);
  showRoute();
}

startApp();
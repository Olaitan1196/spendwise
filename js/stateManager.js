// stateManager.js
// This file keeps the app's data, saves it, and tells the screen when it changes.

const STORAGE_KEY = "spendwise_user_ledger_v1";
const FREQUENCIES = ["once", "daily", "weekly", "monthly", "yearly"];
const LIST_NAMES = ["incomes", "obligations", "expenses", "events", "loans", "installments"];
const INSTALLMENT_FREQUENCIES = ["weekly", "monthly"];
const LOAN_FREQUENCIES = ["weekly", "monthly"];
export const EXPENSE_CATEGORIES = ["food", "transport", "shopping", "health", "fun", "other"];

// Today as "YYYY-MM-DD", in the user's time zone.
function todayText() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

// The data when the app is brand new.
function createDefaultState() {
  return {
    settings: { baseCurrency: "USD", currentBalance: 0, balanceDate: todayText(), country: "NG" },
    incomes: [],
    obligations: [],
    expenses: [],
    events: [],
    loans: [],
    installments: [],
  };
}

// Read saved data from the browser. If anything is wrong, start fresh.
function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    const saved = JSON.parse(raw);
    const fresh = createDefaultState();
    return {
      settings: { ...fresh.settings, ...(saved.settings || {}) },
      incomes: Array.isArray(saved.incomes) ? saved.incomes : [],
      obligations: Array.isArray(saved.obligations) ? saved.obligations : [],
      expenses: Array.isArray(saved.expenses) ? saved.expenses : [],
      events: Array.isArray(saved.events) ? saved.events : [],
      loans: Array.isArray(saved.loans) ? saved.loans : [],
      installments: Array.isArray(saved.installments) ? saved.installments : [],
    };
  } catch (error) {
    console.error("Could not read saved data:", error);
    return createDefaultState();
  }
}

let state = loadState();
const listeners = new Set();

// Write the data into the browser.
function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (error) {
    console.error("Could not save data:", error);
    return false;
  }
}

// Tell every listener that the data changed.
function notify() {
  listeners.forEach((listener) => listener(getState()));
}

// Save, then tell the screen.
function commit() {
  saveState();
  notify();
}

function makeId() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return String(Date.now()) + Math.random().toString(16).slice(2);
}

// Make a problem. "field" is the name of the box that is wrong.
function fail(field, error) {
  return { field, error };
}

// Check the item. Return { field, error }, or null if it is fine.
function validateItem(data) {
  if (!data.name || !String(data.name).trim()) return fail("name", "Please enter a name.");
  const amount = Number(data.amount);
  if (!Number.isFinite(amount) || amount <= 0) return fail("amount", "Amount must be more than 0.");
  if (!/^[A-Za-z]{3}$/.test(data.currency || "")) {
    return fail("currency", "Currency must be a 3 letter code, like USD.");
  }
  if (!FREQUENCIES.includes(data.frequency)) return fail("frequency", "Please pick how often it happens.");
  if (!data.startDate || Number.isNaN(new Date(data.startDate).getTime())) {
    return fail("startDate", "Please pick a start date.");
  }
  if (data.endDate && new Date(data.endDate) < new Date(data.startDate)) {
    return fail("endDate", "The end date cannot be before the start date.");
  }
  return null;
}

// Turn the form data into a clean saved item (a "rule").
function buildItem(data) {
  return {
    id: makeId(),
    name: String(data.name).trim(),
    amount: Number(data.amount),
    currency: data.currency.toUpperCase(),
    frequency: data.frequency,
    startDate: data.startDate,
    endDate: data.endDate || null,
    category: data.category || "other",
  };
}

// Check an expense. Return { field, error }, or null if it is fine.
function validateExpense(data) {
  if (!data.name || !String(data.name).trim()) return fail("name", "Please enter a name.");
  const amount = Number(data.amount);
  if (!Number.isFinite(amount) || amount <= 0) return fail("amount", "Amount must be more than 0.");
  if (!/^[A-Za-z]{3}$/.test(data.currency || "")) {
    return fail("currency", "Currency must be a 3 letter code, like USD.");
  }
  if (!data.date || Number.isNaN(new Date(data.date).getTime())) return fail("date", "Please pick a date.");
  if (!EXPENSE_CATEGORIES.includes(data.category)) return fail("category", "Please pick a category.");
  return null;
}

// Turn the form data into a clean saved expense.
function buildExpense(data) {
  return {
    id: makeId(),
    name: String(data.name).trim(),
    amount: Number(data.amount),
    currency: data.currency.toUpperCase(),
    date: data.date,
    category: data.category,
  };
}

// Check an event. Return { field, error }, or null if it is fine.
function validateEvent(data) {
  if (!data.name || !String(data.name).trim()) return fail("name", "Please enter a name.");
  const amount = Number(data.amount);
  if (!Number.isFinite(amount) || amount <= 0) return fail("amount", "Amount must be more than 0.");
  if (!/^[A-Za-z]{3}$/.test(data.currency || "")) {
    return fail("currency", "Currency must be a 3 letter code, like USD.");
  }
  if (!data.date || Number.isNaN(new Date(data.date).getTime())) return fail("date", "Please pick a date.");
  return null;
}

// Turn the form data into a clean saved event.
function buildEvent(data) {
  return {
    id: makeId(),
    name: String(data.name).trim(),
    amount: Number(data.amount),
    currency: data.currency.toUpperCase(),
    date: data.date,
  };
}

// Check a loan. Return { field, error }, or null if it is fine.
function validateLoan(data) {
  if (!data.name || !String(data.name).trim()) return fail("name", "Please enter a name.");
  const amount = Number(data.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return fail("amount", "Payment amount must be more than 0.");
  }
  if (!/^[A-Za-z]{3}$/.test(data.currency || "")) {
    return fail("currency", "Currency must be a 3 letter code, like USD.");
  }
  if (!LOAN_FREQUENCIES.includes(data.frequency)) {
    return fail("frequency", "Please pick weekly or monthly.");
  }
  if (!data.startDate || Number.isNaN(new Date(data.startDate).getTime())) {
    return fail("startDate", "Please pick the first payment date.");
  }
  if (data.endDate && new Date(data.endDate) < new Date(data.startDate)) {
    return fail("endDate", "The last payment date cannot be before the first payment date.");
  }
  const totalOwed = Number(data.totalOwed);
  if (!Number.isFinite(totalOwed) || totalOwed <= 0) {
    return fail("totalOwed", "Total owed must be more than 0.");
  }
  const amountPaid = Number(data.amountPaid || 0);
  if (!Number.isFinite(amountPaid) || amountPaid < 0) {
    return fail("amountPaid", "Amount paid cannot be less than 0.");
  }
  if (amountPaid > totalOwed) {
    return fail("amountPaid", "Amount paid cannot be more than the total owed.");
  }
  return null;
}

// Turn the form data into a clean saved loan.
// paidAsOf is the date the "already paid" number was typed.
function buildLoan(data) {
  return {
    id: makeId(),
    name: String(data.name).trim(),
    amount: Number(data.amount),
    currency: data.currency.toUpperCase(),
    frequency: data.frequency,
    startDate: data.startDate,
    endDate: data.endDate || null,
    totalOwed: Number(data.totalOwed),
    amountPaid: Number(data.amountPaid || 0),
    paidAsOf: todayText(),
  };
}

// Check an installment plan. Return { field, error }, or null if it is fine.
function validateInstallment(data) {
  if (!data.name || !String(data.name).trim()) return fail("name", "Please enter a name.");
  const amount = Number(data.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return fail("amount", "Payment amount must be more than 0.");
  }
  if (!/^[A-Za-z]{3}$/.test(data.currency || "")) {
    return fail("currency", "Currency must be a 3 letter code, like USD.");
  }
  if (!INSTALLMENT_FREQUENCIES.includes(data.frequency)) {
    return fail("frequency", "Please pick weekly or monthly.");
  }
  if (!data.startDate || Number.isNaN(new Date(data.startDate).getTime())) {
    return fail("startDate", "Please pick the first payment date.");
  }
  const totalPayments = Number(data.totalPayments);
  if (!Number.isInteger(totalPayments) || totalPayments < 1) {
    return fail("totalPayments", "Number of payments must be a whole number, 1 or more.");
  }
  const paymentsDone = Number(data.paymentsDone || 0);
  if (!Number.isInteger(paymentsDone) || paymentsDone < 0) {
    return fail("paymentsDone", "Payments done must be a whole number, 0 or more.");
  }
  if (paymentsDone > totalPayments) {
    return fail("paymentsDone", "Payments done cannot be more than the number of payments.");
  }
  return null;
}

// Turn the form data into a clean saved installment plan.
// paidAsOf is the date the "payments done" number was typed.
function buildInstallment(data) {
  return {
    id: makeId(),
    name: String(data.name).trim(),
    amount: Number(data.amount),
    currency: data.currency.toUpperCase(),
    frequency: data.frequency,
    startDate: data.startDate,
    totalPayments: Number(data.totalPayments),
    paymentsDone: Number(data.paymentsDone || 0),
    paidAsOf: todayText(),
  };
}

// ---------- Public functions ----------

// Get a copy of the data. Changing the copy will not change the real data.
export function getState() {
  return structuredClone(state);
}

// Run a function every time the data changes. Returns a function to stop.
export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setBaseCurrency(code) {
  if (!/^[A-Za-z]{3}$/.test(code || "")) {
    return { ok: false, error: "Currency must be a 3 letter code, like USD." };
  }
  state.settings.baseCurrency = code.toUpperCase();
  commit();
  return { ok: true };
}

// The country used for holidays. A 2 letter code, like NG.
export function setCountry(code) {
  if (!/^[A-Za-z]{2}$/.test(code || "")) {
    return { ok: false, error: "Country must be a 2 letter code, like NG." };
  }
  state.settings.country = code.toUpperCase();
  commit();
  return { ok: true };
}

// The money the user has right now, in their main currency.
export function setCurrentBalance(amount) {
  const number = Number(amount);
  if (amount === "" || amount === null || !Number.isFinite(number)) {
    return { ok: false, error: "Please enter a number." };
  }
  // Only move the date when the number is really new.
  if (number !== state.settings.currentBalance) {
    state.settings.balanceDate = todayText();
  }
  state.settings.currentBalance = number;
  commit();
  return { ok: true };
}

export function addIncome(data) {
  const found = validateItem(data);
  if (found) return { ok: false, ...found };
  state.incomes.push(buildItem({ ...data, category: data.category || "income" }));
  commit();
  return { ok: true };
}

export function addObligation(data) {
  const found = validateItem(data);
  if (found) return { ok: false, ...found };
  state.obligations.push(buildItem(data));
  commit();
  return { ok: true };
}

export function addExpense(data) {
  const found = validateExpense(data);
  if (found) return { ok: false, ...found };
  state.expenses.push(buildExpense(data));
  commit();
  return { ok: true };
}

export function addEvent(data) {
  const found = validateEvent(data);
  if (found) return { ok: false, ...found };
  state.events.push(buildEvent(data));
  commit();
  return { ok: true };
}

export function addLoan(data) {
  const found = validateLoan(data);
  if (found) return { ok: false, ...found };
  state.loans.push(buildLoan(data));
  commit();
  return { ok: true };
}

export function addInstallment(data) {
  const found = validateInstallment(data);
  if (found) return { ok: false, ...found };
  state.installments.push(buildInstallment(data));
  commit();
  return { ok: true };
}

// listName is "incomes", "obligations", "expenses", "events", "loans" or "installments".
export function updateItem(listName, id, changes) {
  if (!LIST_NAMES.includes(listName)) return { ok: false, error: "Unknown list." };
  const index = state[listName].findIndex((item) => item.id === id);
  if (index === -1) return { ok: false, error: "Item not found." };
  const merged = { ...state[listName][index], ...changes };
  const validators = {
    expenses: validateExpense,
    events: validateEvent,
    loans: validateLoan,
    installments: validateInstallment,
  };
  const found = (validators[listName] || validateItem)(merged);
  if (found) return { ok: false, ...found };
  if (listName === "loans") {
    merged.totalOwed = Number(merged.totalOwed);
    merged.amountPaid = Number(merged.amountPaid || 0);
    if (merged.amountPaid !== state.loans[index].amountPaid) merged.paidAsOf = todayText();
  }
  if (listName === "installments") {
    merged.totalPayments = Number(merged.totalPayments);
    merged.paymentsDone = Number(merged.paymentsDone || 0);
    if (merged.paymentsDone !== state.installments[index].paymentsDone) merged.paidAsOf = todayText();
  }
  if ("endDate" in merged) merged.endDate = merged.endDate || null;
  state[listName][index] = { ...merged, id, amount: Number(merged.amount), currency: merged.currency.toUpperCase() };
  commit();
  return { ok: true };
}

// For What-if. Checks a pretend installment or event and builds it.
// It does NOT save anything and does NOT change the data.
// kind: "installment" or "event"
export function buildPretendItem(kind, data) {
  const tools = {
    installment: [validateInstallment, buildInstallment],
    event: [validateEvent, buildEvent],
  };
  const pair = tools[kind];
  if (!pair) return { ok: false, error: "Unknown kind." };
  const found = pair[0](data);
  if (found) return { ok: false, ...found };
  return { ok: true, item: pair[1](data) };
}

export function removeItem(listName, id) {
  if (!LIST_NAMES.includes(listName)) return { ok: false, error: "Unknown list." };
  state[listName] = state[listName].filter((item) => item.id !== id);
  commit();
  return { ok: true };
}
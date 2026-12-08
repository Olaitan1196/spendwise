// stateManager.js
// This file keeps the app's data, saves it, and tells the screen when it changes.

const STORAGE_KEY = "spendwise_user_ledger_v1";
const FREQUENCIES = ["once", "daily", "weekly", "monthly", "yearly"];
const LIST_NAMES = ["incomes", "obligations"];

// The data when the app is brand new.
function createDefaultState() {
  return {
    settings: { baseCurrency: "USD", currentBalance: 0 },
    incomes: [],
    obligations: [],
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

// Check the item. Return an error message, or null if it is fine.
function validateItem(data) {
  if (!data.name || !String(data.name).trim()) return "Please enter a name.";
  const amount = Number(data.amount);
  if (!Number.isFinite(amount) || amount <= 0) return "Amount must be more than 0.";
  if (!/^[A-Za-z]{3}$/.test(data.currency || "")) return "Currency must be a 3 letter code, like USD.";
  if (!FREQUENCIES.includes(data.frequency)) return "Please pick how often it happens.";
  if (!data.startDate || Number.isNaN(new Date(data.startDate).getTime())) return "Please pick a start date.";
  if (data.endDate && new Date(data.endDate) < new Date(data.startDate)) {
    return "The end date cannot be before the start date.";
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

// The money the user has right now, in their main currency.
export function setCurrentBalance(amount) {
  const number = Number(amount);
  if (amount === "" || amount === null || !Number.isFinite(number)) {
    return { ok: false, error: "Please enter a number." };
  }
  state.settings.currentBalance = number;
  commit();
  return { ok: true };
}

export function addIncome(data) {
  const error = validateItem(data);
  if (error) return { ok: false, error };
  state.incomes.push(buildItem({ ...data, category: data.category || "income" }));
  commit();
  return { ok: true };
}

export function addObligation(data) {
  const error = validateItem(data);
  if (error) return { ok: false, error };
  state.obligations.push(buildItem(data));
  commit();
  return { ok: true };
}

// listName is "incomes" or "obligations".
export function updateItem(listName, id, changes) {
  if (!LIST_NAMES.includes(listName)) return { ok: false, error: "Unknown list." };
  const index = state[listName].findIndex((item) => item.id === id);
  if (index === -1) return { ok: false, error: "Item not found." };
  const merged = { ...state[listName][index], ...changes };
  const error = validateItem(merged);
  if (error) return { ok: false, error };
  state[listName][index] = { ...merged, id, amount: Number(merged.amount), currency: merged.currency.toUpperCase() };
  commit();
  return { ok: true };
}

export function removeItem(listName, id) {
  if (!LIST_NAMES.includes(listName)) return { ok: false, error: "Unknown list." };
  state[listName] = state[listName].filter((item) => item.id !== id);
  commit();
  return { ok: true };
}